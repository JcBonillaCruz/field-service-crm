-- =====================================================================
-- Paso M.5c · Conexiones (Google: Search Console y Analytics, Local Falcon, subir archivo), Datos del cliente y «Cómo va tu negocio».
--  1. seo_connections: la cuenta que conectó cada empresa. La clave viene YA CIFRADA desde el servidor y nadie la puede leer con su sesión.
--  2. seo_sources: qué página, propiedad y ubicación es de cada cliente, y cuándo se trajeron sus datos.
--  3. seo_metrics: los datos, un renglón por cliente, mes y herramienta (así la pantalla lee 3 o 4 renglones, no miles).
--  4. Escriben los datos SOLO el servidor (service_role) o las funciones de abajo.
-- Se corre DESPUÉS de paso-m.5b2-plan-en-vivo.sql y ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
create table if not exists public.seo_connections (
  company_id uuid not null references public.companies(id) on delete cascade,
  tool text not null check (tool in ('google', 'localfalcon')),
  account text check (char_length(account) <= 200),                 -- correo de Google con que se conectó
  secret text not null check (char_length(secret) <= 4000),         -- cifrado en el servidor (AES-256-GCM)
  parts jsonb not null default '{}'::jsonb,                          -- {gsc:true, ga4:true}: qué permisos dio
  list jsonb not null default '{}'::jsonb check (pg_column_size(list) < 900000), -- {gsc:[{id,name}], ga4:[…], lf:[…]}: de dónde se escoge
  status text not null default 'ok' check (status in ('ok', 'error')),
  connected_by_name text, created_at timestamptz not null default now(), checked_at timestamptz not null default now(),
  primary key (company_id, tool)
);
create table if not exists public.seo_sources (
  client_id uuid primary key references public.seo_clients(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  gsc text, ga4 text, lf text,                                       -- vacío = falta escoger · 'none' = no la usa
  ga4_events jsonb check (ga4_events is null or jsonb_typeof(ga4_events) = 'array'), -- qué eventos cuentan como contacto (vacío = todos los eventos clave)
  show_biz boolean not null default true,                            -- el cliente ve «Cómo va tu negocio»
  recent jsonb not null default '{}'::jsonb check (pg_column_size(recent) < 20000), -- últimos 28 días contra los 28 de antes, y el mapa: cómo empezó y cómo va
  errs jsonb not null default '{}'::jsonb,                           -- {gsc:'NO_ACCESS'}…
  tried_at timestamptz, synced_at timestamptz
);
-- Día por día, para las gráficas de línea: {gsc:{from,to,c:[],i:[],p:[]}, ga4:{from,to,s:[],u:[],n:[],e:[],tot:{…}}} (hasta 6 meses)
alter table public.seo_sources add column if not exists daily jsonb not null default '{}'::jsonb;
alter table public.seo_sources drop constraint if exists seo_sources_daily_size;
alter table public.seo_sources add constraint seo_sources_daily_size check (pg_column_size(daily) < 60000);
create index if not exists seo_sources_company_idx on public.seo_sources (company_id);
create table if not exists public.seo_metrics (
  client_id uuid not null references public.seo_clients(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  src text not null check (src in ('gsc', 'ga4', 'lf', 'file')),
  company_id uuid not null references public.companies(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 400000),
  updated_at timestamptz not null default now(),
  primary key (client_id, month, src)
);
create index if not exists seo_metrics_company_idx on public.seo_metrics (company_id);
-- Nadie las lee ni las escribe directo: solo por las funciones de abajo
do $$ declare t text; begin
  foreach t in array array['seo_connections', 'seo_sources', 'seo_metrics'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
drop trigger if exists bp_live on public.seo_sources;
create trigger bp_live after insert or delete or update of synced_at, gsc, ga4, lf, ga4_events, show_biz on public.seo_sources for each row execute function public.bp_live();

-- ---------- Lado de la agencia ----------
-- Pantalla Conexiones: nunca sale la clave
create or replace function public.seo_connect_get(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not seo_can(p_company) then raise exception 'NO_ACCESS'; end if;
  return jsonb_build_object('today', seo_today(p_company), 'boss', seo_can(p_company, '{owner,manager}'),
    'tools', coalesce((select jsonb_object_agg(tool, jsonb_build_object('account', account, 'parts', parts, 'status', status, 'by', connected_by_name, 'at', created_at)) from seo_connections where company_id = p_company), '{}'::jsonb),
    'list', coalesce((select jsonb_object_agg(k.key, k.value) from seo_connections c, jsonb_each(c.list) k where c.company_id = p_company), '{}'::jsonb),
    'clients', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', coalesce(cu.display_name, ''), 'web', c.nap ->> 'web', 'gsc', s.gsc, 'ga4', s.ga4, 'lf', s.lf, 'errs', coalesce(s.errs, '{}'::jsonb), 'synced_at', s.synced_at) order by cu.display_name)
      from seo_clients c join customers cu on cu.id = c.customer_id left join seo_sources s on s.client_id = c.id where c.company_id = p_company and c.status <> 'ended'), '[]'::jsonb));
end $$;

-- p (solo lo que cambia): {gsc, ga4, lf (id de la lista, 'none' o null), ga4_events:[…]|null, show_biz}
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

-- Datos de un cliente en un mes. Del mapa y del archivo sale lo último que hubo hasta ese mes.
create or replace function public.seo_data_get(p_client uuid, p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); hoy date := seo_today(c.company_id); m date; s seo_sources;
begin
  select * into s from seo_sources where client_id = c.id;
  m := coalesce(date_trunc('month', p_month)::date, (select max(month) from seo_metrics where client_id = c.id and month <= hoy), date_trunc('month', hoy)::date);
  return jsonb_build_object('today', hoy, 'month', m,
    'months', coalesce((select jsonb_agg(q.month order by q.month desc) from (select distinct month from seo_metrics where client_id = c.id and month <= hoy order by month desc limit 24) q), '[]'::jsonb),
    'series', coalesce((select jsonb_agg(jsonb_build_object('m', q.month, 'n', (q.data ->> 'clicks')::int) order by q.month) from (select month, data from seo_metrics where client_id = c.id and src = 'gsc' and month <= m order by month desc limit 6) q), '[]'::jsonb),
    'data', coalesce((select jsonb_object_agg(q.src, q.data || jsonb_build_object('month', q.month)) from (
      select distinct on (src) src, month, data from seo_metrics where client_id = c.id and (month = m or (src in ('lf', 'file') and month < m)) order by src, month desc) q), '{}'::jsonb),
    'src', jsonb_build_object('gsc', s.gsc, 'ga4', s.ga4, 'lf', s.lf, 'ga4_events', s.ga4_events, 'show_biz', coalesce(s.show_biz, true), 'recent', coalesce(s.recent, '{}'::jsonb), 'errs', coalesce(s.errs, '{}'::jsonb), 'synced_at', s.synced_at),
    'daily', coalesce(s.daily, '{}'::jsonb),
    'tools', coalesce((select jsonb_object_agg(tool, jsonb_build_object('status', status, 'parts', parts)) from seo_connections where company_id = c.company_id), '{}'::jsonb));
end $$;

-- Archivo de otra herramienta: [{k:"palabra", vol, pos, d:"2026-12-05"}]. Lo que ya estaba con la misma palabra y mes se cambia por lo nuevo. {clear:true} = quitar lo subido.
create or replace function public.seo_file_save(p_client uuid, p jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); hoy date := seo_today(c.company_id); v_n int;
begin
  if coalesce((p ->> 'clear')::boolean, false) then delete from seo_metrics where client_id = c.id and src = 'file'; return 0; end if;
  if jsonb_typeof(p -> 'rows') is distinct from 'array' or jsonb_array_length(p -> 'rows') not between 1 and 2000 or octet_length(p::text) > 600000 then raise exception 'BAD_DATA'; end if;
  with r as (
    select distinct on (1, 2) date_trunc('month', coalesce((e.v ->> 'd')::date, hoy))::date mes, lower(btrim(regexp_replace(e.v ->> 'k', '\s+', ' ', 'g'))) k, (e.v ->> 'vol')::numeric vol, (e.v ->> 'pos')::numeric pos, coalesce((e.v ->> 'd')::date, hoy) d
    from jsonb_array_elements(p -> 'rows') with ordinality e(v, i)
    where char_length(btrim(coalesce(e.v ->> 'k', ''))) between 1 and 200 and coalesce((e.v ->> 'd')::date, hoy) between hoy - 1100 and hoy
    order by 1, 2, coalesce((e.v ->> 'd')::date, hoy) desc, e.i
  ), g as (
    select mes, jsonb_agg(jsonb_strip_nulls(jsonb_build_object('k', k, 'vol', case when vol between 0 and 100000000 then round(vol) end, 'pos', case when pos > 0 and pos <= 1000 then round(pos, 1) end, 'd', d))) words from r group by mes
  )
  insert into seo_metrics (client_id, company_id, month, src, data)
    select c.id, c.company_id, g.mes, 'file', jsonb_build_object('name', left(coalesce(p ->> 'name', ''), 120), 'words', g.words) from g
    on conflict (client_id, month, src) do update set updated_at = now(), data = jsonb_build_object('name', excluded.data ->> 'name', 'words',
      excluded.data -> 'words' || coalesce((select jsonb_agg(o) from (select o from jsonb_array_elements(seo_metrics.data -> 'words') o where not exists (select 1 from jsonb_array_elements(excluded.data -> 'words') n where n ->> 'k' = o ->> 'k') limit 2000) x), '[]'::jsonb));
  select count(*) into v_n from jsonb_array_elements(p -> 'rows') e where char_length(btrim(coalesce(e ->> 'k', ''))) between 1 and 200 and coalesce((e ->> 'd')::date, hoy) between hoy - 1100 and hoy;
  return v_n;
end $$;

-- ¿Hay clientes con datos de más de 20 horas? (se pregunta directo a la base: no despierta a Vercel)
create or replace function public.seo_stale(p_company uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select seo_can(p_company) and exists (select 1 from seo_sources s join seo_clients c on c.id = s.client_id where s.company_id = p_company and c.status = 'active' and (nullif(s.gsc, 'none') is not null or nullif(s.ga4, 'none') is not null or nullif(s.lf, 'none') is not null)
    and (s.synced_at is null or s.synced_at < now() - interval '20 hours') and (s.tried_at is null or s.tried_at < now() - interval '1 hour')
    and exists (select 1 from seo_connections x where x.company_id = p_company and x.status = 'ok'));
$$;
do $$ declare f text; begin
  foreach f in array array['seo_connect_get(uuid)', 'seo_source_save(uuid, jsonb)', 'seo_data_get(uuid, date)', 'seo_file_save(uuid, jsonb)', 'seo_stale(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- Todas las empresas que ya tiene en Local Falcon, de una vez ----------
-- p: {ids:[place_id…], package_id|null}. Si ya está en Clientes (mismo teléfono o nombre, sin duda) se usa ese; si no, se crea. No crea mensualidad, no cobra ni manda nada.
create or replace function public.seo_import(p_company uuid, p jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare l record; cu uuid; v_id uuid; v_n int := 0; hoy date; pk uuid; tel text; nom text; found_ids uuid[]; v_dup boolean;
begin
  if not seo_can(p_company) then raise exception 'NO_ACCESS'; end if;
  if jsonb_typeof(p -> 'ids') is distinct from 'array' or jsonb_array_length(p -> 'ids') not between 1 and 200 then raise exception 'BAD_DATA'; end if;
  hoy := seo_today(p_company);
  if nullif(p ->> 'package_id', '') is not null then
    select id into pk from seo_packages where id = (p ->> 'package_id')::uuid and company_id = p_company;
    if pk is null then raise exception 'BAD_PACKAGE'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('seo_import' || p_company)); -- dos clics no crean dos clientes
  for l in select distinct on (e ->> 'id') e ->> 'id' id, left(btrim(e ->> 'name'), 160) name, nullif(btrim(e ->> 'sub'), '') address, nullif(btrim(e ->> 'url'), '') url, nullif(btrim(e ->> 'phone'), '') phone
      from seo_connections x, jsonb_array_elements(coalesce(x.list -> 'lf', '[]'::jsonb)) e where x.company_id = p_company and x.tool = 'localfalcon' and p -> 'ids' ? (e ->> 'id') and coalesce(btrim(e ->> 'name'), '') <> '' loop
    continue when exists (select 1 from seo_sources where company_id = p_company and lf = l.id);
    tel := right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 10); nom := regexp_replace(lower(l.name), '[^[:alnum:]]', '', 'g');
    -- Dos ubicaciones de la misma empresa = dos clientes: la segunda lleva su dirección en el nombre
    select array_agg(c.id) filter (where not u.lf), coalesce(bool_or(u.lf), false) into found_ids, v_dup from customers c
      cross join lateral (select exists (select 1 from seo_clients a join seo_sources b on b.client_id = a.id where a.customer_id = c.id and nullif(b.lf, 'none') is not null) lf) u where c.company_id = p_company and not c.is_archived
      and (regexp_replace(lower(coalesce(nullif(c.company_name, ''), c.display_name)), '[^[:alnum:]]', '', 'g') = nom or length(tel) = 10 and right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 10) = tel);
    cu := case when array_length(found_ids, 1) = 1 then found_ids[1] end;
    if cu is null then
      cu := save_customer(p_company, null, jsonb_build_object('customer_type', 'commercial', 'company_name', case when v_dup then left(l.name || coalesce(' · ' || l.address, ''), 160) else l.name end), case when length(tel) = 10 then jsonb_build_array(jsonb_build_object('number', '(' || left(tel, 3) || ') ' || substr(tel, 4, 3) || '-' || right(tel, 4), 'is_primary', true)) else '[]'::jsonb end, '[]'::jsonb, null);
    end if;
    select id into v_id from seo_clients where company_id = p_company and customer_id = cu;
    if v_id is null then
      insert into seo_clients (company_id, customer_id, package_id, owner_id, started_on, plan_from, nap, created_by_name)
        values (p_company, cu, pk, auth.uid(), hoy, hoy, jsonb_strip_nulls(jsonb_build_object('name', l.name, 'address', left(l.address, 300), 'phone', left(l.phone, 60), 'web', left(l.url, 300))), job_actor_name()) returning id into v_id;
      insert into seo_activity (company_id, client_id, what, detail, who) values (p_company, v_id, 'added', 'Local Falcon', job_actor_name());
    end if;
    insert into seo_sources (client_id, company_id, lf) values (v_id, p_company, l.id)
      on conflict (client_id) do update set lf = excluded.lf, tried_at = null, synced_at = null where nullif(seo_sources.lf, 'none') is null;
    if found then v_n := v_n + 1; end if;
  end loop;
  perform seo_ensure_month(p_company);
  return v_n;
end $$;
revoke all on function public.seo_import(uuid, jsonb) from public, anon;
grant execute on function public.seo_import(uuid, jsonb) to authenticated;

-- ---------- Solo el servidor ----------
-- Aparta los clientes que toca poner al día (así dos personas no los traen a la vez). p_force = "Traer datos ahora", como mucho una vez por minuto.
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
      'best', coalesce((select jsonb_object_agg(w ->> 'key', w -> 'best') from seo_metrics m, jsonb_array_elements(m.data -> 'words') w where m.client_id = u.client_id and m.src = 'lf' and w ? 'best' and w ? 'key'), '{}'::jsonb))), '[]'::jsonb)
    into v from u join seo_clients c on c.id = u.client_id;
  return v;
end $$;
-- p: {src:{gsc,ga4,lf} con las que se pidieron, metrics:[{month,src,data}], recent:{…}, errs:{…}}. Si alguien cambió la cuenta mientras se traían, esos datos se tiran.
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
  update seo_sources set recent = v_recent, daily = v_daily, errs = coalesce(p -> 'errs', '{}'::jsonb), synced_at = now() where client_id = s.client_id;
  if v_recent is distinct from s.recent and s.show_biz then update seo_links set rev = rev + 1 where client_id = s.client_id; end if;
end $$;
-- «Cómo va tu negocio» en el enlace del cliente: los números sin arreglar; el servidor los prepara antes de mandarlos
create or replace function public.seo_portal_biz(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_by_token(p_token);
begin
  if c.id is null or c.status <> 'active' then return null; end if;
  return (select jsonb_build_object('recent', s.recent, 'events', s.ga4_events) from seo_sources s where s.client_id = c.id and s.show_biz);
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_sync_claim(uuid, uuid, boolean, int)', 'seo_sync_save(uuid, jsonb)', 'seo_portal_biz(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
