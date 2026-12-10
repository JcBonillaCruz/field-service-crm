-- =====================================================================
-- Paso QR.2 · Colores de marca oficiales + respaldo/importación de códigos QR
--   · brand_colors: los colores que manda el diseñador (nombre, HEX y su CMYK oficial),
--     para escogerlos con un toque y para que la hoja de imprenta use el CMYK exacto.
--   · qr_import: mete un código exportado (archivo .bpqr) con el MISMO enlace corto,
--     su diseño y su historial de escaneos (ej. de beta a producción).
-- Correr DESPUÉS de paso-qr.1.
-- =====================================================================

create table if not exists public.brand_colors (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null default '',
  hex text not null check (hex ~* '^#[0-9a-f]{6}$'),
  cmyk text, -- "100, 89, 36, 30" tal como lo da el diseñador
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists brand_colors_company_idx on public.brand_colors(company_id, position);
alter table public.brand_colors enable row level security;
drop policy if exists brand_colors_all on public.brand_colors;
create policy brand_colors_all on public.brand_colors for all using (public.sales_can(company_id)) with check (public.sales_can(company_id));

-- Importar un código (con su enlace corto) y sus escaneos. Si el código ya existe en ESTA empresa, se actualiza.
create or replace function public.qr_import(p_company uuid, p_rec jsonb, p_scans jsonb default '[]'::jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_owner uuid; v_code text := lower(regexp_replace(coalesce(p_rec->>'code', ''), '[^a-z0-9]', '', 'gi'));
begin
  if not public.sales_can(p_company) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if length(v_code) < 4 then raise exception 'bad_code'; end if;
  select id, company_id into v_id, v_owner from public.qr_codes where code = v_code;
  if v_id is not null and v_owner <> p_company then raise exception 'code_taken'; end if;
  if v_id is null then
    insert into public.qr_codes(company_id, code, name, kind, dynamic, content, target, design, created_at)
    values (p_company, v_code, coalesce(p_rec->>'name', ''), coalesce(p_rec->>'kind', 'url'), coalesce((p_rec->>'dynamic')::boolean, true),
      coalesce(p_rec->'content', '{}'::jsonb), coalesce(p_rec->>'target', ''), coalesce(p_rec->'design', '{}'::jsonb),
      coalesce((p_rec->>'created_at')::timestamptz, now()))
    returning id into v_id;
  else
    update public.qr_codes set name = coalesce(p_rec->>'name', name), kind = coalesce(p_rec->>'kind', kind),
      dynamic = coalesce((p_rec->>'dynamic')::boolean, dynamic), content = coalesce(p_rec->'content', content),
      target = coalesce(p_rec->>'target', target), design = coalesce(p_rec->'design', design), deleted_at = null
    where id = v_id;
  end if;
  insert into public.qr_scans(qr_id, company_id, scanned_at, city, region, country, lat, lng, device, os, browser, ip_hash)
  select v_id, p_company, (s->>'scanned_at')::timestamptz, s->>'city', s->>'region', s->>'country',
    (s->>'lat')::double precision, (s->>'lng')::double precision, s->>'device', s->>'os', s->>'browser', s->>'ip_hash'
  from jsonb_array_elements(coalesce(p_scans, '[]'::jsonb)) s
  where (s->>'scanned_at') is not null
    and not exists (select 1 from public.qr_scans x where x.qr_id = v_id and x.scanned_at = (s->>'scanned_at')::timestamptz);
  update public.qr_codes q set scan_count = (select count(*) from public.qr_scans where qr_id = v_id and coalesce(device, '') <> 'bot'),
    last_scan_at = (select max(scanned_at) from public.qr_scans where qr_id = v_id)
  where q.id = v_id;
  return v_id;
end $$;
grant execute on function public.qr_import(uuid, jsonb, jsonb) to authenticated;
