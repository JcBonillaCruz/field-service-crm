-- =====================================================================
-- Paso F.1 (29 dic 2026) · Gastos fijos automáticos o manuales · Mover gastos, entradas, gastos fijos y financiamientos a otra compañía
-- Se puede correr dos veces. Va ANTES del código. Los gastos fijos que ya existían siguen automáticos.
-- =====================================================================
alter table public.recurring_expenses add column if not exists auto_pay boolean not null default true;
comment on column public.recurring_expenses.auto_pay is 'true = se descuenta solo y BrightPro lo anota en su fecha · false = se paga a mano: avisa y la persona anota cuánto pagó';

-- 1) Lo automático se anota solo; lo manual NUNCA
create or replace function public.recurring_expenses_make(p_company uuid, p_today date)
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare
  r     public.recurring_expenses%rowtype;
  v_n   integer := 0;
  v_i   integer;
  v_day date := coalesce(p_today, current_date);
begin
  for r in select * from public.recurring_expenses where company_id = p_company and is_active and auto_pay and next_date <= v_day for update skip locked loop
    v_i := 0;
    while r.next_date <= v_day and (r.end_date is null or r.next_date <= r.end_date) and v_i < 60 loop
      insert into public.expenses (company_id, expense_date, category, vendor, amount, payment_mode, notes, created_by_name)
      values (r.company_id, r.next_date, r.category, r.vendor, r.amount, r.payment_mode,
              'Recurring' || coalesce(' · ' || nullif(btrim(r.notes), ''), ''), 'Recurring expense');
      r.runs := r.runs + 1; r.last_run := r.next_date;
      r.next_date := (r.start_date + case r.frequency when 'weekly' then make_interval(weeks => r.runs) when 'yearly' then make_interval(years => r.runs) else make_interval(months => r.runs) end)::date;
      v_n := v_n + 1; v_i := v_i + 1;
    end loop;
    update public.recurring_expenses set runs = r.runs, last_run = r.last_run, next_date = r.next_date,
      is_active = case when r.end_date is not null and r.next_date > r.end_date then false else is_active end, updated_at = now()
    where id = r.id;
  end loop;
  return v_n;
end;
$function$;
revoke all on function public.recurring_expenses_make(uuid, date) from public, anon, authenticated;
grant execute on function public.recurring_expenses_make(uuid, date) to service_role;

-- 2) Anotar el pago de un gasto fijo manual: crea el gasto con lo que de verdad se pagó y pasa a la fecha que sigue.
--    p_due = la fecha que la persona vio: si dos personas lo anotan a la vez, la segunda no lo repite.
create or replace function public.recurring_pay(p_id uuid, p_due date, p_amount numeric, p_paid_on date, p_mode text)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  r         public.recurring_expenses%rowtype;
  v_actor   text;
  v_expense uuid;
  v_next    date;
begin
  select * into r from public.recurring_expenses where id = p_id for update;
  if not found or not public.finance_office_can(r.company_id) then raise exception 'NO_ACCESS'; end if;
  if r.auto_pay or not r.is_active then raise exception 'NOT_MANUAL'; end if;
  if p_due is distinct from r.next_date then raise exception 'ALREADY_PAID'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'BAD_AMOUNT'; end if;
  select coalesce(nullif(btrim(pr.full_name), ''), 'Team') into v_actor from public.profiles pr where pr.id = auth.uid();
  insert into public.expenses (company_id, expense_date, category, vendor, amount, payment_mode, notes, lead_source_id, created_by_name)
  values (r.company_id, coalesce(p_paid_on, current_date), r.category, r.vendor, round(p_amount, 2), coalesce(nullif(btrim(p_mode), ''), r.payment_mode),
          'Recurring' || coalesce(' · ' || nullif(btrim(r.notes), ''), ''), r.lead_source_id, coalesce(v_actor, 'Team'))
  returning id into v_expense;
  v_next := (r.start_date + case r.frequency when 'weekly' then make_interval(weeks => r.runs + 1) when 'yearly' then make_interval(years => r.runs + 1) else make_interval(months => r.runs + 1) end)::date;
  update public.recurring_expenses set runs = r.runs + 1, last_run = coalesce(p_paid_on, current_date), next_date = v_next,
    is_active = not (r.end_date is not null and v_next > r.end_date), updated_at = now()
  where id = r.id;
  return v_expense;
end;
$function$;
revoke all on function public.recurring_pay(uuid, date, numeric, date, text) from public, anon;
grant execute on function public.recurring_pay(uuid, date, numeric, date, text) to authenticated, service_role;

-- 3) Mover a otra compañía. Solo quien es dueño o gerente en LAS DOS.
--    Se sueltan los enlaces de la compañía vieja (cliente, factura, trabajo, obra, fuente). Fecha, monto, categoría y notas no cambian.
--    Lo que pertenece a otra cosa (nómina, cobro de Stripe, cuota de financiamiento, orden de compra…) no se mueve suelto.
--    Devuelve { moved, skipped, receipts: [{id, path}] } (la app copia después las fotos de los recibos).
create or replace function public.finance_move(p_kind text, p_ids uuid[], p_to uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  v_ids  uuid[];
  v_exp  uuid[] := '{}';
  v_rec  jsonb := '[]'::jsonb;
  v_n    integer := 0;
  v_from uuid[] := '{}';
  c      uuid;
begin
  if p_to is null or coalesce(array_length(p_ids, 1), 0) = 0 or array_length(p_ids, 1) > 1000 then raise exception 'BAD_REQUEST'; end if;
  if not public.payroll_can(p_to) then raise exception 'NO_ACCESS'; end if;
  if p_kind = 'expense' then select array_agg(distinct company_id) into v_from from public.expenses where id = any (p_ids);
  elsif p_kind = 'income' then select array_agg(distinct company_id) into v_from from public.other_income where id = any (p_ids);
  elsif p_kind = 'recurring' then select array_agg(distinct company_id) into v_from from public.recurring_expenses where id = any (p_ids);
  elsif p_kind = 'financing' then select array_agg(distinct company_id) into v_from from public.financed_purchases where id = any (p_ids);
  else raise exception 'BAD_REQUEST'; end if;
  foreach c in array coalesce(v_from, '{}') loop
    if c = p_to or not public.payroll_can(c) then raise exception 'NO_ACCESS'; end if;
  end loop;

  if p_kind = 'expense' then
    select coalesce(array_agg(e.id), '{}') into v_exp from public.expenses e where e.id = any (p_ids)
      and not exists (select 1 from public.financing_payments x where x.expense_id = e.id)
      and not exists (select 1 from public.payroll_payments x where x.expense_id = e.id)
      and not exists (select 1 from public.stripe_payments x where x.expense_id = e.id)
      and not exists (select 1 from public.purchase_orders x where x.expense_id = e.id)
      and not exists (select 1 from public.crew_supply_incidents x where x.expense_id = e.id)
      and not exists (select 1 from public.cabinet_orders x where x.initial_expense_id = e.id)
      and not exists (select 1 from public.cabinet_order_materials x where x.expense_id = e.id)
      and not exists (select 1 from public.construction_stage_materials x where x.expense_id = e.id)
      and not exists (select 1 from public.city_permit_costs x where x.expense_id = e.id);
    v_n := coalesce(array_length(v_exp, 1), 0);
  elsif p_kind = 'income' then
    select coalesce(array_agg(i.id), '{}') into v_ids from public.other_income i where i.id = any (p_ids)
      and not exists (select 1 from public.stripe_payments x where x.income_id = i.id);
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'path', receipt_path)), '[]') into v_rec from public.other_income where id = any (v_ids) and receipt_path is not null;
    update public.other_income set company_id = p_to, customer_id = null, updated_at = now() where id = any (v_ids);
    get diagnostics v_n = row_count;
  elsif p_kind = 'recurring' then
    update public.recurring_expenses set company_id = p_to, lead_source_id = null, updated_at = now() where id = any (p_ids);
    get diagnostics v_n = row_count;
  else
    -- La compra se va completa: sus pagos y los gastos de esos pagos
    select coalesce(array_agg(p.expense_id), '{}') into v_exp from public.financing_payments p where p.purchase_id = any (p_ids) and p.expense_id is not null;
    update public.financed_purchases set company_id = p_to, updated_at = now() where id = any (p_ids);
    get diagnostics v_n = row_count;
    update public.financing_payments set company_id = p_to where purchase_id = any (p_ids);
  end if;

  if array_length(v_exp, 1) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'path', receipt_path)), '[]') into v_rec from public.expenses where id = any (v_exp) and receipt_path is not null;
    update public.expenses set company_id = p_to, customer_id = null, doc_id = null, job_id = null, project_id = null, stage_id = null,
      subcontract_id = null, cabinet_order_id = null, lead_source_id = null, updated_at = now() where id = any (v_exp);
  end if;
  return jsonb_build_object('moved', v_n, 'skipped', array_length(p_ids, 1) - v_n, 'receipts', v_rec);
end;
$function$;
revoke all on function public.finance_move(text, uuid[], uuid) from public, anon;
grant execute on function public.finance_move(text, uuid[], uuid) to authenticated, service_role;
