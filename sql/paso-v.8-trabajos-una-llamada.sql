-- =====================================================================
-- Paso V.8 · Ajustes, tipos, etiquetas, equipo y plantillas de Trabajos en UNA llamada (antes 5 consultas a la vez en casi cada pantalla).
-- Por qué: tras un rato sin uso, la base cierra sus conexiones; abrir 20 a 25 de golpe en el plan chico tardó hasta 15 s (26 dic, 1:14 a. m.).
-- security invoker: cada quien ve lo mismo que antes. Sin este SQL la app sigue con las 5 consultas de siempre.
-- =====================================================================
create or replace function public.job_basics_page(p_company uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'settings', (select to_jsonb(s) from job_settings s where s.company_id = p_company),
    'types', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'color', t.color, 'default_duration_min', t.default_duration_min, 'form_kind', t.form_kind, 'form_def_id', t.form_def_id, 'permit', t.permit, 'permit_kind', t.permit_kind, 'position', t.position, 'is_active', t.is_active) order by t.position, t.name) from job_types t where t.company_id = p_company), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'color', g.color) order by g.name) from job_tags g where g.company_id = p_company), '[]'::jsonb),
    'team', coalesce((select jsonb_agg(to_jsonb(m)) from public.job_team(p_company) m), '[]'::jsonb),
    'templates', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'job_type_id', c.job_type_id, 'items', c.items) order by c.name) from job_checklist_templates c where c.company_id = p_company), '[]'::jsonb));
$$;
revoke all on function public.job_basics_page(uuid) from public, anon;
grant execute on function public.job_basics_page(uuid) to authenticated;
notify pgrst, 'reload schema';
