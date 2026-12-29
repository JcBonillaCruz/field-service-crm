-- =====================================================================
-- Paso M.5d4 · Reporte SEO en vivo con «Escanear ahora».
--  1. seo_audits: un renglón por escaneo. Mientras corre guarda por dónde va; al terminar, solo el resultado. Se quedan los últimos 12 de cada cliente.
--  2. seo_audit_pages: lo que se leyó de cada página, solo mientras corre el escaneo. Al terminar se borra.
--  3. El escaneo lo hace el servidor (service_role) en partes de menos de un minuto; la pantalla solo lee.
-- Se corre DESPUÉS de paso-m.5d2-estrategia.sql y ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
create table if not exists public.seo_audits (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  client_id uuid not null references public.seo_clients(id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'done', 'stopped', 'error')),
  step jsonb not null default '{}'::jsonb check (pg_column_size(step) < 4000),       -- lo que ve la pantalla: {data, web:{n,of,now}, speed:{n,of}, end}
  state jsonb not null default '{}'::jsonb check (pg_column_size(state) < 400000),   -- lo que necesita el servidor para seguir donde se quedó
  result jsonb check (result is null or pg_column_size(result) < 400000),
  err text check (char_length(err) <= 40),
  runs int not null default 0,                                                       -- cuántas partes lleva
  lease timestamptz,                                                                 -- alguien lo está trabajando hasta esta hora
  beat timestamptz not null default now(),
  by_user uuid references auth.users(id) on delete set null, by_name text,
  started_at timestamptz not null default now(), ended_at timestamptz
);
create unique index if not exists seo_audits_one_idx on public.seo_audits (client_id) where status = 'running'; -- uno a la vez por cliente
create index if not exists seo_audits_client_idx on public.seo_audits (client_id, started_at desc);
create index if not exists seo_audits_company_idx on public.seo_audits (company_id, started_at desc);
create index if not exists seo_audits_user_idx on public.seo_audits (by_user) where by_user is not null;
create table if not exists public.seo_audit_pages (
  audit_id uuid not null references public.seo_audits(id) on delete cascade,
  k text not null check (char_length(k) between 1 and 600),
  data jsonb not null check (pg_column_size(data) < 60000),
  primary key (audit_id, k)
);
do $$ declare t text; begin
  foreach t in array array['seo_audits', 'seo_audit_pages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
drop trigger if exists bp_live on public.seo_audits;
create trigger bp_live after insert or delete or update of step, status on public.seo_audits for each row execute function public.bp_live();

-- ---------- Lado de la agencia ----------
-- Los clientes activos para el selector, y cuál se escaneó al último
create or replace function public.seo_report_clients(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not seo_can(p_company) then raise exception 'NO_ACCESS'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', coalesce(cu.display_name, ''), 'last', (select max(a.started_at) from seo_audits a where a.client_id = c.id and a.status in ('done', 'running'))) order by cu.display_name)
    from seo_clients c join customers cu on cu.id = c.customer_id where c.company_id = p_company and c.status = 'active'), '[]'::jsonb);
end $$;
-- Todo el reporte en una llamada: lo de Estrategia (palabras, páginas, visitas) más el último escaneo
create or replace function public.seo_report_get(p_client uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); s seo_sources; a seo_audits; r seo_audits; b seo_audits; hoy date := seo_today(c.company_id);
begin
  select * into s from seo_sources where client_id = c.id;
  select * into a from seo_audits where client_id = c.id and status = 'done' order by started_at desc limit 1;
  select * into r from seo_audits where client_id = c.id and status = 'running';
  select * into b from seo_audits where client_id = c.id and status = 'error' and (a.id is null or started_at > a.started_at) order by started_at desc limit 1;
  return seo_strategy_get(p_client) || jsonb_build_object('rep', jsonb_build_object('client', c.id, 'web', c.nap ->> 'web', 'ga4', nullif(s.ga4, 'none'),
    'errs', coalesce(s.errs, '{}'::jsonb), 'daily', jsonb_build_object('gsc', s.daily -> 'gsc', 'ga4', jsonb_build_object('to', s.daily -> 'ga4' -> 'to', 'tot', s.daily -> 'ga4' -> 'tot')),
    'tools', coalesce((select jsonb_object_agg(tool, jsonb_build_object('status', status, 'parts', parts)) from seo_connections where company_id = c.company_id and tool = 'google'), '{}'::jsonb),
    'gscm', coalesce((select jsonb_agg(jsonb_build_object('m', q.month, 'to', q.data ->> 'to', 'queries', q.data -> 'queries') order by q.month desc) from (select month, data from seo_metrics where client_id = c.id and src = 'gsc' and month <= hoy order by month desc limit 3) q), '[]'::jsonb),
    'ga4m', coalesce((select jsonb_agg(jsonb_build_object('m', q.month, 'to', q.data ->> 'to', 'ch', q.data -> 'ch') order by q.month desc) from (select month, data from seo_metrics where client_id = c.id and src = 'ga4' and month <= hoy order by month desc limit 2) q), '[]'::jsonb),
    'audit', case when a.id is not null then jsonb_build_object('id', a.id, 'at', a.started_at, 'by', a.by_name, 'result', a.result) end,
    'run', case when r.id is not null then jsonb_build_object('id', r.id, 'at', r.started_at, 'step', r.step, 'quiet', extract(epoch from now() - r.beat)::int) end,
    'bad', case when b.id is not null then jsonb_build_object('err', b.err, 'at', b.started_at) end,
    -- Tareas que salieron de este reporte o de la estrategia: la última de cada una
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'sid', q.x, 'status', q.status, 'due', q.due)) from (select distinct on (split_part(t.sid, '|', 2)) t.id, split_part(t.sid, '|', 2) x, t.status, t.due from seo_tasks t where t.client_id = c.id and t.sid is not null order by split_part(t.sid, '|', 2), (t.status <> 'done') desc, t.created_at desc) q), '[]'::jsonb)));
end $$;
-- Lo que se repite cada segundo o dos mientras corre: solo por dónde va
create or replace function public.seo_audit_look(p_client uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client);
begin
  return (select jsonb_build_object('id', id, 'at', started_at, 'step', step, 'quiet', extract(epoch from now() - beat)::int) from seo_audits where client_id = c.id and status = 'running');
end $$;
-- Empieza un escaneo. Si ya hay uno corriendo devuelve ese. Topes: 2 minutos entre uno y otro, 3 a la vez y 60 al día por empresa.
create or replace function public.seo_audit_start(p_client uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); v uuid;
begin
  if c.status <> 'active' then raise exception 'NOT_ACTIVE'; end if;
  if nullif(btrim(c.nap ->> 'web'), '') is null then raise exception 'NO_WEB'; end if;
  perform pg_advisory_xact_lock(hashtext('seo_audit' || c.company_id));
  select id into v from seo_audits where client_id = c.id and status = 'running';
  if v is not null then return v; end if;
  if exists (select 1 from seo_audits where client_id = c.id and status = 'done' and started_at > now() - interval '2 minutes') then raise exception 'TOO_SOON'; end if;
  if (select count(*) from seo_audits where company_id = c.company_id and status = 'running' and beat > now() - interval '5 minutes') >= 3 then raise exception 'BUSY'; end if;
  if (select count(*) from seo_audits where company_id = c.company_id and started_at > now() - interval '24 hours') >= 60 then raise exception 'DAY_LIMIT'; end if;
  insert into seo_audits (company_id, client_id, by_user, by_name) values (c.company_id, c.id, auth.uid(), job_actor_name()) returning id into v;
  return v;
end $$;
create or replace function public.seo_audit_stop(p_client uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client);
begin
  delete from seo_audit_pages p using seo_audits a where p.audit_id = a.id and a.client_id = c.id and a.status = 'running';
  update seo_audits set status = 'stopped', ended_at = now(), state = '{}'::jsonb, lease = null where client_id = c.id and status = 'running';
end $$;
-- Pasa fallas al plan de trabajo: [{id, title, kind, due, tr, note}]. La que ya está pendiente no se repite; la que estaba hecha vuelve a quedar pendiente. Devuelve cuántas.
create or replace function public.seo_report_apply(p_client uuid, p jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); hoy date := seo_today(c.company_id); n int;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 1 and 40 or pg_column_size(p) > 80000 then raise exception 'BAD_DATA'; end if;
  if exists (select 1 from jsonb_array_elements(p) e where coalesce(btrim(e ->> 'title'), '') = '' or coalesce(e ->> 'id', '') !~ '^[^|]{1,240}$' or (e ->> 'due') is null or (e ->> 'due')::date not between hoy and hoy + 120) then raise exception 'BAD_DATA'; end if;
  perform 1 from seo_clients where id = c.id for update; -- dos toques seguidos no crean dos
  insert into seo_tasks as t (company_id, client_id, title, kind, due, note, tr, sid)
    select distinct on (e ->> 'id') c.company_id, c.id, left(btrim(e ->> 'title'), 160), e ->> 'kind', (e ->> 'due')::date, left(e ->> 'note', 2000), case when jsonb_typeof(e -> 'tr') = 'object' then e -> 'tr' end, 'scan|' || (e ->> 'id')
    from jsonb_array_elements(p) e
    where not exists (select 1 from seo_tasks x where x.client_id = c.id and x.sid is not null and x.status <> 'done' and split_part(x.sid, '|', 2) = e ->> 'id')
  on conflict (client_id, sid) where sid is not null do update set status = 'todo', due = excluded.due, title = excluded.title, note = excluded.note, tr = excluded.tr where t.status = 'done';
  get diagnostics n = row_count;
  return n;
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_report_clients(uuid)', 'seo_report_get(uuid)', 'seo_audit_look(uuid)', 'seo_audit_start(uuid)', 'seo_audit_stop(uuid)', 'seo_report_apply(uuid, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- Solo el servidor ----------
-- Toma el escaneo para trabajarlo 65 segundos. Nada = ya lo tiene otro, ya terminó o lo detuvieron.
create or replace function public.seo_audit_claim(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a seo_audits;
begin
  update seo_audits set lease = now() + interval '65 seconds', beat = now(), runs = runs + 1 where id = p_id and status = 'running' and (lease is null or lease < now()) returning * into a;
  if a.id is null then return null; end if;
  return (select jsonb_build_object('id', a.id, 'client', a.client_id, 'company', a.company_id, 'runs', a.runs, 'step', a.step, 'state', a.state, 'nap', c.nap || jsonb_build_object('name', coalesce(nullif(c.nap ->> 'name', ''), (select display_name from customers where id = c.customer_id))), 'today', seo_today(a.company_id), 'started', a.started_at,
      'read', coalesce((select jsonb_agg(p.k) from seo_audit_pages p where p.audit_id = a.id), '[]'::jsonb),
      -- Las páginas suyas que Google mostró, sin lo que va después de "?"
      'seen', coalesce((select jsonb_agg(jsonb_build_object('u', q.u, 'i', q.i) order by q.i desc) from (select split_part(split_part(e ->> 'u', '?', 1), '#', 1) u, sum((e ->> 'i')::numeric) i from seo_metrics m, jsonb_array_elements(coalesce(m.data -> 'pages', '[]'::jsonb)) e
        where m.client_id = a.client_id and m.src = 'gsc' and m.month >= seo_today(a.company_id) - 100 and e ->> 'u' not like '%/wp-content/%' group by 1 order by 2 desc limit 120) q), '[]'::jsonb))
    from seo_clients c where c.id = a.client_id);
end $$;
-- Guarda un avance: {step:{…}, state:{…}, pages:[{k, data}], free:true}. Falso = ya no sigas (lo detuvieron).
create or replace function public.seo_audit_step(p_id uuid, p jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update seo_audits set step = step || coalesce(p -> 'step', '{}'::jsonb), state = state || coalesce(p -> 'state', '{}'::jsonb), beat = now(), lease = case when (p ->> 'free')::boolean then null else lease end where id = p_id and status = 'running';
  if not found then return false; end if;
  insert into seo_audit_pages (audit_id, k, data) select p_id, e ->> 'k', e -> 'data' from jsonb_array_elements(case when jsonb_typeof(p -> 'pages') = 'array' then p -> 'pages' else '[]'::jsonb end) e
    on conflict (audit_id, k) do update set data = excluded.data;
  return true;
end $$;
-- Termina: {result, same:[id de falla que sigue igual…], err, es, en, body_es, body_en}. Las tareas marcadas como hechas que siguen igual regresan al plan; se avisa en la campana a quien lo pidió.
create or replace function public.seo_audit_end(p_id uuid, p jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare a seo_audits; hoy date; v_back jsonb := '[]'::jsonb; v_href text;
begin
  select * into a from seo_audits where id = p_id and status = 'running' for update;
  if a.id is null then return false; end if;
  hoy := seo_today(a.company_id);
  if p ->> 'err' is null then
    with u as (
      update seo_tasks t set status = 'todo', due = greatest(t.due, hoy + 1) where t.client_id = a.client_id and t.status = 'done' and t.done_at < a.started_at and t.sid like 'scan|%' and p -> 'same' ? split_part(t.sid, '|', 2) returning t.title, split_part(t.sid, '|', 2) x
    ), l as (insert into seo_activity (company_id, client_id, what, detail, who) select a.company_id, a.client_id, 'scan_back', u.title, 'BrightPro' from u)
    select coalesce(jsonb_agg(u.x), '[]'::jsonb) into v_back from u;
  end if;
  update seo_audits set status = case when p ->> 'err' is null then 'done' else 'error' end, err = p ->> 'err', result = case when p ->> 'err' is null then (p -> 'result') || jsonb_build_object('back', v_back) end,
    state = '{}'::jsonb, lease = null, beat = now(), ended_at = now() where id = a.id;
  delete from seo_audit_pages where audit_id = a.id;
  delete from seo_audits x where x.client_id = a.client_id and x.id <> a.id and (x.status in ('stopped', 'error') and x.started_at < now() - interval '2 days'
    or x.status = 'done' and x.id not in (select id from seo_audits where client_id = a.client_id and status = 'done' order by started_at desc limit 12));
  v_href := '/dashboard/marketing/reports?client=' || a.client_id;
  delete from job_notices where company_id = a.company_id and kind = 'seo_client' and href = v_href and read_at is null;
  insert into job_notices (company_id, user_id, kind, title, body, href)
    select a.company_id, m.user_id, 'seo_client', case when coalesce(pr.language, 'es') like 'en%' then p ->> 'en' else p ->> 'es' end, case when coalesce(pr.language, 'es') like 'en%' then p ->> 'body_en' else p ->> 'body_es' end, v_href
    from company_members m left join profiles pr on pr.id = m.user_id where m.company_id = a.company_id and m.user_id = a.by_user and m.is_active and p ->> 'es' is not null;
  return true;
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_audit_claim(uuid)', 'seo_audit_step(uuid, jsonb)', 'seo_audit_end(uuid, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
