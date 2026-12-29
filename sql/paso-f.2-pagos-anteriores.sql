-- =====================================================================
-- Paso F.2 (29 dic 2026) · Financiamiento: pagos anteriores con su fecha y a quién se le dio cada uno
-- Se puede correr dos veces. Va ANTES del código (el código anterior sigue funcionando igual).
-- =====================================================================

-- 1) La lista de pagos dice a quién se le dio cada uno ('vendor', sale del gasto)
create or replace function public.financing_list(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' set plan_cache_mode to 'force_generic_plan' as $function$
begin
  if not public.payroll_can(p_company) then
    raise exception 'NO_ACCESS' using hint = 'Only the owner and the manager can see financed purchases.';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by (x.owed <= 0), x.next_due nulls last, x.created_at)
    from (
      select f.id, f.name, f.vendor, f.category, f.purchased_on, f.total, f.down_payment, f.opening_paid, f.monthly_payment, f.first_due, f.notes,
             f.created_by_name, f.created_at,
             s.tracked,
             least(f.total, f.down_payment + f.opening_paid + s.tracked) as paid,
             greatest(0, f.total - f.down_payment - f.opening_paid - s.tracked) as owed,
             ceil(greatest(0, f.total - f.down_payment) / f.monthly_payment)::int as installments_total,
             ceil(greatest(0, f.total - f.down_payment - f.opening_paid - s.tracked) / f.monthly_payment - 0.0001)::int as installments_left,
             case when f.total - f.down_payment - f.opening_paid - s.tracked > 0.004
                  then (f.first_due + make_interval(months => floor(s.tracked / f.monthly_payment + 0.0001)::int))::date end as next_due,
             coalesce((
               select jsonb_agg(jsonb_build_object(
                 'id', p.id, 'kind', p.kind, 'amount', coalesce(e.amount, p.amount), 'paid_on', coalesce(e.expense_date, p.paid_on),
                 'payment_mode', coalesce(e.payment_mode, p.payment_mode), 'reference', p.reference, 'notes', p.notes, 'vendor', e.vendor,
                 'expense_id', p.expense_id, 'created_by_name', p.created_by_name) order by coalesce(e.expense_date, p.paid_on) desc, p.created_at desc)
               from public.financing_payments p left join public.expenses e on e.id = p.expense_id
               where p.purchase_id = f.id), '[]'::jsonb) as payments
      from public.financed_purchases f
      cross join lateral (
        select coalesce(sum(coalesce(e.amount, p.amount)), 0)::numeric as tracked
        from public.financing_payments p left join public.expenses e on e.id = p.expense_id
        where p.purchase_id = f.id and p.kind = 'installment'
      ) s
      where f.company_id = p_company
    ) x), '[]'::jsonb);
end;
$function$;
revoke all on function public.financing_list(uuid) from public, anon;
grant execute on function public.financing_list(uuid) to authenticated, service_role;

-- 2) Al anotar un pago se puede decir a quién se le dio (vacío = a quien dice la compra, como antes)
drop function if exists public.financing_pay(uuid, numeric, date, text, text, text);
create or replace function public.financing_pay(p_purchase uuid, p_amount numeric, p_paid_on date, p_mode text, p_reference text, p_notes text, p_vendor text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  f         public.financed_purchases%rowtype;
  v_actor   text;
  v_tracked numeric;
  v_owed    numeric;
  v_n       int;
  v_total_n int;
  v_expense uuid;
  v_id      uuid;
begin
  select * into f from public.financed_purchases where id = p_purchase for update;
  if not found then raise exception 'NOT_FOUND' using hint = 'That purchase no longer exists.'; end if;
  if not public.payroll_can(f.company_id) then
    raise exception 'NO_ACCESS' using hint = 'Only the owner and the manager can record these payments.';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'BAD_AMOUNT' using hint = 'Enter the amount you paid.'; end if;
  select coalesce(sum(coalesce(e.amount, p.amount)), 0) into v_tracked
  from public.financing_payments p left join public.expenses e on e.id = p.expense_id
  where p.purchase_id = f.id and p.kind = 'installment';
  v_owed := f.total - f.down_payment - f.opening_paid - v_tracked;
  if v_owed <= 0.004 then raise exception 'PAID_OFF' using hint = 'This purchase is already paid off.'; end if;
  if round(p_amount, 2) > v_owed + 0.004 then
    raise exception 'TOO_MUCH' using hint = 'The amount can''t be more than what is still owed (' || to_char(v_owed, 'FM$999,999,990.00') || ').';
  end if;
  select coalesce(nullif(btrim(pr.full_name), ''), 'Team') into v_actor from public.profiles pr where pr.id = auth.uid();
  v_total_n := ceil(greatest(0, f.total - f.down_payment) / f.monthly_payment)::int;
  v_n := least(v_total_n, floor((f.opening_paid + v_tracked) / f.monthly_payment + 0.0001)::int + 1);

  insert into public.expenses (company_id, expense_date, category, vendor, amount, payment_mode, reference, notes, created_by_name)
  values (f.company_id, coalesce(p_paid_on, current_date), f.category, coalesce(nullif(btrim(p_vendor), ''), f.vendor, f.name), round(p_amount, 2), nullif(btrim(p_mode), ''), nullif(btrim(p_reference), ''),
          'Financing · ' || f.name || ' · payment ' || v_n || ' of ' || v_total_n || coalesce(' · ' || nullif(btrim(p_notes), ''), ''), coalesce(v_actor, 'Team'))
  returning id into v_expense;
  insert into public.financing_payments (company_id, purchase_id, kind, amount, paid_on, payment_mode, reference, notes, expense_id, created_by_name)
  values (f.company_id, f.id, 'installment', round(p_amount, 2), coalesce(p_paid_on, current_date), nullif(btrim(p_mode), ''), nullif(btrim(p_reference), ''), nullif(btrim(p_notes), ''), v_expense, coalesce(v_actor, 'Team'))
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.financing_pay(uuid, numeric, date, text, text, text, text) from public, anon;
grant execute on function public.financing_pay(uuid, numeric, date, text, text, text, text) to authenticated, service_role;

-- 3) Pagos anteriores: los que ya estaban en Gastos se LIGAN (no se repiten) y los que faltan se crean con su fecha.
--    p_absorb = esos pagos ya estaban contados en "pagado sin fecha" (opening_paid): se descuentan de ahí para no sumarlos dos veces.
--    Si uno de los ligados es el mismo enganche (mismo monto y día) que Financiamiento ya había puesto solo en Gastos, se queda uno.
--    La fecha del próximo pago no cambia.
create or replace function public.financing_add_past(p_purchase uuid, p_expenses uuid[], p_rows jsonb, p_absorb boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  f         public.financed_purchases%rowtype;
  v_ids     uuid[];
  v_actor   text;
  v_down    record;
  v_merge   uuid;
  v_old     uuid;
  v_tracked numeric;
  v_sum     numeric := 0;
  v_abs     numeric := 0;
  v_next    date;
  v_dup     boolean := false;
  r         record;
  v_exp     uuid;
begin
  select * into f from public.financed_purchases where id = p_purchase for update;
  if not found or not public.payroll_can(f.company_id) then raise exception 'NO_ACCESS'; end if;
  if coalesce(array_length(p_expenses, 1), 0) + jsonb_array_length(coalesce(p_rows, '[]'::jsonb)) not between 1 and 200 then raise exception 'BAD_REQUEST'; end if;
  select coalesce(nullif(btrim(pr.full_name), ''), 'Team') into v_actor from public.profiles pr where pr.id = auth.uid();
  v_actor := coalesce(v_actor, 'Team');
  select coalesce(sum(coalesce(e.amount, p.amount)), 0) into v_tracked
  from public.financing_payments p left join public.expenses e on e.id = p.expense_id where p.purchase_id = f.id and p.kind = 'installment';
  v_next := (f.first_due + make_interval(months => floor(v_tracked / f.monthly_payment + 0.0001)::int))::date;

  -- Solo gastos de esta compañía que no sean de nómina, de otro financiamiento, de un cobro o de una compra
  select coalesce(array_agg(e.id), '{}') into v_ids from public.expenses e
  where e.id = any (coalesce(p_expenses, '{}')) and e.company_id = f.company_id and e.amount > 0
    and not exists (select 1 from public.financing_payments x where x.expense_id = e.id)
    and not exists (select 1 from public.payroll_payments x where x.expense_id = e.id)
    and not exists (select 1 from public.stripe_payments x where x.expense_id = e.id)
    and not exists (select 1 from public.purchase_orders x where x.expense_id = e.id);
  if coalesce(array_length(v_ids, 1), 0) <> (select count(distinct u) from unnest(coalesce(p_expenses, '{}')) u) then raise exception 'NOT_FREE'; end if;

  -- ¿Alguno es el enganche?
  if f.down_payment > 0 then
    select p.id, p.expense_id, coalesce(e.expense_date, p.paid_on) as day, p.notes into v_down
    from public.financing_payments p left join public.expenses e on e.id = p.expense_id where p.purchase_id = f.id and p.kind = 'down' limit 1;
    if v_down.id is not null then
      if v_down.notes = 'Down payment' and v_down.expense_id is not null then -- lo puso solo Financiamiento
        select e.id into v_merge from public.expenses e where e.id = any (v_ids) and e.amount = f.down_payment and e.expense_date = v_down.day order by (e.vendor is not distinct from f.vendor) desc, e.created_at limit 1;
        if v_merge is not null then
          v_old := v_down.expense_id; v_dup := true;
          update public.financing_payments set expense_id = v_merge, notes = 'Down payment · linked' where id = v_down.id;
          delete from public.expenses where id = v_old and company_id = f.company_id;
        end if;
      end if;
    elsif f.purchased_on is not null then
      select e.id into v_merge from public.expenses e where e.id = any (v_ids) and e.amount = f.down_payment and e.expense_date = f.purchased_on order by (e.vendor is not distinct from f.vendor) desc, e.created_at limit 1;
      if v_merge is not null then
        insert into public.financing_payments (company_id, purchase_id, kind, amount, paid_on, notes, expense_id, created_by_name)
        values (f.company_id, f.id, 'down', f.down_payment, f.purchased_on, 'Down payment · linked', v_merge, v_actor);
      end if;
    end if;
  end if;

  insert into public.financing_payments (company_id, purchase_id, kind, amount, paid_on, payment_mode, reference, expense_id, created_by_name)
  select f.company_id, f.id, 'installment', e.amount, e.expense_date, e.payment_mode, e.reference, e.id, v_actor
  from public.expenses e where e.id = any (v_ids) and e.id is distinct from v_merge;
  select coalesce(sum(e.amount), 0) into v_sum from public.expenses e where e.id = any (v_ids) and e.id is distinct from v_merge;
  update public.expenses set notes = 'Financing · ' || f.name || coalesce(' · ' || nullif(btrim(notes), ''), ''), updated_at = now() where id = any (v_ids);

  for r in select (x ->> 'date')::date as day, round((x ->> 'amount')::numeric, 2) as amount, nullif(btrim(x ->> 'vendor'), '') as vendor, nullif(btrim(x ->> 'mode'), '') as mode
           from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x loop
    if r.day is null or r.day > current_date + 1 then raise exception 'BAD_DATE'; end if;
    if r.amount is null or r.amount <= 0 then raise exception 'BAD_AMOUNT'; end if;
    insert into public.expenses (company_id, expense_date, category, vendor, amount, payment_mode, notes, created_by_name)
    values (f.company_id, r.day, f.category, coalesce(r.vendor, f.vendor, f.name), r.amount, r.mode, 'Financing · ' || f.name, v_actor) returning id into v_exp;
    insert into public.financing_payments (company_id, purchase_id, kind, amount, paid_on, payment_mode, expense_id, created_by_name)
    values (f.company_id, f.id, 'installment', r.amount, r.day, r.mode, v_exp, v_actor);
    v_sum := v_sum + r.amount;
  end loop;

  if coalesce(p_absorb, false) then v_abs := least(f.opening_paid, v_sum); end if;
  if f.down_payment + f.opening_paid - v_abs + v_tracked + v_sum > f.total + 0.004 then raise exception 'TOO_MUCH'; end if;
  update public.financed_purchases set opening_paid = f.opening_paid - v_abs, updated_at = now(),
    first_due = (v_next - make_interval(months => floor((v_tracked + v_sum) / f.monthly_payment + 0.0001)::int))::date
  where id = f.id;
  return jsonb_build_object('linked', coalesce(array_length(v_ids, 1), 0), 'added', jsonb_array_length(coalesce(p_rows, '[]'::jsonb)), 'duplicate_removed', v_dup);
end;
$function$;
revoke all on function public.financing_add_past(uuid, uuid[], jsonb, boolean) from public, anon;
grant execute on function public.financing_add_past(uuid, uuid[], jsonb, boolean) to authenticated, service_role;
