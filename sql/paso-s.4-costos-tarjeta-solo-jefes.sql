-- Paso S.4 · Costos y tarjeta solo para jefes (26 dic 2026). Aplicado en BETA; producción pendiente.
-- Requiere también el cambio en src/app/dashboard/layout.tsx (leer de company_access, no company_billing).
-- Volver atrás:
--   drop view public.company_access;
--   drop policy company_billing_boss_read on public.company_billing;
--   create policy company_billing_member_read on public.company_billing for select to authenticated using (company_id = any ((select public.bp_my())::uuid[]));
--   drop policy items_select on public.items;
--   create policy items_select on public.items for select to authenticated using (company_id = any ((select public.bp_my())::uuid[]));
drop policy if exists items_select on public.items;
create policy items_select on public.items for select to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'))::uuid[]));

drop policy if exists company_billing_member_read on public.company_billing;
create policy company_billing_boss_read on public.company_billing for select to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager}'))::uuid[]));

create or replace view public.company_access with (security_barrier = true) as
  select company_id, plan, access_until, suspended, suspended_reason, founder, notes
  from public.company_billing
  where company_id = any ((select public.bp_my())::uuid[]);
grant select on public.company_access to authenticated;
revoke all on public.company_access from anon;
