-- =====================================================================
-- Paso M.3b · La visita del técnico de albercas: lecturas, qué echó, tareas, foto y descuento del inventario.
--  1. pool_visits: una por visita y alberca. Guarda copia de la fórmula usada (un cambio después no altera lo pasado).
--  2. pool_products: de qué producto del inventario sale cada químico y cuánto trae una unidad (1 galón = 128 oz líq.).
--  3. pool_visit_page: todo lo que ve el técnico en una llamada. pool_visit_save: guarda todo o nada.
--  4. pool_page trae las últimas visitas; pool_readings_page es la lista de Lecturas de la oficina.
-- Se corre después de paso-m.3a y ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
alter table public.pool_settings add column if not exists tasks jsonb; -- vacío = las de BrightPro
alter table public.pool_settings add column if not exists photo_required boolean not null default true;

create table if not exists public.pool_products (
  company_id uuid not null references public.companies(id) on delete cascade,
  key text not null check (char_length(key) <= 40), -- chlorine, acid… o el id de una fórmula propia
  item_id uuid not null references public.items(id) on delete cascade,
  per_unit numeric(10,3) not null check (per_unit > 0),
  primary key (company_id, key)
);
create index if not exists pool_products_item_idx on public.pool_products (item_id);
alter table public.pool_products enable row level security;
drop policy if exists pool_products_read on public.pool_products;
create policy pool_products_read on public.pool_products for select to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
drop policy if exists pool_products_insert on public.pool_products;
create policy pool_products_insert on public.pool_products for insert to authenticated
  with check (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]) and exists (select 1 from public.items i where i.id = item_id and i.company_id = pool_products.company_id));
drop policy if exists pool_products_update on public.pool_products;
create policy pool_products_update on public.pool_products for update to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]))
  with check (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]) and exists (select 1 from public.items i where i.id = item_id and i.company_id = pool_products.company_id));
drop policy if exists pool_products_delete on public.pool_products;
create policy pool_products_delete on public.pool_products for delete to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]));
revoke all on public.pool_products from anon, authenticated;
grant select, insert, update, delete on public.pool_products to authenticated;

create table if not exists public.pool_visits (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  pool_id uuid not null references public.pools(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  visit_id uuid not null references public.job_visits(id) on delete cascade,
  done_at timestamptz not null default now(),
  readings jsonb not null default '{}'::jsonb,
  lsi_before numeric(4,2), lsi_after numeric(4,2),
  doses jsonb not null default '[]'::jsonb,
  tasks jsonb not null default '[]'::jsonb,
  note text check (char_length(note) <= 1000),
  photo text,
  by_id uuid references auth.users(id) on delete set null, by_name text,
  fixed_by_name text, fixed_at timestamptz,
  unique (visit_id, pool_id)
);
create index if not exists pool_visits_pool_idx on public.pool_visits (company_id, pool_id, done_at desc);
create index if not exists pool_visits_done_idx on public.pool_visits (company_id, done_at desc);
create index if not exists pool_visits_pool_fk_idx on public.pool_visits (pool_id);
create index if not exists pool_visits_job_idx on public.pool_visits (job_id);
create index if not exists pool_visits_by_idx on public.pool_visits (by_id);
alter table public.pool_visits enable row level security;
drop policy if exists pool_visits_read on public.pool_visits;
create policy pool_visits_read on public.pool_visits for select to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
revoke all on public.pool_visits from anon, authenticated;
grant select on public.pool_visits to authenticated; -- se escribe solo con pool_visit_save
drop trigger if exists bp_live on public.pool_visits;
create trigger bp_live after insert or update or delete on public.pool_visits for each row execute function public.bp_live();

-- De dónde sale el químico: la troca de quien lo echa. La oficina sin troca: la bodega que más tenga.
create or replace function public.pool_chem_from(p_company uuid, p_item uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select id from inventory_locations where company_id = p_company and assigned_user_id = auth.uid() and is_active order by name limit 1),
    (select l.id from inventory_locations l join inventory_stock s on s.location_id = l.id and s.item_id = p_item
      where l.company_id = p_company and l.is_active and l.assigned_user_id is null and s.qty > 0 and public.job_can_manage(p_company) order by s.qty desc limit 1));
$$;
revoke all on function public.pool_chem_from(uuid, uuid) from public, anon, authenticated;

-- ---------- Lo que ve el técnico ----------
create or replace function public.pool_visit_page(p_job uuid) returns jsonb
language plpgsql stable security definer set search_path = public set plan_cache_mode = force_generic_plan as $$
declare j jobs;
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_view(p_job) then raise exception 'NO_ACCESS'; end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(s) from pool_settings s where s.company_id = j.company_id),
    'formulas', coalesce((select jsonb_agg(to_jsonb(f) order by f.updated_at) from pool_formulas f where f.company_id = j.company_id), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('key', pr.key, 'item_id', i.id, 'name', i.name, 'unit', i.unit, 'per_unit', pr.per_unit,
        'stock', (select s.qty from inventory_stock s where s.item_id = i.id and s.location_id = public.pool_chem_from(j.company_id, i.id))))
      from pool_products pr join items i on i.id = pr.item_id and i.track_inventory where pr.company_id = j.company_id), '[]'::jsonb),
    'pools', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'gallons', p.gallons, 'water', p.water, 'surface', p.surface, 'gate_code', p.gate_code, 'gate_note', p.gate_note, 'dog', p.dog, 'note', p.note,
        'last', (select jsonb_build_object('at', v.done_at, 'readings', v.readings) from pool_visits v where v.company_id = j.company_id and v.pool_id = p.id and v.job_id <> j.id order by v.done_at desc limit 1),
        'monthly', (select jsonb_object_agg(k, (select jsonb_build_object('v', v.readings -> k, 'at', v.done_at) from pool_visits v
            where v.company_id = j.company_id and v.pool_id = p.id and v.job_id <> j.id and jsonb_typeof(v.readings -> k) = 'number' order by v.done_at desc limit 1)) from unnest(array['cya', 'ch', 'salt']) k),
        'tasks_last', coalesce((select jsonb_object_agg(x.id, x.at) from (select t ->> 'id' id, max(v.done_at) at from pool_visits v, jsonb_array_elements(v.tasks) t
            where v.company_id = j.company_id and v.pool_id = p.id and v.job_id <> j.id and (t ->> 'on')::boolean group by 1) x), '{}'::jsonb),
        'saved', (select jsonb_object_agg(v.visit_id, to_jsonb(v)) from pool_visits v where v.job_id = j.id and v.pool_id = p.id)
      ) order by p.name nulls first, p.created_at)
      from pools p where p.company_id = j.company_id and (p.address_id = j.address_id or (j.address_id is null and p.customer_id = j.customer_id))), '[]'::jsonb));
end $$;
revoke all on function public.pool_visit_page(uuid) from public, anon;
grant execute on function public.pool_visit_page(uuid) to authenticated;

-- ---------- Guardar la visita: lecturas + químicos + tareas + foto + inventario, todo o nada ----------
create or replace function public.pool_visit_save(p_visit uuid, p_pool uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v job_visits; j jobs; pl pools; st pool_settings; o pool_visits; d jsonb; v_out jsonb := '[]'::jsonb; pr record; it items; v_from uuid; v_need numeric; v_have numeric; v_take numeric; v_mov uuid; v_line uuid;
  v_extra boolean; v_amount numeric; v_max numeric; k text; v_val numeric; v_photo text := nullif(p ->> 'photo', '');
begin
  select * into v from job_visits where id = p_visit;
  if v.id is null then raise exception 'NOT_FOUND'; end if;
  select * into j from jobs where id = v.job_id for update;
  if not (public.job_can_manage(j.company_id) or exists (select 1 from job_visit_techs where visit_id = p_visit and user_id = auth.uid())) then raise exception 'NO_ACCESS'; end if;
  if j.cancelled_at is not null or v.status = 'cancelled' then raise exception 'JOB_CANCELLED'; end if;
  if public.job_tech_locked(j.id) then raise exception 'JOB_CLOSED' using hint = 'This job is finished and can''t be changed.'; end if;
  select * into pl from pools where id = p_pool and company_id = j.company_id;
  if pl.id is null or not (pl.address_id is not distinct from j.address_id or (j.address_id is null and pl.customer_id = j.customer_id)) then raise exception 'NOT_FOUND'; end if;
  select * into st from pool_settings where company_id = j.company_id;
  -- Lecturas con sentido (un dedazo no debe quedar guardado)
  foreach k in array array['fc', 'ph', 'ta'] loop
    if jsonb_typeof(p -> 'readings' -> k) is distinct from 'number' then raise exception 'READING_REQUIRED'; end if;
  end loop;
  for k, v_val in select e.key, (e.value #>> '{}')::numeric from jsonb_each(p -> 'readings') e where jsonb_typeof(e.value) = 'number' loop
    if v_val < 0 or (k = 'ph' and v_val not between 5 and 10) or (k = 'fc' and v_val > 50) or (k = 'tempF' and v_val not between 32 and 120) or (k in ('ta', 'cya') and v_val > 1000) or (k = 'ch' and v_val > 3000) or (k = 'salt' and v_val > 50000) then
      raise exception 'BAD_READING' using hint = k; end if;
  end loop;
  if v_photo is null and coalesce(st.photo_required, true) then raise exception 'PHOTO_REQUIRED'; end if;
  if v_photo is not null and (v_photo not like j.company_id || '/' || j.id || '/%' or v_photo like '%..%') then raise exception 'BAD_PHOTO'; end if;

  select * into o from pool_visits where visit_id = p_visit and pool_id = p_pool for update;
  v_extra := coalesce(pl.chem_billing, st.chem_billing, 'included') = 'extra';
  if o.id is not null and j.invoice_id is not null and (v_extra or exists (select 1 from jsonb_array_elements(coalesce(o.doses, '[]'::jsonb)) x where x ->> 'line_id' is not null)) then
    raise exception 'POOL_INVOICED' using hint = 'The chemicals are already on the invoice.'; end if;

  -- Corrección: primero se regresa al inventario lo que se había descontado
  if o.id is not null then
    for d in select value from jsonb_array_elements(o.doses) loop
      if d ->> 'line_id' is not null then delete from job_lines where id = (d ->> 'line_id')::uuid and job_id = j.id; end if;
      if d ->> 'movement_id' is not null then
        for pr in select * from inventory_movements where id = (d ->> 'movement_id')::uuid and job_id = j.id and kind = 'use' loop
          perform public.inv_apply(pr.company_id, pr.item_id, pr.from_location, pr.qty);
          delete from inventory_movements where id = pr.id;
        end loop;
      end if;
    end loop;
  end if;

  if jsonb_array_length(coalesce(p -> 'doses', '[]'::jsonb)) > 30 then raise exception 'BAD_DOSE'; end if;
  for d in select value from jsonb_array_elements(coalesce(p -> 'doses', '[]'::jsonb)) loop
    v_amount := round((d ->> 'amount')::numeric, 2);
    if v_amount is null or v_amount < 0 or v_amount > 100000 then raise exception 'BAD_DOSE'; end if;
    if v_amount = 0 then continue; end if;
    if d ->> 'key' = 'acid' then -- tope de ácido por día: el de la compañía o el de la etiqueta
      v_max := coalesce((select max_day from pool_formulas where company_id = j.company_id and key = 'acid' and coalesce(st.formula_mode, 'brightpro') = 'mine'), 16 * 31.45 / coalesce(nullif((d ->> 'strength')::numeric, 0), 31.45)) * pl.gallons / 10000;
      if v_amount > v_max + 1 then raise exception 'ACID_MAX'; end if;
    end if;
    d := jsonb_build_object('key', left(d ->> 'key', 40), 'fid', d -> 'fid', 'name', left(d ->> 'name', 80), 'strength', d -> 'strength', 'unit', d ->> 'unit', 'suggested', d -> 'suggested', 'amount', v_amount, 'formula', d -> 'formula');
    select x.item_id, x.per_unit into pr from pool_products x join items i on i.id = x.item_id and i.track_inventory
      where x.company_id = j.company_id and x.key = coalesce(nullif(d ->> 'fid', ''), d ->> 'key');
    if found then
      select * into it from items where id = pr.item_id;
      v_need := greatest(round(v_amount / pr.per_unit, 2), 0.01); v_mov := null; v_line := null; v_take := 0;
      v_from := public.pool_chem_from(j.company_id, it.id);
      if v_from is not null then
        select coalesce(qty, 0) into v_have from inventory_stock where item_id = it.id and location_id = v_from for update;
        v_take := least(v_need, coalesce(v_have, 0));
        if v_take > 0 then
          v_mov := public.inv_move(j.company_id, it.id, 'use', v_take, v_from, null, 'Used on a job', j.number, j.id, j.customer_id);
          update inventory_movements set visit_id = p_visit, address_id = j.address_id where id = v_mov;
        end if;
      end if;
      if v_extra then
        insert into job_lines (company_id, job_id, position, item_id, kind, name, description, quantity, unit, rate, amount, source, movement_id, created_by_name)
        values (j.company_id, j.id, coalesce((select max(position) + 1 from job_lines where job_id = j.id), 0), it.id, 'material', it.name, it.description, v_need, it.unit,
          coalesce(it.selling_price, 0), round(coalesce(it.selling_price, 0) * v_need, 2), 'scan', v_mov, public.job_actor_name()) returning id into v_line;
      end if;
      d := d || jsonb_build_object('item_id', it.id, 'item_unit', it.unit, 'qty', v_need, 'short', round(v_need - v_take, 2), 'movement_id', v_mov, 'line_id', v_line);
    end if;
    v_out := v_out || jsonb_build_array(d);
  end loop;

  insert into pool_visits (company_id, pool_id, job_id, visit_id, readings, lsi_before, lsi_after, doses, tasks, note, photo, by_id, by_name)
  values (j.company_id, p_pool, j.id, p_visit, p -> 'readings', (p ->> 'lsi_before')::numeric, (p ->> 'lsi_after')::numeric, v_out,
    coalesce((select jsonb_agg(jsonb_build_object('id', left(t ->> 'id', 40), 'label', left(t ->> 'label', 80), 'on', coalesce((t ->> 'on')::boolean, false))) from (select value t from jsonb_array_elements(coalesce(p -> 'tasks', '[]'::jsonb)) limit 40) q), '[]'::jsonb),
    nullif(btrim(left(p ->> 'note', 1000)), ''), v_photo, auth.uid(), public.job_actor_name())
  on conflict (visit_id, pool_id) do update set readings = excluded.readings, lsi_before = excluded.lsi_before, lsi_after = excluded.lsi_after, doses = excluded.doses, tasks = excluded.tasks,
    note = excluded.note, photo = excluded.photo, fixed_by_name = excluded.by_name, fixed_at = now()
  returning * into o;
  perform public.job_log(j.id, p_visit, 'updated', case when o.fixed_at is null then 'Pool visit saved' else 'Pool visit corrected' end,
    concat_ws(' · ', 'Chlorine ' || (o.readings ->> 'fc'), 'pH ' || (o.readings ->> 'ph'),
      nullif((select string_agg(concat_ws(' ', x ->> 'amount', replace(x ->> 'unit', '_', ' '), x ->> 'name'), ', ') from jsonb_array_elements(o.doses) x), '')));
  return to_jsonb(o);
end $$;
revoke all on function public.pool_visit_save(uuid, uuid, jsonb) from public, anon;
grant execute on function public.pool_visit_save(uuid, uuid, jsonb) to authenticated;

-- ---------- La ficha trae las últimas visitas ----------
do $$ declare d text := pg_get_functiondef('public.pool_page(uuid, uuid)'::regprocedure); a text := '''equipment'', coalesce('; begin
  if position('''visits''' in d) = 0 then
    if position(a in d) = 0 then raise exception 'pool_page cambió'; end if;
    execute replace(d, a, '''visits'', coalesce((select jsonb_agg(to_jsonb(q) order by q.done_at desc) from (select v.id, v.job_id, v.done_at, v.by_name, v.readings, v.lsi_before, v.doses, v.tasks, v.note, v.photo from pool_visits v where v.company_id = p_company and v.pool_id = p.id order by v.done_at desc limit 10) q), ''[]''::jsonb),
        ''tasks_last'', coalesce((select jsonb_object_agg(x.id, x.at) from (select t ->> ''id'' id, max(v.done_at) at from pool_visits v, jsonb_array_elements(v.tasks) t where v.company_id = p_company and v.pool_id = p.id and (t ->> ''on'')::boolean group by 1) x), ''{}''::jsonb),
        ' || a);
  end if;
end $$;

-- ---------- Lecturas de toda la compañía, las más nuevas primero ----------
create or replace function public.pool_readings_page(p_company uuid, p_before timestamptz default null) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('settings', (select to_jsonb(s) from pool_settings s where s.company_id = p_company),
    'rows', coalesce((select jsonb_agg(to_jsonb(q) order by q.done_at desc) from (
      select v.id, v.pool_id, v.job_id, v.done_at, v.by_name, v.readings, v.lsi_before, v.doses, p.name, p.water, p.gallons, coalesce(c.display_name, '') customer
        from pool_visits v join pools p on p.id = v.pool_id join customers c on c.id = p.customer_id
       where v.company_id = p_company and (p_before is null or v.done_at < p_before) order by v.done_at desc limit 60) q), '[]'::jsonb));
$$;
revoke all on function public.pool_readings_page(uuid, timestamptz) from public, anon;
grant execute on function public.pool_readings_page(uuid, timestamptz) to authenticated;

-- Fórmulas: también los productos ligados y los artículos del inventario para escoger
create or replace function public.pool_formulas_page(p_company uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('settings', (select to_jsonb(s) from pool_settings s where s.company_id = p_company),
    'formulas', coalesce((select jsonb_agg(to_jsonb(f) order by f.updated_at) from pool_formulas f where f.company_id = p_company), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('key', x.key, 'item_id', x.item_id, 'per_unit', x.per_unit)) from pool_products x where x.company_id = p_company), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'unit', i.unit) order by lower(i.name)) from (select id, name, unit from items where company_id = p_company and track_inventory and is_active order by name limit 3000) i), '[]'::jsonb));
$$;
notify pgrst, 'reload schema';
