-- =====================================================================
-- Paso M.5b2 · Plan de 30/60/90 días, cronómetro y reporte en vivo en el enlace del cliente.
--  1. seo_clients: cuándo empieza su plan, cuántos días dura y cómo se llaman sus 3 etapas (vacío = 90 días desde que empezó).
--  2. seo_tasks: si el cliente la ve, su nombre en el otro idioma y el enlace de lo que se terminó.
--  3. seo_time: el cronómetro. Uno corriendo por persona. El tiempo es SOLO de la agencia: seo_portal_get no lo manda nunca.
--  4. Los pasos de los meses que siguen se calculan del paquete (no se guardan): si cambia el paquete, cambia el plan.
--  5. Lo que cambia en una tarea que el cliente ve sube seo_links.rev: así su pantalla se pone al día sola.
-- Se corre DESPUÉS de paso-m.5b-enlace-cliente.sql y ANTES de subir el código. Se puede correr dos veces.
-- (Si algún día se vuelven a correr la M.5a o la M.5b, correr esta otra vez.)
-- =====================================================================
alter table public.seo_clients add column if not exists plan_start date, add column if not exists plan_days smallint check (plan_days between 14 and 366),
  add column if not exists plan_names jsonb check (plan_names is null or (jsonb_typeof(plan_names) = 'array' and jsonb_array_length(plan_names) = 3 and pg_column_size(plan_names) < 1000));
alter table public.seo_links add column if not exists show_now boolean not null default true;
alter table public.seo_activity add column if not exists task_id uuid, add column if not exists url text;
alter table public.seo_tasks add column if not exists tr jsonb check (tr is null or (jsonb_typeof(tr) = 'object' and pg_column_size(tr) < 1500)),   -- {en:"…"} o {es:"…"}: cómo lo lee el cliente en el otro idioma
  add column if not exists url text check (url is null or (url ~* '^https?://[^\s]+$' and char_length(url) <= 800));
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'seo_tasks' and column_name = 'client_sees') then
    alter table public.seo_tasks add column client_sees boolean not null default true;
    -- Las que ya había: el cliente ve las del paquete, las que aprueba y las del arranque. Las puestas a mano se quedan solo para la agencia.
    update public.seo_tasks t set client_sees = false from public.seo_clients c where c.id = t.client_id and t.src is null and not t.approve and t.created_at <> c.created_at;
  end if;
end $$;
create index if not exists seo_tasks_client_due_idx on public.seo_tasks (client_id, due);
create index if not exists seo_activity_done_idx on public.seo_activity (client_id, id desc) where what = 'done' and task_id is not null;
grant insert (client_sees, tr, url), update (client_sees, tr, url) on public.seo_tasks to authenticated;

create table if not exists public.seo_time (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  client_id uuid not null references public.seo_clients(id) on delete cascade,
  task_id uuid not null references public.seo_tasks(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  who text, note text check (char_length(note) <= 200),            -- "ya está el texto, faltan las fotos": esto sí lo ve el cliente
  started_at timestamptz not null default now(), ended_at timestamptz check (ended_at >= started_at)
);
create unique index if not exists seo_time_one_idx on public.seo_time (company_id, user_id) where ended_at is null;
create index if not exists seo_time_task_idx on public.seo_time (task_id);
create index if not exists seo_time_client_idx on public.seo_time (client_id);
create index if not exists seo_time_user_idx on public.seo_time (user_id);
alter table public.seo_time enable row level security;
drop policy if exists seo_time_read on public.seo_time;
create policy seo_time_read on public.seo_time for select to authenticated using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
revoke all on public.seo_time from anon, authenticated;
grant select on public.seo_time to authenticated;
drop trigger if exists bp_live on public.seo_time;
create trigger bp_live after insert or update or delete on public.seo_time for each row execute function public.bp_live();

-- ---------- Reglas de cada tarea (igual que en la M.5a, más el enlace y lo que ve el cliente) ----------
create or replace function public.trg_seo_task() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare hoy date; nxt date; who text;
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from seo_clients where id = new.client_id and company_id = new.company_id) then raise exception 'BAD_CLIENT'; end if;
    new.month := coalesce(new.month, date_trunc('month', new.due)::date);
    if new.src is null then new.created_by_name := job_actor_name(); end if;
  else
    -- Una tarea puesta a mano cuenta en el mes de su fecha; la del paquete se queda en su mes
    if new.src is null and new.due is distinct from old.due then new.month := date_trunc('month', new.due)::date; end if;
    new.updated_at := now();
  end if;
  if new.assignee is not null and (tg_op = 'INSERT' or new.assignee is distinct from old.assignee)
     and not exists (select 1 from company_members where company_id = new.company_id and user_id = new.assignee and is_active) then raise exception 'BAD_ASSIGNEE'; end if;
  new.title := btrim(new.title); new.note := nullif(btrim(new.note), ''); new.url := nullif(btrim(new.url), '');
  if new.approve then new.client_sees := true; end if; -- lo que él aprueba, lo ve
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status = 'waiting' then new.waiting_since := now(); else new.waiting_since := null; end if;
    if new.status = 'done' then
      who := job_actor_name(); hoy := seo_today(new.company_id);
      nxt := greatest(new.due, hoy) + coalesce(new.repeat_days, 0)::int;
      insert into seo_activity (company_id, client_id, what, detail, who, task_id, url) values (new.company_id, new.client_id, 'done', new.title, who, new.id, new.url);
      if new.repeat_days is not null and nxt < (new.month + interval '1 month')::date then
        new.status := 'todo'; new.due := nxt; new.url := null;   -- vuelve sola
      else new.done_at := now(); new.done_by_name := who; end if;
    else
      new.done_at := null; new.done_by_name := null;
      if new.status = 'waiting' then insert into seo_activity (company_id, client_id, what, detail, who) values (new.company_id, new.client_id, 'waiting', new.title, job_actor_name()); end if;
    end if;
  end if;
  return new;
end $$;

create or replace function public.seo_task_json(t public.seo_tasks, p_name text) returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object('id', t.id, 'client_id', t.client_id, 'client', coalesce(p_name, ''), 'title', t.title, 'kind', t.kind, 'qty', t.qty, 'due', t.due, 'status', t.status, 'assignee', t.assignee,
    'approve', t.approve, 'repeat_days', t.repeat_days, 'note', t.note, 'auto', t.src is not null, 'waiting_since', t.waiting_since, 'done_at', t.done_at, 'month', t.month, 'sees', t.client_sees, 'tr', t.tr, 'url', t.url);
$$;

-- Después de guardar: se detiene el cronómetro si ya no está en curso y se le avisa a la pantalla del cliente
create or replace function public.trg_seo_task_after() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.status <> 'doing' and old.status is distinct from new.status then
    update seo_time set ended_at = now() where task_id = new.id and ended_at is null;
  end if;
  if tg_op = 'INSERT' and new.client_sees or tg_op = 'DELETE' and old.client_sees
    or tg_op = 'UPDATE' and (old.client_sees or new.client_sees) and (old.title, old.tr, old.qty, old.kind, old.due, old.status, old.url, old.client_sees) is distinct from (new.title, new.tr, new.qty, new.kind, new.due, new.status, new.url, new.client_sees) then
    update seo_links set rev = rev + 1 where client_id = case when tg_op = 'DELETE' then old.client_id else new.client_id end;
  end if;
  return null;
end $$;
create or replace function public.trg_seo_time_rev() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin update seo_links set rev = rev + 1 where client_id = case when tg_op = 'DELETE' then old.client_id else new.client_id end; return null; end $$;
revoke all on function public.trg_seo_task_after() from public, anon, authenticated;
revoke all on function public.trg_seo_time_rev() from public, anon, authenticated;
drop trigger if exists seo_tasks_after on public.seo_tasks;
create trigger seo_tasks_after after insert or update or delete on public.seo_tasks for each row execute function public.trg_seo_task_after();
drop trigger if exists seo_time_rev on public.seo_time;
create trigger seo_time_rev after insert or update or delete on public.seo_time for each row execute function public.trg_seo_time_rev();
drop trigger if exists seo_clients_rev on public.seo_clients;
create trigger seo_clients_rev after update on public.seo_clients for each row
  when ((old.access, old.status, old.plan_start, old.plan_days, old.plan_names, old.package_id) is distinct from (new.access, new.status, new.plan_start, new.plan_days, new.plan_names, new.package_id)) execute function public.trg_seo_client_rev();

-- ---------- Las tareas que un paquete da en un mes: las usan el plan del mes (las guarda) y el plan de 90 días (solo las mira) ----------
create or replace function public.seo_plan_rows(c public.seo_clients, p_month date) returns table (title text, kind text, qty int, due date, assignee uuid, approve boolean, repeat_days int, src text, tr jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare k jsonb; i int; v_when text; v_n int; v_qty int; first_d date; occ int; last_d date := (p_month + interval '1 month')::date - 1;
begin
  for k in select e from seo_packages p, jsonb_array_elements(p.tasks) e where p.id = c.package_id and p.company_id = c.company_id loop
    v_when := k ->> 'when'; v_n := (k ->> 'n')::int; v_qty := (k ->> 'qty')::int;
    title := k ->> 'title'; kind := k ->> 'kind'; approve := coalesce((k ->> 'approve')::boolean, false); tr := case when jsonb_typeof(k -> 'tr') = 'object' then k -> 'tr' end;
    assignee := coalesce((select m.user_id from company_members m where m.company_id = c.company_id and m.user_id = (k ->> 'who')::uuid and m.is_active),
                         (select m.user_id from company_members m where m.company_id = c.company_id and m.user_id = c.owner_id and m.is_active));
    if v_when = 'weekday' then      -- una tarea por cada vez, repartidas en los lunes (martes…) del mes
      first_d := p_month + ((v_n - extract(isodow from p_month)::int + 7) % 7);
      occ := (last_d - first_d) / 7 + 1; qty := 1; repeat_days := null;
      for i in 0 .. v_qty - 1 loop
        due := first_d + 7 * ((i * occ) / v_qty); src := (k ->> 'id') || ':' || i;
        if due >= c.plan_from then return next; end if;
      end loop;
    else
      due := case v_when when 'every' then greatest(p_month, c.plan_from) when 'week' then p_month + 7 * v_n - 1 else least(p_month + v_n - 1, last_d) end;
      qty := v_qty; repeat_days := case when v_when = 'every' then v_n end; src := (k ->> 'id') || ':0';
      if due >= c.plan_from and due <= last_d then return next; end if;
    end if;
  end loop;
end $$;
create or replace function public.seo_plan_client(p_client uuid, p_month date) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients;
begin
  select * into c from seo_clients where id = p_client;
  if c.id is null or c.package_id is null then return; end if;
  insert into seo_tasks (company_id, client_id, month, title, kind, qty, due, assignee, approve, repeat_days, src, tr)
    select c.company_id, c.id, p_month, r.title, r.kind, r.qty, r.due, r.assignee, r.approve, r.repeat_days, r.src, r.tr from seo_plan_rows(c, p_month) r
    on conflict (client_id, month, src) where src is not null do nothing;
end $$;

-- ---------- El plan por etapas ----------
-- Sin plan escogido: 90 días desde que empezó, y al terminar empieza otro solo
create or replace function public.seo_plan_range(c public.seo_clients, p_today date) returns table (s date, n int, auto boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(c.plan_start, c.started_on + 90 * greatest(0, (p_today - c.started_on) / 90)), coalesce(c.plan_days, 90)::int, c.plan_start is null;
$$;
-- Pasos guardados y los que van a nacer del paquete en los meses que siguen (id vacío)
create or replace function public.seo_steps(c public.seo_clients, p_today date) returns table (id uuid, title text, tr jsonb, kind text, qty int, due date, status text, sees boolean, repeat_days int, url text, stage int, task public.seo_tasks)
language sql stable security definer set search_path = public, pg_temp as $$
  with r as (select * from seo_plan_range(c, p_today)), a as (
    select t.id, t.title, t.tr, t.kind, t.qty::int, t.due, t.status, t.client_sees, t.repeat_days::int, coalesce(t.url, (select ap.url from seo_approvals ap where ap.task_id = t.id and ap.status = 'approved' order by ap.created_at desc limit 1)) url, t task
      from r, seo_tasks t where t.client_id = c.id and t.due >= r.s and t.due < r.s + r.n
    union all
    select null, v.title, v.tr, v.kind, v.qty, v.due, 'todo', true, v.repeat_days, null, null::seo_tasks
      from r, generate_series(date_trunc('month', greatest(p_today, r.s))::timestamp, (r.s + r.n - 1)::timestamp, interval '1 month') g(m), seo_plan_rows(c, g.m::date) v
      where c.status = 'active' and c.package_id is not null and (c.planned_month is null or g.m::date > c.planned_month) and v.due >= r.s and v.due < r.s + r.n
        and not exists (select 1 from seo_tasks x where x.client_id = c.id and x.month = g.m::date and x.src = v.src)
  )
  select a.id, a.title, a.tr, a.kind, a.qty, a.due, a.status, a.client_sees, a.repeat_days, a.url, case when a.due >= r.s + r.n * 2 / 3 then 2 when a.due >= r.s + r.n / 3 then 1 else 0 end, a.task from a, r;
$$;
do $$ declare f text; begin
  foreach f in array array['seo_plan_rows(public.seo_clients, date)', 'seo_plan_client(uuid, date)', 'seo_plan_range(public.seo_clients, date)', 'seo_steps(public.seo_clients, date)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- ---------- Lado de la agencia ----------
-- En qué estoy trabajando (y desde cuándo)
create or replace function public.seo_now(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not seo_can(p_company) then raise exception 'NO_ACCESS'; end if;
  return (select jsonb_build_object('task_id', t.id, 'title', t.title, 'client_id', x.client_id, 'client', coalesce(cu.display_name, ''), 'started_at', x.started_at, 'note', x.note, 'url', t.url, 'at', now(),
      'before', (select coalesce(sum(extract(epoch from y.ended_at - y.started_at)), 0)::int from seo_time y where y.task_id = t.id and y.ended_at is not null),
      'seen', t.client_sees and coalesce(l.is_on and l.show_now, true) and c.status = 'active')
    from seo_time x join seo_tasks t on t.id = x.task_id join seo_clients c on c.id = x.client_id join customers cu on cu.id = c.customer_id left join seo_links l on l.client_id = c.id
    where x.company_id = p_company and x.user_id = auth.uid() and x.ended_at is null limit 1);
end $$;

-- Cronómetro. p_do: start | pause | note {note} | fix {minutes} | finish {url}
create or replace function public.seo_timer(p_task uuid, p_do text, p jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t seo_tasks; me uuid := auth.uid(); v_min int;
begin
  select * into t from seo_tasks where id = p_task for update;
  if t.id is null or me is null or not seo_can(t.company_id) then raise exception 'NO_ACCESS'; end if;
  if p_do = 'start' then
    if t.status in ('waiting', 'done') then raise exception 'BAD_STATE'; end if;
    if exists (select 1 from seo_time where task_id = t.id and user_id = me and ended_at is null) then return; end if;
    update seo_time set ended_at = now() where company_id = t.company_id and user_id = me and ended_at is null; -- una cosa a la vez
    if t.status <> 'doing' or t.assignee is null then update seo_tasks set status = 'doing', assignee = coalesce(assignee, me) where id = t.id; end if;
    insert into seo_time (company_id, client_id, task_id, user_id, who, note)
      values (t.company_id, t.client_id, t.id, me, job_actor_name(), (select note from seo_time where task_id = t.id order by id desc limit 1))
      on conflict (company_id, user_id) where ended_at is null do nothing;
  elsif p_do = 'pause' then update seo_time set ended_at = now() where task_id = t.id and user_id = me and ended_at is null;
  elsif p_do = 'note' then update seo_time set note = nullif(left(btrim(p ->> 'note'), 200), '') where task_id = t.id and user_id = me and ended_at is null;
  elsif p_do = 'fix' then
    v_min := (p ->> 'minutes')::int;
    if v_min is null or v_min not between 0 and 1440 then raise exception 'BAD_DATA'; end if;
    update seo_time set started_at = now() - make_interval(mins => v_min) where task_id = t.id and user_id = me and ended_at is null;
  elsif p_do = 'finish' then update seo_tasks set status = 'done', url = coalesce(nullif(btrim(p ->> 'url'), ''), url) where id = t.id and status <> 'done';
  else raise exception 'BAD_DATA'; end if;
end $$;

-- El plan completo de un cliente, su enlace y quién está trabajando en él
create or replace function public.seo_plan_get(p_client uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); hoy date := seo_ensure_month(c.company_id); l seo_links; v_name text;
begin
  select * into c from seo_clients where id = p_client; -- con el mes ya creado
  l := seo_link_of(c); select display_name into v_name from customers where id = c.customer_id;
  return jsonb_build_object('today', hoy, 'plan', (select jsonb_build_object('start', s, 'days', n, 'auto', auto, 'names', c.plan_names) from seo_plan_range(c, hoy)),
    'link', jsonb_build_object('token', l.token, 'is_on', l.is_on, 'seen_at', l.seen_at, 'show_now', l.show_now), 'person', seo_person(c.customer_id),
    'steps', coalesce((select jsonb_agg(case when k.id is null then jsonb_build_object('id', null, 'title', k.title, 'kind', k.kind, 'qty', k.qty, 'due', k.due, 'status', 'todo', 'sees', true, 'repeat_days', k.repeat_days) else seo_task_json(k.task, v_name) end
        || jsonb_build_object('stage', k.stage, 'secs', coalesce(z.secs, 0)) order by k.due, k.title, k.id)
      from seo_steps(c, hoy) k left join (select task_id, sum(extract(epoch from ended_at - started_at))::int secs from seo_time where client_id = c.id and ended_at is not null group by 1) z on z.task_id = k.id), '[]'::jsonb),
    'now', coalesce((select jsonb_agg(jsonb_build_object('task_id', x.task_id, 'who', x.who, 'mine', x.user_id = auth.uid())) from seo_time x where x.client_id = c.id and x.ended_at is null), '[]'::jsonb));
end $$;

-- p (solo lo que cambia): {start, days, names:[3]|null, show_now}
create or replace function public.seo_plan_save(p_client uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); v_s date; v_n int; v_names jsonb;
begin
  if pg_column_size(p) > 4000 then raise exception 'BAD_DATA'; end if;
  if p ? 'start' then
    v_s := (p ->> 'start')::date; v_n := (p ->> 'days')::int;
    if v_s is null or v_n is null or v_n not between 14 and 366 or abs(v_s - seo_today(c.company_id)) > 730 then raise exception 'BAD_DATA'; end if;
    if jsonb_typeof(p -> 'names') = 'array' then
      if jsonb_array_length(p -> 'names') <> 3 then raise exception 'BAD_DATA'; end if;
      select jsonb_agg(left(btrim(e.v), 40) order by e.i) into v_names from jsonb_array_elements_text(p -> 'names') with ordinality e(v, i);
      if exists (select 1 from jsonb_array_elements_text(v_names) v where coalesce(v, '') = '') then raise exception 'BAD_DATA'; end if;
    end if;
    update seo_clients set plan_start = v_s, plan_days = v_n, plan_names = v_names, updated_at = now() where id = c.id;
  end if;
  if p ? 'show_now' then perform seo_link_of(c); update seo_links set show_now = coalesce((p ->> 'show_now')::boolean, true), rev = rev + 1 where client_id = c.id; end if;
end $$;
do $$ declare f text; begin
  foreach f in array array['seo_now(uuid)', 'seo_timer(uuid, text, jsonb)', 'seo_plan_get(uuid)', 'seo_plan_save(uuid, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- Lado del cliente (solo service_role, con su enlace) ----------
-- Todo lo que ve el cliente. No sale nada interno: ni precios, ni notas, ni tareas con candado, ni el tiempo trabajado.
create or replace function public.seo_portal_get(p_token text, p_seen boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_by_token(p_token); l seo_links; hoy date; m date; v_first boolean; v_s date; v_n int; v_plan jsonb;
begin
  if c.id is null then return null; end if;
  select * into l from seo_links where client_id = c.id;
  if p_seen then
    v_first := l.seen_at is null;
    if v_first or l.seen_at < now() - interval '1 minute' then update seo_links set seen_at = now() where client_id = c.id; end if;
    if v_first then insert into seo_activity (company_id, client_id, what, who) values (c.company_id, c.id, 'opened', seo_person(c.customer_id)); end if;
  end if;
  hoy := seo_today(c.company_id); m := date_trunc('month', hoy)::date;
  -- Su plan por etapas. NUNCA salen el tiempo trabajado ni la hora en que se empezó algo.
  select r.s, r.n into v_s, v_n from seo_plan_range(c, hoy) r;
  select jsonb_build_object('start', v_s, 'days', v_n, 'day', hoy - v_s + 1, 'names', c.plan_names, 'on_time', not coalesce(bool_or(k.due < hoy and k.status not in ('done', 'waiting') and k.repeat_days is null), false),
    'steps', coalesce(jsonb_agg(jsonb_build_object('stage', k.stage, 'title', k.title, 'tr', k.tr, 'qty', k.qty, 'kind', k.kind, 'due', k.due, 'st', case k.status when 'review' then 'doing' else k.status end, 'url', case when k.status = 'done' then k.url end) order by k.due, k.title), '[]'::jsonb))
    into v_plan from seo_steps(c, hoy) k where k.sees;
  return jsonb_build_object('company_id', c.company_id, 'client_id', c.id, 'customer_id', c.customer_id, 'today', hoy, 'rev', l.rev,
    'first', (select coalesce(nullif(btrim(first_name), ''), display_name, '') from customers where id = c.customer_id),
    'business', (select coalesce(display_name, '') from customers where id = c.customer_id),
    'month', (select jsonb_build_object('n', count(*), 'done', count(*) filter (where status = 'done')) from seo_tasks where client_id = c.id and month = m and client_sees),
    'plan', v_plan,
    'now', case when l.show_now and c.status = 'active' then coalesce((select jsonb_agg(jsonb_build_object('title', t.title, 'tr', t.tr, 'kind', t.kind, 'who', split_part(coalesce(x.who, ''), ' ', 1), 'note', x.note) order by x.started_at desc)
      from seo_time x join seo_tasks t on t.id = x.task_id where x.client_id = c.id and x.ended_at is null and x.started_at > now() - interval '8 hours' and t.client_sees), '[]'::jsonb) else '[]'::jsonb end,
    -- Lo que se ha hecho: tareas terminadas y cada vez que se hizo una que se repite
    'did', coalesce((select jsonb_agg(jsonb_build_object('title', q.title, 'tr', q.tr, 'qty', q.qty, 'kind', q.kind, 'at', q.at, 'url', coalesce(q.url, (select url from seo_approvals where task_id = q.id and status = 'approved' order by created_at desc limit 1))) order by q.at desc) from (
      select * from (
        (select t.id, t.title, t.tr, t.qty, t.kind, t.done_at at, t.url from seo_tasks t where t.client_id = c.id and t.status = 'done' and t.client_sees and t.repeat_days is null order by t.done_at desc limit 80)
        union all
        (select t.id, t.title, t.tr, t.qty, t.kind, a.created_at, a.url from seo_activity a join seo_tasks t on t.id = a.task_id where a.client_id = c.id and a.what = 'done' and t.client_sees and t.repeat_days is not null order by a.id desc limit 80)
      ) u order by at desc limit 80) q), '[]'::jsonb),
    'approvals', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'note', a.note, 'url', a.url, 'files', a.files, 'status', a.status, 'answer', a.answer, 'at', a.created_at, 'answered_at', a.answered_at) order by (a.status = 'waiting') desc, a.created_at desc)
      from (select * from seo_approvals where client_id = c.id and status <> 'canceled' order by (status = 'waiting') desc, created_at desc limit 40) a left join seo_tasks t on t.id = a.task_id where a.status <> 'waiting' or t.status is distinct from 'done'), '[]'::jsonb),
    'access', coalesce((select jsonb_agg(k order by k) from jsonb_each(c.access) x(k, v) where v ->> 's' = 'asked' and not l.access_told ? k), '[]'::jsonb), 'access_email', l.access_email,
    'photos', case when l.photos_want is not null then jsonb_build_object('want', l.photos_want, 'got', l.photos_got, 'note', l.photos_note) end,
    'quiz', l.quiz, 'quiz_done', l.quiz_done_at is not null,
    'unread', (select count(*) from seo_messages where client_id = c.id and not from_client and id > l.client_read_id),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'mine', from_client, 'author', case when not from_client then split_part(coalesce(author, ''), ' ', 1) end, 'kind', kind, 'body', body, 'files', files, 'approval_id', approval_id, 'at', created_at) order by id) from (select * from seo_messages where client_id = c.id order by id desc limit 150) q), '[]'::jsonb));
end $$;
revoke all on function public.seo_portal_get(text, boolean) from public, anon, authenticated;
grant execute on function public.seo_portal_get(text, boolean) to service_role;
revoke all on function public.trg_seo_task() from public, anon, authenticated;
revoke all on function public.seo_task_json(public.seo_tasks, text) from public, anon, authenticated;
notify pgrst, 'reload schema';
