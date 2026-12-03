-- Paso 7.1b · Precios de la calculadora de limpieza (por empresa). Mismos permisos que el catálogo.
-- PENDIENTE: se intentó aplicar en brightpro-beta el 2 dic 2026 de noche; Supabase pidió confirmación y no hubo respuesta.
create table if not exists public.cleaning_prices (
  company_id uuid primary key references public.companies(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by_name text
);
alter table public.cleaning_prices enable row level security;
drop policy if exists cleaning_prices_select on public.cleaning_prices;
drop policy if exists cleaning_prices_insert on public.cleaning_prices;
drop policy if exists cleaning_prices_update on public.cleaning_prices;
create policy cleaning_prices_select on public.cleaning_prices for select using (catalog_can(company_id, false));
create policy cleaning_prices_insert on public.cleaning_prices for insert with check (catalog_can(company_id, true));
create policy cleaning_prices_update on public.cleaning_prices for update using (catalog_can(company_id, true)) with check (catalog_can(company_id, true));
grant select, insert, update on public.cleaning_prices to authenticated;
