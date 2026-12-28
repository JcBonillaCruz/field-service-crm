-- =====================================================================
-- Paso M.5d · SEO local: todos los escaneos viejos de Local Falcon (con sus puntos y competidores), las palabras de Google por semana y la pestaña SEO local.
-- Se corre DESPUÉS de paso-m.5c-conexiones-datos.sql y ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
-- Cada escaneo que ya existe en Local Falcon. Los puntos y los competidores se leen del reporte ya hecho: no gastan créditos y no cambian.
create table if not exists public.seo_scans (
  client_id uuid not null references public.seo_clients(id) on delete cascade,
  key text not null check (char_length(key) between 6 and 40),
  company_id uuid not null references public.companies(id) on delete cascade,
  k text not null check (char_length(k) <= 200), d date not null,
  atrp numeric(4,1) not null, solv numeric(4,1), size int, radius numeric(6,2), unit text check (char_length(unit) <= 4), lat numeric(9,6), lng numeric(9,6), -- desde qué punto se hizo: solo se comparan los del mismo lugar
  points jsonb check (points is null or jsonb_typeof(points) = 'array' and pg_column_size(points) < 40000),   -- [[lat,lng,lugar]…] · 0 = no sale
  rivals jsonb check (rivals is null or jsonb_typeof(rivals) = 'array' and pg_column_size(rivals) < 8000),    -- [{id,n,r,s}…] los 10 mejores
  primary key (client_id, key)
);
create index if not exists seo_scans_day_idx on public.seo_scans (client_id, d desc);
create index if not exists seo_scans_company_idx on public.seo_scans (company_id);
alter table public.seo_scans enable row level security;
revoke all on public.seo_scans from public, anon, authenticated;
grant select, insert, update, delete on public.seo_scans to service_role;
-- Sus palabras en Google por semana (13 semanas): {from, to, w:[{k, c:[], i:[], p:[]}]}
alter table public.seo_sources add column if not exists words jsonb;
alter table public.seo_sources drop constraint if exists seo_sources_words_size;
alter table public.seo_sources add constraint seo_sources_words_size check (words is null or pg_column_size(words) < 120000);

-- Guarda escaneos: los datos se ponen al día y los puntos que ya estaban se quedan
create or replace function public.seo_scans_put(p_client uuid, p_company uuid, p jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into seo_scans (client_id, company_id, key, k, d, atrp, solv, size, radius, unit, lat, lng, points, rivals)
    select p_client, p_company, e ->> 'key', left(e ->> 'k', 200), (e ->> 'd')::date, (e ->> 'atrp')::numeric, (e ->> 'solv')::numeric, (e ->> 'size')::int, (e ->> 'radius')::numeric, left(e ->> 'unit', 4), (e ->> 'lat')::numeric, (e ->> 'lng')::numeric, nullif(e -> 'points', 'null'::jsonb), nullif(e -> 'rivals', 'null'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) e
  on conflict (client_id, key) do update set k = excluded.k, d = excluded.d, atrp = excluded.atrp, solv = excluded.solv, size = excluded.size, radius = excluded.radius, unit = excluded.unit, lat = excluded.lat, lng = excluded.lng,
    points = coalesce(excluded.points, seo_scans.points), rivals = coalesce(excluded.rivals, seo_scans.rivals);
$$;
-- Pestaña SEO local: palabras de Google, la lista de escaneos (sin los puntos) y sus páginas. Los nombres de los competidores van una sola vez.
create or replace function public.seo_local_get(p_client uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); s seo_sources; v_scans jsonb; v_names jsonb;
begin
  select * into s from seo_sources where client_id = c.id;
  with t as (select * from seo_scans where client_id = c.id order by d desc, key desc limit 600),
    r as (select t.key, t.d, x ->> 'id' id, x ->> 'n' n, x -> 'r' r from t, jsonb_array_elements(case when t.d >= seo_today(c.company_id) - 120 then t.rivals end) x)
  select (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', t.key, 'k', t.k, 'd', t.d, 'atrp', t.atrp, 'solv', t.solv, 'size', t.size, 'radius', t.radius, 'unit', t.unit, 'lat', t.lat, 'lng', t.lng,
      'o', (select jsonb_object_agg(r.id, r.r) from r where r.key = t.key and r.id is not null))) order by t.d, t.key) from t),
    (select jsonb_object_agg(q.id, q.n) from (select distinct on (r.id) r.id, r.n from r where r.id is not null order by r.id, r.d desc) q)
  into v_scans, v_names;
  return jsonb_build_object('today', seo_today(c.company_id), 'nap', jsonb_build_object('name', coalesce(nullif(c.nap ->> 'name', ''), (select display_name from customers where id = c.customer_id)), 'address', c.nap ->> 'address', 'areas', c.nap ->> 'areas'),
    'gsc', nullif(s.gsc, 'none'), 'lf', nullif(s.lf, 'none'), 'synced_at', s.synced_at, 'words', s.words, 'scans', coalesce(v_scans, '[]'::jsonb), 'names', coalesce(v_names, '{}'::jsonb),
    -- Las páginas suyas que Google ha mostrado, para no decir "crear" cuando ya existe
    'pages', coalesce((select jsonb_agg(q.u) from (select distinct split_part(split_part(e ->> 'u', '?', 1), '#', 1) u from seo_metrics m, jsonb_array_elements(coalesce(m.data -> 'pages', '[]'::jsonb)) e where m.client_id = c.id and m.src = 'gsc' and e ->> 'u' not like '%/wp-content/%' limit 300) q), '[]'::jsonb));
end $$;
-- Los puntos de unos escaneos, para pintar sus mapas
create or replace function public.seo_scan_points(p_client uuid, p_keys text[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client);
begin
  return coalesce((select jsonb_object_agg(key, points) from seo_scans where client_id = c.id and key = any (p_keys[1:30]) and points is not null), '{}'::jsonb);
end $$;

-- Las mismas funciones de la M.5c, con lo nuevo
create or replace function public.seo_source_save(p_client uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); s seo_sources; k text; v text;
begin
  if pg_column_size(p) > 8000 then raise exception 'BAD_DATA'; end if;
  insert into seo_sources (client_id, company_id) values (c.id, c.company_id) on conflict (client_id) do nothing;
  select * into s from seo_sources where client_id = c.id for update;
  foreach k in array array['gsc', 'ga4', 'lf'] loop
    if p ? k then
      v := nullif(p ->> k, '');
      -- Solo lo que de verdad aparece en la cuenta que conectó esta empresa
      if v is not null and v <> 'none' and not exists (select 1 from seo_connections x, jsonb_array_elements(coalesce(x.list -> k, '[]'::jsonb)) e where x.company_id = c.company_id and e ->> 'id' = v) then raise exception 'BAD_SOURCE'; end if;
      if v is distinct from (to_jsonb(s) ->> k) then
        -- Otra cuenta = otros datos: los de antes no se mezclan
        delete from seo_metrics where client_id = c.id and src = k;
        execute format('update public.seo_sources set %I = $1, recent = recent - %L, daily = daily - %L, errs = errs - %L, tried_at = null, synced_at = null where client_id = $2', k, k, k, k) using v, c.id;
        if k = 'gsc' then update seo_sources set words = null where client_id = c.id; end if;
        if k = 'lf' then delete from seo_scans where client_id = c.id; end if;
        if k = 'ga4' then update seo_sources set ga4_events = null where client_id = c.id; end if;
        update seo_links set rev = rev + 1 where client_id = c.id;
      end if;
    end if;
  end loop;
  if p ? 'ga4_events' then
    if jsonb_typeof(p -> 'ga4_events') = 'array' and (jsonb_array_length(p -> 'ga4_events') > 50 or exists (select 1 from jsonb_array_elements(p -> 'ga4_events') e where jsonb_typeof(e) <> 'string')) then raise exception 'BAD_DATA'; end if;
    update seo_sources set ga4_events = case when jsonb_typeof(p -> 'ga4_events') = 'array' then p -> 'ga4_events' end where client_id = c.id;
    update seo_links set rev = rev + 1 where client_id = c.id;
  end if;
  if p ? 'show_biz' then
    update seo_sources set show_biz = coalesce((p ->> 'show_biz')::boolean, true) where client_id = c.id;
    update seo_links set rev = rev + 1 where client_id = c.id;
  end if;
end $$;
create or replace function public.seo_sync_claim(p_company uuid default null, p_client uuid default null, p_force boolean default false, p_limit int default 6) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v jsonb;
begin
  with pick as (
    select s.client_id from seo_sources s join seo_clients c on c.id = s.client_id
    where (p_company is null or s.company_id = p_company) and (p_client is null or s.client_id = p_client) and c.status = 'active'
      and (nullif(s.gsc, 'none') is not null or nullif(s.ga4, 'none') is not null or nullif(s.lf, 'none') is not null)
      and exists (select 1 from seo_connections x where x.company_id = s.company_id and x.status = 'ok')
      and case when p_force then s.tried_at is null or s.tried_at < now() - interval '1 minute'
          else (s.synced_at is null or s.synced_at < now() - interval '20 hours') and (s.tried_at is null or s.tried_at < now() - interval '1 hour') end
    order by s.synced_at nulls first limit greatest(1, least(p_limit, 20)) for update of s skip locked
  ), u as (update seo_sources s set tried_at = now() from pick where s.client_id = pick.client_id returning s.*)
  select coalesce(jsonb_agg(jsonb_build_object('client_id', u.client_id, 'company_id', u.company_id, 'gsc', nullif(u.gsc, 'none'), 'ga4', nullif(u.ga4, 'none'), 'lf', nullif(u.lf, 'none'), 'today', seo_today(u.company_id), 'started', c.started_on,
      'have', coalesce((select jsonb_agg(m.month) from seo_metrics m where m.client_id = u.client_id and m.src = 'gsc'), '[]'::jsonb),
      'best', coalesce((select jsonb_object_agg(k.key, case when k.rivals -> 0 is not null then jsonb_build_object('n', k.rivals -> 0 ->> 'n', 'r', k.rivals -> 0 -> 'r') end) from seo_scans k where k.client_id = u.client_id and k.points is not null), '{}'::jsonb))), '[]'::jsonb)
    into v from u join seo_clients c on c.id = u.client_id;
  return v;
end $$;
create or replace function public.seo_sync_save(p_client uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s seo_sources; k text; v_recent jsonb; v_daily jsonb;
begin
  select * into s from seo_sources where client_id = p_client for update;
  if s.client_id is null then return; end if;
  v_recent := s.recent; v_daily := s.daily;
  foreach k in array array['gsc', 'ga4', 'lf'] loop
    if p -> 'src' ->> k is not null and p -> 'src' ->> k = to_jsonb(s) ->> k then
      insert into seo_metrics (client_id, company_id, month, src, data)
        select s.client_id, s.company_id, (e ->> 'month')::date, k, e -> 'data' from jsonb_array_elements(p -> 'metrics') e where e ->> 'src' = k
        on conflict (client_id, month, src) do update set data = excluded.data, updated_at = now();
      if p -> 'recent' ? k then v_recent := v_recent || jsonb_build_object(k, p -> 'recent' -> k); end if;
      if p -> 'daily' ? k then v_daily := v_daily || jsonb_build_object(k, p -> 'daily' -> k); end if;
    end if;
  end loop;
  if p -> 'src' ->> 'lf' is not null and p -> 'src' ->> 'lf' = s.lf then perform seo_scans_put(s.client_id, s.company_id, p -> 'scans'); end if;
  if p ? 'words' and p -> 'src' ->> 'gsc' = s.gsc then update seo_sources set words = p -> 'words' where client_id = s.client_id; end if;
  update seo_sources set recent = v_recent, daily = v_daily, errs = coalesce(p -> 'errs', '{}'::jsonb), synced_at = now() where client_id = s.client_id;
  if v_recent is distinct from s.recent and s.show_biz then update seo_links set rev = rev + 1 where client_id = s.client_id; end if;
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_local_get(uuid)', 'seo_scan_points(uuid, text[])'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke all on function public.seo_scans_put(uuid, uuid, jsonb) from public, anon, authenticated;
  grant execute on function public.seo_scans_put(uuid, uuid, jsonb) to service_role;
end $$;
notify pgrst, 'reload schema';
