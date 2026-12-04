-- =====================================================================
-- Paso 7.7 · Reporte para el cliente
-- • El reporte de servicio se puede mandar SOLO (sin la factura): por correo, Text, WhatsApp o enlace.
-- • Enlace público /report/<token>: el cliente lo ve como hojas de papel y lo descarga, sin cuenta.
--   La primera vez que lo abre queda "Visto" en el historial y le suena el teléfono a la oficina.
-- • Si el reporte se mandó con la factura, el enlace de la factura muestra el botón "Reporte de servicio".
-- • Ajustes de Trabajos → Reporte para el cliente: plantilla, color y qué incluir de fábrica para la empresa,
--   y si la casilla "Incluir el reporte" sale marcada al mandar la factura.
-- • Arreglo: las fotos de la revisión de la casa (walkthrough) no se podían subir/ver (la regla leía mal la carpeta).
-- Idempotente.
-- =====================================================================

-- 1) Ajustes por empresa
alter table public.job_settings add column if not exists report_defaults jsonb;
alter table public.job_settings add column if not exists report_with_invoice boolean not null default false;

-- 2) Historial: enlace, archivo y si el cliente lo vio
alter table public.job_service_reports add column if not exists share_token text;
alter table public.job_service_reports add column if not exists file_path text;
alter table public.job_service_reports add column if not exists channel text;
alter table public.job_service_reports add column if not exists viewed_at timestamptz;
alter table public.job_service_reports add column if not exists last_viewed_at timestamptz;
alter table public.job_service_reports add column if not exists view_count integer not null default 0;
create unique index if not exists job_service_reports_token on public.job_service_reports(share_token) where share_token is not null;
create index if not exists job_service_reports_invoice on public.job_service_reports(invoice_id, created_at desc) where invoice_id is not null;
alter table public.job_service_reports drop constraint if exists job_service_reports_action_check;
alter table public.job_service_reports add constraint job_service_reports_action_check
  check (action in ('saved', 'sent', 'downloaded', 'printed', 'shared'));

-- 3) Carpeta privada para los PDF compartidos: service-reports/<company>/<job>/<archivo>.pdf
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('service-reports', 'service-reports', false, 15728640, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 15728640, allowed_mime_types = array['application/pdf'];

drop policy if exists service_reports_read on storage.objects;
create policy service_reports_read on storage.objects for select using (
  bucket_id = 'service-reports' and exists (select 1 from public.jobs j
    where j.id::text = (storage.foldername(objects.name))[2] and j.company_id::text = (storage.foldername(objects.name))[1]
      and public.job_can_manage(j.company_id)));
drop policy if exists service_reports_upload on storage.objects;
create policy service_reports_upload on storage.objects for insert with check (
  bucket_id = 'service-reports' and exists (select 1 from public.jobs j
    where j.id::text = (storage.foldername(objects.name))[2] and j.company_id::text = (storage.foldername(objects.name))[1]
      and public.job_can_manage(j.company_id)));
drop policy if exists service_reports_remove on storage.objects;
create policy service_reports_remove on storage.objects for delete using (
  bucket_id = 'service-reports' and exists (select 1 from public.jobs j
    where j.id::text = (storage.foldername(objects.name))[2] and j.company_id::text = (storage.foldername(objects.name))[1]
      and public.job_can_manage(j.company_id)));

-- 4) Publicar: guarda el renglón con su enlace (la oficina ya subió el PDF)
create or replace function public.service_report_publish(p_job uuid, p_path text, p_template text, p_lang text, p_options jsonb,
  p_channel text default null, p_invoice uuid default null, p_sent_to text default null, p_action text default 'shared')
returns text language plpgsql security definer set search_path = public as $$
declare j jobs; v_tok text;
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(j.company_id) then raise exception 'NO_ACCESS'; end if;
  if p_path is null or split_part(p_path, '/', 1) <> j.company_id::text or split_part(p_path, '/', 2) <> j.id::text then raise exception 'BAD_PATH'; end if;
  if p_action not in ('shared', 'sent') then raise exception 'BAD_ACTION'; end if;
  v_tok := replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into job_service_reports (company_id, job_id, action, template, lang, options, invoice_id, sent_to, created_by, created_by_name,
                                   share_token, file_path, channel)
  values (j.company_id, p_job, p_action, coalesce(nullif(p_template, ''), 'classic'), coalesce(nullif(p_lang, ''), 'en'),
          coalesce(p_options, '{}'::jsonb), p_invoice, nullif(btrim(coalesce(p_sent_to, '')), ''), auth.uid(), public.job_actor_name(),
          v_tok, p_path, nullif(btrim(coalesce(p_channel, '')), ''));
  if p_action = 'sent' then
    perform public.job_log(p_job, null, 'service_report', 'Service report sent', nullif(btrim(coalesce(p_sent_to, '')), ''), null, null);
  end if;
  return v_tok;
end $$;
grant execute on function public.service_report_publish(uuid, text, text, text, jsonb, text, uuid, text, text) to authenticated;

-- 5) Marcar como enviado (después de que el correo salió de verdad)
create or replace function public.service_report_mark_sent(p_token text, p_sent_to text, p_channel text default 'email')
returns void language plpgsql security definer set search_path = public as $$
declare r job_service_reports;
begin
  select * into r from job_service_reports where share_token = p_token;
  if r.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(r.company_id) then raise exception 'NO_ACCESS'; end if;
  update job_service_reports set action = 'sent', sent_to = nullif(btrim(coalesce(p_sent_to, '')), ''), channel = coalesce(nullif(p_channel, ''), channel)
   where id = r.id;
  perform public.job_log(r.job_id, null, 'service_report', 'Service report sent', nullif(btrim(coalesce(p_sent_to, '')), ''), null, null);
end $$;
grant execute on function public.service_report_mark_sent(text, text, text) to authenticated;

-- 6) Lo que ve el cliente (sin cuenta). No marca nada.
create or replace function public.public_service_report(tok text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r job_service_reports; j jobs;
begin
  if tok is null or length(tok) < 20 then return null; end if;
  select * into r from job_service_reports where share_token = tok;
  if r.id is null or r.file_path is null then return null; end if;
  select * into j from jobs where id = r.job_id;
  if j.id is null then return null; end if;
  return jsonb_build_object(
    'job_number', j.number, 'customer_name', j.customer_name, 'lang', r.lang, 'created_at', r.created_at, 'file_path', r.file_path,
    'company', (select jsonb_build_object('name', c.name) from companies c where c.id = r.company_id),
    'logo_url', (select p.logo_url from sales_prefs p where p.company_id = r.company_id),
    'org_info', (select p.org_info from sales_prefs p where p.company_id = r.company_id),
    'white_label', coalesce((select cp.white_label from company_plans cp where cp.company_id = r.company_id), false),
    'invoice_token', (select d.share_token from sales_docs d where d.id = r.invoice_id and d.status <> 'void'
                       and (d.share_expires_on is null or d.share_expires_on >= current_date)));
end $$;
grant execute on function public.public_service_report(text) to anon, authenticated;

-- 7) El cliente lo abrió: cuenta la vista; la primera vez queda en la línea de tiempo del trabajo
create or replace function public.public_service_report_seen(tok text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r job_service_reports; j jobs; v_first boolean;
begin
  if tok is null or length(tok) < 20 then return null; end if;
  select * into r from job_service_reports where share_token = tok;
  if r.id is null then return null; end if;
  v_first := r.viewed_at is null;
  update job_service_reports set viewed_at = coalesce(viewed_at, now()), last_viewed_at = now(), view_count = view_count + 1 where id = r.id;
  select * into j from jobs where id = r.job_id;
  if v_first then
    insert into job_events (company_id, job_id, kind, message, actor_name)
    values (r.company_id, r.job_id, 'service_report', 'Service report opened by the customer', 'Customer');
  end if;
  return jsonb_build_object('first', v_first, 'company_id', r.company_id, 'job_id', r.job_id, 'number', j.number, 'customer_name', j.customer_name);
end $$;
grant execute on function public.public_service_report_seen(text) to anon, authenticated;

-- 8) Desde el enlace de la factura: el último reporte mandado con ella
create or replace function public.public_report_of_doc(tok text)
returns text language sql security definer set search_path = public as $$
  select r.share_token from sales_docs d join job_service_reports r on r.invoice_id = d.id
   where d.share_token = tok and tok is not null and r.share_token is not null and r.file_path is not null
   order by r.created_at desc limit 1
$$;
grant execute on function public.public_report_of_doc(text) to anon, authenticated;

-- 9) Arreglo de las fotos del walkthrough (Paso 7.2): la regla leía el nombre de la compañía en vez de la ruta del archivo
drop policy if exists walkthrough_photos_read on storage.objects;
create policy walkthrough_photos_read on storage.objects for select using (
  bucket_id = 'job-photos' and (storage.foldername(objects.name))[1] = 'walkthroughs'
  and exists (select 1 from public.companies c where c.id::text = (storage.foldername(objects.name))[2] and public.job_can_manage(c.id)));
drop policy if exists walkthrough_photos_upload on storage.objects;
create policy walkthrough_photos_upload on storage.objects for insert with check (
  bucket_id = 'job-photos' and (storage.foldername(objects.name))[1] = 'walkthroughs'
  and exists (select 1 from public.companies c where c.id::text = (storage.foldername(objects.name))[2] and public.job_can_manage(c.id)));
drop policy if exists walkthrough_photos_remove on storage.objects;
create policy walkthrough_photos_remove on storage.objects for delete using (
  bucket_id = 'job-photos' and (storage.foldername(objects.name))[1] = 'walkthroughs'
  and exists (select 1 from public.companies c where c.id::text = (storage.foldername(objects.name))[2] and public.job_can_manage(c.id)));
