-- =====================================================================
-- Paso N.2 · Cuenta vencida = solo ver y descargar.
-- Cuando se acaba la prueba o el plan, la gente de esa compañía puede ver todo, pero la base no deja agregar, cambiar ni borrar nada.
-- No afecta a: los clientes que pagan o firman por su enlace, Stripe, los avisos automáticos ni el panel de BrightPro.
-- No toca datos. Idempotente: si se crean tablas nuevas con company_id, se corre otra vez y quedan protegidas.
-- =====================================================================
create or replace function public.plan_ended(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from company_billing b where b.company_id = p_company and b.plan::text <> 'courtesy' and (b.suspended or b.access_until <= now()));
$$;
revoke all on function public.plan_ended(uuid) from public, anon, authenticated;

create or replace function public.plan_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_company uuid;
begin
  if v_uid is null then if tg_op = 'DELETE' then return old; end if; return new; end if; -- Stripe, avisos, clientes sin cuenta
  if tg_table_name = 'companies' then v_company := old.id; elsif tg_op = 'INSERT' then v_company := new.company_id; else v_company := old.company_id; end if;
  if public.plan_ended(v_company)
     and exists (select 1 from company_members m where m.company_id = v_company and m.user_id = v_uid)
     and not exists (select 1 from platform_admins a where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))) then
    raise exception 'PLAN_ENDED' using hint = 'Your plan has ended. You can see and download everything, but not add or change anything.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.plan_guard() from public, anon, authenticated;

do $$
declare t record;
begin
  for t in select c.table_name n from information_schema.columns c join information_schema.tables b using (table_schema, table_name)
      where c.table_schema = 'public' and c.column_name = 'company_id' and b.table_type = 'BASE TABLE'
        and c.table_name not in ('company_billing', 'billing_payments', 'company_plans', 'platform_notices', 'push_log', 'push_subscriptions', 'list_views',
          'stripe_accounts', 'stripe_invites', 'stripe_help_requests', 'stripe_payments', 'receipt_scan_usage', 'places_usage', 'sales_activity', 'construction_alert_seen', 'job_notices', 'notification_reads', 'support_requests') loop
    execute format('drop trigger if exists aaa_plan_guard on public.%I', t.n);
    execute format('create trigger aaa_plan_guard before insert or update or delete on public.%I for each row execute function public.plan_guard()', t.n);
  end loop;
  drop trigger if exists aaa_plan_guard on public.companies;
  create trigger aaa_plan_guard before update or delete on public.companies for each row execute function public.plan_guard();
end $$;
