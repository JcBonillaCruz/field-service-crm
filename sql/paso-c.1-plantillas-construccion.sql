-- =====================================================================
-- Paso C.1 · Módulo Construcción — Plantillas de etapas y de pagos
--   construction_templates = cada plantilla de la compañía (Remodelación completa, Cocina, Baño, Pintura…)
--     kind        : remodeling · painting · cabinets · roofing · flooring · other
--     normal_days : días normales que dura la obra
--     stages      : [{id, name, includes, excludes, who, days, weight}]
--                   who = us · sub · owner · tbd · allowance   ·   weight = % de avance (suma 100)
--     payments    : [{id, percent, trigger, stage_id}]
--                   trigger = sign (al firmar) · stage (al terminar la etapa stage_id)   ·   percent suma 100
-- Al cotizar (Paso C.4) se copia la plantilla y se cambia lo que se quiera en esa cotización.
-- Ven: todos los de la compañía. Escriben: dueño, manager y oficina.
-- =====================================================================

create table if not exists public.construction_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  kind text not null default 'remodeling'
    check (kind in ('remodeling', 'painting', 'cabinets', 'roofing', 'flooring', 'other')),
  normal_days int not null default 0 check (normal_days >= 0),
  stages jsonb not null default '[]'::jsonb check (jsonb_typeof(stages) = 'array'),
  payments jsonb not null default '[]'::jsonb check (jsonb_typeof(payments) = 'array'),
  position int not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists construction_templates_company_idx on public.construction_templates(company_id, kind, position);

alter table public.construction_templates enable row level security;

drop policy if exists construction_templates_select on public.construction_templates;
create policy construction_templates_select on public.construction_templates for select
  using (public.is_company_member(company_id));
drop policy if exists construction_templates_insert on public.construction_templates;
create policy construction_templates_insert on public.construction_templates for insert
  with check (public.sales_can(company_id));
drop policy if exists construction_templates_update on public.construction_templates;
create policy construction_templates_update on public.construction_templates for update
  using (public.sales_can(company_id)) with check (public.sales_can(company_id));
drop policy if exists construction_templates_delete on public.construction_templates;
create policy construction_templates_delete on public.construction_templates for delete
  using (public.sales_can(company_id));

create or replace function public.construction_templates_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists construction_templates_touch on public.construction_templates;
create trigger construction_templates_touch before update on public.construction_templates
  for each row execute function public.construction_templates_touch();

-- Paso C.1b: tipo "construction" (Construcción completa / obra nueva) va primero
alter table public.construction_templates drop constraint if exists construction_templates_kind_check;
alter table public.construction_templates add constraint construction_templates_kind_check
  check (kind in ('construction', 'remodeling', 'painting', 'cabinets', 'roofing', 'flooring', 'other'));
