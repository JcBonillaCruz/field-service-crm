-- =====================================================================
-- Paso M.5a · Marketing y SEO local: paquetes, clientes, plan del mes y mesa de trabajo.
--  1. seo_packages: lo que vende la agencia (precio y tareas que se crean solas cada mes).
--  2. seo_clients: la ficha SEO de un cliente que YA existe en customers (no se copia el cliente). Se escribe solo con funciones.
--  3. seo_tasks: las tareas. Las del paquete nacen una sola vez por mes (índice único), aunque dos personas abran la mesa a la vez.
--  4. seo_activity: "lo último que pasó" de cada cliente.
--  5. Candado: la categoría de la ficha no se cambia dos veces en 6 meses sin que el dueño o gerente lo confirme.
--  Solo empresas de marketing / SEO / diseño web, y solo dueño, gerente y oficina. NO se guardan contraseñas.
-- Se corre ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================

-- Igual que subsOn() en src/lib/admin-data.ts
create or replace function public.company_is_marketing(p_company uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select industry ~* '(market|seo|web|agency|advertis)' from companies where id = p_company), false);
$$;
revoke all on function public.company_is_marketing(uuid) from public, anon;
grant execute on function public.company_is_marketing(uuid) to authenticated;

-- Fecha de hoy de la compañía
create or replace function public.seo_today(p_company uuid) returns date
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare z text;
begin
  select nullif(timezone, '') into z from job_settings where company_id = p_company;
  begin return (now() at time zone coalesce(z, 'America/Chicago'))::date;
  exception when others then return (now() at time zone 'America/Chicago')::date; end;
end $$;
revoke all on function public.seo_today(uuid) from public, anon, authenticated;

-- ¿Puede entrar? (rol y tipo de empresa)
create or replace function public.seo_can(p_company uuid, p_roles text[] default '{owner,manager,office}') returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_company is not null and p_company = any (public.bp_my(p_roles)) and public.company_is_marketing(p_company);
$$;
revoke all on function public.seo_can(uuid, text[]) from public, anon;
grant execute on function public.seo_can(uuid, text[]) to authenticated;

-- Las tareas de un paquete: [{id,title,kind,qty,when:'weekday'|'every'|'week'|'day',n,who,approve}]
create or replace function public.seo_tasks_ok(t jsonb) returns boolean language plpgsql immutable set search_path = public, pg_temp as $$
declare x jsonb; n int;
begin
  if jsonb_typeof(t) <> 'array' or jsonb_array_length(t) > 40 then return false; end if;
  for x in select * from jsonb_array_elements(t) loop
    n := (x ->> 'n')::int;
    if coalesce(x ->> 'id', '') !~ '^[A-Za-z0-9-]{4,40}$' or char_length(btrim(coalesce(x ->> 'title', ''))) not between 1 and 120
      or coalesce(x ->> 'kind', '') not in ('gbp', 'web', 'citations', 'reviews', 'map', 'report', 'other')
      or coalesce((x ->> 'qty')::int, 0) not between 1 and 500 or n is null
      or not (case x ->> 'when' when 'weekday' then n between 1 and 7 and (x ->> 'qty')::int <= 31 when 'every' then n between 1 and 15 when 'week' then n between 1 and 4 when 'day' then n between 1 and 31 else false end)
      or (x ->> 'who') is not null and (x ->> 'who') !~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' then return false; end if;
  end loop;
  return (select count(*) = count(distinct e ->> 'id') from jsonb_array_elements(t) e);
exception when others then return false;
end $$;
revoke all on function public.seo_tasks_ok(jsonb) from public, anon;
grant execute on function public.seo_tasks_ok(jsonb) to authenticated;

-- ---------- Tablas ----------
create table if not exists public.seo_packages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  price numeric(12,2) not null default 0 check (price between 0 and 9999999),
  tasks jsonb not null default '[]'::jsonb check (public.seo_tasks_ok(tasks)),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists seo_packages_company_idx on public.seo_packages (company_id, created_at);

create table if not exists public.seo_clients (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  package_id uuid references public.seo_packages(id) on delete set null,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  owner_id uuid references auth.users(id) on delete set null,      -- quien atiende la cuenta
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  started_on date not null,
  plan_from date not null,                                          -- desde qué día se crean tareas (cambia al reactivar)
  planned_month date,                                               -- último mes con tareas ya creadas
  nap jsonb not null default '{}'::jsonb check (jsonb_typeof(nap) = 'object' and pg_column_size(nap) < 6000),               -- {name,address,phone,web,hours,areas}
  categories jsonb not null default '{}'::jsonb check (jsonb_typeof(categories) = 'object' and pg_column_size(categories) < 4000), -- {main, extra[]}
  category_changed_on date,
  access jsonb not null default '{}'::jsonb check (jsonb_typeof(access) = 'object' and pg_column_size(access) < 2000),       -- {gbp:{s,on},…} nunca contraseñas
  created_by_name text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (company_id, customer_id)
);
create index if not exists seo_clients_customer_idx on public.seo_clients (customer_id);
create index if not exists seo_clients_package_idx on public.seo_clients (package_id) where package_id is not null;
create index if not exists seo_clients_sub_idx on public.seo_clients (subscription_id) where subscription_id is not null;
create index if not exists seo_clients_owner_idx on public.seo_clients (owner_id) where owner_id is not null;

create table if not exists public.seo_tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  client_id uuid not null references public.seo_clients(id) on delete cascade,
  month date not null,                                              -- a qué mes cuenta
  title text not null check (char_length(btrim(title)) between 1 and 160),
  kind text not null default 'other' check (kind in ('gbp', 'web', 'citations', 'reviews', 'map', 'report', 'other')),
  qty smallint not null default 1 check (qty between 1 and 500),
  due date not null,
  status text not null default 'todo' check (status in ('todo', 'doing', 'waiting', 'review', 'done')),
  assignee uuid references auth.users(id) on delete set null,
  approve boolean not null default false,                           -- la aprueba el cliente
  repeat_days smallint check (repeat_days between 1 and 15),        -- "cada 2 días": al marcarla vuelve sola hasta fin de mes
  note text check (char_length(note) <= 2000),
  src text,                                                         -- de qué tarea del paquete nació (vacío = a mano)
  waiting_since timestamptz, done_at timestamptz, done_by_name text,
  created_by_name text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists seo_tasks_src_uq on public.seo_tasks (client_id, month, src) where src is not null;
create index if not exists seo_tasks_month_idx on public.seo_tasks (company_id, month);
create index if not exists seo_tasks_open_idx on public.seo_tasks (company_id, due) where status <> 'done';
create index if not exists seo_tasks_assignee_idx on public.seo_tasks (assignee) where assignee is not null;

create table if not exists public.seo_activity (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  client_id uuid not null references public.seo_clients(id) on delete cascade,
  what text not null, detail text, who text, created_at timestamptz not null default now()
);
create index if not exists seo_activity_client_idx on public.seo_activity (client_id, id desc);
create index if not exists seo_activity_company_idx on public.seo_activity (company_id);

-- ---------- Permisos ----------
alter table public.seo_packages enable row level security;
alter table public.seo_clients enable row level security;
alter table public.seo_tasks enable row level security;
alter table public.seo_activity enable row level security;
do $$ declare t text; begin
  foreach t in array array['seo_packages', 'seo_clients', 'seo_tasks', 'seo_activity'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (company_id = any ((select public.bp_my(''{owner,manager,office}''::text[]))::uuid[]))', t || '_read', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
-- Paquetes: los cambian dueño y gerente
drop policy if exists seo_packages_insert on public.seo_packages;
create policy seo_packages_insert on public.seo_packages for insert to authenticated with check (public.seo_can(company_id, '{owner,manager}'));
drop policy if exists seo_packages_update on public.seo_packages;
create policy seo_packages_update on public.seo_packages for update to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[])) with check (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));
drop policy if exists seo_packages_delete on public.seo_packages;
create policy seo_packages_delete on public.seo_packages for delete to authenticated using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));
grant insert (id, company_id, name, price, tasks), update (name, price, tasks), delete on public.seo_packages to authenticated;
-- Tareas: las trabaja también la oficina; solo se tocan estas columnas
drop policy if exists seo_tasks_insert on public.seo_tasks;
create policy seo_tasks_insert on public.seo_tasks for insert to authenticated with check (public.seo_can(company_id));
drop policy if exists seo_tasks_update on public.seo_tasks;
create policy seo_tasks_update on public.seo_tasks for update to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[])) with check (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
drop policy if exists seo_tasks_delete on public.seo_tasks;
create policy seo_tasks_delete on public.seo_tasks for delete to authenticated using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
grant insert (id, company_id, client_id, title, kind, qty, due, status, assignee, approve, note), update (title, kind, qty, due, status, assignee, approve, note), delete on public.seo_tasks to authenticated;

-- ---------- Reglas de cada tarea ----------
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
  new.title := btrim(new.title); new.note := nullif(btrim(new.note), '');
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status = 'waiting' then new.waiting_since := now(); else new.waiting_since := null; end if;
    if new.status = 'done' then
      who := job_actor_name(); hoy := seo_today(new.company_id);
      nxt := greatest(new.due, hoy) + coalesce(new.repeat_days, 0)::int;
      insert into seo_activity (company_id, client_id, what, detail, who) values (new.company_id, new.client_id, 'done', new.title, who);
      if new.repeat_days is not null and nxt < (new.month + interval '1 month')::date then
        new.status := 'todo'; new.due := nxt;   -- vuelve sola
      else new.done_at := now(); new.done_by_name := who; end if;
    else
      new.done_at := null; new.done_by_name := null;
      if new.status = 'waiting' then insert into seo_activity (company_id, client_id, what, detail, who) values (new.company_id, new.client_id, 'waiting', new.title, job_actor_name()); end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.trg_seo_task() from public, anon, authenticated;
drop trigger if exists seo_tasks_before on public.seo_tasks;
create trigger seo_tasks_before before insert or update on public.seo_tasks for each row execute function public.trg_seo_task();

create or replace function public.trg_seo_package() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin new.name := btrim(new.name); new.updated_at := now(); return new; end $$;
revoke all on function public.trg_seo_package() from public, anon, authenticated;
drop trigger if exists seo_packages_before on public.seo_packages;
create trigger seo_packages_before before insert or update on public.seo_packages for each row execute function public.trg_seo_package();

-- ---------- Las tareas del mes nacen del paquete ----------
create or replace function public.seo_plan_client(p_client uuid, p_month date) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients; k jsonb; i int; v_when text; v_n int; v_qty int; first_d date; occ int; d date; last_d date := (p_month + interval '1 month')::date - 1; v_who uuid;
begin
  select * into c from seo_clients where id = p_client;
  if c.id is null or c.package_id is null then return; end if;
  for k in select e from seo_packages p, jsonb_array_elements(p.tasks) e where p.id = c.package_id and p.company_id = c.company_id loop
    v_when := k ->> 'when'; v_n := (k ->> 'n')::int; v_qty := (k ->> 'qty')::int;
    v_who := coalesce((select m.user_id from company_members m where m.company_id = c.company_id and m.user_id = (k ->> 'who')::uuid and m.is_active),
                      (select m.user_id from company_members m where m.company_id = c.company_id and m.user_id = c.owner_id and m.is_active));
    if v_when = 'weekday' then      -- una tarea por cada vez, repartidas en los lunes (martes…) del mes
      first_d := p_month + ((v_n - extract(isodow from p_month)::int + 7) % 7);
      occ := (last_d - first_d) / 7 + 1;
      for i in 0 .. v_qty - 1 loop
        d := first_d + 7 * ((i * occ) / v_qty);
        if d >= c.plan_from then
          insert into seo_tasks (company_id, client_id, month, title, kind, due, assignee, approve, src)
          values (c.company_id, c.id, p_month, k ->> 'title', k ->> 'kind', d, v_who, coalesce((k ->> 'approve')::boolean, false), (k ->> 'id') || ':' || i)
          on conflict (client_id, month, src) where src is not null do nothing;
        end if;
      end loop;
    else
      d := case v_when when 'every' then greatest(p_month, c.plan_from) when 'week' then p_month + 7 * v_n - 1 else least(p_month + v_n - 1, last_d) end;
      if d >= c.plan_from and d <= last_d then
        insert into seo_tasks (company_id, client_id, month, title, kind, qty, due, assignee, approve, repeat_days, src)
        values (c.company_id, c.id, p_month, k ->> 'title', k ->> 'kind', v_qty, d, v_who, coalesce((k ->> 'approve')::boolean, false), case when v_when = 'every' then v_n end, (k ->> 'id') || ':0')
        on conflict (client_id, month, src) where src is not null do nothing;
      end if;
    end if;
  end loop;
end $$;
revoke all on function public.seo_plan_client(uuid, date) from public, anon, authenticated;

-- Barata: si el mes ya está hecho no toca nada
create or replace function public.seo_ensure_month(p_company uuid) returns date
language plpgsql security definer set search_path = public, pg_temp as $$
declare hoy date := seo_today(p_company); m date := date_trunc('month', hoy)::date; r record;
begin
  for r in select id from seo_clients where company_id = p_company and status = 'active' and package_id is not null and plan_from < (m + interval '1 month')::date
      and (planned_month is null or planned_month < m) for update skip locked loop
    perform seo_plan_client(r.id, m);
    update seo_clients set planned_month = m where id = r.id;
  end loop;
  return hoy;
end $$;
revoke all on function public.seo_ensure_month(uuid) from public, anon, authenticated;

-- ---------- Cliente nuevo: ficha, mensualidad y primeras tareas, todo o nada ----------
-- p: {customer_id, package_id, owner_id, start, sub:'new'|'none'|<uuid>, price, first:[{title,kind,week}]}
create or replace function public.seo_client_add(p_company uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare cu customers; pk seo_packages; a customer_addresses; v_id uuid; v_sub uuid; v_start date := (p ->> 'start')::date; v_owner uuid := nullif(p ->> 'owner_id', '')::uuid; hoy date; f jsonb;
  v_price numeric := round(coalesce((p ->> 'price')::numeric, 0), 2); v_emails text[]; v_no text;
begin
  if not seo_can(p_company) then raise exception 'NO_ACCESS'; end if;
  if pg_column_size(p) > 20000 then raise exception 'BAD_DATA'; end if;
  hoy := seo_today(p_company);
  if v_start is null or v_start < hoy - 3650 or v_start > hoy + 366 then raise exception 'BAD_START'; end if;
  select * into cu from customers where id = (p ->> 'customer_id')::uuid and company_id = p_company;
  if cu.id is null then raise exception 'BAD_CUSTOMER'; end if;
  if exists (select 1 from seo_clients where company_id = p_company and customer_id = cu.id) then raise exception 'ALREADY'; end if;
  select * into pk from seo_packages where id = nullif(p ->> 'package_id', '')::uuid and company_id = p_company;
  if pk.id is null then raise exception 'BAD_PACKAGE'; end if;
  if v_owner is not null and not exists (select 1 from company_members where company_id = p_company and user_id = v_owner and is_active) then raise exception 'BAD_ASSIGNEE'; end if;
  select * into a from customer_addresses where customer_id = cu.id order by is_primary desc, created_at limit 1;

  if p ->> 'sub' = 'new' then
    if v_price <= 0 or v_price > 9999999 then raise exception 'BAD_PRICE'; end if;
    select array_agg(email) into v_emails from (select email from customer_emails where customer_id = cu.id and coalesce(email, '') <> '' order by is_primary desc, position limit 1) e;
    v_no := next_sales_number(p_company, 'subscription');
    insert into subscriptions (company_id, number, customer_id, customer_name, emails, billing_address, address_id, profile_name, bill_every, bill_unit, start_date, next_billing_date, status, payment_terms, subtotal, total, created_by_name)
    values (p_company, v_no, cu.id, coalesce(cu.display_name, ''), coalesce(v_emails, case when coalesce(cu.email, '') <> '' then array[cu.email] else '{}'::text[] end),
      case when a.id is not null then jsonb_build_object('label', a.label, 'street', a.street, 'unit', a.unit, 'city', a.city, 'state', a.state, 'zip', a.zip, 'country', a.country) end,
      null, pk.name, 1, 'month', greatest(v_start, hoy), greatest(v_start, hoy), 'live', coalesce(nullif(cu.payment_terms, ''), 'Due on Receipt'), v_price, v_price, job_actor_name())
    returning id into v_sub;
    insert into sales_lines (company_id, subscription_id, position, name, quantity, rate, amount) values (p_company, v_sub, 0, pk.name, 1, v_price, v_price);
    insert into sales_activity (company_id, entity, entity_id, message, actor_name) values (p_company, 'subscription', v_sub, 'Subscription created · ' || to_char(v_price, 'FM999G999G990D00') || ' every 1 month', job_actor_name());
  elsif coalesce(p ->> 'sub', 'none') <> 'none' then
    select id into v_sub from subscriptions where id = (p ->> 'sub')::uuid and company_id = p_company and customer_id = cu.id;
    if v_sub is null then raise exception 'BAD_SUB'; end if;
  end if;

  insert into seo_clients (company_id, customer_id, package_id, subscription_id, owner_id, started_on, plan_from, nap, created_by_name)
  values (p_company, cu.id, pk.id, v_sub, v_owner, v_start, greatest(v_start, hoy),
    jsonb_strip_nulls(jsonb_build_object('name', coalesce(nullif(cu.company_name, ''), cu.display_name), 'phone', nullif(cu.phone, ''),
      'address', nullif(concat_ws(', ', nullif(a.street, ''), nullif(a.unit, ''), nullif(a.city, ''), nullif(concat_ws(' ', nullif(a.state, ''), nullif(a.zip, '')), '')), ''))), job_actor_name())
  returning id into v_id;
  insert into seo_activity (company_id, client_id, what, detail, who) values (p_company, v_id, 'added', pk.name, job_actor_name());

  -- Tareas del arranque, contadas desde el día en que empieza
  if jsonb_typeof(p -> 'first') = 'array' and jsonb_array_length(p -> 'first') <= 20 then
    for f in select * from jsonb_array_elements(p -> 'first') loop
      insert into seo_tasks (company_id, client_id, title, kind, due, assignee, src)
      values (p_company, v_id, left(f ->> 'title', 160), coalesce(f ->> 'kind', 'other'), greatest(v_start, hoy) + 7 * least(greatest(coalesce((f ->> 'week')::int, 1), 1), 8) - 1,
        v_owner, null);
    end loop;
  end if;
  perform seo_ensure_month(p_company);
  return v_id;
end $$;
revoke all on function public.seo_client_add(uuid, jsonb) from public, anon;
grant execute on function public.seo_client_add(uuid, jsonb) to authenticated;

-- ---------- Guardar la ficha: solo llega lo que cambió ----------
create or replace function public.seo_client_save(p_id uuid, p jsonb, p_force boolean default false) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients; hoy date; v_cat jsonb; v_owner uuid; v_pkg uuid; v_sub uuid; x record; until date;
begin
  select * into c from seo_clients where id = p_id for update;
  if c.id is null or not seo_can(c.company_id) then raise exception 'NO_ACCESS'; end if;
  if pg_column_size(p) > 20000 then raise exception 'BAD_DATA'; end if;
  hoy := seo_today(c.company_id);
  if p ? 'nap' then
    select coalesce(jsonb_object_agg(k, left(btrim(v), 600)), '{}'::jsonb) into c.nap from jsonb_each_text(p -> 'nap') e(k, v) where k in ('name', 'address', 'phone', 'web', 'hours', 'areas') and btrim(coalesce(v, '')) <> '';
    insert into seo_activity (company_id, client_id, what, who) values (c.company_id, c.id, 'nap', job_actor_name());
  end if;
  if p ? 'categories' then
    v_cat := jsonb_build_object('main', left(btrim(coalesce(p #>> '{categories,main}', '')), 120),
      'extra', coalesce((select jsonb_agg(left(btrim(v), 120)) from (select v from jsonb_array_elements_text(case when jsonb_typeof(p #> '{categories,extra}') = 'array' then p #> '{categories,extra}' else '[]'::jsonb end) v where btrim(v) <> '' limit 9) q), '[]'::jsonb));
    if v_cat is distinct from c.categories then
      until := (c.category_changed_on + interval '6 months')::date;
      if until > hoy and not (p_force and seo_can(c.company_id, '{owner,manager}')) then raise exception 'CATEGORY_LOCKED'; end if;
      -- La primera vez solo se anota lo que ya tiene la ficha: eso no es un cambio
      if coalesce(c.categories ->> 'main', '') <> '' then c.category_changed_on := hoy; end if;
      c.categories := v_cat;
      insert into seo_activity (company_id, client_id, what, detail, who) values (c.company_id, c.id, 'category', v_cat ->> 'main', job_actor_name());
    end if;
  end if;
  if p ? 'category_changed_on' then
    c.category_changed_on := nullif(p ->> 'category_changed_on', '')::date;
    if c.category_changed_on > hoy then raise exception 'BAD_DATA'; end if;
  end if;
  if p ? 'access' then
    for x in select key k, value v from jsonb_each(p -> 'access') loop
      if x.k not in ('gbp', 'gsc', 'ga4', 'wp', 'host') or coalesce(x.v ->> 's', '') not in ('no', 'asked', 'yes', 'admin') then raise exception 'BAD_DATA'; end if;
      if c.access #>> array[x.k, 's'] is distinct from x.v ->> 's' then c.access := c.access || jsonb_build_object(x.k, jsonb_build_object('s', x.v ->> 's', 'on', hoy)); end if;
    end loop;
    insert into seo_activity (company_id, client_id, what, who) values (c.company_id, c.id, 'access', job_actor_name());
  end if;
  if p ? 'owner_id' then
    v_owner := nullif(p ->> 'owner_id', '')::uuid;
    if v_owner is not null and not exists (select 1 from company_members where company_id = c.company_id and user_id = v_owner and is_active) then raise exception 'BAD_ASSIGNEE'; end if;
    c.owner_id := v_owner;
  end if;
  if p ? 'subscription_id' then
    v_sub := nullif(p ->> 'subscription_id', '')::uuid;
    if v_sub is not null and not exists (select 1 from subscriptions where id = v_sub and company_id = c.company_id and customer_id = c.customer_id) then raise exception 'BAD_SUB'; end if;
    c.subscription_id := v_sub;
  end if;
  if p ? 'status' and p ->> 'status' <> c.status then
    if p ->> 'status' = 'active' then c.plan_from := greatest(hoy, c.started_on); c.planned_month := null; end if; -- al volver, solo lo que falta del mes
    c.status := p ->> 'status';
    insert into seo_activity (company_id, client_id, what, detail, who) values (c.company_id, c.id, 'status', c.status, job_actor_name());
  end if;
  if p ? 'package_id' then
    v_pkg := nullif(p ->> 'package_id', '')::uuid;
    if v_pkg is not null and not exists (select 1 from seo_packages where id = v_pkg and company_id = c.company_id) then raise exception 'BAD_PACKAGE'; end if;
    if v_pkg is distinct from c.package_id then
      -- Con "este mes también": se quitan las tareas del paquete anterior que nadie ha empezado y nacen las del nuevo
      if coalesce((p ->> 'replan')::boolean, false) or c.package_id is null then
        delete from seo_tasks where client_id = c.id and month = date_trunc('month', hoy)::date and src is not null and status = 'todo';
        c.plan_from := greatest(hoy, c.started_on); c.planned_month := null;
      end if;
      c.package_id := v_pkg;
      insert into seo_activity (company_id, client_id, what, detail, who) values (c.company_id, c.id, 'package', (select name from seo_packages where id = v_pkg), job_actor_name());
    end if;
  end if;
  update seo_clients set nap = c.nap, categories = c.categories, category_changed_on = c.category_changed_on, access = c.access, owner_id = c.owner_id, subscription_id = c.subscription_id,
    status = c.status, plan_from = c.plan_from, planned_month = c.planned_month, package_id = c.package_id, updated_at = now() where id = c.id;
  perform seo_ensure_month(c.company_id);
end $$;
revoke all on function public.seo_client_save(uuid, jsonb, boolean) from public, anon;
grant execute on function public.seo_client_save(uuid, jsonb, boolean) to authenticated;

create or replace function public.seo_client_remove(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from seo_clients where id = p_id and seo_can(company_id, '{owner,manager}');
  if not found then raise exception 'NO_ACCESS'; end if;
end $$;
revoke all on function public.seo_client_remove(uuid) from public, anon;
grant execute on function public.seo_client_remove(uuid) to authenticated;

-- "Deshacer" después de marcar Hecho: la tarea vuelve a como estaba (las que se repiten recuperan su fecha)
create or replace function public.seo_task_undo(p_id uuid, p_status text, p_due date) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t seo_tasks;
begin
  select * into t from seo_tasks where id = p_id;
  if t.id is null or not seo_can(t.company_id) or p_status is null or p_status = 'done' or p_due is null then raise exception 'NO_ACCESS'; end if;
  update seo_tasks set status = p_status, due = p_due where id = p_id;
  update seo_activity set what = 'undone' where id = (select max(id) from seo_activity where client_id = t.client_id and what = 'done' and detail = t.title and created_at > now() - interval '1 hour');
end $$;
revoke all on function public.seo_task_undo(uuid, text, date) from public, anon;
grant execute on function public.seo_task_undo(uuid, text, date) to authenticated;

-- ---------- Clientes con su avance del mes ----------
create or replace function public.seo_client_rows(p_company uuid, p_today date) returns jsonb
language sql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan as $$
  with k as (
    select client_id, kind, count(*) filter (where month = date_trunc('month', p_today)::date) n, count(*) filter (where month = date_trunc('month', p_today)::date and status = 'done') done,
      count(*) filter (where status = 'waiting') waiting, count(*) filter (where status not in ('done', 'waiting') and due < p_today) late,
      min(due) filter (where kind = 'report' and status <> 'done') report_due, bool_or(kind = 'report' and status = 'done' and month = date_trunc('month', p_today)::date) report_done
    from seo_tasks where company_id = p_company and (month = date_trunc('month', p_today)::date or (status <> 'done' and (repeat_days is null or month > p_today))) group by client_id, kind
  ), t as (
    select client_id, sum(n)::int n, sum(done)::int done, sum(waiting)::int waiting, sum(late)::int late, min(report_due) report_due, bool_or(report_done) report_done,
      coalesce(jsonb_agg(jsonb_build_object('k', kind, 'n', n, 'done', done) order by n desc, kind) filter (where n > 0), '[]'::jsonb) areas
    from k group by client_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'customer_id', c.customer_id, 'name', coalesce(cu.display_name, ''), 'package', p.name, 'status', c.status, 'started_on', c.started_on,
      'n', coalesce(t.n, 0), 'done', coalesce(t.done, 0), 'late', coalesce(t.late, 0), 'waiting', coalesce(t.waiting, 0), 'areas', coalesce(t.areas, '[]'::jsonb),
      'report_due', t.report_due, 'report_done', coalesce(t.report_done, false),
      'owed', coalesce(o.owed, 0), 'owed_late', coalesce(o.late, false), 'next_bill', case when s.status = 'live' then s.next_billing_date end,
      'no_nap', (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(array['name', 'address', 'phone', 'web', 'hours', 'areas']) x where coalesce(c.nap ->> x, '') = ''),
      'no_access', (select count(*) from unnest(array['gbp', 'gsc', 'ga4', 'wp', 'host']) x where coalesce(c.access #>> array[x, 's'], 'no') not in ('yes', 'admin')),
      'no_category', coalesce(c.categories ->> 'main', '') = '',
      'state', case when c.status <> 'active' then c.status when t.late > 0 then 'late' when t.waiting > 0 then 'waiting' when t.n > 0 and t.n = t.done then 'finished' when c.started_on > p_today then 'future' else 'ok' end)
    order by (c.status = 'active') desc, cu.display_name, c.id), '[]'::jsonb)
  from seo_clients c join customers cu on cu.id = c.customer_id left join seo_packages p on p.id = c.package_id left join t on t.client_id = c.id left join subscriptions s on s.id = c.subscription_id
  left join lateral (select sum(d.total - coalesce(d.amount_paid, 0) - coalesce(d.written_off, 0)) owed, bool_or(d.due_date < p_today) late from sales_docs d
    where d.customer_id = c.customer_id and d.company_id = p_company and d.kind = 'invoice' and d.status not in ('draft', 'void', 'written_off') and d.total - coalesce(d.amount_paid, 0) - coalesce(d.written_off, 0) > 0) o on true
  where c.company_id = p_company;
$$;
revoke all on function public.seo_client_rows(uuid, date) from public, anon, authenticated;

create or replace function public.seo_clients_page(p_company uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare hoy date;
begin
  if not seo_can(p_company) then raise exception 'NO_ACCESS'; end if;
  hoy := seo_ensure_month(p_company);
  return jsonb_build_object('today', hoy, 'clients', seo_client_rows(p_company, hoy));
end $$;
revoke all on function public.seo_clients_page(uuid) from public, anon;
grant execute on function public.seo_clients_page(uuid) to authenticated;

create or replace function public.seo_task_json(t public.seo_tasks, p_name text) returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object('id', t.id, 'client_id', t.client_id, 'client', coalesce(p_name, ''), 'title', t.title, 'kind', t.kind, 'qty', t.qty, 'due', t.due, 'status', t.status, 'assignee', t.assignee,
    'approve', t.approve, 'repeat_days', t.repeat_days, 'note', t.note, 'auto', t.src is not null, 'waiting_since', t.waiting_since, 'done_at', t.done_at, 'month', t.month);
$$;
revoke all on function public.seo_task_json(public.seo_tasks, text) from public, anon, authenticated;

-- ---------- Mesa de trabajo en una sola llamada ----------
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
      select 1 o, 'overdue' k, c.id client_id, cu.display_name client, d.number detail, d.due_date d, d.id ref from seo_clients c join customers cu on cu.id = c.customer_id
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

-- ---------- Plan del mes ----------
-- En el mes actual también salen las que quedaron sin terminar de meses anteriores (menos las que se repiten: ya nació la del mes nuevo),
-- las que ya se empezaron y las de los próximos 7 días, aunque sean del mes que sigue
create or replace function public.seo_board(p_company uuid, p_month date default null, p_client uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare hoy date; cur date; m date;
begin
  if not seo_can(p_company) then raise exception 'NO_ACCESS'; end if;
  hoy := seo_ensure_month(p_company); cur := date_trunc('month', hoy)::date; m := date_trunc('month', coalesce(p_month, hoy))::date;
  return jsonb_build_object('today', hoy, 'month', m, 'tasks', coalesce((select jsonb_agg(j order by due, title, id) from (
    select seo_task_json(t, cu.display_name) j, t.due, t.title, t.id from seo_tasks t join seo_clients c on c.id = t.client_id join customers cu on cu.id = c.customer_id
    where t.company_id = p_company and (p_client is null or t.client_id = p_client) and (c.status = 'active' or p_client is not null) and (t.month = m or (m = cur and t.status <> 'done' and t.repeat_days is null and (t.month < cur or t.status <> 'todo' or t.due <= hoy + 7)))
    order by t.due limit 3000) q), '[]'::jsonb));
end $$;
revoke all on function public.seo_board(uuid, date, uuid) from public, anon;
grant execute on function public.seo_board(uuid, date, uuid) to authenticated;

-- ---------- Ficha del cliente en una sola llamada ----------
create or replace function public.seo_client_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients; hoy date;
begin
  select * into c from seo_clients where id = p_id;
  if c.id is null or not seo_can(c.company_id) then return null; end if;
  hoy := seo_ensure_month(c.company_id);
  return jsonb_build_object('today', hoy, 'client', to_jsonb(c) - 'plan_from' - 'planned_month' - 'created_by_name',
    'customer', (select jsonb_build_object('id', id, 'name', display_name, 'language', language, 'phone', phone, 'email', email) from customers where id = c.customer_id),
    'package', (select name from seo_packages where id = c.package_id),
    'board', seo_board(c.company_id, hoy, c.id) -> 'tasks',
    'activity', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'what', what, 'detail', detail, 'who', who, 'at', created_at) order by id desc) from (select * from seo_activity where client_id = c.id order by id desc limit 12) q), '[]'::jsonb),
    'subs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'number', number, 'name', profile_name, 'total', total, 'every', bill_every, 'unit', bill_unit, 'status', status, 'next', next_billing_date) order by created_at desc) from subscriptions where company_id = c.company_id and customer_id = c.customer_id), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'number', number, 'date', doc_date, 'due_date', due_date, 'status', status, 'total', total, 'amount_paid', coalesce(amount_paid, 0), 'written_off', coalesce(written_off, 0)) order by doc_date desc, number desc)
      from (select * from sales_docs where company_id = c.company_id and customer_id = c.customer_id and kind = 'invoice' order by doc_date desc, number desc limit 24) d), '[]'::jsonb));
end $$;
revoke all on function public.seo_client_get(uuid) from public, anon;
grant execute on function public.seo_client_get(uuid) to authenticated;

-- ---------- Aviso en vivo ----------
do $$ declare t text; begin
  foreach t in array array['seo_packages', 'seo_clients', 'seo_tasks'] loop
    execute format('drop trigger if exists bp_live on public.%I', t);
    execute format('create trigger bp_live after insert or update or delete on public.%I for each row execute function public.bp_live()', t);
  end loop;
end $$;
notify pgrst, 'reload schema';
