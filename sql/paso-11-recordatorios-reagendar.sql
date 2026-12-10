-- =====================================================================
-- Paso 11.1 + 11.2 · Recordatorios configurables y reagendar en línea
-- 11.1: el recordatorio puede salir 1, 2, 3, 5 o 7 días antes, más un segundo recordatorio opcional (1, 2 o 3 días antes).
-- 11.2: el cliente escoge la nueva fecha y hora en un calendario; queda guardada en la visita hasta que la oficina la acepta.
-- Se puede correr dos veces sin problema.
-- =====================================================================

-- 11.1 · Días del recordatorio
alter table public.job_settings drop constraint if exists job_settings_cn_days_check;
alter table public.job_settings add constraint job_settings_cn_days_check check (cn_reminder_days in (1, 2, 3, 5, 7));

alter table public.job_settings add column if not exists cn_reminder2_days integer;
alter table public.job_settings drop constraint if exists job_settings_cn_days2_check;
alter table public.job_settings add constraint job_settings_cn_days2_check
  check (cn_reminder2_days is null or (cn_reminder2_days in (1, 2, 3) and cn_reminder2_days < cn_reminder_days));

-- 11.2 · ¿El cliente puede escoger la nueva fecha él mismo? (encendido de inicio)
alter table public.job_settings add column if not exists cn_resched_online boolean not null default true;

alter table public.job_visits add column if not exists reminder2_sent_at timestamptz;
alter table public.job_visits add column if not exists requested_start timestamptz;
alter table public.job_visits add column if not exists requested_end timestamptz;

-- Si la visita cambia de fecha, se borra todo lo del cliente (respuesta, fecha pedida y los dos recordatorios)
create or replace function public.job_visits_customer_reset() returns trigger
language plpgsql as $$
begin
  if new.starts_at is distinct from old.starts_at then
    new.customer_reply := null;
    new.customer_reply_at := null;
    new.customer_reply_note := null;
    new.reminder_sent_at := null;
    new.reminder2_sent_at := null;
    new.requested_start := null;
    new.requested_end := null;
    new.eta_at := null;
  end if;
  return new;
end $$;

create index if not exists job_visits_resched_idx on public.job_visits (company_id) where customer_reply = 'reschedule';
