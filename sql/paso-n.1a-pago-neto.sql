-- =====================================================================
-- Paso N.1a · Nómina: el pago es el NETO (1 ene 2027)
--   Bruto = lo que ganó · Neto = bruto − descuentos − daños = lo que recibe.
--   Cada pago guarda bruto, cada descuento, daños y neto: cambiar un porcentaje después no cambia pagos viejos.
--   Lo retenido queda en payroll_liabilities ("Impuestos y descuentos por pagar") y se marca cuando se paga.
--   Un solo gasto por pago, por el costo de la compañía (bruto − daños cobrados). Pagar lo retenido NO crea otro gasto.
-- Solo agrega. El código anterior sigue funcionando con esta base (payroll_mark_paid no cambia). Idempotente.
-- =====================================================================
alter table public.payroll_payments
  add column if not exists gross numeric,                                   -- null = pago de antes de N.1a (bruto = amount)
  add column if not exists withheld numeric not null default 0,
  add column if not exists damages numeric not null default 0,
  add column if not exists deductions jsonb not null default '[]'::jsonb,   -- [{code,name,kind,rate,amount}]
  add column if not exists damage_lines jsonb not null default '[]'::jsonb; -- [{name,amount}]
-- Alguien cuyos descuentos se llevan todo el bruto recibe $0 y también debe poder quedar pagado
alter table public.payroll_payments drop constraint if exists payroll_payments_amount_check;
alter table public.payroll_payments add constraint payroll_payments_amount_check check (amount >= 0);
create index if not exists payroll_payments_company_paid on public.payroll_payments(company_id, paid_on);

alter table public.member_deductions add column if not exists code text;

create table if not exists public.payroll_liabilities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  payment_id uuid not null references public.payroll_payments(id) on delete cascade,
  side text not null default 'employee' check (side in ('employee', 'employer')),
  code text not null,
  name text not null,
  amount numeric not null check (amount > 0),
  period_from date not null,
  period_to date not null,
  settled_on date,
  settled_mode text,
  settled_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists payroll_liabilities_open on public.payroll_liabilities(company_id, settled_on, period_from);
create index if not exists payroll_liabilities_payment on public.payroll_liabilities(payment_id);
alter table public.payroll_liabilities enable row level security;
revoke all on public.payroll_liabilities from anon, authenticated;
grant select on public.payroll_liabilities to authenticated;
drop policy if exists payroll_liabilities_read on public.payroll_liabilities;
create policy payroll_liabilities_read on public.payroll_liabilities for select
  using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));

-- ---------- Pagar a una persona ----------
create or replace function public.payroll_pay(p_company uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := (p->>'user_id')::uuid;
  v_from date := (p->>'from')::date;  v_to date := (p->>'to')::date;
  v_on date := coalesce((p->>'paid_on')::date, current_date);
  v_gross numeric := round(coalesce((p->>'gross')::numeric, 0), 2);
  v_net numeric := round(coalesce((p->>'amount')::numeric, -1), 2);
  v_ded numeric; v_dam numeric; v_seen numeric;
  v_sub boolean; v_name text; v_actor text; v_note text; v_expense uuid; v_id uuid; d jsonb;
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS' using hint = 'Only the owner and the manager can pay payroll.'; end if;
  if v_from is null or v_to is null or v_to < v_from then raise exception 'BAD_PERIOD' using hint = 'The pay period is not valid.'; end if;
  if v_gross <= 0 or v_net < 0 then raise exception 'BAD_AMOUNT' using hint = 'Enter the amount you paid.'; end if;
  -- Dos personas pagando a la vez: se hace fila y se revisa que nadie haya pagado mientras tanto
  perform pg_advisory_xact_lock(hashtextextended(p_company::text || v_user::text, 0));
  if exists (select 1 from company_members where company_id = p_company and user_id = v_user) then
    v_sub := coalesce((select worker_type from member_work_profiles where company_id = p_company and user_id = v_user), 'employee') = 'subcontractor';
  elsif exists (select 1 from crew_members where company_id = p_company and id = v_user) then
    v_sub := coalesce((select worker_type from crew_member_pay where member_id = v_user), 'employee') = 'subcontractor';
  else raise exception 'NOT_A_MEMBER' using hint = 'This person is not part of this company.'; end if;
  select coalesce(sum(coalesce(gross, amount)), 0) into v_seen from payroll_payments
    where company_id = p_company and user_id = v_user and period_from >= v_from and period_to <= v_to;
  if p ? 'covered' and abs(v_seen - (p->>'covered')::numeric) > 0.01 then
    raise exception 'CHANGED' using hint = 'Someone just paid this person. Reload and check.';
  end if;

  select coalesce(sum(round((x->>'amount')::numeric, 2)), 0) into v_ded from jsonb_array_elements(coalesce(p->'deductions', '[]'::jsonb)) x;
  select coalesce(sum(round((x->>'amount')::numeric, 2)), 0) into v_dam from jsonb_array_elements(coalesce(p->'damages', '[]'::jsonb)) x;
  if exists (select 1 from jsonb_array_elements(coalesce(p->'deductions', '[]'::jsonb) || coalesce(p->'damages', '[]'::jsonb)) x where (x->>'amount')::numeric < 0) then
    raise exception 'BAD_AMOUNT' using hint = 'Deductions can''t be negative.'; end if;
  if v_sub and v_ded > 0 then raise exception 'SUB_NO_DEDUCTIONS' using hint = 'Subcontractors don''t have deductions.'; end if;
  if abs(v_gross - v_ded - v_dam - v_net) > 0.005 then raise exception 'BAD_SUM' using hint = 'Gross minus deductions must equal the net pay.'; end if;

  select coalesce(nullif(btrim(full_name), ''), 'Team') into v_actor from profiles where id = auth.uid();
  v_name := coalesce(nullif(btrim(p->>'name'), ''), 'Team member');
  -- La nota del gasto no lleva los descuentos: la oficina ve los gastos, no la nómina
  v_note := 'Payroll · ' || to_char(v_from, 'Mon FMDD') || ' – ' || to_char(v_to, 'Mon FMDD, YYYY') || coalesce(' · ' || nullif(btrim(p->>'notes'), ''), '');
  if v_gross - v_dam > 0 then
    insert into expenses (company_id, expense_date, category, vendor, amount, payment_mode, reference, notes, created_by_name, cost_type)
    values (p_company, v_on, case when v_sub then 'Subcontractors' else 'Payroll & Labor' end, v_name, v_gross - v_dam,
            nullif(btrim(p->>'mode'), ''), nullif(btrim(p->>'reference'), ''), v_note, coalesce(v_actor, 'Team'), 'labor')
    returning id into v_expense;
  end if;
  insert into payroll_payments (company_id, user_id, person_name, worker_type, period_from, period_to, pay_type, rate, hours, overtime_hours, jobs, calculated,
      amount, gross, withheld, damages, deductions, damage_lines, paid_on, payment_mode, reference, notes, expense_id, created_by, created_by_name)
  values (p_company, v_user, v_name, case when v_sub then 'subcontractor' else 'employee' end, v_from, v_to, nullif(p->>'pay_type', ''), (p->>'rate')::numeric,
      coalesce((p->>'hours')::numeric, 0), coalesce((p->>'overtime_hours')::numeric, 0), coalesce((p->>'jobs')::int, 0), round(coalesce((p->>'calculated')::numeric, 0), 2),
      v_net, v_gross, v_ded, v_dam, coalesce(p->'deductions', '[]'::jsonb), coalesce(p->'damages', '[]'::jsonb), v_on,
      nullif(btrim(p->>'mode'), ''), nullif(btrim(p->>'reference'), ''), nullif(btrim(p->>'notes'), ''), v_expense, auth.uid(), coalesce(v_actor, 'Team'))
  returning id into v_id;
  for d in select * from jsonb_array_elements(coalesce(p->'deductions', '[]'::jsonb)) loop
    if round((d->>'amount')::numeric, 2) > 0 then
      insert into payroll_liabilities (company_id, payment_id, side, code, name, amount, period_from, period_to)
      values (p_company, v_id, 'employee', coalesce(nullif(d->>'code', ''), 'other'), coalesce(nullif(btrim(d->>'name'), ''), 'Other'), round((d->>'amount')::numeric, 2), v_from, v_to);
    end if;
  end loop;
  return v_id;
end $$;
revoke all on function public.payroll_pay(uuid, jsonb) from public, anon;
grant execute on function public.payroll_pay(uuid, jsonb) to authenticated;

-- Pagar varias personas: todas o ninguna (si una falla no queda nada a medias)
create or replace function public.payroll_pay_many(p_company uuid, p_people jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare x jsonb; n int := 0;
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS'; end if;
  for x in select * from jsonb_array_elements(p_people) loop perform public.payroll_pay(p_company, x); n := n + 1; end loop;
  return n;
end $$;
revoke all on function public.payroll_pay_many(uuid, jsonb) from public, anon;
grant execute on function public.payroll_pay_many(uuid, jsonb) to authenticated;

-- ---------- Marcar (o desmarcar) lo retenido como pagado. No crea gasto: ya está en el costo ----------
create or replace function public.payroll_liabilities_settle(p_company uuid, p_ids uuid[], p_on date, p_mode text)
returns int language plpgsql security definer set search_path = public as $$
declare n int; v_actor text;
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS'; end if;
  select coalesce(nullif(btrim(full_name), ''), 'Team') into v_actor from profiles where id = auth.uid();
  update payroll_liabilities set settled_on = p_on, settled_mode = case when p_on is null then null else nullif(btrim(p_mode), '') end,
         settled_by_name = case when p_on is null then null else v_actor end
   where company_id = p_company and id = any (p_ids) and (settled_on is null) = (p_on is not null);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.payroll_liabilities_settle(uuid, uuid[], date, text) from public, anon;
grant execute on function public.payroll_liabilities_settle(uuid, uuid[], date, text) to authenticated;

-- ---------- Deshacer: borra pago, gasto y lo que quedó por pagar. También cuando el neto fue $0 (sin gasto) ----------
-- payroll_unpay ya borra el pago y su gasto; payroll_liabilities se va con el pago (on delete cascade).

-- ---------- El monto de un gasto de nómina no se cambia a mano en Gastos: se deshace en Nómina ----------
create or replace function public.expenses_payroll_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from payroll_payments where expense_id = old.id and gross is not null) then
    raise exception 'PAYROLL_EXPENSE' using hint = 'This expense comes from Payroll. Undo the payment there to change the amount.';
  end if;
  return new;
end $$;
revoke all on function public.expenses_payroll_guard() from public, anon, authenticated;
drop trigger if exists expenses_payroll_guard on public.expenses;
create trigger expenses_payroll_guard before update of amount on public.expenses
  for each row when (old.amount is distinct from new.amount) execute function public.expenses_payroll_guard();

-- ---------- Lectura: mismos datos de antes + lo nuevo ----------
create or replace function public.payroll_data(p_company uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS' using hint = 'Only the owner and the manager can see payroll.'; end if;
  return jsonb_build_object(
    'rates', coalesce((select jsonb_agg(jsonb_build_object('user_id', r.user_id, 'pay_type', r.pay_type, 'rate', r.rate, 'overtime_rate', r.overtime_rate))
      from public.member_pay_rates r where r.company_id = p_company), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'user_id', p.user_id, 'person_name', p.person_name, 'worker_type', p.worker_type,
        'period_from', p.period_from, 'period_to', p.period_to, 'pay_type', p.pay_type, 'rate', p.rate,
        'hours', p.hours, 'overtime_hours', p.overtime_hours, 'jobs', p.jobs, 'calculated', p.calculated,
        -- Pagos de antes de N.1a: si alguien corrigió el monto en Expenses, vale el del gasto
        'amount', case when p.gross is null then coalesce(e.amount, p.amount) else p.amount end,
        'gross', p.gross, 'withheld', p.withheld, 'damages', p.damages, 'deductions', p.deductions, 'damage_lines', p.damage_lines,
        'paid_on', coalesce(e.expense_date, p.paid_on),
        'payment_mode', coalesce(e.payment_mode, p.payment_mode), 'reference', p.reference, 'notes', p.notes,
        'expense_id', p.expense_id, 'created_by_name', p.created_by_name, 'created_at', p.created_at) order by p.created_at)
      from public.payroll_payments p left join public.expenses e on e.id = p.expense_id
      where p.company_id = p_company and p.period_from <= p_to and p.period_to >= p_from), '[]'::jsonb));
end $$;
