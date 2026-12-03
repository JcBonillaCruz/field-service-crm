-- Paso 7.2 · Revisión de la casa antes de cotizar (walkthrough) — módulo Limpieza.
-- Una revisión por visita a la casa: cliente, dirección, tamaño, cuartos con nivel de suciedad,
-- extras que hacen falta, notas y fotos. Lo marcado sugiere los renglones de la cotización.

create table if not exists public.cleaning_walkthroughs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  address_id uuid references public.customer_addresses(id) on delete set null,
  customer_name text not null default '',
  site_label text,
  service text not null default 'regular',
  sqft numeric not null default 0,
  beds numeric not null default 0,
  baths numeric not null default 0,
  rooms jsonb not null default '[]'::jsonb,      -- [{id, kind, name, level, extras[], note, photos[]}]
  notes text,
  suggested_lines jsonb not null default '[]'::jsonb,
  suggested_total numeric not null default 0,
  quote_id uuid references public.sales_docs(id) on delete set null,
  created_by uuid default auth.uid(),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cleaning_walkthroughs_company_idx on public.cleaning_walkthroughs (company_id, created_at desc);

alter table public.cleaning_walkthroughs enable row level security;
drop policy if exists walkthroughs_office on public.cleaning_walkthroughs;
create policy walkthroughs_office on public.cleaning_walkthroughs for all
  using (public.job_can_manage(company_id)) with check (public.job_can_manage(company_id));

-- Fotos: bucket job-photos, carpeta walkthroughs/<empresa>/<revisión>/foto.webp
drop policy if exists walkthrough_photos_read on storage.objects;
create policy walkthrough_photos_read on storage.objects for select
  using (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'walkthroughs'
         and exists (select 1 from public.companies c where c.id::text = (storage.foldername(name))[2] and public.job_can_manage(c.id)));
drop policy if exists walkthrough_photos_upload on storage.objects;
create policy walkthrough_photos_upload on storage.objects for insert
  with check (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'walkthroughs'
              and exists (select 1 from public.companies c where c.id::text = (storage.foldername(name))[2] and public.job_can_manage(c.id)));
drop policy if exists walkthrough_photos_remove on storage.objects;
create policy walkthrough_photos_remove on storage.objects for delete
  using (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'walkthroughs'
         and exists (select 1 from public.companies c where c.id::text = (storage.foldername(name))[2] and public.job_can_manage(c.id)));
