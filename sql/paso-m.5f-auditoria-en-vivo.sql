-- =====================================================================
-- Paso M.5f · Auditoría en vivo con el Claude del usuario.
--  1. seo_exams: una auditoría por renglón. Nace "open" (se pidió) y termina "done" cuando Claude la guarda por el conector.
--  2. La nota la calcula la base con los 6 pesos. Lo que no se pudo verificar (null) no cuenta y su peso se reparte.
--  3. Cada punto tiene un id que NO cambia entre auditorías: así se sabe qué se arregló. Si algo marcado como hecho sigue mal, su tarea regresa a la lista.
--  4. El conector de IA solo puede llamar lo de la lista de bp_check_request: se agregan las dos funciones de la auditoría,
--     y las dos de la M.5c (seo_clients y save_seo_keywords) que faltaban y por eso fallaban.
-- Se corre DESPUÉS de paso-m.5e2-datos-cliente.sql y ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
create table if not exists public.seo_exams (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  client_id uuid not null references public.seo_clients(id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'done')),
  areas text[] not null default '{gbp,web,map,rivals,cites,ai}',
  seen_at timestamptz,                                                       -- cuándo la empezó Claude
  data jsonb check (data is null or (jsonb_typeof(data) = 'object' and pg_column_size(data) < 300000)),
  score smallint check (score between 0 and 100), goal smallint check (goal between 0 and 100),
  confirmed jsonb not null default '{}'::jsonb check (pg_column_size(confirmed) < 20000), -- {id del punto: {by, at}}
  by_user uuid references auth.users(id) on delete set null, by_name text,
  started_at timestamptz not null default now(), done_at timestamptz
);
create unique index if not exists seo_exams_one_idx on public.seo_exams (client_id) where status = 'open'; -- una a la vez por cliente
create index if not exists seo_exams_client_idx on public.seo_exams (client_id, done_at desc);
create index if not exists seo_exams_company_idx on public.seo_exams (company_id, done_at desc);
create index if not exists seo_exams_user_idx on public.seo_exams (by_user) where by_user is not null;
alter table public.seo_exams enable row level security;
revoke all on public.seo_exams from public, anon, authenticated;
grant select, insert, update, delete on public.seo_exams to service_role;
drop trigger if exists bp_live on public.seo_exams;
create trigger bp_live after insert or delete or update of status, seen_at, confirmed on public.seo_exams for each row execute function public.bp_live();

-- Si quien llama es una app de IA, el dueño tiene que tener el conector prendido
create or replace function public.seo_exam_ai_ok(p_company uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'client_id') is null or ai_connector_on(p_company);
$$;
-- Nota de 0 a 100 con los pesos de las 6 calificaciones
create or replace function public.seo_exam_total(s jsonb) returns smallint
language sql immutable set search_path = public, pg_temp as $$
  select round(sum(w * (s ->> k)::numeric) / nullif(sum(w), 0))::smallint
  from (values ('map', 25), ('gbp', 20), ('reviews', 20), ('activity', 15), ('web', 10), ('trust', 10)) x(k, w) where (s ->> k) is not null;
$$;

-- ---------- La app ----------
create or replace function public.seo_exam_open(p_client uuid, p_areas text[]) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); v_id uuid; a text[];
begin
  if c.status = 'ended' then raise exception 'NOT_ACTIVE'; end if;
  select array_agg(x) into a from unnest(array['gbp', 'web', 'map', 'rivals', 'cites', 'ai']) x where x = any (p_areas);
  if a is null then raise exception 'BAD_DATA'; end if;
  insert into seo_exams (company_id, client_id, areas, by_user, by_name) values (c.company_id, c.id, a, auth.uid(), job_actor_name())
    on conflict (client_id) where status = 'open' do update set areas = excluded.areas, by_user = excluded.by_user, by_name = excluded.by_name, started_at = now(), seen_at = null
    returning id into v_id;
  return v_id;
end $$;
create or replace function public.seo_exam_cancel(p_client uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client);
begin delete from seo_exams where client_id = c.id and status = 'open'; end $$;

create or replace function public.seo_exam_home(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not seo_can(p_company) then raise exception 'NO_ACCESS'; end if;
  return jsonb_build_object('today', seo_today(p_company), 'ai', ai_connector_on(p_company), 'boss', seo_can(p_company, '{owner,manager}'),
    'clients', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', coalesce(cu.display_name, ''), 'web', nullif(c.nap ->> 'web', ''), 'address', nullif(c.nap ->> 'address', ''),
        'gsc', coalesce(s.gsc, 'none') <> 'none', 'ga4', coalesce(s.ga4, 'none') <> 'none', 'lf', (select max(d) from seo_scans where client_id = c.id),
        'words', (select count(distinct k) from seo_scans where client_id = c.id and d >= seo_today(p_company) - 60),
        'site', (select max(started_at) from seo_audits where client_id = c.id and status = 'done'),
        'open', (select jsonb_build_object('id', e.id, 'at', e.started_at, 'seen', e.seen_at, 'by', e.by_name) from seo_exams e where e.client_id = c.id and e.status = 'open')) order by cu.display_name)
      from seo_clients c join customers cu on cu.id = c.customer_id left join seo_sources s on s.client_id = c.id where c.company_id = p_company and c.status = 'active'), '[]'::jsonb),
    'exams', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'client_id', q.client_id, 'client', q.name, 'at', q.done_at, 'score', q.score, 'n', q.n, 'ok', q.ok, 'by', q.by_name) order by q.done_at desc) from (
      select e.id, e.client_id, cu.display_name name, e.done_at, e.score, e.by_name, jsonb_array_length(e.data -> 'finds') n, (select count(*) from jsonb_object_keys(e.confirmed)) ok
      from seo_exams e join seo_clients c on c.id = e.client_id join customers cu on cu.id = c.customer_id where e.company_id = p_company and e.status = 'done' order by e.done_at desc limit 60) q), '[]'::jsonb));
end $$;

-- Las tareas que salieron de los puntos de la auditoría: una por punto
create or replace function public.seo_exam_tasks(p_client uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(seo_task_json(t, null) || jsonb_build_object('fid', split_part(t.sid, '|', 2)) order by t.due, t.title), '[]'::jsonb) from seo_tasks t where t.client_id = p_client and t.sid like 'audit|%';
$$;
create or replace function public.seo_exam_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e seo_exams; c seo_clients; v_last uuid;
begin
  select * into e from seo_exams where id = p_id and status = 'done';
  if e.id is null then raise exception 'NO_ACCESS'; end if;
  c := seo_mine(e.client_id);
  select id into v_last from seo_exams where client_id = c.id and status = 'done' order by done_at desc limit 1;
  return jsonb_build_object('today', seo_today(c.company_id), 'boss', seo_can(c.company_id, '{owner,manager}'),
    'exam', jsonb_build_object('id', e.id, 'company_id', c.company_id, 'client_id', c.id, 'client', (select display_name from customers where id = c.customer_id), 'at', e.done_at, 'day', (e.done_at at time zone 'America/Chicago')::date, 'by', e.by_name, 'score', e.score, 'goal', e.goal, 'data', e.data, 'confirmed', e.confirmed, 'areas', e.areas, 'last', e.id = v_last),
    'past', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'at', q.done_at, 'day', (q.done_at at time zone 'America/Chicago')::date, 'score', q.score, 'goal', q.goal, 'scores', (select jsonb_object_agg(k, v -> 's') from jsonb_each(q.data -> 'scores') x(k, v)),
        'finds', (select jsonb_agg(jsonb_build_object('id', f ->> 'id', 'title', f ->> 'title', 'area', f ->> 'area')) from jsonb_array_elements(q.data -> 'finds') f)) order by q.done_at)
      from (select * from seo_exams where client_id = c.id and status = 'done' and done_at <= e.done_at order by done_at desc limit 60) q), '[]'::jsonb),
    'tasks', seo_exam_tasks(c.id));
end $$;
create or replace function public.seo_exam_ok(p_id uuid, p_fid text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare e seo_exams; v jsonb;
begin
  select * into e from seo_exams where id = p_id and status = 'done' for update;
  if e.id is null then raise exception 'NO_ACCESS'; end if;
  perform seo_mine(e.client_id);
  if not exists (select 1 from jsonb_array_elements(e.data -> 'finds') f where f ->> 'id' = p_fid) then raise exception 'BAD_DATA'; end if;
  update seo_exams set confirmed = case when p_on then confirmed || jsonb_build_object(p_fid, jsonb_build_object('by', job_actor_name(), 'at', now())) else confirmed - p_fid end where id = e.id returning confirmed into v;
  return v;
end $$;
-- Pasa los puntos escogidos al plan de trabajo. El que ya está no se repite. Devuelve cuántos nacieron.
create or replace function public.seo_exam_plan(p_id uuid, p jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare e seo_exams; c seo_clients; hoy date; n int;
begin
  select * into e from seo_exams where id = p_id and status = 'done';
  if e.id is null then raise exception 'NO_ACCESS'; end if;
  c := seo_mine(e.client_id); hoy := seo_today(c.company_id);
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 1 and 50 or pg_column_size(p) > 120000 then raise exception 'BAD_DATA'; end if;
  if exists (select 1 from jsonb_array_elements(p) x where coalesce(btrim(x ->> 'title'), '') = '' or coalesce(x ->> 'id', '') !~ '^[a-z0-9-]{3,60}$' or (x ->> 'due') is null or (x ->> 'due')::date not between hoy and hoy + 60) then raise exception 'BAD_DATA'; end if;
  insert into seo_tasks (company_id, client_id, title, kind, due, assignee, note, tr, sid)
    select c.company_id, c.id, left(btrim(x ->> 'title'), 160), x ->> 'kind', (x ->> 'due')::date,
      (select m.user_id from company_members m where m.company_id = c.company_id and m.user_id = c.owner_id and m.is_active), left(x ->> 'note', 2000), case when jsonb_typeof(x -> 'tr') = 'object' then x -> 'tr' end, 'audit|' || (x ->> 'id')
    from jsonb_array_elements(p) x
  on conflict (client_id, sid) where sid is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function public.seo_exam_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare e seo_exams;
begin
  select * into e from seo_exams where id = p_id;
  if e.id is null or not seo_can(e.company_id, '{owner,manager}') then raise exception 'NO_ACCESS'; end if;
  delete from seo_exams where id = e.id;
end $$;

-- ---------- El conector de Claude ----------
-- Todo lo que BrightPro ya sabe del cliente, la auditoría anterior y lo que se marcó como hecho
create or replace function public.seo_exam_begin(p_client uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); e seo_exams; o seo_exams; a seo_audits;
begin
  if not seo_exam_ai_ok(c.company_id) then raise exception 'AI_OFF'; end if;
  if c.status = 'ended' then raise exception 'NOT_ACTIVE'; end if;
  insert into seo_exams (company_id, client_id, by_user, by_name, seen_at) values (c.company_id, c.id, auth.uid(), job_actor_name(), now())
    on conflict (client_id) where status = 'open' do update set seen_at = now(), by_user = coalesce(seo_exams.by_user, excluded.by_user) returning * into e;
  select * into o from seo_exams where client_id = c.id and status = 'done' order by done_at desc limit 1;
  select * into a from seo_audits where client_id = c.id and status = 'done' order by started_at desc limit 1;
  return jsonb_build_object('id', e.id, 'areas', e.areas, 'lang', coalesce((select language from profiles where id = auth.uid()), 'es'),
    'nap', c.nap, 'categories', c.categories, 'category_changed_on', c.category_changed_on,
    'customer', (select jsonb_build_object('name', display_name, 'language', language) from customers where id = c.customer_id),
    'local', seo_strategy_get(p_client),
    'site', case when a.id is not null then jsonb_build_object('at', a.started_at, 'result', a.result) end,
    'speed', (select jsonb_build_object('at', s.at, 'url', s.url, 'm', s.m -> 'cats', 'd', s.d -> 'cats') from seo_speed s where s.client_id = c.id order by s.at desc limit 1),
    'prev', case when o.id is not null then jsonb_build_object('at', o.done_at, 'score', o.score, 'scores', (select jsonb_object_agg(k, v -> 's') from jsonb_each(o.data -> 'scores') x(k, v)),
      'finds', (select jsonb_agg(jsonb_build_object('id', f ->> 'id', 'title', f ->> 'title', 'where', f ->> 'where', 'now', f ->> 'now', 'put', f ->> 'put')) from jsonb_array_elements(o.data -> 'finds') f)) end,
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', split_part(t.sid, '|', 2), 'title', t.title, 'status', t.status, 'done_at', t.done_at)) from seo_tasks t where t.client_id = c.id and t.sid like 'audit|%'), '[]'::jsonb));
end $$;
create or replace function public.seo_exam_save(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare e seo_exams; c seo_clients; hoy date; s jsonb; g jsonb; v_back jsonb; v_href text; v_name text;
begin
  select * into e from seo_exams where id = p_id for update;
  if e.id is null then raise exception 'NO_ACCESS'; end if;
  c := seo_mine(e.client_id); hoy := seo_today(c.company_id);
  if not seo_exam_ai_ok(c.company_id) then raise exception 'AI_OFF'; end if;
  if e.status <> 'open' then raise exception 'ALREADY_SAVED'; end if;
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 400000 or coalesce(btrim(p ->> 'head'), '') = '' or jsonb_typeof(p -> 'scores') is distinct from 'object'
     or jsonb_typeof(p -> 'finds') is distinct from 'array' or jsonb_array_length(p -> 'finds') > 60 or jsonb_typeof(p -> 'checks') is distinct from 'array' or jsonb_array_length(p -> 'checks') > 200 then raise exception 'BAD_DATA'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'finds') f where coalesce(f ->> 'id', '') !~ '^[a-z0-9-]{3,60}$' or coalesce(btrim(f ->> 'title'), '') = '' or coalesce(f ->> 'area', '') not in ('map', 'gbp', 'reviews', 'activity', 'web', 'trust')
     or coalesce(f ->> 'sev', '') not in ('bad', 'warn') or coalesce(f ->> 'stage', '') not in ('3', '10', '15', '30') or coalesce((f ->> 'pts')::numeric, 0) not between 0 and 60)
     or (select count(distinct f ->> 'id') from jsonb_array_elements(p -> 'finds') f) <> jsonb_array_length(p -> 'finds') then raise exception 'BAD_FINDS'; end if;
  select jsonb_object_agg(k, case when (p -> 'scores' -> k ->> 's') is null then null else least(100, greatest(0, round((p -> 'scores' -> k ->> 's')::numeric))) end) into s from unnest(array['map', 'gbp', 'reviews', 'activity', 'web', 'trust']) k;
  if seo_exam_total(s) is null then raise exception 'NO_SCORES'; end if;
  select jsonb_object_agg(k, case when (s ->> k) is not null then least(100, (s ->> k)::numeric + coalesce((select sum((f ->> 'pts')::numeric) from jsonb_array_elements(p -> 'finds') f where f ->> 'area' = k), 0)) end) into g from jsonb_object_keys(s) k;
  -- Se marcó como hecho y Claude lo volvió a ver mal: regresa a la lista
  with u as (
    update seo_tasks t set status = 'todo', due = greatest(t.due, hoy + 1) where t.client_id = c.id and t.status = 'done' and t.done_at < e.started_at and t.sid like 'audit|%'
      and exists (select 1 from jsonb_array_elements(p -> 'finds') f where f ->> 'id' = split_part(t.sid, '|', 2)) returning t.title, split_part(t.sid, '|', 2) x
  ), l as (insert into seo_activity (company_id, client_id, what, detail, who) select c.company_id, c.id, 'scan_back', u.title, 'BrightPro' from u)
  select coalesce(jsonb_agg(u.x), '[]'::jsonb) into v_back from u;
  update seo_exams set status = 'done', data = p || jsonb_build_object('back', v_back), score = seo_exam_total(s), goal = seo_exam_total(g), seen_at = coalesce(seen_at, now()), done_at = now() where id = e.id returning * into e;
  delete from seo_exams where client_id = c.id and status = 'done' and id not in (select id from seo_exams where client_id = c.id and status = 'done' order by done_at desc limit 400);
  select coalesce(display_name, '') into v_name from customers where id = c.customer_id;
  v_href := '/dashboard/marketing/audits/' || e.id;
  insert into job_notices (company_id, user_id, kind, title, body, href)
    select c.company_id, m.user_id, 'seo_client', case when coalesce(pr.language, 'es') like 'en%' then 'Audit ready: ' else 'Auditoría lista: ' end || v_name, left(e.score || '/100 · ' || (p ->> 'head'), 200), v_href
    from company_members m left join profiles pr on pr.id = m.user_id where m.company_id = c.company_id and m.user_id in (e.by_user, auth.uid()) and m.is_active;
  return jsonb_build_object('id', e.id, 'score', e.score, 'goal', e.goal, 'back', v_back, 'href', v_href);
end $$;

-- ---------- Permisos ----------
do $$ declare f text; begin
  foreach f in array array['seo_exam_open(uuid, text[])', 'seo_exam_cancel(uuid)', 'seo_exam_home(uuid)', 'seo_exam_get(uuid)', 'seo_exam_ok(uuid, text, boolean)', 'seo_exam_plan(uuid, jsonb)', 'seo_exam_delete(uuid)', 'seo_exam_begin(uuid)', 'seo_exam_save(uuid, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['seo_exam_ai_ok(uuid)', 'seo_exam_total(jsonb)', 'seo_exam_tasks(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
-- La IA sigue siendo de solo lectura, menos lo de esta lista. Cada función revisa por su cuenta quién es y su compañía.
create or replace function public.bp_check_request() returns void language plpgsql stable set search_path = public, pg_temp as $$
declare v_client text; v_method text; v_path text;
begin
  begin
    v_client := nullif(current_setting('request.jwt.claims', true), '')::json->>'client_id';
  exception when others then v_client := null;
  end;
  if v_client is null then return; end if;
  v_method := coalesce(current_setting('request.method', true), '');
  if v_method in ('GET', 'HEAD', 'OPTIONS') then return; end if;
  v_path := coalesce(current_setting('request.path', true), '');
  if v_method = 'POST' and v_path ~ '/rpc/(team_members|ai_connector_on|mcp_create_draft|mcp_share_token|mcp_mark_sent|mcp_sends_last_hour|job_invoice_make|seo_connect_get|seo_file_save|seo_exam_begin|seo_exam_save)/?$' then return; end if;
  raise exception 'AI connector access is read-only' using errcode = '42501', hint = 'Use the BrightPro connector tools.';
end $$;
-- La nota de la última auditoría y lo que falta por arreglar, para la tarjeta de cada cliente en la mesa
do $$ declare v text := pg_get_functiondef('public.seo_client_rows(uuid, date)'::regprocedure); k text := $k$'no_category', coalesce(c.categories ->> 'main', '') = '',$k$; begin
  if position('seo_exams' in v) = 0 then
    if position(k in v) = 0 then raise exception 'seo_client_rows changed'; end if;
    execute replace(v, k, k || $n$
      'audit', (select jsonb_build_object('id', e.id, 'score', e.score, 'at', e.done_at, 'n', (select count(*) from jsonb_array_elements(e.data -> 'finds') f where not exists (select 1 from seo_tasks y where y.client_id = c.id and y.sid = 'audit|' || (f ->> 'id') and y.status = 'done'))) from seo_exams e where e.client_id = c.id and e.status = 'done' order by e.done_at desc limit 1),$n$);
  end if;
end $$;
-- Y en la ficha del cliente
do $$ declare v text := pg_get_functiondef('public.seo_client_get(uuid)'::regprocedure); w text; begin
  if position('seo_exams' in v) = 0 then
    w := replace(v, $a$'package', (select name from seo_packages where id = c.package_id),$a$, $a$'package', (select name from seo_packages where id = c.package_id),
    'audit', (select jsonb_build_object('id', e.id, 'score', e.score, 'goal', e.goal, 'at', e.done_at, 'head', e.data ->> 'head', 'n', (select count(*) from jsonb_array_elements(e.data -> 'finds') f where not exists (select 1 from seo_tasks y where y.client_id = c.id and y.sid = 'audit|' || (f ->> 'id') and y.status = 'done'))) from seo_exams e where e.client_id = c.id and e.status = 'done' order by e.done_at desc limit 1),$a$);
    if w = v then raise exception 'seo_client_get changed'; end if; execute w;
  end if;
end $$;
notify pgrst, 'reload schema';
