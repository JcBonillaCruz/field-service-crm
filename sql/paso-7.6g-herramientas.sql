-- =====================================================================
-- Paso 7.6g · Inventario → Herramientas de trabajo (TODOS los módulos)
--   work_tools        = cada herramienta (aspiradora, taladro, serrucho…): fotos, marca, modelo, serie, compra,
--                       condición, quién la tiene o dónde está guardada (bodega/van · pasillo · anaquel · casilla)
--   work_tool_events  = línea de tiempo (nada se borra): creada, editada, prestada, pasada, guardada,
--                       condición, archivada… Las entregas a alguien de la app esperan su confirmación.
--   inventory_location_leads = quién ha sido el jefe de cada van/carro y desde/hasta cuándo
-- Escribir solo por las funciones de abajo.
-- =====================================================================

create table if not exists public.work_tools (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  category text,
  brand text, model text, serial text,
  barcode text,
  purchase_date date,
  purchase_cost numeric check (purchase_cost is null or purchase_cost >= 0),
  notes text,
  photos jsonb not null default '[]'::jsonb,          -- [{url, path}] hasta 3
  condition text not null default 'good'
    check (condition in ('good', 'needs_maintenance', 'failing', 'in_repair', 'repaired', 'parts_only', 'lost')),
  holder_kind text not null default 'location' check (holder_kind in ('location', 'member', 'person')),
  location_id uuid references public.inventory_locations(id) on delete set null,
  spot_aisle text, spot_shelf text, spot_bin text,
  holder_user_id uuid references auth.users(id) on delete set null,
  holder_name text,                                    -- nombre de quien la tiene (copia para persona sin app)
  holder_phone text,
  since timestamptz not null default now(),            -- desde cuándo está donde está
  is_active boolean not null default true,
  archived_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_tools_company_idx on public.work_tools(company_id);
create index if not exists work_tools_holder_idx on public.work_tools(holder_user_id);
create unique index if not exists work_tools_barcode_uq on public.work_tools(company_id, lower(barcode)) where barcode is not null and is_active;

create table if not exists public.work_tool_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  tool_id uuid not null references public.work_tools(id) on delete cascade,
  kind text not null,  -- created · edited · lent · passed · stored · condition · archived · restored
  from_label text, to_label text,
  from_user_id uuid, to_user_id uuid,
  condition text, note text,
  photo_url text, photo_path text,
  -- Entrega a alguien de la app: quien la recibe confirma en qué condición la recibió
  confirm_status text check (confirm_status in ('pending', 'ok', 'disputed', 'missed')),
  confirm_condition text, confirm_note text, confirmed_at timestamptz, confirmed_by_name text,
  actor_id uuid, actor_name text,
  created_at timestamptz not null default now()
);
create index if not exists work_tool_events_tool_idx on public.work_tool_events(tool_id, created_at desc);
create index if not exists work_tool_events_pending_idx on public.work_tool_events(to_user_id) where confirm_status = 'pending';

create table if not exists public.inventory_location_leads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  location_id uuid not null references public.inventory_locations(id) on delete cascade,
  user_id uuid, user_name text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  changed_by_name text
);
create index if not exists inventory_location_leads_loc_idx on public.inventory_location_leads(location_id, started_at desc);

alter table public.work_tools enable row level security;
alter table public.work_tool_events enable row level security;
alter table public.inventory_location_leads enable row level security;

-- Dueño, manager y oficina ven todo; el colaborador ve solo lo que tiene él (y lo que le están pasando)
drop policy if exists work_tools_select on public.work_tools;
create policy work_tools_select on public.work_tools for select
  using (public.job_can_manage(company_id) or holder_user_id = (select auth.uid()));
drop policy if exists work_tool_events_select on public.work_tool_events;
create policy work_tool_events_select on public.work_tool_events for select
  using (public.job_can_manage(company_id) or to_user_id = (select auth.uid())
         or exists (select 1 from public.work_tools w where w.id = tool_id and w.holder_user_id = (select auth.uid())));
drop policy if exists inventory_location_leads_select on public.inventory_location_leads;
create policy inventory_location_leads_select on public.inventory_location_leads for select using (public.job_can_manage(company_id));

-- Fotos de la entrega: cualquiera de la empresa puede subir en {empresa}/tools/… (las de la ficha también)
drop policy if exists work_tools_photos_insert on storage.objects;
create policy work_tools_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'item-images' and (storage.foldername(name))[2] = 'tools'
              and public.inv_role(((storage.foldername(name))[1])::uuid) is not null);

-- ---------- Ayudas ----------
create or replace function public.tool_person_name(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(full_name, '') from profiles where id = p_user), 'Team member');
$$;

-- Texto de "dónde está / quién la tiene" (queda copiado en la línea de tiempo)
create or replace function public.tool_place_label(w public.work_tools)
returns text language sql stable security definer set search_path = public as $$
  select case w.holder_kind
    when 'location' then coalesce((select name from inventory_locations where id = w.location_id), '—')
      || coalesce(' · ' || nullif(concat_ws(' · ', nullif(w.spot_aisle, ''), nullif(w.spot_shelf, ''), nullif(w.spot_bin, '')), ''), '')
    else coalesce(w.holder_name, '—') end;
$$;

-- Personas de la empresa a quienes se les puede pasar (cualquiera de la empresa puede ver esta lista corta)
create or replace function public.tool_team(p_company uuid)
returns table(user_id uuid, full_name text, role text)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.inv_role(p_company) is null then raise exception 'NO_ACCESS'; end if;
  return query select m.user_id, public.tool_person_name(m.user_id), m.role::text
    from company_members m where m.company_id = p_company and coalesce(m.is_active, true) order by 2;
end $$;

-- ---------- Crear / editar ----------
-- p_data: name, category, brand, model, serial, barcode, purchase_date, purchase_cost, notes, photos,
--         y al crear: condition, location_id, spot_aisle, spot_shelf, spot_bin
create or replace function public.tool_save(p_company uuid, p_id uuid, p_data jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; w work_tools%rowtype; v_actor text := public.job_actor_name(); v_loc uuid; v_cond text;
  v_photos jsonb := coalesce(p_data->'photos', '[]'::jsonb);
begin
  if not public.job_can_manage(p_company) then raise exception 'NO_ACCESS'; end if;
  if coalesce(btrim(p_data->>'name'), '') = '' then raise exception 'NAME_REQUIRED'; end if;
  if jsonb_typeof(v_photos) <> 'array' or jsonb_array_length(v_photos) > 3 then raise exception 'PHOTO_LIMIT'; end if;
  if coalesce(nullif(p_data->>'purchase_cost', '')::numeric, 0) < 0 then raise exception 'BAD_QTY'; end if;
  if nullif(btrim(p_data->>'barcode'), '') is not null and exists (
      select 1 from work_tools where company_id = p_company and is_active and lower(barcode) = lower(btrim(p_data->>'barcode')) and id is distinct from p_id)
    then raise exception 'BARCODE_EXISTS'; end if;
  if p_id is null then
    v_loc := nullif(p_data->>'location_id', '')::uuid;
    if v_loc is null then select id into v_loc from inventory_locations where company_id = p_company and is_active order by is_default desc, created_at limit 1; end if;
    if v_loc is not null and not exists (select 1 from inventory_locations where id = v_loc and company_id = p_company) then raise exception 'NOT_FOUND'; end if;
    v_cond := coalesce(nullif(p_data->>'condition', ''), 'good');
    insert into work_tools (company_id, name, category, brand, model, serial, barcode, purchase_date, purchase_cost, notes, photos, condition,
                            holder_kind, location_id, spot_aisle, spot_shelf, spot_bin)
    values (p_company, btrim(p_data->>'name'), nullif(btrim(p_data->>'category'), ''), nullif(btrim(p_data->>'brand'), ''), nullif(btrim(p_data->>'model'), ''),
            nullif(btrim(p_data->>'serial'), ''), nullif(btrim(p_data->>'barcode'), ''), nullif(p_data->>'purchase_date', '')::date,
            nullif(p_data->>'purchase_cost', '')::numeric, nullif(btrim(p_data->>'notes'), ''), v_photos, v_cond,
            'location', v_loc, nullif(btrim(p_data->>'spot_aisle'), ''), nullif(btrim(p_data->>'spot_shelf'), ''), nullif(btrim(p_data->>'spot_bin'), ''))
    returning * into w;
    insert into work_tool_events (company_id, tool_id, kind, to_label, condition, actor_id, actor_name)
    values (p_company, w.id, 'created', public.tool_place_label(w), w.condition, auth.uid(), v_actor);
    return w.id;
  end if;
  update work_tools set name = btrim(p_data->>'name'), category = nullif(btrim(p_data->>'category'), ''), brand = nullif(btrim(p_data->>'brand'), ''),
    model = nullif(btrim(p_data->>'model'), ''), serial = nullif(btrim(p_data->>'serial'), ''), barcode = nullif(btrim(p_data->>'barcode'), ''),
    purchase_date = nullif(p_data->>'purchase_date', '')::date, purchase_cost = nullif(p_data->>'purchase_cost', '')::numeric,
    notes = nullif(btrim(p_data->>'notes'), ''), photos = v_photos, updated_at = now()
  where id = p_id and company_id = p_company returning id into v_id;
  if v_id is null then raise exception 'NOT_FOUND'; end if;
  insert into work_tool_events (company_id, tool_id, kind, actor_id, actor_name) values (p_company, v_id, 'edited', auth.uid(), v_actor);
  return v_id;
end $$;

-- ---------- Mover: guardar en bodega/van, prestar o pasar ----------
-- p_to: {kind:'location', location_id, aisle, shelf, bin} | {kind:'member', user_id} | {kind:'person', name, phone}
-- Oficina (dueño/manager/oficina): todo. Quien la tiene (de la app): solo pasarla a otra persona de la app.
create or replace function public.tool_move(p_tool uuid, p_to jsonb, p_condition text, p_note text, p_photo_url text, p_photo_path text)
returns uuid language plpgsql security definer set search_path = public as $$
declare w work_tools%rowtype; v_manage boolean; v_kind text := p_to->>'kind'; v_user uuid; v_loc uuid; v_from text; v_from_user uuid;
  v_ev uuid; v_evkind text; v_actor text := public.job_actor_name(); v_cond text;
begin
  select * into w from work_tools where id = p_tool for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not w.is_active then raise exception 'ARCHIVED'; end if;
  v_manage := public.job_can_manage(w.company_id);
  if not v_manage and not (w.holder_kind = 'member' and w.holder_user_id = auth.uid() and v_kind = 'member') then raise exception 'NO_ACCESS'; end if;
  v_cond := coalesce(nullif(p_condition, ''), w.condition);
  if v_cond not in ('good', 'needs_maintenance', 'failing', 'in_repair', 'repaired', 'parts_only', 'lost') then raise exception 'BAD_CONDITION'; end if;
  v_from := public.tool_place_label(w);
  v_from_user := case when w.holder_kind = 'member' then w.holder_user_id end;

  if v_kind = 'location' then
    v_loc := nullif(p_to->>'location_id', '')::uuid;
    if v_loc is null or not exists (select 1 from inventory_locations where id = v_loc and company_id = w.company_id and is_active) then raise exception 'LOCATION_REQUIRED'; end if;
    update work_tools set holder_kind = 'location', location_id = v_loc, spot_aisle = nullif(btrim(p_to->>'aisle'), ''), spot_shelf = nullif(btrim(p_to->>'shelf'), ''),
      spot_bin = nullif(btrim(p_to->>'bin'), ''), holder_user_id = null, holder_name = null, holder_phone = null, condition = v_cond, since = now(), updated_at = now()
    where id = p_tool returning * into w;
    v_evkind := 'stored';
  elsif v_kind = 'member' then
    v_user := nullif(p_to->>'user_id', '')::uuid;
    if v_user is null or not exists (select 1 from company_members where company_id = w.company_id and user_id = v_user and coalesce(is_active, true)) then raise exception 'PERSON_REQUIRED'; end if;
    if w.holder_kind = 'member' and w.holder_user_id = v_user then raise exception 'SAME_HOLDER'; end if;
    update work_tools set holder_kind = 'member', holder_user_id = v_user, holder_name = public.tool_person_name(v_user), holder_phone = null,
      location_id = null, spot_aisle = null, spot_shelf = null, spot_bin = null, condition = v_cond, since = now(), updated_at = now()
    where id = p_tool returning * into w;
    v_evkind := case when v_from_user is not null then 'passed' else 'lent' end;
  elsif v_kind = 'person' then
    if coalesce(btrim(p_to->>'name'), '') = '' then raise exception 'NAME_REQUIRED'; end if;
    update work_tools set holder_kind = 'person', holder_user_id = null, holder_name = btrim(p_to->>'name'), holder_phone = nullif(btrim(p_to->>'phone'), ''),
      location_id = null, spot_aisle = null, spot_shelf = null, spot_bin = null, condition = v_cond, since = now(), updated_at = now()
    where id = p_tool returning * into w;
    v_evkind := 'lent';
  else raise exception 'BAD_TARGET'; end if;

  -- Si alguien no alcanzó a confirmar la entrega anterior, queda como "no confirmó"
  update work_tool_events set confirm_status = 'missed' where tool_id = p_tool and confirm_status = 'pending';

  insert into work_tool_events (company_id, tool_id, kind, from_label, to_label, from_user_id, to_user_id, condition, note, photo_url, photo_path,
                                confirm_status, actor_id, actor_name)
  values (w.company_id, p_tool, v_evkind, v_from, public.tool_place_label(w), v_from_user, case when v_kind = 'member' then v_user end, v_cond,
          nullif(btrim(p_note), ''), nullif(p_photo_url, ''), nullif(p_photo_path, ''),
          case when v_kind = 'member' and v_user is distinct from auth.uid() then 'pending' end, auth.uid(), v_actor)
  returning id into v_ev;
  return v_ev;
end $$;

-- ---------- Quien la recibe confirma en qué condición le llegó ----------
create or replace function public.tool_confirm(p_event uuid, p_ok boolean, p_condition text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare e work_tool_events%rowtype;
begin
  select * into e from work_tool_events where id = p_event for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if e.to_user_id is distinct from auth.uid() then raise exception 'NO_ACCESS'; end if;
  if e.confirm_status is distinct from 'pending' then raise exception 'ALREADY_DONE'; end if;
  if not p_ok and coalesce(btrim(p_note), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  if not p_ok and coalesce(p_condition, '') not in ('good', 'needs_maintenance', 'failing', 'in_repair', 'repaired', 'parts_only', 'lost') then raise exception 'BAD_CONDITION'; end if;
  update work_tool_events set confirm_status = case when p_ok then 'ok' else 'disputed' end,
    confirm_condition = case when p_ok then e.condition else p_condition end, confirm_note = nullif(btrim(p_note), ''),
    confirmed_at = now(), confirmed_by_name = public.job_actor_name()
  where id = p_event;
  -- Si dice que llegó en otra condición, la herramienta queda con lo que dijo quien la tiene
  if not p_ok then update work_tools set condition = p_condition, updated_at = now() where id = e.tool_id and holder_user_id = auth.uid(); end if;
end $$;

-- ---------- Cambiar la condición (oficina o quien la tiene) ----------
create or replace function public.tool_set_condition(p_tool uuid, p_condition text, p_note text, p_photo_url text, p_photo_path text)
returns void language plpgsql security definer set search_path = public as $$
declare w work_tools%rowtype;
begin
  select * into w from work_tools where id = p_tool for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not (public.job_can_manage(w.company_id) or (w.holder_kind = 'member' and w.holder_user_id = auth.uid())) then raise exception 'NO_ACCESS'; end if;
  if p_condition not in ('good', 'needs_maintenance', 'failing', 'in_repair', 'repaired', 'parts_only', 'lost') then raise exception 'BAD_CONDITION'; end if;
  if p_condition not in ('good', 'repaired') and coalesce(btrim(p_note), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  if p_condition = w.condition and coalesce(btrim(p_note), '') = '' then return; end if;
  update work_tools set condition = p_condition, updated_at = now() where id = p_tool;
  insert into work_tool_events (company_id, tool_id, kind, from_label, condition, note, photo_url, photo_path, actor_id, actor_name)
  values (w.company_id, p_tool, 'condition', w.condition, p_condition, nullif(btrim(p_note), ''), nullif(p_photo_url, ''), nullif(p_photo_path, ''), auth.uid(), public.job_actor_name());
end $$;

-- ---------- Archivar (ya no se usa) / volver a activar. Nunca se borra. ----------
create or replace function public.tool_archive(p_tool uuid, p_active boolean, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare w work_tools%rowtype;
begin
  select * into w from work_tools where id = p_tool for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(w.company_id) then raise exception 'NO_ACCESS'; end if;
  if not p_active and coalesce(btrim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  if p_active and w.barcode is not null and exists (select 1 from work_tools where company_id = w.company_id and is_active and lower(barcode) = lower(w.barcode) and id <> w.id)
    then raise exception 'BARCODE_EXISTS'; end if;
  update work_tools set is_active = p_active, archived_reason = case when p_active then null else btrim(p_reason) end, updated_at = now() where id = p_tool;
  update work_tool_events set confirm_status = 'missed' where tool_id = p_tool and confirm_status = 'pending' and not p_active;
  insert into work_tool_events (company_id, tool_id, kind, note, actor_id, actor_name)
  values (w.company_id, p_tool, case when p_active then 'restored' else 'archived' end, nullif(btrim(p_reason), ''), auth.uid(), public.job_actor_name());
end $$;

-- ---------- Jefe de cada van/carro: queda el historial de quién lo tuvo ----------
create or replace function public.inv_location_lead_log()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.assigned_user_id is not distinct from old.assigned_user_id then return new; end if;
  update inventory_location_leads set ended_at = now() where location_id = new.id and ended_at is null;
  if new.assigned_user_id is not null then
    insert into inventory_location_leads (company_id, location_id, user_id, user_name, changed_by_name)
    values (new.company_id, new.id, new.assigned_user_id, public.tool_person_name(new.assigned_user_id), case when auth.uid() is not null then public.job_actor_name() end);
  end if;
  return new;
end $$;
drop trigger if exists inv_location_lead_log on public.inventory_locations;
create trigger inv_location_lead_log after insert or update of assigned_user_id on public.inventory_locations
  for each row execute function public.inv_location_lead_log();

-- Los jefes que ya estaban asignados empiezan su historial desde que se creó la van
insert into public.inventory_location_leads (company_id, location_id, user_id, user_name, started_at)
select l.company_id, l.id, l.assigned_user_id, public.tool_person_name(l.assigned_user_id), l.created_at
from public.inventory_locations l
where l.assigned_user_id is not null and not exists (select 1 from public.inventory_location_leads x where x.location_id = l.id);

grant execute on function public.tool_team(uuid), public.tool_save(uuid, uuid, jsonb), public.tool_move(uuid, jsonb, text, text, text, text),
  public.tool_confirm(uuid, boolean, text, text), public.tool_set_condition(uuid, text, text, text, text), public.tool_archive(uuid, boolean, text) to authenticated;
