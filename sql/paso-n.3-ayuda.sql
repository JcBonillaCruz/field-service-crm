-- =====================================================================
-- Paso N.3 · Ayuda dentro de la app: tickets y sugerencias, con conversación.
-- Solo el servidor escribe; cada persona ve lo suyo por /api/support. Solo agrega columnas y una tabla. Idempotente.
-- =====================================================================
alter table public.support_requests
  add column if not exists company_id uuid references public.companies(id) on delete set null,
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists kind text not null default 'ticket',
  add column if not exists page text,
  add column if not exists lang text,
  add column if not exists updated_at timestamptz not null default now();
alter table public.support_requests drop constraint if exists support_requests_status_check;
alter table public.support_requests add constraint support_requests_status_check check (status in ('open', 'answered', 'closed', 'planned', 'done', 'declined'));
alter table public.support_requests drop constraint if exists support_requests_kind_check;
alter table public.support_requests add constraint support_requests_kind_check check (kind in ('ticket', 'idea'));
create index if not exists support_requests_user on public.support_requests (user_id, updated_at desc);
create index if not exists support_requests_company on public.support_requests (company_id);

create table if not exists public.support_messages (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references public.support_requests(id) on delete cascade,
  from_admin  boolean not null default false,
  author_name text,
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists support_messages_request on public.support_messages (request_id, created_at);
alter table public.support_messages enable row level security;
alter table public.support_requests enable row level security;
revoke all on public.support_messages, public.support_requests from anon, authenticated; -- solo el servidor

-- La campanita avisa cuando BrightPro contesta
alter table public.job_notices drop constraint if exists job_notices_kind_check;
alter table public.job_notices add constraint job_notices_kind_check check (kind in ('message', 'finished', 'customer_reply', 'agenda', 'rescheduled', 'part_used', 'assigned', 'resumed', 'on_hold',
  'after_hours', 'phase_blocked', 'paused', 'on_my_way', 'cancelled', 'unassigned', 'started', 'lead', 'route', 'cabinet_design', 'stage_check', 'seo_client', 'support'));

-- Marcar un aviso como leído no es cambiar información: también se puede con la cuenta vencida
drop trigger if exists aaa_plan_guard on public.job_notices;
drop trigger if exists aaa_plan_guard on public.notification_reads;
