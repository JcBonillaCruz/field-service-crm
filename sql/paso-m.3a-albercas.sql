-- =====================================================================
-- Paso M.3a · Albercas (módulo Pool): ficha, equipo, configuración y fórmulas de químicos.
--  1. pools: la alberca de un cliente (galones, agua, superficie, cómo entrar, fotos). Se guarda SOLO con pool_save.
--  2. customer_equipment: tipos de alberca (bomba, filtro…) y a qué alberca pertenece.
--  3. pool_settings: lo normal de la compañía (químicos, rangos, equipo viejo, con qué fórmulas trabaja).
--  4. pool_formulas: SOLO las que la compañía cambió o inventó. Las de BrightPro viven en src/lib/pool-chem.ts.
--  5. pool_page: todo lo de la pantalla en una sola llamada.
-- Reglas de velocidad (paso V): permisos con bp_my (se pregunta una vez), aviso en vivo con bp_live, índices por compañía.
-- Se corre ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
create table if not exists public.pools (
  id uuid primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  address_id uuid references public.customer_addresses(id) on delete set null,
  name text check (char_length(name) <= 60),
  gallons integer not null check (gallons between 50 and 2000000),
  shape text check (shape in ('rect', 'oval', 'free')),
  dims jsonb,
  water text not null default 'chlorine' check (water in ('chlorine', 'salt')),
  surface text check (surface in ('plaster', 'pebble', 'vinyl', 'fiberglass', 'tile')),
  chem_billing text check (chem_billing in ('included', 'extra')), -- vacío = lo normal de la compañía
  gate_code text check (char_length(gate_code) <= 40),
  gate_note text check (char_length(gate_note) <= 160),
  dog text check (char_length(dog) <= 160),
  note text check (char_length(note) <= 1000),
  photos jsonb not null default '{}'::jsonb,
  created_by_name text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists pools_company_idx on public.pools (company_id);
create index if not exists pools_customer_idx on public.pools (customer_id);
create index if not exists pools_address_idx on public.pools (address_id) where address_id is not null;
alter table public.pools enable row level security;
drop policy if exists pools_read on public.pools;
create policy pools_read on public.pools for select to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
drop policy if exists pools_delete on public.pools;
create policy pools_delete on public.pools for delete to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));
revoke all on public.pools from anon, authenticated;
grant select, delete on public.pools to authenticated;

-- ---------- Equipo ----------
alter table public.customer_equipment add column if not exists pool_id uuid references public.pools(id) on delete set null;
create index if not exists customer_equipment_pool_idx on public.customer_equipment (pool_id) where pool_id is not null;
alter table public.customer_equipment drop constraint if exists customer_equipment_kind_check;
alter table public.customer_equipment add constraint customer_equipment_kind_check check (kind = any (array[
  'condenser', 'air_handler', 'furnace', 'heat_pump', 'package_unit', 'mini_split', 'coil', 'thermostat', 'water_heater', 'other',
  'pool_pump', 'pool_filter', 'pool_heater', 'pool_chlorinator', 'pool_cleaner', 'pool_automation', 'pool_light']));

-- ---------- Configuración ----------
create table if not exists public.pool_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  chem_billing text not null default 'included' check (chem_billing in ('included', 'extra')),
  ranges jsonb not null default '{}'::jsonb,        -- solo lo que cambió; lo demás es lo de BrightPro
  old_years smallint not null default 10 check (old_years between 1 and 50),
  old_alert boolean not null default true,
  formula_mode text check (formula_mode in ('mine', 'brightpro', 'none')), -- vacío = todavía no escoge
  updated_at timestamptz not null default now()
);
alter table public.pool_settings enable row level security;
drop policy if exists pool_settings_read on public.pool_settings;
create policy pool_settings_read on public.pool_settings for select to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
drop policy if exists pool_settings_insert on public.pool_settings;
create policy pool_settings_insert on public.pool_settings for insert to authenticated
  with check (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));
drop policy if exists pool_settings_update on public.pool_settings;
create policy pool_settings_update on public.pool_settings for update to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]))
  with check (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));
revoke all on public.pool_settings from anon, authenticated;
grant select, insert, update on public.pool_settings to authenticated;

-- ---------- Fórmulas de la compañía ----------
create table if not exists public.pool_formulas (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  key text not null check (key in ('chlorine', 'acid', 'soda_ash', 'bicarb', 'cya', 'calcium', 'salt', 'custom')),
  name text check (char_length(name) <= 60),
  product text check (char_length(product) <= 80),
  strength numeric(5,2) check (strength > 0 and strength <= 100),
  unit text not null check (unit in ('fl_oz', 'oz', 'lb', 'tab')),
  method text not null check (method in ('fixed', 'table', 'brightpro')),
  data jsonb not null default '{}'::jsonb,
  when_at numeric(8,2) check (when_at >= 0), target numeric(8,2) check (target >= 0), max_day numeric(8,2) check (max_day > 0),
  updated_by_name text, updated_at timestamptz not null default now(),
  check (key <> 'custom' or (char_length(btrim(coalesce(name, ''))) > 0 and method = 'fixed'))
);
create unique index if not exists pool_formulas_one_idx on public.pool_formulas (company_id, key) where key <> 'custom';
create index if not exists pool_formulas_company_idx on public.pool_formulas (company_id);
alter table public.pool_formulas enable row level security;
drop policy if exists pool_formulas_read on public.pool_formulas;
create policy pool_formulas_read on public.pool_formulas for select to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
drop policy if exists pool_formulas_insert on public.pool_formulas;
create policy pool_formulas_insert on public.pool_formulas for insert to authenticated
  with check (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));
drop policy if exists pool_formulas_update on public.pool_formulas;
create policy pool_formulas_update on public.pool_formulas for update to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]))
  with check (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));
drop policy if exists pool_formulas_delete on public.pool_formulas;
create policy pool_formulas_delete on public.pool_formulas for delete to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));
revoke all on public.pool_formulas from anon, authenticated;
grant select, insert, update, delete on public.pool_formulas to authenticated;

-- Quién y cuándo la cambió lo pone la base, no la pantalla
create or replace function public.trg_pool_formula() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now(); new.updated_by_name := public.job_actor_name();
  if tg_op = 'UPDATE' then new.company_id := old.company_id; new.key := old.key; end if;
  return new;
end $$;
revoke all on function public.trg_pool_formula() from public, anon, authenticated;
drop trigger if exists pool_formulas_before on public.pool_formulas;
create trigger pool_formulas_before before insert or update on public.pool_formulas for each row execute function public.trg_pool_formula();

-- ---------- Guardar la alberca (con dirección nueva y equipo): todo o nada ----------
create or replace function public.pool_save(p_company uuid, p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_cust uuid := (p ->> 'customer_id')::uuid; v_addr uuid := nullif(p ->> 'address_id', '')::uuid; s jsonb := p -> 'new_site'; e jsonb; k text; v_old pools;
begin
  if not (p_company = any (public.bp_my('{owner,manager,office}'::text[]))) then raise exception 'NO_ACCESS'; end if;
  if public.company_module((select industry from companies where id = p_company)) <> 'pool' then raise exception 'NO_ACCESS'; end if;
  select * into v_old from pools where id = p_id for update;
  if v_old.id is not null and v_old.company_id <> p_company then raise exception 'NO_ACCESS'; end if;
  if not exists (select 1 from customers where id = v_cust and company_id = p_company) then raise exception 'BAD_CUSTOMER'; end if;
  if jsonb_typeof(s) = 'object' then
    if coalesce(btrim(s ->> 'street'), '') = '' or coalesce(btrim(s ->> 'city'), '') = '' then raise exception 'BAD_SITE'; end if;
    insert into customer_addresses (customer_id, company_id, label, street, unit, city, state, zip, country, is_primary)
      values (v_cust, p_company, nullif(btrim(s ->> 'label'), ''), btrim(s ->> 'street'), nullif(btrim(s ->> 'unit'), ''), btrim(s ->> 'city'), nullif(upper(btrim(s ->> 'state')), ''), nullif(btrim(s ->> 'zip'), ''), 'US',
        not exists (select 1 from customer_addresses where customer_id = v_cust)) returning id into v_addr;
  elsif v_addr is not null and not exists (select 1 from customer_addresses where id = v_addr and customer_id = v_cust) then raise exception 'BAD_SITE';
  end if;
  -- Las fotos solo pueden ser de esta alberca
  for k in select value #>> '{}' from jsonb_each(coalesce(p -> 'photos', '{}'::jsonb)) loop
    if k is null or k not like 'pools/' || p_company || '/' || p_id || '/%' then raise exception 'BAD_PHOTO'; end if;
  end loop;
  insert into pools (id, company_id, customer_id, address_id, name, gallons, shape, dims, water, surface, chem_billing, gate_code, gate_note, dog, note, photos, created_by_name)
  values (p_id, p_company, v_cust, v_addr, nullif(btrim(p ->> 'name'), ''), (p ->> 'gallons')::integer, nullif(p ->> 'shape', ''), p -> 'dims', coalesce(nullif(p ->> 'water', ''), 'chlorine'), nullif(p ->> 'surface', ''),
    nullif(p ->> 'chem_billing', ''), nullif(btrim(p ->> 'gate_code'), ''), nullif(btrim(p ->> 'gate_note'), ''), nullif(btrim(p ->> 'dog'), ''), nullif(btrim(p ->> 'note'), ''), coalesce(p -> 'photos', '{}'::jsonb), public.job_actor_name())
  on conflict (id) do update set customer_id = excluded.customer_id, address_id = excluded.address_id, name = excluded.name, gallons = excluded.gallons, shape = excluded.shape, dims = excluded.dims, water = excluded.water,
    surface = excluded.surface, chem_billing = excluded.chem_billing, gate_code = excluded.gate_code, gate_note = excluded.gate_note, dog = excluded.dog, note = excluded.note, photos = excluded.photos, updated_at = now();
  if v_old.id is null then
    for e in select value from jsonb_array_elements(coalesce(p -> 'equipment', '[]'::jsonb)) loop
      insert into customer_equipment (company_id, customer_id, address_id, pool_id, kind, brand, model, serial, mfg_year, created_by, created_by_name)
        values (p_company, v_cust, v_addr, p_id, e ->> 'kind', nullif(btrim(e ->> 'brand'), ''), nullif(btrim(e ->> 'model'), ''), nullif(btrim(e ->> 'serial'), ''), nullif(e ->> 'mfg_year', '')::smallint, auth.uid(), public.job_actor_name());
    end loop;
  elsif v_old.customer_id <> v_cust or v_old.address_id is distinct from v_addr then
    update customer_equipment set customer_id = v_cust, address_id = v_addr where pool_id = p_id;
  end if;
  return p_id;
end $$;
revoke all on function public.pool_save(uuid, uuid, jsonb) from public, anon;
grant execute on function public.pool_save(uuid, uuid, jsonb) to authenticated;

-- ---------- La pantalla en una sola llamada: lista, alberca escogida, su equipo y lo normal de la compañía ----------
create or replace function public.pool_page(p_company uuid, p_pool uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = public set plan_cache_mode = force_generic_plan as $$
declare v_list jsonb; v_id uuid := p_pool; v_pool jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'customer', x.customer, 'gallons', x.gallons, 'water', x.water, 'street', x.street, 'city', x.city) order by lower(x.customer), x.name nulls first, x.id), '[]'::jsonb)
    into v_list
    from (select p.id, p.name, coalesce(c.display_name, '') customer, p.gallons, p.water, a.street, a.city
            from pools p join customers c on c.id = p.customer_id left join customer_addresses a on a.id = p.address_id
           where p.company_id = p_company) x;
  if v_id is null then v_id := (v_list -> 0 ->> 'id')::uuid; end if;
  if v_id is not null then
    select to_jsonb(p) || jsonb_build_object('customer', coalesce(c.display_name, ''),
        'site', case when a.id is null then null else jsonb_build_object('street', a.street, 'unit', a.unit, 'city', a.city, 'state', a.state, 'zip', a.zip) end,
        'equipment', coalesce((select jsonb_agg(to_jsonb(e) order by e.is_active desc, e.created_at) from customer_equipment e where (e.pool_id = p.id or (e.pool_id is null and e.address_id = p.address_id)) and e.company_id = p_company), '[]'::jsonb))
      into v_pool
      from pools p join customers c on c.id = p.customer_id left join customer_addresses a on a.id = p.address_id
     where p.id = v_id and p.company_id = p_company;
  end if;
  return jsonb_build_object('list', v_list, 'pool', v_pool, 'settings', (select to_jsonb(s) from pool_settings s where s.company_id = p_company));
end $$;
revoke all on function public.pool_page(uuid, uuid) from public, anon;
grant execute on function public.pool_page(uuid, uuid) to authenticated;

create or replace function public.pool_formulas_page(p_company uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('settings', (select to_jsonb(s) from pool_settings s where s.company_id = p_company),
    'formulas', coalesce((select jsonb_agg(to_jsonb(f) order by f.updated_at) from pool_formulas f where f.company_id = p_company), '[]'::jsonb));
$$;
revoke all on function public.pool_formulas_page(uuid) from public, anon;
grant execute on function public.pool_formulas_page(uuid) to authenticated;

-- ---------- Aviso en vivo ----------
drop trigger if exists bp_live on public.pools;
create trigger bp_live after insert or update or delete on public.pools for each row execute function public.bp_live();

-- ---------- Fotos: job-photos/pools/<compañía>/<alberca>/… (solo oficina, por ahora) ----------
drop policy if exists pool_photos_read on storage.objects;
create policy pool_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'pools' and (storage.foldername(name))[2] = any ((select public.bp_my('{owner,manager,office}'::text[]))::text[]));
drop policy if exists pool_photos_upload on storage.objects;
create policy pool_photos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'pools' and (storage.foldername(name))[2] = any ((select public.bp_my('{owner,manager,office}'::text[]))::text[]));
drop policy if exists pool_photos_remove on storage.objects;
create policy pool_photos_remove on storage.objects for delete to authenticated
  using (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'pools' and (storage.foldername(name))[2] = any ((select public.bp_my('{owner,manager,office}'::text[]))::text[]));
notify pgrst, 'reload schema';
