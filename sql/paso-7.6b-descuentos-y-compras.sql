-- =====================================================================
-- Paso 7.6b · Pagos del equipo: descuentos de empleados + compras que entran solas a Gastos
-- 1. member_deductions: los descuentos de cada empleado (Seguro Social, Medicare, retención…), en % o cantidad fija.
--    Solo dueño y manager (payroll_can). Los subcontratistas no llevan descuentos (ellos declaran con su W-9 / 1099).
-- 2. Al recibir una orden de compra (completa o en parte) se crea / actualiza su gasto en Expenses
--    ("Materials & Supplies", marcado Material) por lo recibido × costo. Así Finanzas ve lo comprado sin anotarlo a mano.
-- Idempotente.
-- =====================================================================
create table if not exists public.member_deductions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null,
  name text not null,
  kind text not null default 'percent' check (kind in ('percent', 'fixed')),
  amount numeric not null default 0 check (amount >= 0),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists member_deductions_user on public.member_deductions(company_id, user_id, position);
alter table public.member_deductions enable row level security;
drop policy if exists md_select on public.member_deductions;
create policy md_select on public.member_deductions for select using (public.payroll_can(company_id));

create or replace function public.deductions_save(p_company uuid, p_user uuid, p_items jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare e jsonb; i int := 0;
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS' using hint = 'Only the owner and the manager can change deductions.'; end if;
  if not exists (select 1 from company_members where company_id = p_company and user_id = p_user)
     and not exists (select 1 from crew_members where company_id = p_company and id = p_user) then
    raise exception 'NOT_A_MEMBER';
  end if;
  delete from member_deductions where company_id = p_company and user_id = p_user;
  for e in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if coalesce(btrim(e->>'name'), '') = '' then continue; end if;
    if coalesce(e->>'kind', 'percent') = 'percent' and coalesce((e->>'amount')::numeric, 0) > 100 then
      raise exception 'BAD_RATE' using hint = 'A percentage can''t be more than 100.';
    end if;
    insert into member_deductions (company_id, user_id, name, kind, amount, position)
    values (p_company, p_user, btrim(e->>'name'), case when e->>'kind' = 'fixed' then 'fixed' else 'percent' end,
            greatest(coalesce((e->>'amount')::numeric, 0), 0), i);
    i := i + 1;
  end loop;
end $$;
grant execute on function public.deductions_save(uuid, uuid, jsonb) to authenticated;

-- 2 · Compras → Gastos
alter table public.purchase_orders add column if not exists expense_id uuid references public.expenses(id) on delete set null;

create or replace function public.trg_po_expense()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_amt numeric; v_vendor text; v_exp uuid;
begin
  if new.status not in ('partial', 'received', 'closed') then return new; end if;
  select round(coalesce(sum(received * unit_cost), 0), 2) into v_amt from purchase_order_lines where po_id = new.id;
  if v_amt <= 0 then return new; end if;
  select name into v_vendor from inventory_suppliers where id = new.supplier_id;
  if new.expense_id is not null and exists (select 1 from expenses where id = new.expense_id) then
    update expenses set amount = v_amt, updated_at = now() where id = new.expense_id and amount is distinct from v_amt;
  elsif new.expense_id is null then
    insert into expenses (company_id, expense_date, category, vendor, amount, notes, created_by_name, cost_type)
    values (new.company_id, coalesce(new.received_at, now())::date, 'Materials & Supplies', coalesce(v_vendor, 'Supplier'), v_amt,
            'Purchase order ' || new.number || ' (added automatically when received)', coalesce(public.job_actor_name(), 'BrightPro'), 'material')
    returning id into v_exp;
    update purchase_orders set expense_id = v_exp where id = new.id;
  end if;
  return new;
exception when others then
  raise warning 'po expense: %', sqlerrm;
  return new;
end $$;

drop trigger if exists purchase_orders_expense on public.purchase_orders;
create trigger purchase_orders_expense after update of status on public.purchase_orders
  for each row when (new.status in ('partial', 'received', 'closed')) execute function public.trg_po_expense();
