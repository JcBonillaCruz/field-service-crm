-- =====================================================================
-- Paso 7.6g2 · Quien tiene la herramienta (también el dueño/manager cuando se la entregan a él)
-- puede regresarla a la bodega o a una van con su lugar exacto, además de pasarla a alguien de la app.
-- =====================================================================

-- Bodegas y vans de la empresa (cualquiera de la empresa, solo para regresar herramientas)
create or replace function public.tool_places(p_company uuid)
returns table(id uuid, name text, kind text, assigned_user_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.inv_role(p_company) is null then raise exception 'NO_ACCESS'; end if;
  return query select l.id, l.name, l.kind, l.assigned_user_id from inventory_locations l
    where l.company_id = p_company and l.is_active order by l.is_default desc, l.name;
end $$;
grant execute on function public.tool_places(uuid) to authenticated;

-- tool_move: quien la tiene puede pasarla (member) o regresarla (location)
do $$
declare v_def text;
begin
  select pg_get_functiondef('public.tool_move(uuid, jsonb, text, text, text, text)'::regprocedure) into v_def;
  v_def := replace(v_def, $q$and v_kind = 'member') then raise exception 'NO_ACCESS'$q$, $q$and v_kind in ('member', 'location')) then raise exception 'NO_ACCESS'$q$);
  execute v_def;
end $$;
