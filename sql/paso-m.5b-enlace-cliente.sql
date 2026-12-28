-- =====================================================================
-- Paso M.5b · Enlace del cliente: mensajes, aprobaciones, fotos y cuestionario.
--  1. seo_links: un enlace secreto por cliente SEO (se puede apagar o cambiar) y lo que se le pidió: fotos, accesos y cuestionario.
--  2. seo_messages: la conversación. seo_approvals: lo que el cliente aprueba o pide cambiar.
--  3. El cliente NO tiene cuenta: todo lo suyo pasa por seo_portal_* que solo puede llamar el servidor (service_role) con su enlace.
--     Lo único público es public_seo_ping: dice "hay algo nuevo" (un número), nunca datos.
--  4. Archivos en el almacén privado seo-files: <compañía>/<cliente SEO>/archivo.
-- Se corre DESPUÉS de paso-m.5a-marketing.sql y ANTES de subir el código. Se puede correr dos veces.
-- (Si algún día se vuelve a correr la M.5a, correr esta otra vez: aquí se amplía seo_desk.)
-- =====================================================================

create table if not exists public.seo_links (
  client_id uuid primary key references public.seo_clients(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  is_on boolean not null default true,
  seen_at timestamptz,                                    -- última vez que el cliente lo abrió
  office_read_id bigint not null default 0,               -- hasta dónde leyó la agencia
  client_read_id bigint not null default 0,               -- hasta dónde leyó el cliente
  photos_want smallint check (photos_want between 1 and 50), photos_got smallint not null default 0, photos_note text check (char_length(photos_note) <= 500), photos_at timestamptz,
  quiz jsonb check (quiz is null or (jsonb_typeof(quiz) = 'array' and pg_column_size(quiz) < 200000)), quiz_at timestamptz, quiz_done_at timestamptz, -- [{id,q,hint,a,files,at}]
  access_email text check (char_length(access_email) <= 160), access_told jsonb not null default '{}'::jsonb,   -- {wp:"2027-01-04"} el cliente dice que ya lo dio
  mailed_at timestamptz,
  rev bigint not null default 0,                          -- sube cada vez que cambia algo que el cliente ve
  created_at timestamptz not null default now()
);
create index if not exists seo_links_company_idx on public.seo_links (company_id);

create table if not exists public.seo_approvals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  client_id uuid not null references public.seo_clients(id) on delete cascade,
  task_id uuid references public.seo_tasks(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  note text check (char_length(note) <= 2000),
  url text check (url is null or (url ~* '^https?://[^\s]+$' and char_length(url) <= 800)),
  files jsonb not null default '[]'::jsonb,
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'changes', 'canceled')),
  answer text, answered_at timestamptz,
  created_by_name text, created_at timestamptz not null default now()
);
create index if not exists seo_approvals_client_idx on public.seo_approvals (client_id, created_at desc);
create index if not exists seo_approvals_company_idx on public.seo_approvals (company_id);
create index if not exists seo_approvals_task_idx on public.seo_approvals (task_id) where task_id is not null;

create table if not exists public.seo_messages (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  client_id uuid not null references public.seo_clients(id) on delete cascade,
  from_client boolean not null default false,
  author text,
  kind text not null default 'text' check (kind in ('text', 'ask', 'approved', 'changes', 'photos', 'quiz', 'quiz_done', 'access')), -- ask = se le pidió aprobar
  body text check (char_length(body) <= 4000),
  files jsonb not null default '[]'::jsonb,               -- [{path,name,mime}]
  approval_id uuid references public.seo_approvals(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists seo_messages_client_idx on public.seo_messages (client_id, id desc);
create index if not exists seo_messages_company_idx on public.seo_messages (company_id);
create index if not exists seo_messages_approval_idx on public.seo_messages (approval_id) where approval_id is not null;

-- Leer: dueño, gerente y oficina. Escribir: solo con las funciones.
do $$ declare t text; begin
  foreach t in array array['seo_links', 'seo_approvals', 'seo_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (company_id = any ((select public.bp_my(''{owner,manager,office}''::text[]))::uuid[]))', t || '_read', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop trigger if exists bp_live on public.%I', t);
    execute format('create trigger bp_live after insert or update or delete on public.%I for each row execute function public.bp_live()', t);
  end loop;
end $$;

-- Archivos privados: fotos, PDF y notas de voz
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('seo-files', 'seo-files', false, 12582912, array['image/jpeg','image/png','image/webp','application/pdf','audio/webm','audio/mp4','audio/ogg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists seo_files_read on storage.objects;
create policy seo_files_read on storage.objects for select to authenticated
  using (bucket_id = 'seo-files' and (storage.foldername(name))[1] = any ((select public.bp_my('{owner,manager,office}'::text[]))::text[]));
drop policy if exists seo_files_upload on storage.objects;
create policy seo_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'seo-files' and (storage.foldername(name))[1] = any ((select public.bp_my('{owner,manager,office}'::text[]))::text[]));

-- Aviso nuevo en la campana
alter table public.job_notices drop constraint if exists job_notices_kind_check;
alter table public.job_notices add constraint job_notices_kind_check check (kind = any (array[
  'message', 'finished', 'customer_reply', 'agenda', 'rescheduled', 'part_used', 'assigned', 'resumed', 'on_hold', 'after_hours', 'phase_blocked', 'paused', 'on_my_way', 'cancelled', 'unassigned', 'started',
  'lead', 'route', 'cabinet_design', 'stage_check', 'seo_client']));

-- ---------- Piezas de adentro (nadie las llama desde afuera) ----------
create or replace function public.seo_link_of(c public.seo_clients) returns public.seo_links
language plpgsql security definer set search_path = public, pg_temp as $$
declare l seo_links;
begin
  select * into l from seo_links where client_id = c.id;
  if l.client_id is null then
    insert into seo_links (client_id, company_id) values (c.id, c.company_id) on conflict (client_id) do nothing;
    select * into l from seo_links where client_id = c.id;
  end if;
  return l;
end $$;
-- El cliente de la agencia de quien llama, o error
create or replace function public.seo_mine(p_client uuid) returns public.seo_clients
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients;
begin
  select * into c from seo_clients where id = p_client;
  if c.id is null or not seo_can(c.company_id) then raise exception 'NO_ACCESS'; end if;
  return c;
end $$;
-- Los archivos tienen que existir de verdad y ser de ese cliente
create or replace function public.seo_files_clean(c public.seo_clients, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb; n int;
begin
  if p is null or jsonb_typeof(p) = 'null' then return '[]'::jsonb; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 10 then raise exception 'BAD_FILES'; end if;
  n := jsonb_array_length(p);
  select coalesce(jsonb_agg(jsonb_build_object('path', o.name, 'name', left(coalesce(nullif(btrim(e.v ->> 'name'), ''), 'archivo'), 120), 'mime', o.metadata ->> 'mimetype') order by e.i), '[]'::jsonb) into out
    from jsonb_array_elements(p) with ordinality e(v, i) join storage.objects o on o.bucket_id = 'seo-files' and o.name = e.v ->> 'path' and o.name like c.company_id || '/' || c.id || '/%';
  if jsonb_array_length(out) <> n then raise exception 'BAD_FILES'; end if;
  return out;
end $$;
create or replace function public.seo_msg_add(c public.seo_clients, p_from boolean, p_author text, p_kind text, p_body text, p_files jsonb, p_approval uuid) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id bigint;
begin
  insert into seo_messages (company_id, client_id, from_client, author, kind, body, files, approval_id)
  values (c.company_id, c.id, p_from, p_author, p_kind, nullif(btrim(p_body), ''), coalesce(p_files, '[]'::jsonb), p_approval) returning id into v_id;
  -- Quien escribe ya leyó lo anterior
  update seo_links set rev = rev + 1, office_read_id = case when p_from then office_read_id else v_id end, client_read_id = case when p_from then v_id else client_read_id end where client_id = c.id;
  return v_id;
end $$;
create or replace function public.seo_person(p_customer uuid) returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(nullif(btrim(concat_ws(' ', first_name, last_name)), ''), nullif(display_name, ''), 'Cliente') from customers where id = p_customer;
$$;
-- Campana: al encargado de la cuenta y a los dueños (sin encargado, a todos los que entran a Marketing). Un aviso por cliente: el nuevo reemplaza al que nadie ha leído.
create or replace function public.seo_notice(c public.seo_clients, p_es text, p_en text, p_body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_href text := '/dashboard/marketing/messages?client=' || c.id; v_who jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('user', m.user_id, 'title', case when coalesce(pr.language, 'es') like 'en%' then p_en else p_es end)), '[]'::jsonb) into v_who
    from company_members m left join profiles pr on pr.id = m.user_id
    where m.company_id = c.company_id and m.is_active and m.role::text in ('owner', 'manager', 'office')
      and (m.role::text = 'owner' or m.user_id = c.owner_id
        or not exists (select 1 from company_members x where x.company_id = c.company_id and x.user_id = c.owner_id and x.is_active));
  delete from job_notices where company_id = c.company_id and kind = 'seo_client' and href = v_href and read_at is null;
  insert into job_notices (company_id, user_id, kind, title, body, href)
    select c.company_id, (w ->> 'user')::uuid, 'seo_client', w ->> 'title', nullif(left(p_body, 200), ''), v_href from jsonb_array_elements(v_who) w;
  return jsonb_build_object('company', c.company_id, 'href', v_href, 'body', left(coalesce(p_body, ''), 160), 'who', v_who);
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_link_of(public.seo_clients)', 'seo_mine(uuid)', 'seo_files_clean(public.seo_clients, jsonb)', 'seo_msg_add(public.seo_clients, boolean, text, text, text, jsonb, uuid)', 'seo_person(uuid)', 'seo_notice(public.seo_clients, text, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- Si cambian los accesos o el estado del cliente, su enlace se entera
create or replace function public.trg_seo_client_rev() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin update seo_links set rev = rev + 1 where client_id = new.id; return null; end $$;
revoke all on function public.trg_seo_client_rev() from public, anon, authenticated;
drop trigger if exists seo_clients_rev on public.seo_clients;
create trigger seo_clients_rev after update on public.seo_clients for each row when (old.access is distinct from new.access or old.status is distinct from new.status) execute function public.trg_seo_client_rev();

-- =====================================================================
-- Lado de la agencia
-- =====================================================================
create or replace function public.seo_inbox(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not seo_can(p_company) then raise exception 'NO_ACCESS'; end if;
  return coalesce((select jsonb_agg(j order by last_id desc) from (
    select m.id last_id, jsonb_build_object('id', c.id, 'name', coalesce(cu.display_name, ''), 'kind', m.kind, 'body', left(m.body, 140), 'files', jsonb_array_length(m.files), 'mine', not m.from_client, 'at', m.created_at,
      'title', (select title from seo_approvals where id = m.approval_id),
      'unread', (select count(*) from seo_messages u where u.client_id = c.id and u.id > l.office_read_id and u.from_client)) j
    from seo_links l join seo_clients c on c.id = l.client_id join customers cu on cu.id = c.customer_id
      join lateral (select * from seo_messages x where x.client_id = c.id order by x.id desc limit 1) m on true
    where l.company_id = p_company order by m.id desc limit 500) q), '[]'::jsonb);
end $$;

create or replace function public.seo_thread(p_client uuid, p_read boolean default true, p_limit int default 100) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); l seo_links := seo_link_of(c); v_last bigint; n int := least(greatest(coalesce(p_limit, 100), 20), 2000);
begin
  select max(id) into v_last from seo_messages where client_id = c.id;
  if p_read and v_last > l.office_read_id then update seo_links set office_read_id = v_last where client_id = c.id; end if;
  return jsonb_build_object('today', seo_today(c.company_id),
    'client', (select jsonb_build_object('id', c.id, 'company_id', c.company_id, 'customer_id', c.customer_id, 'status', c.status, 'name', coalesce(cu.display_name, ''), 'person', seo_person(cu.id), 'language', cu.language,
      'email', coalesce((select email from customer_emails where customer_id = cu.id and coalesce(email, '') <> '' order by is_primary desc, position limit 1), nullif(cu.email, '')),
      'phone', coalesce((select number from customer_phones where customer_id = cu.id and coalesce(number, '') <> '' order by is_primary desc, position limit 1), nullif(cu.phone, '')),
      'asked', coalesce((select jsonb_agg(k) from jsonb_each(c.access) a(k, v) where v ->> 's' = 'asked'), '[]'::jsonb)) from customers cu where cu.id = c.customer_id),
    'link', to_jsonb(l) - 'company_id' - 'client_id' - 'mailed_at' - 'created_at' - 'rev' - 'office_read_id',
    'more', (select count(*) from (select 1 from seo_messages where client_id = c.id limit n + 1) x) > n,
    'messages', coalesce((select jsonb_agg(to_jsonb(q) - 'company_id' - 'client_id' order by id) from (select * from seo_messages where client_id = c.id order by id desc limit n) q), '[]'::jsonb),
    'approvals', coalesce((select jsonb_agg(to_jsonb(a) - 'company_id' - 'client_id' || jsonb_build_object('done', coalesce(t.status = 'done', false)) order by a.created_at desc) from (select * from seo_approvals where client_id = c.id order by created_at desc limit 200) a left join seo_tasks t on t.id = a.task_id), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(f order by id desc, i) from (select m.id, f, i from seo_messages m, jsonb_array_elements(m.files) with ordinality x(f, i) where m.client_id = c.id and m.from_client and jsonb_array_length(m.files) > 0 and f ->> 'mime' like 'image/%' order by m.id desc, i limit 60) p), '[]'::jsonb),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'approve', approve) order by approve desc, due, title) from (select * from seo_tasks where client_id = c.id and status <> 'done' order by approve desc, due limit 60) t), '[]'::jsonb));
end $$;

create or replace function public.seo_msg_send(p_client uuid, p_body text, p_files jsonb default '[]'::jsonb) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); f jsonb := seo_files_clean(c, p_files);
begin
  perform seo_link_of(c);
  if btrim(coalesce(p_body, '')) = '' and jsonb_array_length(f) = 0 then raise exception 'EMPTY'; end if;
  return seo_msg_add(c, false, job_actor_name(), 'text', left(p_body, 4000), f, null);
end $$;

-- p: {title, note, url, files, task_id}
create or replace function public.seo_approval_ask(p_client uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); f jsonb := seo_files_clean(c, p -> 'files'); v_task uuid := nullif(p ->> 'task_id', '')::uuid; v_id uuid;
begin
  perform seo_link_of(c);
  if v_task is not null then
    if not exists (select 1 from seo_tasks where id = v_task and client_id = c.id) then raise exception 'BAD_TASK'; end if;
    update seo_approvals set status = 'canceled' where task_id = v_task and status = 'waiting'; -- solo una pregunta viva por tarea
  end if;
  insert into seo_approvals (company_id, client_id, task_id, title, note, url, files, created_by_name)
  values (c.company_id, c.id, v_task, btrim(p ->> 'title'), nullif(btrim(p ->> 'note'), ''), nullif(btrim(p ->> 'url'), ''), f, job_actor_name()) returning id into v_id;
  if v_task is not null then update seo_tasks set status = 'waiting', approve = true where id = v_task and status <> 'done'; end if;
  perform seo_msg_add(c, false, job_actor_name(), 'ask', p ->> 'note', '[]'::jsonb, v_id);
  insert into seo_activity (company_id, client_id, what, detail, who) values (c.company_id, c.id, 'ask', btrim(p ->> 'title'), job_actor_name());
  return v_id;
end $$;

create or replace function public.seo_approval_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a seo_approvals; c seo_clients;
begin
  select * into a from seo_approvals where id = p_id for update;
  c := seo_mine(a.client_id);
  if a.status <> 'waiting' then raise exception 'ANSWERED'; end if;
  update seo_approvals set status = 'canceled' where id = a.id;
  update seo_tasks set status = 'doing' where id = a.task_id and status = 'waiting';
  update seo_links set rev = rev + 1 where client_id = c.id;
end $$;

-- p (solo lo que cambia): {is_on, rotate, photos:{n,note}|null, quiz:[{id,q,hint}]|null, access:{keys,email}}
create or replace function public.seo_link_save(p_client uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); l seo_links := seo_link_of(c); q jsonb; n int; mail text;
begin
  if pg_column_size(p) > 60000 then raise exception 'BAD_DATA'; end if;
  if p ? 'is_on' then update seo_links set is_on = (p ->> 'is_on')::boolean where client_id = c.id; end if;
  if coalesce((p ->> 'rotate')::boolean, false) then update seo_links set token = encode(extensions.gen_random_bytes(18), 'hex'), is_on = true where client_id = c.id; end if;
  if p ? 'photos' then
    n := (p #>> '{photos,n}')::int;
    if n is not null and n not between 1 and 50 then raise exception 'BAD_DATA'; end if;
    update seo_links set photos_want = n, photos_got = 0, photos_note = nullif(left(btrim(p #>> '{photos,note}'), 500), ''), photos_at = case when n is not null then now() end where client_id = c.id;
    if n is not null then insert into seo_activity (company_id, client_id, what, detail, who) values (c.company_id, c.id, 'photos_ask', n::text, job_actor_name()); end if;
  end if;
  if p ? 'quiz' then
    if jsonb_typeof(p -> 'quiz') = 'array' then
      if jsonb_array_length(p -> 'quiz') not between 1 and 15 or exists (select 1 from jsonb_array_elements(p -> 'quiz') e where coalesce(e ->> 'id', '') !~ '^[A-Za-z0-9-]{1,40}$' or char_length(btrim(coalesce(e ->> 'q', ''))) not between 1 and 300)
        or (select count(*) <> count(distinct e ->> 'id') from jsonb_array_elements(p -> 'quiz') e) then raise exception 'BAD_DATA'; end if;
      -- Lo que ya contestó se conserva
      select jsonb_agg(jsonb_build_object('id', e.v ->> 'id', 'q', btrim(e.v ->> 'q'), 'hint', left(btrim(coalesce(e.v ->> 'hint', '')), 300), 'a', coalesce(o ->> 'a', ''), 'files', coalesce(o -> 'files', '[]'::jsonb), 'at', o -> 'at') order by e.i) into q
        from jsonb_array_elements(p -> 'quiz') with ordinality e(v, i) left join lateral (select x o from jsonb_array_elements(coalesce(l.quiz, '[]'::jsonb)) x where x ->> 'id' = e.v ->> 'id' limit 1) z on true;
      update seo_links set quiz = q, quiz_at = now(), quiz_done_at = null where client_id = c.id;
      insert into seo_activity (company_id, client_id, what, detail, who) values (c.company_id, c.id, 'quiz_ask', jsonb_array_length(q)::text, job_actor_name());
    else update seo_links set quiz = null, quiz_at = null, quiz_done_at = null where client_id = c.id; end if;
  end if;
  if p ? 'access' then
    mail := lower(btrim(coalesce(p #>> '{access,email}', '')));
    if mail !~ '^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$' then raise exception 'BAD_DATA'; end if;
    update seo_links set access_email = mail, access_told = access_told - coalesce((select array_agg(k) from jsonb_array_elements_text(p #> '{access,keys}') k), '{}'::text[]) where client_id = c.id;
  end if;
  update seo_links set rev = rev + 1 where client_id = c.id;
end $$;

-- Para mandar el correo: null = no toca (sin correo, enlace apagado, lo está viendo ahora o se le acaba de escribir)
create or replace function public.seo_mail_info(p_client uuid, p_remind boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); l seo_links := seo_link_of(c); v_mail text; v_ok int;
begin
  select coalesce((select email from customer_emails where customer_id = cu.id and coalesce(email, '') <> '' order by is_primary desc, position limit 1), nullif(cu.email, '')) into v_mail from customers cu where cu.id = c.customer_id;
  if v_mail is null then return jsonb_build_object('why', 'no_email'); end if;
  if not l.is_on or c.status = 'ended' then return jsonb_build_object('why', 'off'); end if;
  update seo_links set mailed_at = now() where client_id = c.id
    and (mailed_at is null or mailed_at < now() - case when p_remind then interval '2 minutes' else interval '15 minutes' end)
    and (p_remind or seen_at is null or seen_at < now() - interval '3 minutes');
  get diagnostics v_ok = row_count;
  if v_ok = 0 then return jsonb_build_object('why', 'recent'); end if;
  return (select jsonb_build_object('email', v_mail, 'token', l.token, 'company_id', c.company_id, 'customer_id', c.customer_id, 'person', seo_person(c.customer_id), 'author', job_actor_name(),
    'last', (select jsonb_build_object('kind', m.kind, 'body', left(m.body, 600), 'title', (select title from seo_approvals where id = m.approval_id)) from seo_messages m where m.client_id = c.id and not m.from_client order by m.id desc limit 1)));
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_inbox(uuid)', 'seo_thread(uuid, boolean, int)', 'seo_msg_send(uuid, text, jsonb)', 'seo_approval_ask(uuid, jsonb)', 'seo_approval_cancel(uuid)', 'seo_link_save(uuid, jsonb)', 'seo_mail_info(uuid, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- =====================================================================
-- Lado del cliente: SOLO el servidor (service_role), siempre con el enlace
-- =====================================================================
create or replace function public.seo_by_token(p_token text) returns public.seo_clients
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{36}$' then return null; end if;
  select s.* into c from seo_links l join seo_clients s on s.id = l.client_id where l.token = p_token and l.is_on and s.status <> 'ended';
  return c;
end $$;

-- Todo lo que ve el cliente. No sale nada interno: ni precios, ni notas, ni tareas puestas a mano que no son para él.
create or replace function public.seo_portal_get(p_token text, p_seen boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_by_token(p_token); l seo_links; hoy date; m date; v_first boolean;
begin
  if c.id is null then return null; end if;
  select * into l from seo_links where client_id = c.id;
  if p_seen then
    v_first := l.seen_at is null;
    if v_first or l.seen_at < now() - interval '1 minute' then update seo_links set seen_at = now() where client_id = c.id; end if;
    if v_first then insert into seo_activity (company_id, client_id, what, who) values (c.company_id, c.id, 'opened', seo_person(c.customer_id)); end if;
  end if;
  hoy := seo_today(c.company_id); m := date_trunc('month', hoy)::date;
  return jsonb_build_object('company_id', c.company_id, 'client_id', c.id, 'customer_id', c.customer_id, 'today', hoy, 'rev', l.rev,
    'first', (select coalesce(nullif(btrim(first_name), ''), display_name, '') from customers where id = c.customer_id),
    'business', (select coalesce(display_name, '') from customers where id = c.customer_id),
    'month', (select jsonb_build_object('n', count(*), 'done', count(*) filter (where status = 'done')) from seo_tasks where client_id = c.id and month = m and (src is not null or approve)),
    'did', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'qty', qty, 'at', done_at) order by done_at desc) from (select * from seo_tasks where client_id = c.id and month = m and status = 'done' and (src is not null or approve) order by done_at desc limit 12) t), '[]'::jsonb),
    'approvals', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'note', a.note, 'url', a.url, 'files', a.files, 'status', a.status, 'answer', a.answer, 'at', a.created_at, 'answered_at', a.answered_at) order by (a.status = 'waiting') desc, a.created_at desc)
      from (select * from seo_approvals where client_id = c.id and status <> 'canceled' order by (status = 'waiting') desc, created_at desc limit 40) a left join seo_tasks t on t.id = a.task_id where a.status <> 'waiting' or t.status is distinct from 'done'), '[]'::jsonb),
    'access', coalesce((select jsonb_agg(k order by k) from jsonb_each(c.access) x(k, v) where v ->> 's' = 'asked' and not l.access_told ? k), '[]'::jsonb), 'access_email', l.access_email,
    'photos', case when l.photos_want is not null then jsonb_build_object('want', l.photos_want, 'got', l.photos_got, 'note', l.photos_note) end,
    'quiz', l.quiz, 'quiz_done', l.quiz_done_at is not null,
    'unread', (select count(*) from seo_messages where client_id = c.id and not from_client and id > l.client_read_id),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'mine', from_client, 'author', case when not from_client then split_part(coalesce(author, ''), ' ', 1) end, 'kind', kind, 'body', body, 'files', files, 'approval_id', approval_id, 'at', created_at) order by id) from (select * from seo_messages where client_id = c.id order by id desc limit 150) q), '[]'::jsonb));
end $$;

-- p: {do:'read'|'message'|'approve'|'changes'|'answer'|'quiz_done'|'access', …}. Devuelve a quién avisar (null = a nadie)
create or replace function public.seo_portal_act(p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_by_token(p_token); l seo_links; a seo_approvals; f jsonb; v_do text := p ->> 'do'; v_body text := nullif(btrim(p ->> 'body'), ''); who text; biz text; imgs int; k text;
begin
  if c.id is null then raise exception 'NO_LINK'; end if;
  if pg_column_size(p) > 40000 or char_length(v_body) > 4000 then raise exception 'TOO_LONG'; end if;
  select * into l from seo_links where client_id = c.id for update;
  if v_do = 'read' then
    update seo_links set client_read_id = greatest(client_read_id, coalesce((select max(id) from seo_messages where client_id = c.id), 0)) where client_id = c.id;
    return null;
  end if;
  if (select count(*) from seo_messages where client_id = c.id and from_client and created_at > now() - interval '1 hour') >= 60 then raise exception 'SLOW_DOWN'; end if;
  who := seo_person(c.customer_id); select coalesce(nullif(display_name, ''), who) into biz from customers where id = c.customer_id;
  f := seo_files_clean(c, p -> 'files');

  if v_do = 'message' then
    if v_body is null and jsonb_array_length(f) = 0 then raise exception 'EMPTY'; end if;
    select count(*) into imgs from jsonb_array_elements(f) x where x ->> 'mime' like 'image/%';
    perform seo_msg_add(c, true, who, case when imgs > 0 and v_body is null then 'photos' else 'text' end, v_body, f, null);
    if imgs > 0 and l.photos_want is not null then
      update seo_links set photos_got = l.photos_got + imgs, photos_want = case when l.photos_got + imgs >= l.photos_want then null else l.photos_want end where client_id = c.id;
    end if;
    if imgs > 0 then insert into seo_activity (company_id, client_id, what, detail, who) values (c.company_id, c.id, 'photos', imgs::text, who); end if;
    return seo_notice(c, case when v_body is null then biz || ' mandó archivos' else biz || ' te escribió' end, case when v_body is null then biz || ' sent files' else biz || ' sent a message' end, v_body);

  elsif v_do in ('approve', 'changes') then
    select * into a from seo_approvals where id = (p ->> 'id')::uuid and client_id = c.id for update;
    if a.id is null or a.status <> 'waiting' then raise exception 'ANSWERED'; end if;
    if v_do = 'changes' and v_body is null and jsonb_array_length(f) = 0 then raise exception 'EMPTY'; end if;
    update seo_approvals set status = case v_do when 'approve' then 'approved' else 'changes' end, answer = v_body, answered_at = now() where id = a.id;
    -- La tarea vuelve a la mesa de hoy: ya se puede publicar o corregir
    update seo_tasks set status = 'doing', due = greatest(due, seo_today(c.company_id)) where id = a.task_id and status <> 'done';
    perform seo_msg_add(c, true, who, case v_do when 'approve' then 'approved' else 'changes' end, v_body, f, a.id);
    insert into seo_activity (company_id, client_id, what, detail, who) values (c.company_id, c.id, case v_do when 'approve' then 'approved' else 'changes' end, a.title, who);
    return case v_do when 'approve' then seo_notice(c, biz || ' aprobó', biz || ' approved', a.title) else seo_notice(c, biz || ' pidió un cambio', biz || ' asked for a change', a.title || coalesce(': ' || v_body, '')) end;

  elsif v_do = 'answer' then
    if l.quiz is null or not exists (select 1 from jsonb_array_elements(l.quiz) x where x ->> 'id' = p ->> 'id') then raise exception 'NO_QUIZ'; end if;
    update seo_links set quiz = (select jsonb_agg(case when x ->> 'id' = p ->> 'id' then x || jsonb_build_object('a', coalesce(v_body, ''), 'files', f, 'at', now()) else x end order by i) from jsonb_array_elements(l.quiz) with ordinality e(x, i)) where client_id = c.id;
    return null;

  elsif v_do = 'quiz_done' then
    if l.quiz is null or l.quiz_done_at is not null then return null; end if;
    if not exists (select 1 from jsonb_array_elements(l.quiz) x where x ->> 'a' <> '' or jsonb_array_length(x -> 'files') > 0) then raise exception 'EMPTY'; end if;
    update seo_links set quiz_done_at = now() where client_id = c.id;
    perform seo_msg_add(c, true, who, 'quiz_done', null, '[]'::jsonb, null);
    insert into seo_activity (company_id, client_id, what, who) values (c.company_id, c.id, 'quiz', who);
    return seo_notice(c, biz || ' contestó el cuestionario', biz || ' answered the questionnaire', null);

  elsif v_do = 'access' then
    k := p ->> 'key';
    if c.access #>> array[k, 's'] is distinct from 'asked' or l.access_told ? k then return null; end if;
    update seo_links set access_told = access_told || jsonb_build_object(k, seo_today(c.company_id)) where client_id = c.id;
    perform seo_msg_add(c, true, who, 'access', k, '[]'::jsonb, null);
    return seo_notice(c, biz || ' dice que ya te dio acceso', biz || ' says you now have access', case k when 'gbp' then 'Google Business Profile' when 'gsc' then 'Search Console' when 'ga4' then 'Analytics (GA4)' when 'wp' then 'WordPress' else 'Hosting' end);
  end if;
  raise exception 'BAD_DATA';
end $$;

-- Antes de dar permiso para subir archivos: ¿a qué carpeta? Tope de 150 archivos al día por enlace
create or replace function public.seo_portal_folder(p_token text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_by_token(p_token);
begin
  if c.id is null then return null; end if;
  if (select count(*) from storage.objects where bucket_id = 'seo-files' and name like c.company_id || '/' || c.id || '/c-%' and created_at > now() - interval '1 day') >= 150 then raise exception 'SLOW_DOWN'; end if;
  return c.company_id || '/' || c.id;
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_by_token(text)', 'seo_portal_get(text, boolean)', 'seo_portal_act(text, jsonb)', 'seo_portal_folder(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['seo_portal_get(text, boolean)', 'seo_portal_act(text, jsonb)', 'seo_portal_folder(text)'] loop
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- Público a propósito: solo un número que cambia cuando hay algo nuevo (así el celular del cliente pregunta sin despertar a Vercel)
create or replace function public.public_seo_ping(p_token text) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select l.rev from seo_links l join seo_clients c on c.id = l.client_id where p_token ~ '^[a-f0-9]{36}$' and l.token = p_token and l.is_on and c.status <> 'ended';
$$;
revoke all on function public.public_seo_ping(text) from public;
grant execute on function public.public_seo_ping(text) to anon, authenticated;

-- ---------- Mesa de trabajo: ahora también avisa lo que el cliente contestó ----------
create or replace function public.seo_desk(p_company uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare hoy date; v_tasks jsonb; v_alerts jsonb; v_n jsonb; v_mrr numeric;
begin
  if not seo_can(p_company) then raise exception 'NO_ACCESS'; end if;
  hoy := seo_ensure_month(p_company);
  -- Para hoy: atrasadas, de hoy y de mañana. Lo que ya se hizo desaparece de la mesa (se queda en el plan del mes)
  select coalesce(jsonb_agg(j order by o, due, title), '[]'::jsonb) into v_tasks from (
    select seo_task_json(t, cu.display_name) j, t.due, t.title, case when t.due < hoy then 0 when t.due = hoy then 1 else 2 end o
    from seo_tasks t join seo_clients c on c.id = t.client_id join customers cu on cu.id = c.customer_id
    where t.company_id = p_company and c.status = 'active' and t.status not in ('done', 'waiting') and t.due <= hoy + 1 and (t.repeat_days is null or t.month >= date_trunc('month', hoy)::date)
    order by 4, t.due, t.title limit 40) q;
  select jsonb_build_object('today', count(*) filter (where t.status not in ('done', 'waiting') and t.due <= hoy), 'late', count(*) filter (where t.status not in ('done', 'waiting') and t.due < hoy),
      'waiting', count(*) filter (where t.status = 'waiting'), 'waiting_days', coalesce(max(extract(epoch from now() - t.waiting_since) / 86400) filter (where t.status = 'waiting'), 0)::int,
      'reports', count(*) filter (where t.kind = 'report' and t.status <> 'done'), 'report_due', min(t.due) filter (where t.kind = 'report' and t.status <> 'done'))
    into v_n from seo_tasks t join seo_clients c on c.id = t.client_id where t.company_id = p_company and t.status <> 'done' and c.status = 'active' and (t.repeat_days is null or t.month >= date_trunc('month', hoy)::date);
  select round(coalesce(sum(s.total / greatest(s.bill_every, 1) * case s.bill_unit when 'week' then 52.0 / 12 when 'year' then 1.0 / 12 else 1 end), 0), 2) into v_mrr
    from (select distinct s.id, s.total, s.bill_every, s.bill_unit from seo_clients c join subscriptions s on s.id = c.subscription_id where c.company_id = p_company and c.status = 'active' and s.status = 'live' and s.start_date <= hoy) s;
  -- Necesitan tu atención
  select coalesce(jsonb_agg(to_jsonb(a) - 'o' order by a.o, a.d), '[]'::jsonb) into v_alerts from (
    select * from (
      -- Paso M.5b: el cliente escribió, contestó o mandó algo y nadie lo ha abierto
      select 0 o, 'reply' k, c.id client_id, cu.display_name client, case when m.kind <> 'access' then left(m.body, 160) end detail, (m.created_at at time zone 'UTC')::date d, c.id ref from seo_links l join seo_clients c on c.id = l.client_id join customers cu on cu.id = c.customer_id
        join lateral (select kind, body, created_at from seo_messages where client_id = l.client_id and from_client and id > l.office_read_id order by id desc limit 1) m on true
        where l.company_id = p_company and c.status <> 'ended'
      union all
      select 1, 'overdue', c.id client_id, cu.display_name client, d.number detail, d.due_date d, d.id ref from seo_clients c join customers cu on cu.id = c.customer_id
        join sales_docs d on d.company_id = p_company and d.customer_id = c.customer_id and d.kind = 'invoice' and d.subscription_id = c.subscription_id
        where c.company_id = p_company and c.status <> 'ended' and d.status not in ('draft', 'void', 'written_off') and d.due_date < hoy and d.total - coalesce(d.amount_paid, 0) - coalesce(d.written_off, 0) > 0
      union all
      select 2, 'waiting', c.id, cu.display_name, t.title, (t.waiting_since at time zone 'UTC')::date, t.id from seo_tasks t join seo_clients c on c.id = t.client_id join customers cu on cu.id = c.customer_id
        where t.company_id = p_company and t.status = 'waiting' and c.status = 'active' and t.waiting_since < now() - interval '3 days'
      union all
      select 3, 'bill', c.id, cu.display_name, s.number, s.next_billing_date, s.id from seo_clients c join customers cu on cu.id = c.customer_id join subscriptions s on s.id = c.subscription_id
        where c.company_id = p_company and c.status = 'active' and s.status = 'live' and s.next_billing_date <= hoy
      union all
      select 4, 'category', c.id, cu.display_name, c.categories ->> 'main', c.category_changed_on, c.id from seo_clients c join customers cu on cu.id = c.customer_id
        where c.company_id = p_company and c.status = 'active' and (c.category_changed_on + interval '6 months')::date > hoy
    ) u order by o, d limit 12) a;
  return jsonb_build_object('today', hoy, 'tasks', v_tasks, 'alerts', v_alerts, 'counts', v_n || jsonb_build_object('mrr', v_mrr), 'clients', seo_client_rows(p_company, hoy));
end $$;
revoke all on function public.seo_desk(uuid) from public, anon;
grant execute on function public.seo_desk(uuid) to authenticated;
notify pgrst, 'reload schema';
