-- =====================================================================
-- Paso C.7 · Módulo Construcción — Costo vs presupuesto por etapa + Subcontratistas → Gastos
--   construction_project_costs.stage_budgets = presupuesto de cada etapa { "<stage_id>": 1234.50 }
--     (si una etapa no tiene, la app reparte el costo estimado según el peso de la etapa)
--   construction_subcontracts = cada subcontratista de un proyecto: empresa, oficio, etapas que hace,
--     su cotización # y su factura #, lo que TE COBRA (cost) y lo que COBRAS TÚ por eso (price),
--     estado y fechas. SOLO dueño y manager (el cliente y la oficina no lo ven).
--   expenses.project_id / stage_id / subcontract_id = gastos ligados a la obra y a su etapa.
--     Los pagos a un subcontratista SON gastos (categoría "Subcontractors", mano de obra): van a
--     Gastos solos y cuentan en la ganancia del cliente y de la empresa.
-- =====================================================================

alter table public.construction_project_costs add column if not exists stage_budgets jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.construction_project_costs add constraint construction_project_costs_budgets_chk check (jsonb_typeof(stage_budgets) = 'object');
exception when duplicate_object then null; end $$;

create table if not exists public.construction_subcontracts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.construction_projects(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  trade text,
  stage_ids jsonb not null default '[]'::jsonb check (jsonb_typeof(stage_ids) = 'array'),
  quote_ref text,
  invoice_ref text,
  cost numeric(14,2) not null default 0 check (cost >= 0),   -- lo que el sub te cobra
  price numeric(14,2) not null default 0 check (price >= 0), -- lo que tú le cobras al cliente por ese trabajo
  status text not null default 'wait' check (status in ('wait', 'run', 'done')),
  start_date date,
  due_date date,
  done_at date,
  phone text,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists construction_subcontracts_project_idx on public.construction_subcontracts(project_id);
create index if not exists construction_subcontracts_company_idx on public.construction_subcontracts(company_id, status);

alter table public.construction_subcontracts enable row level security;
drop policy if exists construction_subcontracts_all on public.construction_subcontracts;
create policy construction_subcontracts_all on public.construction_subcontracts for all
  using (exists (select 1 from public.company_members m where m.company_id = construction_subcontracts.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager')))
  with check (exists (select 1 from public.company_members m where m.company_id = construction_subcontracts.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager'))
    and exists (select 1 from public.construction_projects p where p.id = project_id and p.company_id = construction_subcontracts.company_id));

create or replace function public.construction_subcontracts_before() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.company_id := old.company_id; new.project_id := old.project_id; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists construction_subcontracts_before on public.construction_subcontracts;
create trigger construction_subcontracts_before before insert or update on public.construction_subcontracts
  for each row execute function public.construction_subcontracts_before();

-- Gastos ligados a la obra
alter table public.expenses add column if not exists project_id uuid references public.construction_projects(id) on delete set null;
alter table public.expenses add column if not exists stage_id text;
alter table public.expenses add column if not exists subcontract_id uuid references public.construction_subcontracts(id) on delete set null;
create index if not exists expenses_project_idx on public.expenses(project_id) where project_id is not null;
create index if not exists expenses_subcontract_idx on public.expenses(subcontract_id) where subcontract_id is not null;
