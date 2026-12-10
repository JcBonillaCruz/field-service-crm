-- =====================================================================
-- Paso C.9b · El cliente revisa y firma el diseño de gabinetes desde su teléfono
--   La oficina manda un enlace (/design/<token>) por correo, texto, WhatsApp o lo copia.
--   El cliente ve medidas, especificaciones, planos/fotos y (si se escoge) el precio; firma o pide cambios.
--   Al firmar: diseño aprobado (firmado por enlace) y aviso a la campana + teléfono de la oficina.
--   La firma en persona (en la tablet / compu) sigue igual.
-- Correr DESPUÉS de paso-c.9.
-- =====================================================================

alter table public.cabinet_orders add column if not exists share_token text;
alter table public.cabinet_orders add column if not exists design_show_price boolean not null default true;
alter table public.cabinet_orders add column if not exists design_sent_at timestamptz;
alter table public.cabinet_orders add column if not exists design_sent_to text;
alter table public.cabinet_orders add column if not exists design_sent_via text;
alter table public.cabinet_orders add column if not exists design_viewed_at timestamptz;
alter table public.cabinet_orders add column if not exists design_signed_via text check (design_signed_via is null or design_signed_via in ('in_person', 'link'));
alter table public.cabinet_orders add column if not exists design_change_note text;
alter table public.cabinet_orders add column if not exists design_change_at timestamptz;
create unique index if not exists cabinet_orders_token_uq on public.cabinet_orders(share_token) where share_token is not null;

-- Crea (o reutiliza) el enlace y marca el diseño como enviado. Solo dueño / manager / oficina.
create or replace function public.cabinet_design_send(p_order uuid, p_to text default null, p_via text default 'link', p_show_price boolean default true)
returns text
language plpgsql security definer set search_path = public as $$
declare o public.cabinet_orders; tok text;
begin
  select * into o from public.cabinet_orders where id = p_order;
  if o.id is null or not public.sales_can(o.company_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  tok := coalesce(o.share_token, replace(gen_random_uuid()::text, '-', '') || substr(md5(random()::text), 1, 8));
  update public.cabinet_orders set
    share_token = tok, design_show_price = coalesce(p_show_price, true),
    design_status = case when design_status = 'approved' then design_status else 'sent' end,
    design_sent_at = now(), design_sent_to = nullif(trim(coalesce(p_to, '')), ''), design_sent_via = coalesce(p_via, 'link')
  where id = p_order;
  return tok;
end $$;
grant execute on function public.cabinet_design_send(uuid, text, text, boolean) to authenticated;

-- Avisos a la campana: ahora pueden llevar su propio enlace (ej. a la orden de gabinetes)
alter table public.job_notices add column if not exists href text;
alter table public.job_notices drop constraint if exists job_notices_kind_check;
alter table public.job_notices add constraint job_notices_kind_check check (kind = any (array[
  'message', 'finished', 'customer_reply', 'agenda', 'rescheduled', 'part_used', 'assigned', 'resumed', 'on_hold', 'after_hours',
  'phase_blocked', 'paused', 'on_my_way', 'cancelled', 'unassigned', 'started', 'lead', 'route', 'cabinet_design']));

-- Firma en persona: queda marcada como "en persona"
update public.cabinet_orders set design_signed_via = 'in_person' where design_status = 'approved' and design_signed_via is null;
