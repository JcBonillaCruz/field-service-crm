-- =====================================================================
-- Paso V.6 (25 dic 2026) · Limpieza. Correr DESPUÉS de publicar el código del Paso V.4
-- (las pantallas viejas todavía usan postgres_changes hasta que se recargan). Se puede correr dos veces.
-- =====================================================================
-- 1) Ya nadie usa postgres_changes: las tablas salen de la publicación y la base deja de leer el registro de cambios
do $$
declare r record;
begin
  for r in select schemaname, tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' loop
    execute format('alter publication supabase_realtime drop table %I.%I', r.schemaname, r.tablename);
  end loop;
end $$;

-- 2) Dos pantallas pidiendo la bodega principal al mismo tiempo (compañía nueva) ya no chocan
create or replace function public.inv_default_location(p_company uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if public.inv_role(p_company) is null then raise exception 'NO_ACCESS'; end if;
  select id into v from inventory_locations where company_id = p_company and is_default limit 1;
  if v is null then
    perform pg_advisory_xact_lock(hashtextextended('inv_default_location:' || p_company::text, 0));
    select id into v from inventory_locations where company_id = p_company and is_default limit 1;
  end if;
  if v is null then
    select id into v from inventory_locations where company_id = p_company and kind = 'warehouse' and is_active order by created_at limit 1;
    if v is null then
      insert into inventory_locations (company_id, name, kind, is_default) values (p_company, 'Main Warehouse', 'warehouse', true) returning id into v;
    else
      update inventory_locations set is_default = true where id = v;
    end if;
  end if;
  return v;
end $$;

-- 3) Las funciones grandes piensan una sola vez cómo buscar y lo reutilizan (antes hasta 120 ms repetidos 5 veces por conexión)
do $$
declare r record;
begin
  for r in select p.oid::regprocedure::text f from pg_proc p join pg_language l on l.oid = p.prolang
           where p.pronamespace = 'public'::regnamespace and l.lanname = 'plpgsql'
             and p.proname in ('job_reports','ops_board','ops_money','ops_billing','job_team','team_members','maintenance_plans_list','financing_list','job_phase_progress') loop
    execute 'alter function ' || r.f || ' set plan_cache_mode = force_generic_plan';
  end loop;
end $$;
