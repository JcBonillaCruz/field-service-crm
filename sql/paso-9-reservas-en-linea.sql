-- =====================================================================
-- Paso 9 · Reservas en línea (formularios públicos → Leads)
-- Cada empresa arma sus formularios cortos; lo que llega entra como LEAD (solicitud),
-- nunca como trabajo confirmado. Dueño, gerente y oficina los ven y los convierten.
-- =====================================================================

-- Dirección pública de la empresa: app.brightproapp.com/book/<book_slug>/<form slug>
alter table public.companies add column if not exists book_slug text;
create unique index if not exists companies_book_slug_key on public.companies (book_slug) where book_slug is not null;

-- ---------- Formularios ----------
create table if not exists public.booking_forms (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  slug text not null,
  name text not null,
  kind text not null default 'service',          -- plantilla de origen (emergency, service, cleaning, custom)
  is_active boolean not null default true,
  fields jsonb not null default '[]'::jsonb,     -- [{key, show, required, label_en, label_es}] en orden
  services jsonb not null default '[]'::jsonb,   -- [{en, es}] lista que define la empresa
  hours jsonb not null default '{}'::jsonb,      -- {days:[1..5], start:"08:00", end:"17:00", step:60, min_notice_h:2, max_days:30, blocked:["2026-12-25"]}
  title_en text, title_es text,
  intro_en text, intro_es text,
  thanks_en text, thanks_es text,
  color text,                                     -- si es null usa el color de la marca
  default_lang text not null default 'en',
  submissions integer not null default 0,
  position integer not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, slug)
);
create index if not exists booking_forms_company_idx on public.booking_forms (company_id);

-- ---------- Leads ----------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  form_id uuid references public.booking_forms(id) on delete set null,
  form_name text,
  status text not null default 'new' check (status in ('new', 'contacted', 'converted', 'discarded')),
  source text not null default 'web',             -- google · facebook · web · instagram · nextdoor · qr · whatsapp · other
  name text not null,
  phone text, phone_digits text,
  email text,
  zip text,
  address jsonb,                                  -- {street, unit, city, state, zip, lat, lng}
  service text,
  preferred_start timestamptz,                    -- fecha y hora que pidió el cliente
  preferred_end timestamptz,
  note text,
  sqft integer,
  photos text[] not null default '{}',
  lang text not null default 'en',
  ip_hash text,
  customer_id uuid references public.customers(id) on delete set null,
  job_id uuid references public.jobs(id) on delete set null,
  quote_id uuid,
  contacted_at timestamptz,
  converted_at timestamptz,
  discarded_at timestamptz,
  discard_reason text,
  handled_by uuid, handled_by_name text,
  last_alert_at timestamptz not null default now(),
  alerts_sent integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leads_company_status_idx on public.leads (company_id, status, created_at desc);
create index if not exists leads_preferred_idx on public.leads (company_id, preferred_start) where status in ('new', 'contacted');
create index if not exists leads_ip_idx on public.leads (ip_hash, created_at);
create index if not exists leads_phone_idx on public.leads (company_id, phone_digits, created_at);

-- Re-aviso: si un lead sigue "Nuevo" X horas se vuelve a avisar (0 = no re-avisar)
alter table public.job_settings add column if not exists lead_realert_hours integer not null default 2;

-- ---------- RLS ----------
alter table public.booking_forms enable row level security;
alter table public.leads enable row level security;

drop policy if exists booking_forms_select on public.booking_forms;
create policy booking_forms_select on public.booking_forms for select using (public.bp_member(company_id, array['owner','manager','office']));
drop policy if exists booking_forms_write on public.booking_forms;
create policy booking_forms_write on public.booking_forms for all
  using (public.bp_member(company_id, array['owner','manager']))
  with check (public.bp_member(company_id, array['owner','manager']));

drop policy if exists leads_select on public.leads;
create policy leads_select on public.leads for select using (public.bp_member(company_id, array['owner','manager','office']));
drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads for update
  using (public.bp_member(company_id, array['owner','manager','office']))
  with check (public.bp_member(company_id, array['owner','manager','office']));
drop policy if exists leads_delete on public.leads;
create policy leads_delete on public.leads for delete using (public.bp_member(company_id, array['owner','manager']));
-- Los leads nuevos solo entran por el formulario público (servidor con llave de servicio)

-- updated_at
create or replace function public.bp_touch_updated() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists booking_forms_touch on public.booking_forms;
create trigger booking_forms_touch before update on public.booking_forms for each row execute function public.bp_touch_updated();
drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads for each row execute function public.bp_touch_updated();

-- Campana: aviso de lead nuevo
alter table public.job_notices drop constraint if exists job_notices_kind_check;
alter table public.job_notices add constraint job_notices_kind_check check (kind = any (array[
  'message','finished','customer_reply','agenda','rescheduled','part_used','assigned','resumed','on_hold','after_hours',
  'phase_blocked','paused','on_my_way','cancelled','unassigned','started','lead']));

-- Tiempo real (ventana flotante de lead nuevo y calendario)
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'leads') then
    alter publication supabase_realtime add table public.leads;
  end if;
end $$;

-- ---------- Dirección pública de la empresa ----------
create or replace function public.booking_company_slug(p_company uuid) returns text
language plpgsql security definer set search_path = public as $$
declare s text; base text; n int := 1;
begin
  if not public.bp_member(p_company, array['owner','manager','office']) then raise exception 'not allowed'; end if;
  select book_slug into s from companies where id = p_company;
  if s is not null then return s; end if;
  select trim(both '-' from regexp_replace(lower(coalesce(name, 'company')), '[^a-z0-9]+', '-', 'g')) into base from companies where id = p_company;
  if base is null or base = '' then base := 'company'; end if;
  base := left(base, 40); s := base;
  while exists (select 1 from companies where book_slug = s) loop n := n + 1; s := base || '-' || n; end loop;
  update companies set book_slug = s where id = p_company;
  return s;
end $$;

create or replace function public.booking_set_slug(p_company uuid, p_slug text) returns text
language plpgsql security definer set search_path = public as $$
declare s text := trim(both '-' from regexp_replace(lower(coalesce(p_slug, '')), '[^a-z0-9]+', '-', 'g'));
begin
  if not public.bp_member(p_company, array['owner','manager']) then raise exception 'not allowed'; end if;
  if length(s) < 3 then raise exception 'slug_short'; end if;
  s := left(s, 40);
  if exists (select 1 from companies where book_slug = s and id <> p_company) then raise exception 'slug_taken'; end if;
  update companies set book_slug = s where id = p_company;
  return s;
end $$;

-- ---------- Lead → cliente (lo crea o lo enlaza por teléfono/correo) ----------
create or replace function public.lead_customer(p_lead uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l leads; cid uuid; aid uuid; v_first text; v_last text; src uuid; v_code text;
begin
  select * into l from leads where id = p_lead;
  if l.id is null or not public.bp_member(l.company_id, array['owner','manager','office']) then raise exception 'not allowed'; end if;
  cid := l.customer_id;
  if cid is null and coalesce(l.phone_digits, '') <> '' then
    select c.id into cid from customers c where c.company_id = l.company_id and not coalesce(c.is_archived, false)
      and (right(c.phone_digits, 10) = right(l.phone_digits, 10)
        or exists (select 1 from customer_phones p where p.customer_id = c.id and right(p.digits, 10) = right(l.phone_digits, 10)))
      order by c.created_at limit 1;
  end if;
  if cid is null and coalesce(l.email, '') <> '' then
    select c.id into cid from customers c where c.company_id = l.company_id and not coalesce(c.is_archived, false)
      and (lower(c.email) = lower(l.email) or exists (select 1 from customer_emails e where e.customer_id = c.id and lower(e.email) = lower(l.email)))
      order by c.created_at limit 1;
  end if;
  if cid is null then
    v_first := split_part(trim(l.name), ' ', 1);
    v_last := nullif(trim(substr(trim(l.name), length(v_first) + 1)), '');
    v_code := case l.source when 'google' then 'google_maps' when 'facebook' then 'facebook' when 'instagram' then 'instagram'
      when 'nextdoor' then 'nextdoor' when 'web' then 'website' else 'other' end;
    perform public.lead_sources_ensure(l.company_id);
    select id into src from lead_sources where company_id = l.company_id and lead_sources.code = v_code limit 1;
    insert into customers (company_id, customer_type, first_name, last_name, phone, email, language, lead_source_id, notes, created_by)
    values (l.company_id, 'residential', v_first, v_last, l.phone, nullif(l.email, ''), l.lang, src,
      'Online booking · ' || coalesce(l.form_name, ''), auth.uid())
    returning id into cid;
    if coalesce(l.phone, '') <> '' then
      insert into customer_phones (customer_id, company_id, number, is_primary) values (cid, l.company_id, l.phone, true);
    end if;
    if coalesce(l.email, '') <> '' then
      insert into customer_emails (customer_id, company_id, email, is_primary) values (cid, l.company_id, l.email, true);
    end if;
  end if;
  -- Dirección del lead como Job Site (si no la tiene ya)
  if l.address is not null and coalesce(l.address->>'street', '') <> '' then
    select id into aid from customer_addresses where customer_id = cid and lower(trim(street)) = lower(trim(l.address->>'street')) limit 1;
    if aid is null then
      insert into customer_addresses (customer_id, company_id, label, street, unit, city, state, zip, country, lat, lng, is_primary)
      values (cid, l.company_id, 'Service', l.address->>'street', nullif(l.address->>'unit', ''), coalesce(l.address->>'city', ''),
        nullif(l.address->>'state', ''), coalesce(nullif(l.address->>'zip', ''), l.zip), 'US',
        nullif(l.address->>'lat', '')::double precision, nullif(l.address->>'lng', '')::double precision,
        not exists (select 1 from customer_addresses where customer_id = cid))
      returning id into aid;
    end if;
  end if;
  update leads set customer_id = cid where id = p_lead;
  return jsonb_build_object('customer_id', cid, 'address_id', aid);
end $$;

grant execute on function public.booking_company_slug(uuid) to authenticated;
grant execute on function public.booking_set_slug(uuid, text) to authenticated;
grant execute on function public.lead_customer(uuid) to authenticated;

-- ---------- Fotos que manda el cliente (privadas; solo dueño/gerente/oficina las ven) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lead-photos', 'lead-photos', false, 6291456, array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;
drop policy if exists lead_photos_read on storage.objects;
create policy lead_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'lead-photos' and public.bp_member(((storage.foldername(name))[1])::uuid, array['owner','manager','office']));

-- ---------- Autocompletar de Google en el formulario público (cuenta en el límite diario de la empresa) ----------
create or replace function public.places_take_booking(p_company uuid, p_kind text, p_cap integer default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_day date := public.places_today(p_company); v_on boolean; v_limit int; v_used int; v_all int;
begin
  if p_kind not in ('search', 'pick') then raise exception 'Bad kind'; end if;
  select enabled, daily_limit into v_on, v_limit from places_settings where company_id = p_company;
  v_on := coalesce(v_on, true); v_limit := coalesce(v_limit, 100);
  if not v_on or v_limit = 0 then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  if coalesce(p_cap, 0) > 0 then
    select coalesce(sum(case when p_kind = 'pick' then picks else searches end), 0) into v_all from places_usage where day = v_day;
    if v_all >= (case when p_kind = 'pick' then p_cap else p_cap * 15 end) then return jsonb_build_object('ok', false, 'reason', 'cap'); end if;
  end if;
  insert into places_usage (company_id, day) values (p_company, v_day) on conflict do nothing;
  if p_kind = 'pick' then
    update places_usage set picks = picks + 1 where company_id = p_company and day = v_day and picks < v_limit returning picks into v_used;
  else
    update places_usage set searches = searches + 1 where company_id = p_company and day = v_day and searches < v_limit * 15 returning searches into v_used;
  end if;
  if v_used is null then return jsonb_build_object('ok', false, 'reason', 'limit'); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.places_take_booking(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.places_take_booking(uuid, text, integer) to service_role;

-- 9b: logo propio del formulario (si no, usa el logo de la empresa)
alter table public.booking_forms add column if not exists logo_url text;
