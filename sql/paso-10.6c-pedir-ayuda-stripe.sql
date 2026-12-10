-- =====================================================================
-- Paso 10.6c · El dueño pide ayuda para conectar Stripe (Ajustes → Pagos en línea)
-- Llega por correo a soporte y se ve en /admin (ficha de la compañía y Cobros en línea).
-- Solo el servidor (llave de servicio) lee y escribe esta tabla.
-- =====================================================================
create table if not exists public.stripe_help_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid,
  name text,
  email text,
  phone text,
  best_time text,
  note text,
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by text
);
create index if not exists stripe_help_requests_company on public.stripe_help_requests (company_id, created_at desc);
alter table public.stripe_help_requests enable row level security;
