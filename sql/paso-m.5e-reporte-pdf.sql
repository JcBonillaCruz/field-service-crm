-- =====================================================================
-- Paso M.5e · Reporte mensual en PDF (con círculos) para el cliente.
--  seo_reports: un renglón por cliente y mes: qué incluye, el mensaje, el diseño y cuándo se mandó. El PDF vive en seo-files (privado).
--  Se corre DESPUÉS de paso-m.5d5-pagespeed.sql y ANTES de subir el código. Se puede correr dos veces. No borra datos.
-- =====================================================================
create table if not exists public.seo_reports (
  client_id uuid not null references public.seo_clients(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  company_id uuid not null references public.companies(id) on delete cascade,
  opts jsonb not null default '{}'::jsonb check (jsonb_typeof(opts) = 'object' and pg_column_size(opts) < 8000), -- {off:[…], note:{es,en}, lang, word, tpl, c1, c2}
  path text check (char_length(path) <= 300), sent_at timestamptz, sent_by_name text,
  updated_at timestamptz not null default now(),
  primary key (client_id, month)
);
create index if not exists seo_reports_company_idx on public.seo_reports (company_id, updated_at desc);
alter table public.seo_reports enable row level security;
revoke all on public.seo_reports from public, anon, authenticated;
grant select, insert, update, delete on public.seo_reports to service_role;

-- Todo lo del reporte en una llamada. NUNCA sale el tiempo trabajado: de las tareas solo su nombre y su día.
create or replace function public.seo_pdf_get(p_client uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); s seo_sources; l seo_links; hoy date := seo_today(c.company_id); v_from date := (date_trunc('month', hoy) - interval '2 months')::date; v_zone text;
begin
  select * into s from seo_sources where client_id = c.id;
  select * into l from seo_links where client_id = c.id;
  select coalesce((select timezone from job_settings where company_id = c.company_id), 'America/Chicago') into v_zone;
  return seo_strategy_get(p_client) || jsonb_build_object('rep', jsonb_build_object(
    'client', c.id, 'active', c.status <> 'ended', 'daily', coalesce(s.daily, '{}'::jsonb),
    'who', (select jsonb_build_object('person', seo_person(cu.id), 'language', cu.language,
      'email', coalesce((select email from customer_emails where customer_id = cu.id and coalesce(email, '') <> '' order by is_primary desc, position limit 1), nullif(cu.email, '')),
      'phone', coalesce((select number from customer_phones where customer_id = cu.id and coalesce(number, '') <> '' order by is_primary desc, position limit 1), nullif(cu.phone, ''))) from customers cu where cu.id = c.customer_id),
    'ch', coalesce((select jsonb_object_agg(month, jsonb_build_object('ch', data -> 'ch', 'to', data ->> 'to')) from seo_metrics where client_id = c.id and src = 'ga4' and month >= v_from), '{}'::jsonb),
    -- Lo último que midió Google de su página de inicio (la dirección más corta)
    'speed', (select jsonb_build_object('url', q.url, 'at', (q.at at time zone v_zone)::date, 'dev', case when q.m ? 's' then 'm' else 'd' end, 'cats', case when q.m ? 's' then q.m -> 'cats' else q.d -> 'cats' end)
      from seo_speed q where q.client_id = c.id and (q.m ? 's' or q.d ? 's') order by char_length(q.url), q.at desc limit 1),
    'did', coalesce((select jsonb_agg(jsonb_build_object('title', q.title, 'tr', q.tr, 'qty', q.qty, 'd', q.d) order by q.d desc) from (
      select t.title, t.tr, t.qty, (t.done_at at time zone v_zone)::date d from seo_tasks t where t.client_id = c.id and t.status = 'done' and t.client_sees and t.repeat_days is null and t.done_at >= v_from
      union all
      select t.title, t.tr, t.qty, (a.created_at at time zone v_zone)::date from seo_activity a join seo_tasks t on t.id = a.task_id where a.client_id = c.id and a.what = 'done' and t.client_sees and t.repeat_days is not null and a.created_at >= v_from
      order by 4 desc limit 400) q), '[]'::jsonb),
    'doing', coalesce((select jsonb_agg(jsonb_build_object('title', q.title, 'tr', q.tr, 'qty', q.qty) order by q.due) from (select * from seo_tasks t where t.client_id = c.id and t.client_sees and t.status in ('doing', 'review', 'waiting') order by t.due limit 12) q), '[]'::jsonb),
    -- Lo que falta de su parte
    'need', jsonb_build_object('approve', (select count(*) from seo_approvals a left join seo_tasks t on t.id = a.task_id where a.client_id = c.id and a.status = 'waiting' and t.status is distinct from 'done'),
      'access', coalesce((select jsonb_agg(k order by k) from jsonb_each(c.access) x(k, v) where v ->> 's' = 'asked' and not coalesce(l.access_told, '{}'::jsonb) ? k), '[]'::jsonb),
      'photos', greatest(coalesce(l.photos_want, 0) - coalesce(l.photos_got, 0), 0), 'quiz', l.quiz is not null and l.quiz_done_at is null),
    'saved', coalesce((select jsonb_object_agg(month, jsonb_build_object('opts', opts, 'sent_at', sent_at, 'by', sent_by_name)) from seo_reports where client_id = c.id and month >= v_from), '{}'::jsonb),
    -- El último diseño que usó la empresa sirve para el siguiente reporte
    'style', (select jsonb_build_object('tpl', opts ->> 'tpl', 'c1', opts ->> 'c1', 'c2', opts ->> 'c2') from seo_reports where company_id = c.company_id and opts ? 'tpl' order by updated_at desc limit 1)));
end $$;

create or replace function public.seo_pdf_save(p_client uuid, p_month date, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); hoy date := seo_today(c.company_id);
begin
  if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p) > 7000 or p_month is null or extract(day from p_month) <> 1 or p_month not between hoy - 100 and hoy then raise exception 'BAD_DATA'; end if;
  insert into seo_reports (client_id, month, company_id, opts) values (c.id, p_month, c.company_id, p)
    on conflict (client_id, month) do update set opts = excluded.opts, updated_at = now();
end $$;

-- Mandar: el PDF ya está en el almacén. Queda en sus mensajes y en «Tus reportes». Devuelve a qué correo escribirle.
create or replace function public.seo_pdf_send(p_client uuid, p_month date, p_path text, p_name text, p_body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); l seo_links := seo_link_of(c); hoy date := seo_today(c.company_id); f jsonb;
begin
  if c.status = 'ended' then raise exception 'NOT_ACTIVE'; end if;
  if p_month is null or extract(day from p_month) <> 1 or p_month not between hoy - 100 and hoy then raise exception 'BAD_DATA'; end if;
  f := seo_files_clean(c, jsonb_build_array(jsonb_build_object('path', p_path, 'name', p_name)));
  if f #>> '{0,mime}' is distinct from 'application/pdf' then raise exception 'BAD_FILES'; end if;
  insert into seo_reports (client_id, month, company_id) values (c.id, p_month, c.company_id) on conflict (client_id, month) do nothing;
  -- Dos toques seguidos no mandan dos veces
  update seo_reports set path = p_path, sent_at = now(), sent_by_name = job_actor_name() where client_id = c.id and month = p_month and (sent_at is null or sent_at < now() - interval '1 minute');
  if not found then raise exception 'RECENT'; end if;
  perform seo_msg_add(c, false, job_actor_name(), 'text', left(p_body, 4000), f, null);
  update seo_links set mailed_at = now() where client_id = c.id;
  return (select jsonb_build_object('company_id', c.company_id, 'customer_id', c.customer_id, 'person', seo_person(cu.id), 'token', case when l.is_on then l.token end,
    'email', coalesce((select email from customer_emails where customer_id = cu.id and coalesce(email, '') <> '' order by is_primary desc, position limit 1), nullif(cu.email, ''))) from customers cu where cu.id = c.customer_id);
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_pdf_get(uuid)', 'seo_pdf_save(uuid, date, jsonb)', 'seo_pdf_send(uuid, date, text, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Lado del cliente (solo el servidor, con su enlace): los reportes que ya se le mandaron
create or replace function public.seo_portal_reports(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_by_token(p_token);
begin
  if c.id is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('month', month, 'at', sent_at, 'path', path) order by month desc) from (select * from seo_reports where client_id = c.id and sent_at is not null and path is not null order by month desc limit 24) q), '[]'::jsonb);
end $$;
revoke all on function public.seo_portal_reports(text) from public, anon, authenticated;
grant execute on function public.seo_portal_reports(text) to service_role;
notify pgrst, 'reload schema';
