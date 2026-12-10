-- =====================================================================
-- Paso QR.1 · QR Studio inteligente: códigos QR guardados, dinámicos y con historial de escaneos
--   · qr_codes: cada código que se crea queda guardado (contenido + diseño).
--   · Un código DINÁMICO lleva un enlace corto (/q/<code>): se puede cambiar el teléfono, la página
--     o lo que sea sin volver a imprimir el sticker. Si se borra de la lista, el QR SIGUE funcionando
--     con la última información guardada (borrado suave: deleted_at).
--   · qr_scans: cada escaneo con fecha, ciudad/estado/país aproximados (por IP), y tipo de teléfono.
--   · Bucket qr-logos: logos que se suben en el QR Studio.
-- =====================================================================

create table if not exists public.qr_codes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  code text not null unique,
  name text not null default '',
  kind text not null default 'url',
  dynamic boolean not null default true,
  content jsonb not null default '{}'::jsonb,
  target text not null default '',
  design jsonb not null default '{}'::jsonb,
  scan_count integer not null default 0,
  last_scan_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists qr_codes_company_idx on public.qr_codes(company_id, updated_at desc);

create table if not exists public.qr_scans (
  id bigserial primary key,
  qr_id uuid not null references public.qr_codes(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  scanned_at timestamptz not null default now(),
  city text, region text, country text,
  lat double precision, lng double precision,
  device text, os text, browser text,
  ip_hash text
);
create index if not exists qr_scans_qr_idx on public.qr_scans(qr_id, scanned_at desc);
create index if not exists qr_scans_company_idx on public.qr_scans(company_id, scanned_at desc);

alter table public.qr_codes enable row level security;
alter table public.qr_scans enable row level security;

drop policy if exists qr_codes_select on public.qr_codes;
create policy qr_codes_select on public.qr_codes for select using (public.sales_can(company_id));
drop policy if exists qr_codes_insert on public.qr_codes;
create policy qr_codes_insert on public.qr_codes for insert with check (public.sales_can(company_id));
drop policy if exists qr_codes_update on public.qr_codes;
create policy qr_codes_update on public.qr_codes for update using (public.sales_can(company_id)) with check (public.sales_can(company_id));
-- Nadie borra de verdad desde la app: solo se marca deleted_at (el QR impreso sigue funcionando)

drop policy if exists qr_scans_select on public.qr_scans;
create policy qr_scans_select on public.qr_scans for select using (public.sales_can(company_id));

create or replace function public.qr_codes_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists qr_codes_touch on public.qr_codes;
create trigger qr_codes_touch before update of name, kind, dynamic, content, target, design, deleted_at on public.qr_codes
  for each row execute function public.qr_codes_touch();

-- Escaneo público (sin cuenta): devuelve a dónde mandar a la persona y anota el escaneo.
-- Funciona aunque el código esté borrado de la lista (deleted_at).
create or replace function public.qr_hit(
  p_code text, p_city text default null, p_region text default null, p_country text default null,
  p_lat double precision default null, p_lng double precision default null,
  p_device text default null, p_os text default null, p_browser text default null, p_ip_hash text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.qr_codes; dup boolean;
begin
  select * into q from public.qr_codes where code = p_code;
  if q.id is null then return null; end if;
  -- El mismo teléfono en menos de 30 s (vista previa + abrir) cuenta una sola vez
  select exists(select 1 from public.qr_scans s where s.qr_id = q.id and p_ip_hash is not null and s.ip_hash = p_ip_hash
    and s.scanned_at > now() - interval '30 seconds') into dup;
  -- Vistas previas de mensajes (WhatsApp, Facebook…) no cuentan como escaneo
  if p_device = 'bot' then dup := true; end if;
  if not dup then
    insert into public.qr_scans(qr_id, company_id, city, region, country, lat, lng, device, os, browser, ip_hash)
    values (q.id, q.company_id, left(p_city, 80), left(p_region, 80), left(p_country, 8), p_lat, p_lng,
      left(p_device, 20), left(p_os, 30), left(p_browser, 30), left(p_ip_hash, 64));
    update public.qr_codes set scan_count = scan_count + 1, last_scan_at = now() where id = q.id;
  end if;
  return jsonb_build_object('kind', q.kind, 'content', q.content, 'target', q.target,
    'company', (select name from public.companies where id = q.company_id));
end $$;
revoke all on function public.qr_hit(text, text, text, text, double precision, double precision, text, text, text, text) from public;
grant execute on function public.qr_hit(text, text, text, text, double precision, double precision, text, text, text, text) to anon, authenticated;

-- Logos del QR Studio (carpeta = id de la compañía)
insert into storage.buckets (id, name, public) values ('qr-logos', 'qr-logos', true) on conflict (id) do nothing;
drop policy if exists qr_logos_read on storage.objects;
create policy qr_logos_read on storage.objects for select using (bucket_id = 'qr-logos');
drop policy if exists qr_logos_write on storage.objects;
create policy qr_logos_write on storage.objects for insert to authenticated
  with check (bucket_id = 'qr-logos' and public.sales_can(((storage.foldername(name))[1])::uuid));
drop policy if exists qr_logos_update on storage.objects;
create policy qr_logos_update on storage.objects for update to authenticated
  using (bucket_id = 'qr-logos' and public.sales_can(((storage.foldername(name))[1])::uuid));
