-- =====================================================================
-- Paso C.2 · Módulo Construcción — Proyectos (pantalla 2 del diseño aprobado)
--   construction_projects = cada obra: cliente, dirección del trabajo, contrato, fechas,
--     stages   : [{id, name, includes, excludes, who, days, weight,          ← copiado de la plantilla
--                  status, progress, start, end, crew, note, done_at}]       ← avance real de la obra
--                  status = wait · run · stop · done   ·   progress 0–100   ·   start/end = 'yyyy-mm-dd'
--     payments : [{id, percent, trigger, stage_id, paid_at, paid_amount, invoice_id}]
--                  trigger = sign · stage   ·   lo cobrado se llena en el Paso C.3 (factura de avance)
--   construction_project_costs = costo estimado (interno): SOLO dueño y manager lo ven.
-- Ven y escriben proyectos: dueño, manager y oficina. Los técnicos no.
-- =====================================================================

create table if not exists public.construction_projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  number int not null default 0,
  name text not null check (length(trim(name)) > 0),
  customer_id uuid references public.customers(id) on delete set null,
  address_id uuid references public.customer_addresses(id) on delete set null,
  template_id uuid references public.construction_templates(id) on delete set null,
  quote_id uuid,
  kind text not null default 'remodeling'
    check (kind in ('construction', 'remodeling', 'painting', 'cabinets', 'roofing', 'flooring', 'other')),
  status text not null default 'active' check (status in ('active', 'paused', 'done', 'cancelled')),
  reference text,
  start_date date not null default current_date,
  end_date date,
  contract_amount numeric(14,2) not null default 0 check (contract_amount >= 0),
  notes text,
  stages jsonb not null default '[]'::jsonb check (jsonb_typeof(stages) = 'array'),
  payments jsonb not null default '[]'::jsonb check (jsonb_typeof(payments) = 'array'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists construction_projects_company_idx on public.construction_projects(company_id, status, start_date desc);
create index if not exists construction_projects_customer_idx on public.construction_projects(customer_id);

alter table public.construction_projects enable row level security;
drop policy if exists construction_projects_select on public.construction_projects;
create policy construction_projects_select on public.construction_projects for select using (public.sales_can(company_id));
drop policy if exists construction_projects_insert on public.construction_projects;
create policy construction_projects_insert on public.construction_projects for insert with check (public.sales_can(company_id));
drop policy if exists construction_projects_update on public.construction_projects;
create policy construction_projects_update on public.construction_projects for update
  using (public.sales_can(company_id)) with check (public.sales_can(company_id));
drop policy if exists construction_projects_delete on public.construction_projects;
create policy construction_projects_delete on public.construction_projects for delete
  using (exists (select 1 from public.company_members m where m.company_id = construction_projects.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager')));

-- Número de proyecto (P-0001…) por compañía + updated_at
create or replace function public.construction_projects_before() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('cproj:' || new.company_id::text));
    select coalesce(max(p.number), 0) + 1 into new.number from public.construction_projects p where p.company_id = new.company_id;
    new.created_by := coalesce(new.created_by, auth.uid());
  else
    new.number := old.number;
    new.company_id := old.company_id;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists construction_projects_before on public.construction_projects;
create trigger construction_projects_before before insert or update on public.construction_projects
  for each row execute function public.construction_projects_before();

-- Costo estimado: interno, solo dueño y manager (la oficina no lo ve)
create table if not exists public.construction_project_costs (
  project_id uuid primary key references public.construction_projects(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  est_cost numeric(14,2) not null default 0 check (est_cost >= 0),
  updated_at timestamptz not null default now()
);
alter table public.construction_project_costs enable row level security;
drop policy if exists construction_project_costs_all on public.construction_project_costs;
create policy construction_project_costs_all on public.construction_project_costs for all
  using (exists (select 1 from public.company_members m where m.company_id = construction_project_costs.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager')))
  with check (exists (select 1 from public.company_members m where m.company_id = construction_project_costs.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager'))
    and exists (select 1 from public.construction_projects p where p.id = project_id and p.company_id = construction_project_costs.company_id));
