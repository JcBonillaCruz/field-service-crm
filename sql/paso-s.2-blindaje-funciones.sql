-- =====================================================================
-- Paso S.2 · Blindaje de funciones (26 dic 2026). Aplicado en BETA; producción pendiente hasta promover.
-- Volver atrás (una función): grant execute on function public.NOMBRE(ARGUMENTOS) to anon;
-- =====================================================================
-- 1) search_path fijo en las 6 funciones marcadas
alter function public.job_visits_customer_reset() set search_path = public, pg_temp;
alter function public.maintenance_is_special(integer, integer, integer) set search_path = public, pg_temp;
alter function public.maintenance_clean_lines(jsonb) set search_path = public, pg_temp;
alter function public.bp_touch_updated() set search_path = public, pg_temp;
alter function public.company_module(text) set search_path = public, pg_temp;
alter function public.qr_codes_touch() set search_path = public, pg_temp;

-- 2) Sin sesión (anon) ya no se puede ejecutar ninguna función SECURITY DEFINER, menos:
--    · las públicas a propósito (public_* y qr_hit)
--    · las que usan las reglas RLS: sin permiso, una lectura sin sesión daría error en vez de "nada"
--    bp_check_request (filtro previo de cada petición) no es definer y no se toca.
do $$
declare f record; pol text;
begin
  select string_agg(coalesce(qual, '') || ' ' || coalesce(with_check, ''), ' ') into pol from pg_policies;
  for f in
    select p.oid::regprocedure as sig, p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prokind = 'f'
      and has_function_privilege('anon', p.oid, 'EXECUTE')
      and p.proname not like 'public\_%' and p.proname <> 'qr_hit'
      and pol !~ ('\m' || p.proname || '\(')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    -- primero se asegura a quienes sí la usan; luego se quita a PUBLIC y anon
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;
