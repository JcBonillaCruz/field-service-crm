-- =====================================================================
-- Paso 10.8 · Alertas en el teléfono para el panel de admin (app "BrightPro Admin")
-- Cada teléfono/computadora donde el super admin activó alertas. Solo el servidor la usa.
-- =====================================================================
create table if not exists public.admin_push_subscriptions (
  endpoint text primary key,
  email text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
alter table public.admin_push_subscriptions enable row level security;
