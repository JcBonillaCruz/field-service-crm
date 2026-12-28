-- =====================================================================
-- Paso M.5d5 · PageSpeed en la ficha del cliente.
--  seo_speed: un renglón por análisis, con el celular (m) y la computadora (d). La foto de la página solo se guarda en el último de cada dirección.
--  Se corre DESPUÉS de paso-m.5d4-escanear-ahora.sql y ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
create table if not exists public.seo_speed (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  client_id uuid not null references public.seo_clients(id) on delete cascade,
  url text not null check (char_length(url) between 8 and 600),
  took jsonb not null default '{}'::jsonb,                                         -- qué aparato ya se mandó a medir: {m:true, d:true}
  m jsonb check (m is null or pg_column_size(m) < 300000), d jsonb check (d is null or pg_column_size(d) < 300000), -- resultado, o {err}
  by_user uuid references auth.users(id) on delete set null, by_name text,
  at timestamptz not null default now()
);
create index if not exists seo_speed_client_idx on public.seo_speed (client_id, at desc);
create index if not exists seo_speed_company_idx on public.seo_speed (company_id, at desc);
create index if not exists seo_speed_user_idx on public.seo_speed (by_user) where by_user is not null;
alter table public.seo_speed enable row level security;
revoke all on public.seo_speed from public, anon, authenticated;
grant select, insert, update, delete on public.seo_speed to service_role;

create or replace function public.seo_host(u text) returns text language sql immutable set search_path = public, pg_temp as
$$ select regexp_replace(lower(split_part(split_part(split_part(regexp_replace(btrim(coalesce(u, '')), '^https?://', '', 'i'), '/', 1), '?', 1), '#', 1)), '^www\.', '') $$;

-- Lo que ve la pantalla en una llamada: el análisis abierto (el pedido, o el último), los anteriores y las páginas del cliente
create or replace function public.seo_speed_get(p_client uuid, p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); s seo_speed;
begin
  select * into s from seo_speed where client_id = c.id and (p_id is null or id = p_id) order by at desc limit 1;
  return jsonb_build_object('web', c.nap ->> 'web', 'active', c.status = 'active',
    'one', case when s.id is not null then jsonb_build_object('id', s.id, 'url', s.url, 'at', s.at, 'by', s.by_name, 'm', s.m, 'd', s.d, 'age', extract(epoch from now() - s.at)::int) end,
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'url', q.url, 'at', q.at, 'm', (q.m ->> 's')::int, 'd', (q.d ->> 's')::int) order by q.at desc)
      from (select id, url, at, m, d from seo_speed where client_id = c.id and (m ? 's' or d ? 's') order by at desc limit 12) q), '[]'::jsonb),
    -- La última medida de cada dirección en el celular, hecha aquí o en «Escanear ahora»
    'own', coalesce((select jsonb_agg(jsonb_build_object('url', q.url, 'at', q.at, 's', (q.m ->> 's')::int, 'lcp', (q.m ->> 'lcp')::numeric)) from (select distinct on (url) url, at, m from seo_speed where client_id = c.id and m ? 's' order by url, at desc) q), '[]'::jsonb),
    'scan', (select jsonb_build_object('at', a.started_at, 'host', a.result ->> 'host', 'speed', a.result -> 'speed', 'pages', (select jsonb_object_agg(p ->> 'k', p ->> 'u') from jsonb_array_elements(coalesce(a.result -> 'pages', '[]'::jsonb)) p where exists (select 1 from jsonb_array_elements(coalesce(a.result -> 'speed', '[]'::jsonb)) v where v ->> 'k' = p ->> 'k')))
      from seo_audits a where a.client_id = c.id and a.status = 'done' order by a.started_at desc limit 1));
end $$;
-- Empieza un análisis de una página del cliente. Topes por empresa: 3 a la vez y 100 al día.
create or replace function public.seo_speed_start(p_client uuid, p_url text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); v uuid; u text := btrim(coalesce(p_url, ''));
begin
  if c.status <> 'active' then raise exception 'NOT_ACTIVE'; end if;
  if seo_host(c.nap ->> 'web') = '' then raise exception 'NO_WEB'; end if;
  if char_length(u) > 600 or u !~* '^https?://[a-z0-9.-]+\.[a-z]{2,}(:[0-9]+)?([/?#][^\s<>"]*)?$' then raise exception 'BAD_URL'; end if;
  if split_part(seo_host(u), ':', 1) <> split_part(seo_host(c.nap ->> 'web'), ':', 1) then raise exception 'OTHER_SITE'; end if;
  perform pg_advisory_xact_lock(hashtext('seo_speed' || c.company_id));
  -- El mismo análisis que ya está corriendo no se repite
  select id into v from seo_speed where client_id = c.id and url = u and at > now() - interval '70 seconds' and (m is null or d is null) order by at desc limit 1;
  if v is not null then return v; end if;
  if (select count(*) from seo_speed where company_id = c.company_id and at > now() - interval '70 seconds' and (m is null or d is null)) >= 3 then raise exception 'BUSY'; end if;
  if (select count(*) from seo_speed where company_id = c.company_id and at > now() - interval '24 hours') >= 100 then raise exception 'DAY_LIMIT'; end if;
  insert into seo_speed (company_id, client_id, url, by_user, by_name) values (c.company_id, c.id, u, auth.uid(), job_actor_name()) returning id into v;
  return v;
end $$;
-- Toma un aparato para medirlo, una sola vez. Nada = ya lo tomó otro o ya pasó su tiempo.
create or replace function public.seo_speed_take(p_id uuid, p_dev text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare s seo_speed;
begin
  if p_dev not in ('m', 'd') then raise exception 'BAD_DATA'; end if;
  select * into s from seo_speed where id = p_id;
  if s.id is null then raise exception 'NO_ACCESS'; end if;
  perform seo_mine(s.client_id);
  update seo_speed set took = took || jsonb_build_object(p_dev, true) where id = p_id and not took ? p_dev and at > now() - interval '70 seconds';
  if not found then return null; end if;
  return s.url;
end $$;
-- Solo el servidor: guarda el resultado de un aparato y limpia lo viejo (30 análisis por cliente, foto solo en el último de cada dirección)
create or replace function public.seo_speed_save(p_id uuid, p_dev text, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s seo_speed;
begin
  if p_dev = 'm' then update seo_speed set m = p where id = p_id returning * into s; else update seo_speed set d = p where id = p_id returning * into s; end if;
  if s.id is null or p ? 'err' then return; end if;
  if p_dev = 'm' then update seo_speed set m = m - 'shot' where client_id = s.client_id and url = s.url and id <> s.id and at < s.at and m ? 'shot';
  else update seo_speed set d = d - 'shot' where client_id = s.client_id and url = s.url and id <> s.id and at < s.at and d ? 'shot'; end if;
  delete from seo_speed where client_id = s.client_id and at < now() - interval '5 minutes' and (not (coalesce(m, '{}') ? 's' or coalesce(d, '{}') ? 's') or id not in (select id from seo_speed where client_id = s.client_id order by at desc limit 30));
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_speed_get(uuid, uuid)', 'seo_speed_start(uuid, text)', 'seo_speed_take(uuid, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.seo_speed_save(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.seo_speed_save(uuid, text, jsonb) to service_role;
revoke all on function public.seo_host(text) from public, anon;
grant execute on function public.seo_host(text) to authenticated, service_role;
notify pgrst, 'reload schema';
