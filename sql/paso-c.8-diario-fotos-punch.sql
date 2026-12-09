-- =====================================================================
-- Paso C.8 · Diario de obra, fotos por etapa (y en la orden de cambio), punch list y quejas
--   construction_logs   = un registro por obra y por día: clima, quién trabajó y horas, qué se hizo,
--                         material que llegó, problemas. Lo llena cualquiera del equipo (también el técnico).
--   construction_photos = fotos de la obra ligadas a etapa / diario / orden de cambio / punch.
--                         Archivo en el bucket job-photos: construction/<empresa>/<obra>/<id>.webp
--   construction_punch  = quejas del cliente y punch list (pendientes para entregar). Solo oficina.
-- =====================================================================

-- Cualquier miembro activo de la empresa (dueño, manager, oficina o técnico)
create or replace function public.construction_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.company_members m where m.company_id = cid and m.user_id = auth.uid() and m.is_active);
$$;

-- ---------- Diario de obra ----------
create table if not exists public.construction_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.construction_projects(id) on delete cascade,
  log_date date not null default current_date,
  weather text,
  stage_id text,
  crew jsonb not null default '[]'::jsonb,
  work_done text,
  materials text,
  problems text,
  author_id uuid default auth.uid(),
  author_name text,
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists construction_logs_day_uq on public.construction_logs(project_id, log_date);
create index if not exists construction_logs_company_idx on public.construction_logs(company_id, log_date desc);
alter table public.construction_logs enable row level security;
drop policy if exists construction_logs_select on public.construction_logs;
create policy construction_logs_select on public.construction_logs for select using (public.construction_member(company_id));
drop policy if exists construction_logs_insert on public.construction_logs;
create policy construction_logs_insert on public.construction_logs for insert with check (
  public.construction_member(company_id)
  and exists (select 1 from public.construction_projects p where p.id = project_id and p.company_id = construction_logs.company_id));
drop policy if exists construction_logs_update on public.construction_logs;
create policy construction_logs_update on public.construction_logs for update
  using (public.construction_member(company_id)) with check (public.construction_member(company_id));
drop policy if exists construction_logs_delete on public.construction_logs;
create policy construction_logs_delete on public.construction_logs for delete
  using (public.sales_can(company_id) or author_id = auth.uid());

-- ---------- Quejas y punch list ----------
create table if not exists public.construction_punch (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.construction_projects(id) on delete cascade,
  kind text not null default 'punch' check (kind in ('complaint', 'punch')),
  title text not null check (length(trim(title)) > 0),
  detail text,
  stage_id text,
  responsible text,
  status text not null default 'open' check (status in ('open', 'fixing', 'done')),
  reported_on date not null default current_date,
  resolved_on date,
  created_by uuid default auth.uid(),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists construction_punch_project_idx on public.construction_punch(project_id);
create index if not exists construction_punch_company_idx on public.construction_punch(company_id, status);
alter table public.construction_punch enable row level security;
drop policy if exists construction_punch_all on public.construction_punch;
create policy construction_punch_all on public.construction_punch for all
  using (public.sales_can(company_id))
  with check (public.sales_can(company_id)
    and exists (select 1 from public.construction_projects p where p.id = project_id and p.company_id = construction_punch.company_id));

-- ---------- Fotos ----------
create table if not exists public.construction_photos (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.construction_projects(id) on delete cascade,
  path text not null,
  caption text,
  stage_id text,
  log_id uuid references public.construction_logs(id) on delete set null,
  punch_id uuid references public.construction_punch(id) on delete set null,
  co_doc_id uuid references public.sales_docs(id) on delete set null,
  taken_on date not null default current_date,
  uploaded_by uuid default auth.uid(),
  uploaded_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists construction_photos_project_idx on public.construction_photos(project_id, created_at desc);
create index if not exists construction_photos_co_idx on public.construction_photos(co_doc_id);
alter table public.construction_photos enable row level security;
drop policy if exists construction_photos_select on public.construction_photos;
create policy construction_photos_select on public.construction_photos for select using (public.construction_member(company_id));
drop policy if exists construction_photos_insert on public.construction_photos;
create policy construction_photos_insert on public.construction_photos for insert with check (
  public.construction_member(company_id)
  and exists (select 1 from public.construction_projects p where p.id = project_id and p.company_id = construction_photos.company_id));
drop policy if exists construction_photos_update on public.construction_photos;
create policy construction_photos_update on public.construction_photos for update
  using (public.sales_can(company_id) or uploaded_by = auth.uid()) with check (public.construction_member(company_id));
drop policy if exists construction_photos_delete on public.construction_photos;
create policy construction_photos_delete on public.construction_photos for delete
  using (public.sales_can(company_id) or uploaded_by = auth.uid());

-- La empresa no se cambia; updated_at al día
create or replace function public.construction_c8_before() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.company_id := old.company_id; new.project_id := old.project_id; end if;
  if tg_table_name <> 'construction_photos' then new.updated_at := now(); end if;
  return new;
end $$;
drop trigger if exists construction_logs_before on public.construction_logs;
create trigger construction_logs_before before insert or update on public.construction_logs for each row execute function public.construction_c8_before();
drop trigger if exists construction_punch_before on public.construction_punch;
create trigger construction_punch_before before insert or update on public.construction_punch for each row execute function public.construction_c8_before();
drop trigger if exists construction_photos_before on public.construction_photos;
create trigger construction_photos_before before insert or update on public.construction_photos for each row execute function public.construction_c8_before();

-- El técnico no ve proyectos (dinero): solo nombre y etapas de las obras abiertas, para llenar el diario
create or replace function public.construction_diary_projects(p_company uuid)
returns table (id uuid, number int, name text, status text, stages jsonb)
language sql stable security definer set search_path = public as $$
  select p.id, p.number::int, p.name, p.status,
    coalesce((select jsonb_agg(jsonb_build_object('id', s->>'id', 'name', s->>'name', 'status', s->>'status')) from jsonb_array_elements(p.stages) s), '[]'::jsonb)
  from public.construction_projects p
  where p.company_id = p_company and public.construction_member(p_company) and p.status in ('active', 'paused')
  order by p.created_at desc;
$$;
grant execute on function public.construction_diary_projects(uuid) to authenticated;

-- Archivos: job-photos/construction/<empresa>/<obra>/<id>.webp
drop policy if exists construction_photos_read on storage.objects;
create policy construction_photos_read on storage.objects for select
  using (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'construction'
         and exists (select 1 from public.companies c where c.id::text = (storage.foldername(objects.name))[2] and public.construction_member(c.id)));
drop policy if exists construction_photos_upload on storage.objects;
create policy construction_photos_upload on storage.objects for insert
  with check (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'construction'
              and exists (select 1 from public.companies c where c.id::text = (storage.foldername(objects.name))[2] and public.construction_member(c.id)));
drop policy if exists construction_photos_remove on storage.objects;
create policy construction_photos_remove on storage.objects for delete
  using (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'construction'
         and exists (select 1 from public.companies c where c.id::text = (storage.foldername(objects.name))[2]
                     and (public.sales_can(c.id) or (public.construction_member(c.id) and objects.owner_id = auth.uid()::text))));
