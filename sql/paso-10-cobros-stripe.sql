-- =====================================================================
-- Paso 10 · Cobros en línea con Stripe Connect
--   stripe_accounts  → la cuenta Stripe conectada de cada empresa (estado y opciones)
--   stripe_payments  → cada pago en línea (tarjeta o banco) y su relación con la factura
--   stripe_events    → eventos ya procesados (para no registrar un pago dos veces)
--   sales_payments.stripe_payment_id → el pago de la factura que vino de Stripe (para reembolsar)
-- Todo se escribe desde el servidor (llave de servicio). Los miembros solo leen.
-- =====================================================================

create table if not exists public.stripe_accounts (
  company_id uuid primary key references public.companies(id) on delete cascade,
  account_id text not null unique,
  status text not null default 'pending' check (status in ('pending', 'active', 'restricted')),
  charges_enabled boolean not null default false,
  payouts_enabled boolean not null default false,
  details_submitted boolean not null default false,
  ach_ready boolean not null default false,
  due_count int not null default 0,
  accept_ach boolean not null default true,
  allow_partial boolean not null default false,
  live boolean not null default false,
  connected_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.stripe_accounts enable row level security;
drop policy if exists stripe_accounts_read on public.stripe_accounts;
create policy stripe_accounts_read on public.stripe_accounts for select using (bp_member(company_id));

create table if not exists public.stripe_payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  invoice_id uuid references public.sales_docs(id) on delete set null,
  account_id text not null,
  checkout_session_id text unique,
  payment_intent_id text unique,
  charge_id text,
  amount numeric not null default 0,
  fee numeric not null default 0,
  app_fee numeric not null default 0,
  refunded numeric not null default 0,
  method text,
  last4 text,
  status text not null default 'processing' check (status in ('processing', 'succeeded', 'failed', 'refunded', 'partially_refunded')),
  sales_payment_id uuid references public.sales_payments(id) on delete set null,
  expense_id uuid references public.expenses(id) on delete set null,
  live boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists stripe_payments_company on public.stripe_payments (company_id, created_at desc);
create index if not exists stripe_payments_invoice on public.stripe_payments (invoice_id);
alter table public.stripe_payments enable row level security;
drop policy if exists stripe_payments_read on public.stripe_payments;
create policy stripe_payments_read on public.stripe_payments for select using (sales_can(company_id));

create table if not exists public.stripe_events (
  id text primary key,
  type text not null,
  created_at timestamptz not null default now()
);
alter table public.stripe_events enable row level security;

alter table public.sales_payments add column if not exists stripe_payment_id uuid references public.stripe_payments(id) on delete set null;

-- =====================================================================
-- Paso 10b · Precio con tarjeta (descuento por pagar con banco, Zelle, cheque o efectivo)
--   card_pct      → % del precio con tarjeta (0 = apagado, máximo 3 como Visa)
--   offline_note  → instrucciones de la empresa para Zelle, cheque o efectivo
--   applied       → parte del cobro que se abona a la factura (el resto es la diferencia del precio con tarjeta)
--   card_extra / income_id → la diferencia se anota en Entradas de dinero ("Card price")
-- =====================================================================
alter table public.stripe_accounts add column if not exists card_pct numeric not null default 0 check (card_pct >= 0 and card_pct <= 3);
alter table public.stripe_accounts add column if not exists offline_note text;
alter table public.stripe_payments add column if not exists applied numeric;
alter table public.stripe_payments add column if not exists card_extra numeric not null default 0;
alter table public.stripe_payments add column if not exists income_id uuid references public.other_income(id) on delete set null;

-- =====================================================================
-- Paso 10d · Descuento por pago en efectivo (decisión de Juan, 5 dic 2026)
--   La factura que ve el cliente muestra el precio normal (que ya incluye el costo de la tarjeta).
--   Si paga con banco, Zelle, cheque o efectivo, se le muestra el descuento.
--   sales_docs.card_pct  → % que quedó fijo en esa factura la primera vez que se mostró al cliente (null = sin)
--   sales_docs.card_paid → parte del pago (en precio de efectivo) que entró con tarjeta (sin descuento)
-- =====================================================================
alter table public.sales_docs add column if not exists card_pct numeric;
alter table public.sales_docs add column if not exists card_paid numeric not null default 0;

-- ===== Paso 10h: aviso de pago recibido en vivo =====
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='sales_activity') then
    alter publication supabase_realtime add table public.sales_activity;
  end if;
end $$;
create index if not exists sales_activity_company_actor_created on public.sales_activity (company_id, actor_name, created_at desc);

-- ===== Paso 10k: el tour guiado sale una sola vez por persona (en cualquier aparato) =====
alter table public.profiles add column if not exists tour_done_at timestamptz;
