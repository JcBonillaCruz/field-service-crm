-- =====================================================================
-- Paso M.4a · Árboles (módulo Jardinería): precios y visita para cotizar.
--  1. tree_settings: cómo cobra la compañía y sus precios (vacío = los de ejemplo, en src/lib/trees.ts).
--  2. tree_visits: la visita (cliente, fecha, un renglón por árbol, madera, permiso, nota). Se guarda SOLO con tree_visit_save.
--  3. tree_visits_page: la lista en una sola llamada, con el estado de su cotización y buscador.
--  4. Fotos: job-photos/trees/<compañía>/<visita>/… (solo dueño, gerente y oficina).
-- Se corre ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
create table if not exists public.tree_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  prices jsonb not null check (jsonb_typeof(prices) = 'object' and pg_column_size(prices) < 8000),
  updated_by_name text, updated_at timestamptz not null default now()
);
alter table public.tree_settings enable row level security;
drop policy if exists tree_settings_read on public.tree_settings;
create policy tree_settings_read on public.tree_settings for select to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
drop policy if exists tree_settings_insert on public.tree_settings;
create policy tree_settings_insert on public.tree_settings for insert to authenticated
  with check (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));
drop policy if exists tree_settings_update on public.tree_settings;
create policy tree_settings_update on public.tree_settings for update to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]))
  with check (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));
revoke all on public.tree_settings from anon, authenticated;
grant select, insert, update on public.tree_settings to authenticated;

-- Quién y cuándo los cambió lo pone la base, no la pantalla
create or replace function public.trg_tree_settings() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.updated_at := now(); new.updated_by_name := public.job_actor_name();
  if tg_op = 'UPDATE' then new.company_id := old.company_id; end if;
  return new;
end $$;
revoke all on function public.trg_tree_settings() from public, anon, authenticated;
drop trigger if exists tree_settings_before on public.tree_settings;
create trigger tree_settings_before before insert or update on public.tree_settings for each row execute function public.trg_tree_settings();

create table if not exists public.tree_visits (
  id uuid primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  address_id uuid references public.customer_addresses(id) on delete set null,
  customer_name text not null default '',
  visit_at timestamptz not null default now(),
  trees jsonb not null default '[]'::jsonb check (jsonb_typeof(trees) = 'array'), -- [{id,name,work,height,dbh,risks[],stump,price,photo,orig,marks}]
  wood text not null default 'haul' check (wood in ('haul', 'firewood', 'leave')),
  loads smallint not null default 0 check (loads between 0 and 200),
  permit text not null default 'ask' check (permit in ('no', 'ask', 'yes')),
  days numeric(5,1) not null default 1 check (days between 0 and 365),        -- si cobra por día
  job_price numeric(12,2) check (job_price between 0 and 9999999),            -- si cobra por trabajo completo
  note text check (char_length(note) <= 2000),
  prices jsonb not null default '{}'::jsonb,                                  -- copia de los precios con los que se cotizó
  lines jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array'),
  total numeric(12,2) not null default 0 check (total between 0 and 9999999),
  quote_id uuid references public.sales_docs(id) on delete set null,
  created_by_name text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists tree_visits_company_idx on public.tree_visits (company_id, visit_at desc, id);
create index if not exists tree_visits_customer_idx on public.tree_visits (customer_id) where customer_id is not null;
create index if not exists tree_visits_address_idx on public.tree_visits (address_id) where address_id is not null;
create index if not exists tree_visits_quote_idx on public.tree_visits (quote_id) where quote_id is not null;
alter table public.tree_visits enable row level security;
drop policy if exists tree_visits_read on public.tree_visits;
create policy tree_visits_read on public.tree_visits for select to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
drop policy if exists tree_visits_delete on public.tree_visits;
create policy tree_visits_delete on public.tree_visits for delete to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
revoke all on public.tree_visits from anon, authenticated;
grant select, delete on public.tree_visits to authenticated;

-- ---------- Guardar la visita (con dirección nueva): todo o nada ----------
create or replace function public.tree_visit_save(p_company uuid, p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_cust uuid := (p ->> 'customer_id')::uuid; v_addr uuid := nullif(p ->> 'address_id', '')::uuid; s jsonb := p -> 'new_site'; v_old tree_visits; v_name text; v_trees jsonb := coalesce(p -> 'trees', '[]'::jsonb);
begin
  if p_company is null or not (p_company = any (public.bp_my('{owner,manager,office}'::text[]))) then raise exception 'NO_ACCESS'; end if;
  if public.company_module((select industry from companies where id = p_company)) is distinct from 'landscaping' then raise exception 'NO_ACCESS'; end if;
  select * into v_old from tree_visits where id = p_id for update;
  if v_old.id is not null and v_old.company_id <> p_company then raise exception 'NO_ACCESS'; end if;
  select display_name into v_name from customers where id = v_cust and company_id = p_company;
  if not found then raise exception 'BAD_CUSTOMER'; end if;
  if jsonb_typeof(v_trees) <> 'array' or jsonb_array_length(v_trees) > 200 or pg_column_size(p) > 1000000 then raise exception 'BAD_TREES'; end if;
  if exists (select 1 from jsonb_array_elements(v_trees) t where coalesce(t ->> 'work', '') not in ('trim', 'remove', 'stump')
      or coalesce(t ->> 'id', '') = '' or coalesce((t ->> 'height')::numeric, -1) not between 0 and 400 or coalesce((t ->> 'dbh')::numeric, -1) not between 0 and 400
      or coalesce((t ->> 'price')::numeric, 0) not between 0 and 9999999) then raise exception 'BAD_TREES'; end if;
  -- Las fotos solo pueden ser de esta visita
  if exists (select 1 from jsonb_array_elements(v_trees) t, lateral (values (t ->> 'photo'), (t ->> 'orig')) f(path)
      where f.path is not null and (f.path not like 'trees/' || p_company || '/' || p_id || '/%' or f.path like '%..%')) then raise exception 'BAD_PHOTO'; end if;
  if jsonb_typeof(s) = 'object' then
    if coalesce(btrim(s ->> 'street'), '') = '' or coalesce(btrim(s ->> 'city'), '') = '' then raise exception 'BAD_SITE'; end if;
    insert into customer_addresses (customer_id, company_id, label, street, unit, city, state, zip, country, is_primary)
      values (v_cust, p_company, nullif(btrim(s ->> 'label'), ''), btrim(s ->> 'street'), nullif(btrim(s ->> 'unit'), ''), btrim(s ->> 'city'), nullif(upper(btrim(s ->> 'state')), ''), nullif(btrim(s ->> 'zip'), ''), 'US',
        not exists (select 1 from customer_addresses where customer_id = v_cust)) returning id into v_addr;
  elsif v_addr is not null and not exists (select 1 from customer_addresses where id = v_addr and customer_id = v_cust) then raise exception 'BAD_SITE';
  end if;
  insert into tree_visits (id, company_id, customer_id, address_id, customer_name, visit_at, trees, wood, loads, permit, days, job_price, note, prices, lines, total, created_by_name)
  values (p_id, p_company, v_cust, v_addr, coalesce(v_name, ''), coalesce((p ->> 'visit_at')::timestamptz, now()), v_trees, coalesce(p ->> 'wood', 'haul'), coalesce((p ->> 'loads')::smallint, 0::smallint),
    coalesce(p ->> 'permit', 'ask'), coalesce((p ->> 'days')::numeric, 1), (p ->> 'job_price')::numeric, nullif(btrim(p ->> 'note'), ''), coalesce(p -> 'prices', '{}'::jsonb), coalesce(p -> 'lines', '[]'::jsonb),
    coalesce((p ->> 'total')::numeric, 0), public.job_actor_name())
  on conflict (id) do update set customer_id = excluded.customer_id, address_id = excluded.address_id, customer_name = excluded.customer_name, visit_at = excluded.visit_at, trees = excluded.trees, wood = excluded.wood,
    loads = excluded.loads, permit = excluded.permit, days = excluded.days, job_price = excluded.job_price, note = excluded.note, prices = excluded.prices, lines = excluded.lines, total = excluded.total, updated_at = now()
    where tree_visits.company_id = p_company;
  if not found then raise exception 'NO_ACCESS'; end if;
  return p_id;
end $$;
revoke all on function public.tree_visit_save(uuid, uuid, jsonb) from public, anon;
grant execute on function public.tree_visit_save(uuid, uuid, jsonb) to authenticated;

-- ---------- La visita queda ligada a su cotización ----------
create or replace function public.tree_visit_quoted(p_visit uuid, p_quote uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_co uuid;
begin
  select company_id into v_co from tree_visits where id = p_visit;
  if v_co is null or not (v_co = any (public.bp_my('{owner,manager,office}'::text[]))) then raise exception 'NO_ACCESS'; end if;
  if not exists (select 1 from sales_docs where id = p_quote and company_id = v_co and kind = 'quote') then raise exception 'NO_ACCESS'; end if;
  update tree_visits set quote_id = p_quote, updated_at = now() where id = p_visit;
end $$;
revoke all on function public.tree_visit_quoted(uuid, uuid) from public, anon;
grant execute on function public.tree_visit_quoted(uuid, uuid) to authenticated;

-- ---------- La lista en una sola llamada ----------
-- Estado: todo = por visitar (sin árboles) · open = sin cotizar · draft = cotización sin enviar · sent · accepted · declined
create or replace function public.tree_visits_page(p_company uuid, p_q text default null, p_state text default null, p_limit int default 50, p_offset int default 0) returns jsonb
language sql stable security invoker set search_path = public, pg_temp set plan_cache_mode = force_generic_plan as $$
  with v as (
    select t.id, t.customer_name customer, a.street, a.city, t.visit_at, t.total, t.quote_id, d.number quote_number, jsonb_array_length(t.trees) n,
      (select count(*) from jsonb_array_elements(t.trees) x where x ->> 'work' <> 'stump' and x -> 'risks' ? 'wires') wires,
      jsonb_array_length(t.trees) > 0 and not exists (select 1 from jsonb_array_elements(t.trees) x where x ->> 'work' <> 'stump') only_stump,
      case when d.id is null then case when jsonb_array_length(t.trees) = 0 then 'todo' else 'open' end
        when d.status = 'draft' then 'draft' when d.status in ('declined', 'void') then 'declined' when d.status in ('sent', 'viewed') then 'sent' else 'accepted' end state
    from tree_visits t left join customer_addresses a on a.id = t.address_id left join sales_docs d on d.id = t.quote_id
    where t.company_id = p_company
      and (coalesce(btrim(p_q), '') = '' or position(lower(btrim(p_q)) in lower(concat_ws(' ', t.customer_name, a.street, a.city))) > 0)
  ), f as (select * from v where p_state is null or state = p_state order by visit_at desc, id limit least(greatest(p_limit, 1), 100) + 1 offset greatest(p_offset, 0))
  select jsonb_build_object('more', (select count(*) from f) > least(greatest(p_limit, 1), 100),
    'rows', coalesce((select jsonb_agg(to_jsonb(r) order by r.visit_at desc, r.id) from (select * from f order by visit_at desc, id limit least(greatest(p_limit, 1), 100)) r), '[]'::jsonb));
$$;
revoke all on function public.tree_visits_page(uuid, text, text, int, int) from public, anon;
grant execute on function public.tree_visits_page(uuid, text, text, int, int) to authenticated;

-- ---------- Aviso en vivo ----------
drop trigger if exists bp_live on public.tree_visits;
create trigger bp_live after insert or update or delete on public.tree_visits for each row execute function public.bp_live();

-- ---------- Fotos ----------
drop policy if exists tree_photos_read on storage.objects;
create policy tree_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'trees' and (storage.foldername(name))[2] = any ((select public.bp_my('{owner,manager,office}'::text[]))::text[]));
drop policy if exists tree_photos_upload on storage.objects;
create policy tree_photos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'trees' and (storage.foldername(name))[2] = any ((select public.bp_my('{owner,manager,office}'::text[]))::text[]));
drop policy if exists tree_photos_remove on storage.objects;
create policy tree_photos_remove on storage.objects for delete to authenticated
  using (bucket_id = 'job-photos' and (storage.foldername(name))[1] = 'trees' and (storage.foldername(name))[2] = any ((select public.bp_my('{owner,manager,office}'::text[]))::text[]));
notify pgrst, 'reload schema';
