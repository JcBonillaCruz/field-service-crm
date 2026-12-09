-- =====================================================================
-- Paso C.9 · Fábrica de gabinetes (solo empresas con giro "Cabinet making")
--   cabinet_orders          = cada orden de gabinetes. Fabrica e instala, o solo fabrica (entrega / recoge el cliente).
--                             Pasa por estaciones: medidas → diseño → corte → ensamble → acabado → listo → instalación/entrega → terminada.
--                             No se puede cortar sin el diseño aprobado (con firma del cliente).
--   cabinet_order_materials = material de la orden (del Inventario o escrito a mano). Al "usarlo" se descuenta del Inventario.
--   Fotos: la misma tabla construction_photos (ahora con cabinet_order_id + shop_kind: medidas / diseño / avance).
--   Clientes: dueños de casa y contratistas (varias órdenes, con su número de PO).
--   Dinero (precio, costo de material) solo dueño/manager/oficina. El técnico del taller ve el tablero sin dinero
--   y mueve las órdenes de estación (RPC cabinet_shop_board / cabinet_order_move).
-- Correr DESPUÉS de paso-c.8.
-- =====================================================================

create table if not exists public.cabinet_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  number int not null default 0,
  title text not null check (length(trim(title)) > 0),
  customer_id uuid references public.customers(id) on delete set null,
  project_id uuid references public.construction_projects(id) on delete set null,
  address text,
  po_number text,
  fulfillment text not null default 'install' check (fulfillment in ('install', 'delivery', 'pickup')),
  station text not null default 'measure' check (station in ('measure', 'design', 'cutting', 'assembly', 'finish', 'ready', 'handoff', 'done')),
  rush boolean not null default false,
  promised_date date,
  measure_date date,
  measured_by text,
  measurements jsonb not null default '[]'::jsonb,
  specs jsonb not null default '{}'::jsonb,
  design_status text not null default 'pending' check (design_status in ('pending', 'sent', 'changes', 'approved')),
  design_notes text,
  approved_name text,
  approved_at timestamptz,
  approved_sig text,
  price numeric(12,2) not null default 0,
  notes text,
  station_log jsonb not null default '[]'::jsonb,
  done_on date,
  created_by uuid default auth.uid(),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists cabinet_orders_number_uq on public.cabinet_orders(company_id, number);
create index if not exists cabinet_orders_station_idx on public.cabinet_orders(company_id, station, promised_date);
create index if not exists cabinet_orders_customer_idx on public.cabinet_orders(customer_id);
alter table public.cabinet_orders enable row level security;
drop policy if exists cabinet_orders_all on public.cabinet_orders;
create policy cabinet_orders_all on public.cabinet_orders for all
  using (public.sales_can(company_id))
  with check (public.sales_can(company_id)
    and (customer_id is null or exists (select 1 from public.customers c where c.id = customer_id and c.company_id = cabinet_orders.company_id))
    and (project_id is null or exists (select 1 from public.construction_projects p where p.id = project_id and p.company_id = cabinet_orders.company_id)));

create table if not exists public.cabinet_order_materials (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  order_id uuid not null references public.cabinet_orders(id) on delete cascade,
  item_id uuid references public.items(id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  unit text,
  qty numeric(12,2) not null default 1 check (qty >= 0),
  unit_cost numeric(12,2) not null default 0,
  used_qty numeric(12,2) not null default 0 check (used_qty >= 0),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists cabinet_order_materials_order_idx on public.cabinet_order_materials(order_id, position);
alter table public.cabinet_order_materials enable row level security;
drop policy if exists cabinet_order_materials_all on public.cabinet_order_materials;
create policy cabinet_order_materials_all on public.cabinet_order_materials for all
  using (public.sales_can(company_id))
  with check (public.sales_can(company_id)
    and exists (select 1 from public.cabinet_orders o where o.id = order_id and o.company_id = cabinet_order_materials.company_id));

-- Número por empresa, empresa fija, updated_at, y la regla de oro: sin diseño aprobado no se corta
create or replace function public.cabinet_orders_before() returns trigger
language plpgsql set search_path = '' as $$
declare
  ord constant text[] := array['measure', 'design', 'cutting', 'assembly', 'finish', 'ready', 'handoff', 'done'];
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('cabinet_orders:' || new.company_id::text));
    select coalesce(max(o.number), 0) + 1 into new.number from public.cabinet_orders o where o.company_id = new.company_id;
    if new.station <> 'measure' then
      new.station_log := jsonb_build_array(jsonb_build_object('s', new.station, 'at', now(), 'by', coalesce(new.created_by_name, '')));
    end if;
  else
    new.company_id := old.company_id; new.number := old.number;
  end if;
  if array_position(ord, new.station) >= 3 and new.design_status <> 'approved'
     and (tg_op = 'INSERT' or array_position(ord, old.station) < 3 or old.design_status = 'approved') then
    raise exception 'design_not_approved' using errcode = 'P0001';
  end if;
  if new.station = 'done' and new.done_on is null then new.done_on := current_date; end if;
  if new.station <> 'done' then new.done_on := null; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists cabinet_orders_before on public.cabinet_orders;
create trigger cabinet_orders_before before insert or update on public.cabinet_orders for each row execute function public.cabinet_orders_before();

create or replace function public.cabinet_materials_before() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.company_id := old.company_id; new.order_id := old.order_id; end if;
  return new;
end $$;
drop trigger if exists cabinet_materials_before on public.cabinet_order_materials;
create trigger cabinet_materials_before before insert or update on public.cabinet_order_materials for each row execute function public.cabinet_materials_before();

-- ---------- Tablero del taller (cualquier miembro; sin dinero) ----------
create or replace function public.cabinet_shop_board(p_company uuid)
returns table (id uuid, number int, title text, customer_name text, address text, po_number text, fulfillment text, station text,
               rush boolean, promised_date date, design_status text, specs jsonb, station_log jsonb, done_on date, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, o.number, o.title, c.display_name, o.address, o.po_number, o.fulfillment, o.station,
         o.rush, o.promised_date, o.design_status, o.specs, o.station_log, o.done_on, o.updated_at
  from public.cabinet_orders o left join public.customers c on c.id = o.customer_id
  where o.company_id = p_company and public.construction_member(p_company)
    and (o.station <> 'done' or o.done_on >= current_date - 30)
  order by o.rush desc, o.promised_date nulls last, o.number;
$$;
grant execute on function public.cabinet_shop_board(uuid) to authenticated;

-- Mover de estación (también el técnico del taller). Guarda quién y cuándo.
create or replace function public.cabinet_order_move(p_order uuid, p_station text, p_by text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare o public.cabinet_orders;
begin
  select * into o from public.cabinet_orders where id = p_order;
  if o.id is null or not public.construction_member(o.company_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_station not in ('measure', 'design', 'cutting', 'assembly', 'finish', 'ready', 'handoff', 'done') then raise exception 'bad_station'; end if;
  if o.station = p_station then return p_station; end if;
  update public.cabinet_orders
     set station = p_station,
         station_log = station_log || jsonb_build_array(jsonb_build_object('s', p_station, 'from', o.station, 'at', now(),
           'by', coalesce(nullif(trim(p_by), ''), (select full_name from public.profiles where id = auth.uid()), '')))
   where id = p_order;
  return p_station;
end $$;
grant execute on function public.cabinet_order_move(uuid, text, text) to authenticated;

-- ---------- Fotos de la orden (medidas / diseño / avance) en construction_photos ----------
alter table public.construction_photos alter column project_id drop not null;
alter table public.construction_photos add column if not exists cabinet_order_id uuid references public.cabinet_orders(id) on delete cascade;
alter table public.construction_photos add column if not exists shop_kind text check (shop_kind is null or shop_kind in ('measure', 'design', 'progress'));
create index if not exists construction_photos_cab_idx on public.construction_photos(cabinet_order_id, created_at desc);
alter table public.construction_photos drop constraint if exists construction_photos_owner_chk;
alter table public.construction_photos add constraint construction_photos_owner_chk check (project_id is not null or cabinet_order_id is not null);
drop policy if exists construction_photos_insert on public.construction_photos;
create policy construction_photos_insert on public.construction_photos for insert with check (
  public.construction_member(company_id)
  and (exists (select 1 from public.construction_projects p where p.id = project_id and p.company_id = construction_photos.company_id)
       or exists (select 1 from public.cabinet_orders o where o.id = cabinet_order_id and o.company_id = construction_photos.company_id)));

create or replace function public.construction_c8_before() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.company_id := old.company_id; new.project_id := old.project_id;
    if tg_table_name = 'construction_photos' then new.cabinet_order_id := old.cabinet_order_id; end if;
  end if;
  if tg_table_name <> 'construction_photos' then new.updated_at := now(); end if;
  return new;
end $$;
