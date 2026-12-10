-- =====================================================================
-- Paso C.11b · Construcción — Material por etapa
--   construction_stage_materials = material de cada etapa del proyecto:
--     · escrito a mano o de un recibo escaneado
--         kind 'initial' = Material inicial (detalle de lo que ya va en el costo estimado de material; no suma)
--         kind 'new'     = Gasto nuevo (crea su gasto real en Gastos, ligado al proyecto y la etapa → suma en Costo vs. presupuesto)
--     · del inventario (item_id): al "Sacar" se descuenta de la bodega (inv_move 'use'); lo sacado suma al gastado de la etapa.
--   Solo dueño y manager (igual que Costo vs. presupuesto).
-- Correr DESPUÉS de paso-c.11a.
-- =====================================================================

create table if not exists public.construction_stage_materials (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.construction_projects(id) on delete cascade,
  stage_id text not null,
  item_id uuid references public.items(id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  unit text,
  qty numeric(12,2) not null default 1 check (qty >= 0),
  unit_cost numeric(12,2) not null default 0,
  used_qty numeric(12,2) not null default 0 check (used_qty >= 0),
  kind text not null default 'new' check (kind in ('initial', 'new')),
  expense_id uuid references public.expenses(id) on delete set null,
  vendor text,
  position int not null default 0,
  created_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists construction_stage_materials_project_idx on public.construction_stage_materials(project_id, stage_id, position);

alter table public.construction_stage_materials enable row level security;
drop policy if exists construction_stage_materials_all on public.construction_stage_materials;
create policy construction_stage_materials_all on public.construction_stage_materials for all
  using (exists (select 1 from public.company_members m where m.company_id = construction_stage_materials.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager')))
  with check (exists (select 1 from public.company_members m where m.company_id = construction_stage_materials.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager'))
    and exists (select 1 from public.construction_projects p where p.id = project_id and p.company_id = construction_stage_materials.company_id));

grant select, insert, update, delete on public.construction_stage_materials to authenticated;
