-- =====================================================================
-- Paso V.7 (25 dic 2026) · Varios periodos del reporte de trabajos en UNA sola llamada
-- El Reporte de trabajos pedía job_reports 7 veces (los 6 meses y el mes actual otra vez), cada una por su propia conexión,
-- y cada conexión nueva tiene que "pensar" esa función desde cero. Ahora va todo junto por una sola conexión.
-- Los permisos son LOS MISMOS: esta función no lee tablas, solo llama a job_reports con la sesión de la persona
-- (security invoker), y job_reports sigue decidiendo quién entra y quién ve dinero.
-- Se puede correr dos veces sin problema.
-- =====================================================================
create or replace function public.job_reports_many(p_company uuid, p_from timestamptz[], p_to timestamptz[]) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare i int; n int := coalesce(array_length(p_from, 1), 0); r jsonb := '[]'::jsonb;
begin
  if n = 0 or n > 12 or n <> coalesce(array_length(p_to, 1), 0) then raise exception 'BAD_RANGE' using hint = 'Pick a valid period.'; end if;
  for i in 1..n loop
    r := r || jsonb_build_array(public.job_reports(p_company, p_from[i], p_to[i]));
  end loop;
  return r;
end $$;
revoke all on function public.job_reports_many(uuid, timestamptz[], timestamptz[]) from public, anon;
grant execute on function public.job_reports_many(uuid, timestamptz[], timestamptz[]) to authenticated, service_role;

-- Mis trabajos: la consulta de cada técnico tampoco se vuelve a "pensar" en cada llamada
alter function public.tech_my_visits(uuid, timestamptz, timestamptz) set plan_cache_mode = force_generic_plan;
notify pgrst, 'reload schema';
