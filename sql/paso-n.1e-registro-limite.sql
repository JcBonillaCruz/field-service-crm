-- =====================================================================
-- Paso N.1e · Registro: cuántos correos de confirmación se han pedido (límite por conexión y por correo).
-- Solo el servidor la lee y escribe (RLS sin reglas). No guarda el correo ni la conexión: solo su huella. Idempotente.
-- =====================================================================
create table if not exists public.signup_attempts (
  id         bigint generated always as identity primary key,
  ip_hash    text not null,
  email_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.signup_attempts enable row level security;
revoke all on public.signup_attempts from anon, authenticated;
create index if not exists signup_attempts_when on public.signup_attempts (created_at);
