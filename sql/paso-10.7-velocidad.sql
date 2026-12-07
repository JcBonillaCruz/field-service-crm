-- =====================================================================
-- Paso 10.7 · Velocidad (base de datos)
--   1) admin_companies(p_company): la ficha de una compañía ya no calcula TODAS las compañías.
--   2) Reglas de seguridad (RLS) que llamaban auth.uid() en cada fila → una sola vez por consulta.
--   3) Índices para llaves foráneas sin índice (búsquedas y borrados más rápidos al crecer).
--   4) Índice duplicado en sales_activity.
-- =====================================================================
drop function if exists public.admin_companies();
create or replace function public.admin_companies(p_company uuid default null)
 returns table(id uuid, name text, phone text, email text, created_at timestamptz, owner_email text, owner_name text, plan text, access_until timestamptz, suspended boolean, founder boolean, notes text, members integer, customers integer, jobs integer, invoices integer, last_login timestamptz, last_activity timestamptz, paid_total numeric, industry text, is_demo boolean, owner_id uuid, owner_language text)
 language sql stable security definer set search_path to 'public'
as $function$
  select c.id, c.name, c.phone, c.email, c.created_at, u.email, p.full_name,
    b.plan, b.access_until, b.suspended, b.founder, b.notes,
    (select count(*) from company_members m where m.company_id = c.id and m.is_active)::int,
    (select count(*) from customers x where x.company_id = c.id)::int,
    (select count(*) from jobs x where x.company_id = c.id)::int,
    (select count(*) from sales_docs x where x.company_id = c.id and x.kind = 'invoice')::int,
    (select max(au.last_sign_in_at) from company_members m join auth.users au on au.id = m.user_id where m.company_id = c.id),
    greatest(
      (select max(created_at) from customers x where x.company_id = c.id),
      (select max(created_at) from jobs x where x.company_id = c.id),
      (select max(created_at) from sales_docs x where x.company_id = c.id),
      (select max(created_at) from inventory_movements x where x.company_id = c.id),
      (select max(created_at) from job_events x where x.company_id = c.id)),
    (select coalesce(sum(amount), 0) from billing_payments bp where bp.company_id = c.id),
    c.industry, c.is_demo, c.owner_id, p.language
  from companies c
  join auth.users u on u.id = c.owner_id
  left join profiles p on p.id = c.owner_id
  left join company_billing b on b.company_id = c.id
  where p_company is null or c.id = p_company
$function$;
revoke all on function public.admin_companies(uuid) from public, anon, authenticated;
grant execute on function public.admin_companies(uuid) to service_role;

alter policy coupon_uses_select on public.coupon_uses using (exists (select 1 from company_members m where m.company_id = coupon_uses.company_id and m.user_id = (select auth.uid()) and coalesce(m.is_active, true)));
alter policy route_points_select on public.member_route_points using (job_can_manage(company_id) or (user_id = (select auth.uid()) and is_company_member(company_id)));
alter policy job_routes_select on public.job_routes using (job_can_manage(company_id) or (user_id = (select auth.uid()) and is_company_member(company_id)));
alter policy alert_seen_own on public.alert_seen using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy pnd_own_update on public.platform_notice_dismissals using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

do $$
declare r record; cols text; idx text;
begin
  for r in select c.conrelid::regclass as tbl, c.conname, c.conkey, c.conrelid from pg_constraint c
           where c.contype = 'f' and c.connamespace = 'public'::regnamespace
             and c.conname in ('cleaning_walkthroughs_address_id_fkey','cleaning_walkthroughs_customer_id_fkey','cleaning_walkthroughs_quote_id_fkey','crew_attendance_member_id_fkey','crew_member_job_rates_company_id_fkey','crew_member_job_rates_job_type_id_fkey','crew_member_pay_company_id_fkey','crew_members_company_id_fkey','crew_supply_incidents_crew_id_fkey','crew_supply_incidents_day_id_fkey','crew_supply_incidents_expense_id_fkey','crew_supply_incidents_supply_id_fkey','crew_supply_lines_company_id_fkey','crew_supply_lines_supply_id_fkey','crew_supply_moves_company_id_fkey','inventory_location_leads_company_id_fkey','job_arrival_issues_company_id_fkey','job_clean_reviews_company_id_fkey','job_service_reports_company_id_fkey','job_visits_crew_id_fkey','leads_customer_id_fkey','leads_form_id_fkey','leads_job_id_fkey','maintenance_plans_alt_type_id_fkey','maintenance_plans_crew_id_fkey','purchase_orders_expense_id_fkey','sales_payments_stripe_payment_id_fkey','stripe_payments_expense_id_fkey','stripe_payments_income_id_fkey','stripe_payments_sales_payment_id_fkey','work_tool_events_company_id_fkey','work_tools_location_id_fkey')
  loop
    select string_agg(quote_ident(a.attname), ', ' order by k.ord) into cols
      from unnest(r.conkey) with ordinality k(attnum, ord) join pg_attribute a on a.attrelid = r.conrelid and a.attnum = k.attnum;
    idx := left(r.conname || '_idx', 63);
    execute format('create index if not exists %I on %s (%s)', idx, r.tbl, cols);
  end loop;
end $$;

drop index if exists public.idx_sales_activity_company_actor;
