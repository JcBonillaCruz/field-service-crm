-- =====================================================================
-- Paso 10.6 · Ayudar a conectar Stripe (panel de admin)
--   stripe_invites            → enlaces de registro que el super admin manda al dueño (texto/WhatsApp) o abre con él.
--                                El enlace solo lleva al registro hospedado por Stripe; BrightPro nunca ve SSN ni banco.
--   stripe_accounts.due_items → lo que Stripe le está pidiendo al dueño (texto de Stripe), para verlo en el panel.
-- Solo el servidor (llave de servicio) lee y escribe stripe_invites.
-- =====================================================================
create table if not exists public.stripe_invites (
  token text primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  lang text not null default 'es' check (lang in ('es', 'en')),
  created_by text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  revoked_at timestamptz,
  opened_at timestamptz,
  last_opened_at timestamptz,
  open_count int not null default 0
);
create index if not exists stripe_invites_company on public.stripe_invites (company_id, created_at desc);
alter table public.stripe_invites enable row level security;

alter table public.stripe_accounts add column if not exists due_items jsonb not null default '[]'::jsonb;
