-- =====================================================================
-- Paso C.7b · Tu lista de subcontratistas (se crean una vez y se escogen en cada proyecto)
--   construction_vendors = empresa, oficio (hvac, plumbing, electrical, insulation, drywall, framing,
--   demolition, protection…), teléfono, correo, nota. SOLO dueño y manager.
--   construction_subcontracts.vendor_id = de qué empresa de tu lista es ese trabajo.
-- =====================================================================
create table if not exists public.construction_vendors (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  trade text,
  phone text,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists construction_vendors_name_uq on public.construction_vendors(company_id, lower(trim(name)));
alter table public.construction_vendors enable row level security;
drop policy if exists construction_vendors_all on public.construction_vendors;
create policy construction_vendors_all on public.construction_vendors for all
  using (exists (select 1 from public.company_members m where m.company_id = construction_vendors.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager')))
  with check (exists (select 1 from public.company_members m where m.company_id = construction_vendors.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager')));
create or replace function public.construction_vendors_before() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.company_id := old.company_id; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists construction_vendors_before on public.construction_vendors;
create trigger construction_vendors_before before insert or update on public.construction_vendors
  for each row execute function public.construction_vendors_before();

alter table public.construction_subcontracts add column if not exists vendor_id uuid references public.construction_vendors(id) on delete set null;
create index if not exists construction_subcontracts_vendor_idx on public.construction_subcontracts(vendor_id);

-- Los subs que ya existían pasan a la lista
insert into public.construction_vendors (company_id, name, trade, phone, email)
select distinct on (s.company_id, lower(trim(s.name))) s.company_id, trim(s.name), s.trade, s.phone, s.email
from public.construction_subcontracts s where s.vendor_id is null
on conflict do nothing;
update public.construction_subcontracts s set vendor_id = v.id
from public.construction_vendors v where s.vendor_id is null and v.company_id = s.company_id and lower(trim(v.name)) = lower(trim(s.name));
