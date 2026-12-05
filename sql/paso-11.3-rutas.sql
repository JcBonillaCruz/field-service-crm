-- =====================================================================
-- Paso 11.3 · Rutas optimizadas (todos los módulos)
--  · member_route_points: de dónde sale y a dónde regresa cada colaborador (casa, taller u otra dirección).
--  · job_settings.route_shop_*: la dirección del taller / oficina de la compañía (una sola vez).
--  · job_routes: la última ruta aplicada por persona y día (orden, millas, minutos de manejo y la línea del mapa).
--  · job_notices: nuevo aviso "route" (tu ruta cambió).
-- =====================================================================

alter table public.job_settings
  add column if not exists route_shop_address text,
  add column if not exists route_shop_lat double precision,
  add column if not exists route_shop_lng double precision;

create table if not exists public.member_route_points (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null,
  start_kind text not null default 'shop' check (start_kind in ('home', 'shop', 'other', 'first_job')),
  start_address text,
  start_lat double precision,
  start_lng double precision,
  end_kind text not null default 'same' check (end_kind in ('same', 'home', 'shop', 'other', 'last_job')),
  end_address text,
  end_lat double precision,
  end_lng double precision,
  home_address text,
  home_lat double precision,
  home_lng double precision,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (company_id, user_id)
);
alter table public.member_route_points enable row level security;
drop policy if exists route_points_select on public.member_route_points;
create policy route_points_select on public.member_route_points for select
  using (public.job_can_manage(company_id) or (user_id = auth.uid() and public.is_company_member(company_id)));

create table if not exists public.job_routes (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null,
  day date not null,
  visit_ids uuid[] not null default '{}',
  miles numeric(8,1) not null default 0,
  drive_min integer not null default 0,
  miles_before numeric(8,1),
  drive_min_before integer,
  geometry jsonb,
  start_point jsonb,
  end_point jsonb,
  engine text not null default 'basic' check (engine in ('basic', 'ors')),
  created_at timestamptz not null default now(),
  created_by uuid,
  created_by_name text,
  primary key (company_id, user_id, day)
);
alter table public.job_routes enable row level security;
drop policy if exists job_routes_select on public.job_routes;
create policy job_routes_select on public.job_routes for select
  using (public.job_can_manage(company_id) or (user_id = auth.uid() and public.is_company_member(company_id)));

-- Guardar los puntos de una persona (dueño, manager, oficina, o la misma persona)
create or replace function public.route_points_save(
  p_company uuid, p_user uuid,
  p_start_kind text, p_start_address text, p_start_lat double precision, p_start_lng double precision,
  p_end_kind text, p_end_address text, p_end_lat double precision, p_end_lng double precision,
  p_home_address text, p_home_lat double precision, p_home_lng double precision
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.job_can_manage(p_company) or (p_user = auth.uid() and public.is_company_member(p_company))) then
    raise exception 'NO_ACCESS';
  end if;
  if not exists (select 1 from company_members where company_id = p_company and user_id = p_user) then raise exception 'NOT_FOUND'; end if;
  insert into member_route_points as r (company_id, user_id, start_kind, start_address, start_lat, start_lng, end_kind, end_address, end_lat, end_lng,
    home_address, home_lat, home_lng, updated_at, updated_by)
  values (p_company, p_user, coalesce(p_start_kind, 'shop'), nullif(trim(p_start_address), ''), p_start_lat, p_start_lng,
    coalesce(p_end_kind, 'same'), nullif(trim(p_end_address), ''), p_end_lat, p_end_lng,
    nullif(trim(p_home_address), ''), p_home_lat, p_home_lng, now(), auth.uid())
  on conflict (company_id, user_id) do update set
    start_kind = excluded.start_kind, start_address = excluded.start_address, start_lat = excluded.start_lat, start_lng = excluded.start_lng,
    end_kind = excluded.end_kind, end_address = excluded.end_address, end_lat = excluded.end_lat, end_lng = excluded.end_lng,
    home_address = excluded.home_address, home_lat = excluded.home_lat, home_lng = excluded.home_lng,
    updated_at = now(), updated_by = auth.uid();
end $$;

-- Dirección del taller / oficina (dueño, manager u oficina)
create or replace function public.route_shop_save(p_company uuid, p_address text, p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.job_can_manage(p_company) then raise exception 'NO_ACCESS'; end if;
  insert into job_settings (company_id) values (p_company) on conflict (company_id) do nothing;
  update job_settings set route_shop_address = nullif(trim(p_address), ''), route_shop_lat = p_lat, route_shop_lng = p_lng, updated_at = now()
  where company_id = p_company;
end $$;

-- Guardar la ruta aplicada de una persona en un día
create or replace function public.route_save(
  p_company uuid, p_user uuid, p_day date, p_visits uuid[], p_miles numeric, p_drive integer,
  p_miles_before numeric, p_drive_before integer, p_geometry jsonb, p_start jsonb, p_end jsonb, p_engine text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.job_can_manage(p_company) then raise exception 'NO_ACCESS'; end if;
  insert into job_routes as r (company_id, user_id, day, visit_ids, miles, drive_min, miles_before, drive_min_before, geometry, start_point, end_point, engine, created_at, created_by, created_by_name)
  values (p_company, p_user, p_day, coalesce(p_visits, '{}'), coalesce(p_miles, 0), coalesce(p_drive, 0), p_miles_before, p_drive_before, p_geometry, p_start, p_end,
    case when p_engine = 'ors' then 'ors' else 'basic' end, now(), auth.uid(), public.job_actor_name())
  on conflict (company_id, user_id, day) do update set
    visit_ids = excluded.visit_ids, miles = excluded.miles, drive_min = excluded.drive_min, miles_before = excluded.miles_before,
    drive_min_before = excluded.drive_min_before, geometry = excluded.geometry, start_point = excluded.start_point, end_point = excluded.end_point,
    engine = excluded.engine, created_at = now(), created_by = auth.uid(), created_by_name = excluded.created_by_name;
end $$;

grant execute on function public.route_points_save(uuid, uuid, text, text, double precision, double precision, text, text, double precision, double precision, text, double precision, double precision) to authenticated;
grant execute on function public.route_shop_save(uuid, text, double precision, double precision) to authenticated;
grant execute on function public.route_save(uuid, uuid, date, uuid[], numeric, integer, numeric, integer, jsonb, jsonb, jsonb, text) to authenticated;
grant select on public.member_route_points, public.job_routes to authenticated;

-- Aviso nuevo en la campana: "Tu ruta cambió"
alter table public.job_notices drop constraint if exists job_notices_kind_check;
alter table public.job_notices add constraint job_notices_kind_check check (kind = any (array[
  'message', 'finished', 'customer_reply', 'agenda', 'rescheduled', 'part_used', 'assigned', 'resumed', 'on_hold', 'after_hours',
  'phase_blocked', 'paused', 'on_my_way', 'cancelled', 'unassigned', 'started', 'lead', 'route'
]));

notify pgrst, 'reload schema';
