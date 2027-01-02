-- =====================================================================
-- Paso N.1b · Nómina completa en Equipo (1 ene 2027). Va después de paso-n.1a.
--   payroll_settings  calendario de pago, horas extra, porcentajes y tope anual del Seguro Social
--   payroll_runs      cada nómina confirmada (regular · fuera de calendario · solo bono)
--   member_deductions ahora también guarda lo que paga la empresa (impuestos y beneficios)
--   payroll_payments  a qué nómina pertenece, bono, lo de la empresa y el detalle para el recibo
-- Solo agrega. Solo dueño y manager. Idempotente.
-- =====================================================================
create table if not exists public.payroll_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  frequency text not null default 'week' check (frequency in ('week', '2weeks', 'month')),
  first_pay_date date,
  ot_after numeric not null default 40 check (ot_after > 0 and ot_after <= 168),
  ot_mult numeric not null default 1.5 check (ot_mult >= 1 and ot_mult <= 5),
  ss_employee numeric not null default 6.2 check (ss_employee between 0 and 100),
  ss_employer numeric not null default 6.2 check (ss_employer between 0 and 100),
  medicare_employee numeric not null default 1.45 check (medicare_employee between 0 and 100),
  medicare_employer numeric not null default 1.45 check (medicare_employer between 0 and 100),
  ss_caps jsonb not null default '{"2026": 184500, "2027": 192300}'::jsonb, -- ssa.gov/oact/cola/cbb.html
  updated_at timestamptz not null default now(),
  updated_by_name text
);
alter table public.payroll_settings enable row level security;
revoke all on public.payroll_settings from anon, authenticated;
grant select on public.payroll_settings to authenticated;
drop policy if exists payroll_settings_read on public.payroll_settings;
create policy payroll_settings_read on public.payroll_settings for select using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));

create or replace function public.payroll_settings_save(p_company uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_actor text;
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS'; end if;
  select coalesce(nullif(btrim(full_name), ''), 'Team') into v_actor from profiles where id = auth.uid();
  insert into payroll_settings as s (company_id, frequency, first_pay_date, ot_after, ot_mult, ss_employee, ss_employer, medicare_employee, medicare_employer, ss_caps, updated_by_name)
  values (p_company, p->>'frequency', (p->>'first_pay_date')::date, (p->>'ot_after')::numeric, (p->>'ot_mult')::numeric, (p->>'ss_employee')::numeric,
          (p->>'ss_employer')::numeric, (p->>'medicare_employee')::numeric, (p->>'medicare_employer')::numeric, '{"2026": 184500, "2027": 192300}'::jsonb || coalesce(p->'ss_caps', '{}'::jsonb), v_actor)
  on conflict (company_id) do update set frequency = excluded.frequency, first_pay_date = excluded.first_pay_date, ot_after = excluded.ot_after, ot_mult = excluded.ot_mult,
    ss_employee = excluded.ss_employee, ss_employer = excluded.ss_employer, medicare_employee = excluded.medicare_employee, medicare_employer = excluded.medicare_employer,
    ss_caps = s.ss_caps || excluded.ss_caps, updated_at = now(), updated_by_name = excluded.updated_by_name;
end $$;
revoke all on function public.payroll_settings_save(uuid, jsonb) from public, anon;
grant execute on function public.payroll_settings_save(uuid, jsonb) to authenticated;

-- ---------- Descuentos y lo que paga la empresa ----------
alter table public.member_deductions
  add column if not exists employer_kind text not null default 'percent' check (employer_kind in ('percent', 'fixed')),
  add column if not exists employer_amount numeric not null default 0 check (employer_amount >= 0);

create or replace function public.payroll_deductions_save(p_company uuid, p_user uuid, p_items jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare e jsonb; i int := 0;
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS'; end if;
  if not exists (select 1 from company_members where company_id = p_company and user_id = p_user)
     and not exists (select 1 from crew_members where company_id = p_company and id = p_user) then raise exception 'NOT_A_MEMBER'; end if;
  delete from member_deductions where company_id = p_company and user_id = p_user;
  for e in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if coalesce(btrim(e->>'name'), '') = '' then continue; end if;
    if (coalesce(e->>'kind', 'percent') = 'percent' and coalesce((e->>'amount')::numeric, 0) > 100)
       or (coalesce(e->>'employer_kind', 'percent') = 'percent' and coalesce((e->>'employer_amount')::numeric, 0) > 100) then raise exception 'BAD_RATE'; end if;
    insert into member_deductions (company_id, user_id, code, name, kind, amount, employer_kind, employer_amount, position)
    values (p_company, p_user, nullif(e->>'code', ''), left(btrim(e->>'name'), 80), case when e->>'kind' = 'fixed' then 'fixed' else 'percent' end, greatest(coalesce((e->>'amount')::numeric, 0), 0),
            case when e->>'employer_kind' = 'fixed' then 'fixed' else 'percent' end, greatest(coalesce((e->>'employer_amount')::numeric, 0), 0), i);
    i := i + 1;
  end loop;
end $$;
revoke all on function public.payroll_deductions_save(uuid, uuid, jsonb) from public, anon;
grant execute on function public.payroll_deductions_save(uuid, uuid, jsonb) to authenticated;

-- ---------- Nóminas confirmadas ----------
create table if not exists public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null default 'regular' check (kind in ('regular', 'off', 'bonus')),
  period_from date not null,
  period_to date not null check (period_to >= period_from),
  paid_on date not null,
  payment_mode text,
  notes text,
  client_key uuid,                -- el mismo botón tocado dos veces no paga dos veces
  created_by_name text,
  created_at timestamptz not null default now()
);
create unique index if not exists payroll_runs_key on public.payroll_runs(company_id, client_key);
create index if not exists payroll_runs_company on public.payroll_runs(company_id, paid_on);
alter table public.payroll_runs enable row level security;
revoke all on public.payroll_runs from anon, authenticated;
grant select on public.payroll_runs to authenticated;
drop policy if exists payroll_runs_read on public.payroll_runs;
create policy payroll_runs_read on public.payroll_runs for select using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));

alter table public.payroll_payments
  add column if not exists run_id uuid references public.payroll_runs(id) on delete set null,
  add column if not exists kind text not null default 'regular',
  add column if not exists bonus numeric not null default 0,              -- bono acordado en este pago
  add column if not exists employer numeric not null default 0,           -- parte de la empresa (se suma al costo, no al empleado)
  add column if not exists employer_items jsonb not null default '[]'::jsonb,
  add column if not exists detail jsonb not null default '{}'::jsonb;     -- horas, trabajos y tarifa para el recibo
create index if not exists payroll_payments_run on public.payroll_payments(run_id);

create or replace function public.payroll_pay(p_company uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := (p->>'user_id')::uuid;
  v_from date := (p->>'from')::date;  v_to date := (p->>'to')::date;
  v_on date := coalesce((p->>'paid_on')::date, current_date);
  v_kind text := coalesce(nullif(p->>'kind', ''), 'regular');
  v_gross numeric := round(coalesce((p->>'gross')::numeric, 0), 2);
  v_net numeric := round(coalesce((p->>'amount')::numeric, -1), 2);
  v_ded numeric; v_dam numeric; v_emp numeric; v_seen numeric;
  v_sub boolean; v_name text; v_actor text; v_note text; v_expense uuid; v_id uuid; d jsonb;
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS' using hint = 'Only the owner and the manager can pay payroll.'; end if;
  if v_from is null or v_to is null or v_to < v_from then raise exception 'BAD_PERIOD' using hint = 'The pay period is not valid.'; end if;
  if v_kind not in ('regular', 'off', 'bonus') then raise exception 'BAD_KIND'; end if;
  if v_gross <= 0 or v_net < 0 then raise exception 'BAD_AMOUNT' using hint = 'Enter the amount you paid.'; end if;
  if nullif(p->>'run_id', '') is not null and not exists (select 1 from payroll_runs where id = (p->>'run_id')::uuid and company_id = p_company) then raise exception 'BAD_RUN'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_company::text || v_user::text, 0));
  if exists (select 1 from company_members where company_id = p_company and user_id = v_user) then
    v_sub := coalesce((select worker_type from member_work_profiles where company_id = p_company and user_id = v_user), 'employee') = 'subcontractor';
  elsif exists (select 1 from crew_members where company_id = p_company and id = v_user) then
    v_sub := coalesce((select worker_type from crew_member_pay where member_id = v_user), 'employee') = 'subcontractor';
  else raise exception 'NOT_A_MEMBER' using hint = 'This person is not part of this company.'; end if;
  -- Los pagos de "solo bono" van aparte: no cuentan contra lo del periodo
  select coalesce(sum(coalesce(gross, amount)), 0) into v_seen from payroll_payments
    where company_id = p_company and user_id = v_user and kind <> 'bonus' and period_from >= v_from and period_to <= v_to;
  if p ? 'covered' and v_kind <> 'bonus' and abs(v_seen - (p->>'covered')::numeric) > 0.01 then
    raise exception 'CHANGED' using hint = 'Someone just paid this person. Reload and check.'; end if;

  if exists (select 1 from jsonb_array_elements(coalesce(p->'deductions', '[]'::jsonb) || coalesce(p->'damages', '[]'::jsonb) || coalesce(p->'employer_items', '[]'::jsonb)) x where (x->>'amount')::numeric < 0) then
    raise exception 'BAD_AMOUNT' using hint = 'Deductions can''t be negative.'; end if;
  select coalesce(sum(round((x->>'amount')::numeric, 2)), 0) into v_ded from jsonb_array_elements(coalesce(p->'deductions', '[]'::jsonb)) x;
  select coalesce(sum(round((x->>'amount')::numeric, 2)), 0) into v_dam from jsonb_array_elements(coalesce(p->'damages', '[]'::jsonb)) x;
  select coalesce(sum(round((x->>'amount')::numeric, 2)), 0) into v_emp from jsonb_array_elements(coalesce(p->'employer_items', '[]'::jsonb)) x;
  if v_sub and (v_ded > 0 or v_emp > 0) then raise exception 'SUB_NO_DEDUCTIONS' using hint = 'Subcontractors don''t have deductions.'; end if;
  if abs(v_gross - v_ded - v_dam - v_net) > 0.005 then raise exception 'BAD_SUM' using hint = 'Gross minus deductions must equal the net pay.'; end if;

  select coalesce(nullif(btrim(full_name), ''), 'Team') into v_actor from profiles where id = auth.uid();
  v_name := coalesce(nullif(btrim(p->>'name'), ''), 'Team member');
  -- La nota del gasto no lleva los descuentos: la oficina ve los gastos, no la nómina
  v_note := 'Payroll · ' || to_char(v_from, 'Mon FMDD') || ' – ' || to_char(v_to, 'Mon FMDD, YYYY') || coalesce(' · ' || nullif(btrim(p->>'notes'), ''), '');
  -- Un solo gasto: lo que le cuesta a la compañía = bruto − daños cobrados + parte de la empresa
  if v_gross - v_dam + v_emp > 0 then
    insert into expenses (company_id, expense_date, category, vendor, amount, payment_mode, reference, notes, created_by_name, cost_type)
    values (p_company, v_on, case when v_sub then 'Subcontractors' else 'Payroll & Labor' end, v_name, v_gross - v_dam + v_emp,
            nullif(btrim(p->>'mode'), ''), nullif(btrim(p->>'reference'), ''), v_note, coalesce(v_actor, 'Team'), 'labor')
    returning id into v_expense;
  end if;
  insert into payroll_payments (company_id, user_id, person_name, worker_type, period_from, period_to, pay_type, rate, hours, overtime_hours, jobs, calculated,
      amount, gross, withheld, damages, deductions, damage_lines, paid_on, payment_mode, reference, notes, expense_id, created_by, created_by_name,
      run_id, kind, bonus, employer, employer_items, detail)
  values (p_company, v_user, v_name, case when v_sub then 'subcontractor' else 'employee' end, v_from, v_to, nullif(p->>'pay_type', ''), (p->>'rate')::numeric,
      coalesce((p->>'hours')::numeric, 0), coalesce((p->>'overtime_hours')::numeric, 0), coalesce((p->>'jobs')::int, 0), round(coalesce((p->>'calculated')::numeric, 0), 2),
      v_net, v_gross, v_ded, v_dam, coalesce(p->'deductions', '[]'::jsonb), coalesce(p->'damages', '[]'::jsonb), v_on,
      nullif(btrim(p->>'mode'), ''), nullif(btrim(p->>'reference'), ''), nullif(btrim(p->>'notes'), ''), v_expense, auth.uid(), coalesce(v_actor, 'Team'),
      nullif(p->>'run_id', '')::uuid, v_kind, greatest(round(coalesce((p->>'bonus')::numeric, 0), 2), 0), v_emp, coalesce(p->'employer_items', '[]'::jsonb), coalesce(p->'detail', '{}'::jsonb))
  returning id into v_id;
  insert into payroll_liabilities (company_id, payment_id, side, code, name, amount, period_from, period_to)
  select p_company, v_id, s.side, coalesce(nullif(s.x->>'code', ''), 'other'), coalesce(nullif(btrim(s.x->>'name'), ''), 'Other'), round((s.x->>'amount')::numeric, 2), v_from, v_to
  from (select 'employee' as side, x from jsonb_array_elements(coalesce(p->'deductions', '[]'::jsonb)) x
        union all select 'employer', x from jsonb_array_elements(coalesce(p->'employer_items', '[]'::jsonb)) x) s
  where round((s.x->>'amount')::numeric, 2) > 0;
  return v_id;
end $$;

-- Confirmar una nómina: todas las personas o ninguna
create or replace function public.payroll_run_pay(p_company uuid, p_run jsonb, p_people jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_actor text; x jsonb;
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS'; end if;
  if jsonb_array_length(coalesce(p_people, '[]'::jsonb)) = 0 then raise exception 'NO_PEOPLE'; end if;
  select id into v_id from payroll_runs where company_id = p_company and client_key = nullif(p_run->>'key', '')::uuid;
  if v_id is not null then return v_id; end if; -- segundo toque del mismo botón
  select coalesce(nullif(btrim(full_name), ''), 'Team') into v_actor from profiles where id = auth.uid();
  insert into payroll_runs (company_id, kind, period_from, period_to, paid_on, payment_mode, notes, client_key, created_by_name)
  values (p_company, coalesce(nullif(p_run->>'kind', ''), 'regular'), (p_run->>'from')::date, (p_run->>'to')::date, (p_run->>'paid_on')::date,
          nullif(btrim(p_run->>'mode'), ''), nullif(btrim(p_run->>'notes'), ''), nullif(p_run->>'key', '')::uuid, v_actor)
  returning id into v_id;
  for x in select * from jsonb_array_elements(p_people) loop
    perform payroll_pay(p_company, x || jsonb_build_object('run_id', v_id, 'kind', coalesce(nullif(p_run->>'kind', ''), 'regular'),
      'from', p_run->>'from', 'to', p_run->>'to', 'paid_on', p_run->>'paid_on', 'mode', p_run->>'mode'));
  end loop;
  return v_id;
end $$;
revoke all on function public.payroll_run_pay(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.payroll_run_pay(uuid, jsonb, jsonb) to authenticated;

-- Deshacer: pagos (con sus gastos y lo que quedó por pagar). Si la nómina queda vacía, también se va.
create or replace function public.payroll_undo(p_company uuid, p_payments uuid[])
returns int language plpgsql security definer set search_path = public as $$
declare n int; v_runs uuid[];
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS'; end if;
  select array_agg(distinct run_id) into v_runs from payroll_payments where company_id = p_company and id = any (p_payments) and run_id is not null;
  select count(*) into n from payroll_payments where company_id = p_company and id = any (p_payments);
  delete from expenses e using payroll_payments p where p.company_id = p_company and p.id = any (p_payments) and e.id = p.expense_id and e.company_id = p_company;
  delete from payroll_payments where company_id = p_company and id = any (p_payments);
  delete from payroll_runs r where r.company_id = p_company and r.id = any (coalesce(v_runs, '{}')) and not exists (select 1 from payroll_payments x where x.run_id = r.id);
  return n;
end $$;
revoke all on function public.payroll_undo(uuid, uuid[]) from public, anon;
grant execute on function public.payroll_undo(uuid, uuid[]) to authenticated;

-- ---------- El año: totales, historial de nóminas y acumulado por persona (una sola llamada) ----------
create or replace function public.payroll_year(p_company uuid, p_year int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS'; end if;
  with pay as (
    select p.id, p.user_id, p.person_name, p.worker_type, p.period_from, p.period_to, p.kind, p.bonus, p.calculated, p.withheld, p.damages, p.employer, p.run_id, p.created_at,
           coalesce(p.gross, e.amount, p.amount) as gross, case when p.gross is null then coalesce(e.amount, p.amount) else p.amount end as net,
           coalesce(e.expense_date, p.paid_on) as paid_on, coalesce(e.payment_mode, p.payment_mode) as mode, 
           coalesce(p.run_id::text, 'p_' || p.period_from || '_' || p.period_to || '_' || coalesce(e.expense_date, p.paid_on)) as k
    from payroll_payments p left join expenses e on e.id = p.expense_id
    where p.company_id = p_company and coalesce(e.expense_date, p.paid_on) between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
  ), due as ( -- ¿quedó alguien a medias en ese periodo? (sin contar los bonos aparte)
    select user_id, period_from, period_to, max(calculated) + sum(bonus) - sum(gross) as left_over
    from payroll_payments where company_id = p_company and kind = 'regular' and gross is not null and calculated > 0 group by 1, 2, 3
  ), runs as (
    select k, max(run_id::text) as run_id, min(kind) as kind, min(period_from) as f, max(period_to) as t, max(paid_on) as paid_on, max(mode) as mode, count(distinct user_id) as people,
           sum(gross) filter (where worker_type <> 'subcontractor') as gross, sum(withheld) as withheld, sum(damages) as damages, sum(employer) as employer,
           sum(net) filter (where worker_type <> 'subcontractor') as net, sum(net) filter (where worker_type = 'subcontractor') as subs,
           sum(gross - damages + employer) as cost,
           bool_or(exists (select 1 from due d where d.user_id = pay.user_id and d.period_from = pay.period_from and d.period_to = pay.period_to and d.left_over > 0.005) and kind = 'regular') as partial,
           jsonb_agg(jsonb_build_object('u', user_id, 'net', net)) as who, max(created_at) as at
    from pay group by k
  )
  select jsonb_build_object(
    'year', p_year,
    'totals', (select jsonb_build_object('gross', coalesce(sum(gross) filter (where worker_type <> 'subcontractor'), 0), 'withheld', coalesce(sum(withheld), 0), 'damages', coalesce(sum(damages), 0),
        'employer', coalesce(sum(employer), 0), 'net', coalesce(sum(net) filter (where worker_type <> 'subcontractor'), 0), 'subs', coalesce(sum(net) filter (where worker_type = 'subcontractor'), 0),
        'cost', coalesce(sum(gross - damages + employer), 0)) from pay),
    'people', coalesce((select jsonb_agg(x) from (select user_id, max(person_name) as name, max(worker_type) as worker_type, sum(gross) as gross,
        sum(gross) filter (where worker_type <> 'subcontractor') as wages, sum(withheld) as withheld, sum(damages) as damages, sum(net) as net, max(paid_on) as last_on from pay group by user_id) x), '[]'::jsonb),
    'runs', coalesce((select jsonb_agg(jsonb_build_object('key', k, 'run_id', run_id, 'kind', kind, 'from', f, 'to', t, 'paid_on', paid_on, 'mode', mode, 'people', people, 'gross', coalesce(gross, 0),
        'withheld', withheld, 'damages', damages, 'employer', employer, 'net', coalesce(net, 0), 'subs', coalesce(subs, 0), 'cost', cost, 'partial', partial, 'who', who) order by paid_on desc, at desc) from runs), '[]'::jsonb),
    'years', coalesce((select jsonb_agg(y order by y desc) from (select distinct extract(year from paid_on)::int as y from payroll_payments where company_id = p_company) z), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.payroll_year(uuid, int) from public, anon;
grant execute on function public.payroll_year(uuid, int) to authenticated;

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
        'amount', case when p.gross is null then coalesce(e.amount, p.amount) else p.amount end,
        'gross', p.gross, 'withheld', p.withheld, 'damages', p.damages, 'deductions', p.deductions, 'damage_lines', p.damage_lines,
        'kind', p.kind, 'bonus', p.bonus, 'employer', p.employer, 'employer_items', p.employer_items, 'run_id', p.run_id,
        'paid_on', coalesce(e.expense_date, p.paid_on),
        'payment_mode', coalesce(e.payment_mode, p.payment_mode), 'reference', p.reference, 'notes', p.notes,
        'expense_id', p.expense_id, 'created_by_name', p.created_by_name, 'created_at', p.created_at) order by p.created_at)
      from public.payroll_payments p left join public.expenses e on e.id = p.expense_id
      where p.company_id = p_company and p.period_from <= p_to and p.period_to >= p_from), '[]'::jsonb));
end $$;
