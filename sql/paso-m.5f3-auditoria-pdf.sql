-- =====================================================================
-- Paso M.5f3 · Auditoría en PDF: qué incluye, diseño, mensaje y cuándo se mandó. El PDF vive en seo-files (privado).
-- Se corre DESPUÉS de paso-m.5f2-palabras-objetivo.sql y ANTES de subir el código. Se puede correr dos veces. No borra datos.
-- =====================================================================
alter table public.seo_exams add column if not exists pdf jsonb not null default '{}'::jsonb; -- {off:[…], fix, skip:[…], note:{es,en}, lang, tpl, c1, c2}
alter table public.seo_exams add column if not exists sent_at timestamptz;
alter table public.seo_exams add column if not exists sent_by_name text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'seo_exams_pdf_ok') then
    alter table public.seo_exams add constraint seo_exams_pdf_ok check (jsonb_typeof(pdf) = 'object' and pg_column_size(pdf) < 8000);
  end if;
end $$;

create or replace function public.seo_exam_pdf_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e seo_exams; c seo_clients;
begin
  select * into e from seo_exams where id = p_id and status = 'done';
  if e.id is null then raise exception 'NO_ACCESS'; end if;
  c := seo_mine(e.client_id);
  return jsonb_build_object('active', c.status <> 'ended', 'opts', e.pdf, 'sent_at', e.sent_at,
    'who', (select jsonb_build_object('person', seo_person(cu.id), 'language', cu.language,
      'email', coalesce((select email from customer_emails where customer_id = cu.id and coalesce(email, '') <> '' order by is_primary desc, position limit 1), nullif(cu.email, '')),
      'phone', coalesce((select number from customer_phones where customer_id = cu.id and coalesce(number, '') <> '' order by is_primary desc, position limit 1), nullif(cu.phone, ''))) from customers cu where cu.id = c.customer_id),
    -- El último diseño que usó la empresa, en otra auditoría o en un reporte
    'style', coalesce((select jsonb_build_object('tpl', pdf ->> 'tpl', 'c1', pdf ->> 'c1', 'c2', pdf ->> 'c2') from seo_exams where company_id = c.company_id and pdf ? 'tpl' order by done_at desc nulls last limit 1),
      (select jsonb_build_object('tpl', opts ->> 'tpl', 'c1', opts ->> 'c1', 'c2', opts ->> 'c2') from seo_reports where company_id = c.company_id and opts ? 'tpl' order by updated_at desc limit 1)));
end $$;

create or replace function public.seo_exam_pdf_save(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare e seo_exams;
begin
  select * into e from seo_exams where id = p_id and status = 'done';
  if e.id is null then raise exception 'NO_ACCESS'; end if;
  perform seo_mine(e.client_id);
  if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p) > 7000 then raise exception 'BAD_DATA'; end if;
  update seo_exams set pdf = p where id = e.id and pdf is distinct from p;
end $$;

-- Mandar: el PDF ya está en el almacén. Queda en los mensajes de su enlace. Devuelve a qué correo escribirle.
create or replace function public.seo_exam_pdf_send(p_id uuid, p_path text, p_name text, p_body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare e seo_exams; c seo_clients; l seo_links; f jsonb;
begin
  select * into e from seo_exams where id = p_id and status = 'done';
  if e.id is null then raise exception 'NO_ACCESS'; end if;
  c := seo_mine(e.client_id); l := seo_link_of(c);
  if c.status = 'ended' then raise exception 'NOT_ACTIVE'; end if;
  f := seo_files_clean(c, jsonb_build_array(jsonb_build_object('path', p_path, 'name', p_name)));
  if f #>> '{0,mime}' is distinct from 'application/pdf' then raise exception 'BAD_FILES'; end if;
  -- Dos toques seguidos no mandan dos veces
  update seo_exams set sent_at = now(), sent_by_name = job_actor_name() where id = e.id and (sent_at is null or sent_at < now() - interval '1 minute');
  if not found then raise exception 'RECENT'; end if;
  perform seo_msg_add(c, false, job_actor_name(), 'text', left(p_body, 4000), f, null);
  update seo_links set mailed_at = now() where client_id = c.id;
  return (select jsonb_build_object('company_id', c.company_id, 'customer_id', c.customer_id, 'person', seo_person(cu.id), 'token', case when l.is_on then l.token end,
    'email', coalesce((select email from customer_emails where customer_id = cu.id and coalesce(email, '') <> '' order by is_primary desc, position limit 1), nullif(cu.email, ''))) from customers cu where cu.id = c.customer_id);
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_exam_pdf_get(uuid)', 'seo_exam_pdf_save(uuid, jsonb)', 'seo_exam_pdf_send(uuid, text, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
