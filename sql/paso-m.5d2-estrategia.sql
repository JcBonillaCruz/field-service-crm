-- =====================================================================
-- Paso M.5d2 · Estrategia del cliente: metas que ajusta la agencia y pasar el plan de 90 días a tareas sin que se repitan.
-- Se corre DESPUÉS de paso-m.5d-seo-local.sql y ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
-- strategy = {start: primer día de los 90, goals: {"0": "texto"…}}. Sin meta escrita, la pantalla propone una con los datos.
alter table public.seo_clients add column if not exists strategy jsonb;
alter table public.seo_clients drop constraint if exists seo_clients_strategy_size;
alter table public.seo_clients add constraint seo_clients_strategy_size check (strategy is null or jsonb_typeof(strategy) = 'object' and pg_column_size(strategy) < 3000);
-- De qué paso de la estrategia salió la tarea: "2026-12-27|page:/ruta". Así no se crea dos veces.
alter table public.seo_tasks add column if not exists sid text;
alter table public.seo_tasks drop constraint if exists seo_tasks_sid_check;
alter table public.seo_tasks add constraint seo_tasks_sid_check check (char_length(sid) <= 260);
create unique index if not exists seo_tasks_sid_idx on public.seo_tasks (client_id, sid) where sid is not null;

-- Primer día de la estrategia: el guardado, o nada si ya pasaron los 90 días (empieza otra)
create or replace function public.seo_strategy_start(c public.seo_clients, p_today date) returns date
language sql immutable set search_path = public, pg_temp as $$
  select case when p_today <= (c.strategy ->> 'start')::date + 89 then (c.strategy ->> 'start')::date end;
$$;
create or replace function public.seo_strategy_get(p_client uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); s seo_sources; hoy date := seo_today(c.company_id); v_start date := seo_strategy_start(c, hoy);
begin
  select * into s from seo_sources where client_id = c.id;
  return seo_local_get(p_client) || jsonb_build_object('st', jsonb_build_object('start', v_start, 'goals', case when v_start is not null or c.strategy ->> 'start' is null then coalesce(c.strategy -> 'goals', '{}'::jsonb) else '{}'::jsonb end,
    'ga4', nullif(s.ga4, 'none'), 'events', s.ga4_events, 'recent', coalesce(s.recent, '{}'::jsonb), 'cat_on', c.category_changed_on,
    'no_nap', (select coalesce(jsonb_agg(k), '[]'::jsonb) from unnest(array['address', 'phone', 'hours', 'areas']) k where nullif(btrim(c.nap ->> k), '') is null),
    'months', coalesce((select jsonb_agg(jsonb_build_object('m', q.month, 'to', q.data ->> 'to', 'pages', coalesce(q.data -> 'pages', '[]'::jsonb)) order by q.month desc) from (select month, data from seo_metrics where client_id = c.id and src = 'gsc' and month <= hoy order by month desc limit 2) q), '[]'::jsonb),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'sid', split_part(t.sid, '|', 2), 'title', t.title, 'kind', t.kind, 'due', t.due, 'status', t.status) order by t.due) from seo_tasks t where t.client_id = c.id and t.sid like v_start || '|%'), '[]'::jsonb)));
end $$;
-- Pasa los pasos escogidos al plan de trabajo. El que ya está no se repite. Devuelve cuántos nacieron.
create or replace function public.seo_strategy_apply(p_client uuid, p jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); hoy date := seo_today(c.company_id); v_start date; n int;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 1 and 30 or pg_column_size(p) > 40000 then raise exception 'BAD_DATA'; end if;
  select * into c from seo_clients where id = p_client for update;
  if exists (select 1 from jsonb_array_elements(p) e where coalesce(btrim(e ->> 'title'), '') = '' or coalesce(e ->> 'id', '') !~ '^[^|]{1,240}$' or (e ->> 'due') is null or (e ->> 'due')::date not between hoy and hoy + 120) then raise exception 'BAD_DATA'; end if;
  v_start := coalesce(seo_strategy_start(c, hoy), hoy);
  update seo_clients set strategy = jsonb_build_object('start', v_start, 'goals', case when seo_strategy_start(c, hoy) is null and c.strategy ->> 'start' is not null then '{}'::jsonb else coalesce(c.strategy -> 'goals', '{}'::jsonb) end), updated_at = now() where id = c.id;
  insert into seo_tasks (company_id, client_id, title, kind, due, note, tr, sid)
    select c.company_id, c.id, left(btrim(e ->> 'title'), 160), e ->> 'kind', (e ->> 'due')::date, left(e ->> 'note', 2000), case when jsonb_typeof(e -> 'tr') = 'object' then e -> 'tr' end, v_start || '|' || (e ->> 'id')
    from jsonb_array_elements(p) e
  on conflict (client_id, sid) where sid is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function public.seo_strategy_goals(p_client uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); hoy date := seo_today(c.company_id); v jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p) > 3000 then raise exception 'BAD_DATA'; end if;
  select coalesce(jsonb_object_agg(k, left(btrim(p ->> k), 120)), '{}'::jsonb) into v from unnest(array['0', '1', '2', '3']) k where coalesce(btrim(p ->> k), '') <> '';
  update seo_clients set strategy = jsonb_strip_nulls(jsonb_build_object('start', seo_strategy_start(c, hoy), 'goals', v)), updated_at = now() where id = c.id;
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_strategy_get(uuid)', 'seo_strategy_apply(uuid, jsonb)', 'seo_strategy_goals(uuid, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke all on function public.seo_strategy_start(public.seo_clients, date) from public, anon, authenticated;
end $$;
notify pgrst, 'reload schema';
