-- =====================================================================
-- Paso 7.3 · Limpiezas recurrentes (usa el motor de Planes de mantenimiento, Paso 5.11)
--  * Precio de cada visita con la calculadora de limpieza: renglones (lines) que pasan al trabajo y a la factura.
--  * Visita especial: "cada N visitas, una es Deep cleaning" con su propio tipo, precio, renglones y duración.
--  * Saltar una visita (queda cancelada con motivo, no rompe el ciclo y no cuenta para "termina después de N").
--  * Mover una visita a otro día (el ciclo sigue igual; al editar el plan la visita movida se respeta).
-- Sirve para todos los módulos; la pantalla de Limpieza es la que muestra la calculadora.
-- =====================================================================

alter table public.maintenance_plans
  add column if not exists lines jsonb not null default '[]'::jsonb,
  add column if not exists calc jsonb,
  add column if not exists alt_every int,
  add column if not exists alt_offset int not null default 0,
  add column if not exists alt_type_id uuid references public.job_types(id) on delete set null,
  add column if not exists alt_price numeric not null default 0,
  add column if not exists alt_lines jsonb not null default '[]'::jsonb,
  add column if not exists alt_calc jsonb,
  add column if not exists alt_duration_min int;

alter table public.maintenance_plan_visits
  add column if not exists special boolean not null default false,
  add column if not exists skipped boolean not null default false,
  add column if not exists moved boolean not null default false;

-- ¿Esta visita (número n, desde 0) es la especial?
create or replace function public.maintenance_is_special(p_every int, p_offset int, p_n int)
returns boolean language sql immutable as $$
  select coalesce(p_every, 0) >= 2 and p_n >= 0 and (p_n % p_every) = least(greatest(coalesce(p_offset, 0), 0), p_every - 1);
$$;

-- Limpia renglones que vienen del formulario (solo lo necesario, sin confiar en montos raros)
create or replace function public.maintenance_clean_lines(p jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', 'service', 'name', left(btrim(e->>'name'), 200), 'description', left(coalesce(e->>'description', ''), 500),
    'quantity', greatest(coalesce(nullif(e->>'quantity', '')::numeric, 1), 0.01), 'rate', greatest(coalesce(nullif(e->>'rate', '')::numeric, 0), 0),
    'discount', greatest(coalesce(nullif(e->>'discount', '')::numeric, 0), 0),
    'discount_type', case when e->>'discount_type' = 'flat' then 'flat' else 'percent' end,
    'amount', greatest(coalesce(nullif(e->>'amount', '')::numeric, 0), 0)) order by ord), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality x(e, ord)
  where coalesce(btrim(e->>'name'), '') <> '';
$$;

-- Quitar visitas futuras. p_keep_moved = true respeta las que se movieron a mano (al editar el plan sin cambiar fechas).
drop function if exists public.maintenance_clear_future(uuid);
create or replace function public.maintenance_clear_future(p_plan uuid, p_keep_moved boolean default false)
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare r record; v_removed int := 0; v_min int; v_series int;
begin
  select series into v_series from public.maintenance_plans where id = p_plan;
  for r in
    select j.id, pv.n, pv.series
    from public.jobs j
    left join public.maintenance_plan_visits pv on pv.job_id = j.id
    where j.plan_id = p_plan and j.status::text in ('scheduled', 'unscheduled') and j.invoice_id is null and j.cancelled_at is null
      and not (p_keep_moved and coalesce(pv.moved, false))
      and not exists (select 1 from public.job_visits v where v.job_id = j.id and v.status::text not in ('scheduled', 'unscheduled'))
      and not exists (select 1 from public.job_visits v where v.job_id = j.id and v.starts_at is not null and v.starts_at <= now())
  loop
    delete from public.maintenance_plan_visits where job_id = r.id;
    begin
      delete from public.jobs where id = r.id;
    exception when others then
      update public.jobs set status = 'cancelled', cancelled_at = now(), cancelled_by_name = 'Maintenance plan', cancel_reason = 'Maintenance plan paused, cancelled or changed' where id = r.id;
      update public.job_visits set status = 'cancelled' where job_id = r.id;
    end;
    v_removed := v_removed + 1;
    if r.series = v_series and (v_min is null or r.n < v_min) then v_min := r.n; end if;
  end loop;
  if v_min is not null then
    update public.maintenance_plans set next_n = least(next_n, v_min) where id = p_plan;
  end if;
  return v_removed;
end $function$;

-- Generar: las visitas saltadas no cuentan para "termina después de N visitas"
create or replace function public.maintenance_generate_i(p_company uuid, p_plan uuid, p_days integer)
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare
  pl record; v_tz text; v_today date; v_limit date; v_due date; v_made int := 0; v_count int; v_guard int; v_n int; v_status text; v_err text;
begin
  select coalesce(nullif(to_jsonb(js)->>'timezone', ''), 'America/Chicago') into v_tz from public.job_settings js where js.company_id = p_company;
  v_today := (now() at time zone coalesce(v_tz, 'America/Chicago'))::date;
  v_limit := v_today + greatest(least(coalesce(p_days, 60), 366), 1);
  for pl in
    select * from public.maintenance_plans
    where company_id = p_company and status = 'active' and (p_plan is null or id = p_plan)
    order by created_at for update
  loop
    v_n := pl.next_n; v_status := 'active'; v_err := null; v_guard := 0;
    loop
      v_guard := v_guard + 1;
      exit when v_guard > 800;
      select count(*) into v_count from public.maintenance_plan_visits where plan_id = pl.id and not skipped;
      if pl.end_kind = 'count' and pl.end_count is not null and v_count >= pl.end_count then v_status := 'finished'; exit; end if;
      v_due := public.maintenance_due(pl.start_date, pl.freq_kind, pl.every_n, pl.season_months, v_n);
      exit when v_due is null;
      if pl.end_kind = 'date' and pl.end_date is not null and v_due > pl.end_date then v_status := 'finished'; exit; end if;
      exit when v_due > v_limit;
      if v_due >= v_today and not exists (select 1 from public.maintenance_plan_visits x where x.plan_id = pl.id and x.due_date = v_due) then
        begin
          perform public.maintenance_make_job(pl.id, v_n, v_due);
          v_made := v_made + 1;
        exception when others then
          v_err := left(sqlerrm, 300);
          exit;
        end;
      end if;
      v_n := v_n + 1;
    end loop;
    update public.maintenance_plans set next_n = v_n, status = v_status, last_error = v_err, last_run_at = now() where id = pl.id;
  end loop;
  return v_made;
end $function$;

-- Crear el trabajo de una visita: normal o especial (otro tipo, precio, renglones y duración)
create or replace function public.maintenance_make_job(p_plan uuid, p_n integer, p_due date)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  pl public.maintenance_plans%rowtype;
  v_tz text := 'America/Chicago';
  v_days int[] := array[1, 2, 3, 4, 5];
  v_set jsonb;
  v_day date := p_due;
  v_start timestamptz; v_end timestamptz;
  v_techs uuid[]; v_visit jsonb; v_p jsonb; v_job uuid; s jsonb; i int := 0; v_label text;
  v_special boolean; v_type uuid; v_price numeric; v_lines jsonb; v_dur int; v_title text; v_tname text;
begin
  select * into pl from public.maintenance_plans where id = p_plan;
  select to_jsonb(js) into v_set from public.job_settings js where js.company_id = pl.company_id;
  if v_set is not null then
    v_tz := coalesce(nullif(v_set->>'timezone', ''), v_tz);
    if jsonb_typeof(v_set->'business_days') = 'array' and jsonb_array_length(v_set->'business_days') > 0 then
      select array_agg(x::int) into v_days from jsonb_array_elements_text(v_set->'business_days') x;
    end if;
  end if;
  if pl.skip_closed_days then
    while i < 7 and not (extract(dow from v_day)::int = any (v_days)) loop v_day := v_day + 1; i := i + 1; end loop;
  end if;

  v_special := public.maintenance_is_special(pl.alt_every, pl.alt_offset, p_n) and pl.alt_type_id is not null;
  if v_special then
    v_type := pl.alt_type_id; v_price := pl.alt_price; v_lines := coalesce(pl.alt_lines, '[]'::jsonb);
    v_dur := coalesce(pl.alt_duration_min, pl.duration_min);
    select t.name into v_tname from public.job_types t where t.id = pl.alt_type_id;
    v_title := pl.name || coalesce(' · ' || v_tname, '');
  else
    v_type := pl.job_type_id; v_price := pl.price; v_lines := coalesce(pl.lines, '[]'::jsonb); v_dur := pl.duration_min; v_title := pl.name;
  end if;

  v_start := (v_day::timestamp + make_interval(mins => pl.start_min)) at time zone v_tz;
  v_end := v_start + make_interval(mins => v_dur);
  select coalesce(array_agg(t.id order by t.ord), '{}') into v_techs
  from unnest(pl.tech_ids) with ordinality as t(id, ord)
  where exists (select 1 from public.company_members m where m.company_id = pl.company_id and m.user_id = t.id and coalesce(m.is_active, true));

  v_visit := jsonb_build_object('starts_at', v_start, 'ends_at', v_end, 'arrival_window_min', pl.arrival_window_min, 'tech_ids', to_jsonb(v_techs), 'lead_id', v_techs[1]);
  v_p := jsonb_build_object(
    'customer_id', pl.customer_id, 'address_id', pl.address_id, 'job_type_id', v_type,
    'title', v_title, 'description', coalesce(pl.description, ''), 'office_notes', 'Created by the plan "' || pl.name || '"',
    'tech_notes', coalesce(pl.tech_notes, ''), 'priority', 'normal', 'estimated_total', v_price,
    'tag_ids', '[]'::jsonb, 'checklist', '[]'::jsonb, 'lines', v_lines, 'visit', v_visit);
  begin
    v_job := (to_jsonb(public.job_create(p_company => pl.company_id, p => v_p)) #>> '{}')::uuid;
  exception when others then
    if cardinality(v_techs) = 0 then raise; end if;
    v_p := jsonb_set(v_p, '{visit}', v_visit || jsonb_build_object('tech_ids', '[]'::jsonb, 'lead_id', null));
    v_job := (to_jsonb(public.job_create(p_company => pl.company_id, p => v_p)) #>> '{}')::uuid;
  end;
  if v_job is null then raise exception 'JOB_NOT_CREATED'; end if;
  update public.jobs set plan_id = pl.id where id = v_job;

  -- Servicios del catálogo (planes de HVAC); la visita especial usa solo sus propios renglones
  if not v_special then
    for s in select * from jsonb_array_elements(coalesce(pl.services, '[]'::jsonb)) loop
      begin
        perform public.tech_add_line(p_job => v_job, p_item => (s->>'item_id')::uuid, p_qty => greatest(coalesce((s->>'qty')::numeric, 1), 0.01), p_note => null);
      exception when others then null;
      end;
    end loop;
  end if;

  if pl.billing <> 'per_visit' then
    v_label := case when pl.billing = 'subscription'
      then 'Maintenance plan · covered by subscription' || coalesce(' ' || (select sb.number from public.subscriptions sb where sb.id = pl.subscription_id), '')
      else 'Maintenance plan · included' end;
    begin
      execute 'update public.jobs set no_invoice_at = now(), no_invoice_by_name = $1 where id = $2' using v_label, v_job;
    exception when others then null;
    end;
  end if;

  insert into public.maintenance_plan_visits (plan_id, company_id, series, n, due_date, job_id, special)
  values (pl.id, pl.company_id, pl.series, p_n, p_due, v_job, v_special);
  return v_job;
end $function$;

-- Guardar plan: ahora también renglones de precio y la visita especial
create or replace function public.maintenance_plan_save(p_company uuid, p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  v_id uuid := p_id; old public.maintenance_plans%rowtype;
  v_name text := nullif(btrim(coalesce(p->>'name', '')), '');
  v_customer uuid := nullif(p->>'customer_id', '')::uuid;
  v_cname text;
  v_address uuid := nullif(p->>'address_id', '')::uuid;
  v_type uuid := nullif(p->>'job_type_id', '')::uuid;
  v_kind text := coalesce(p->>'freq_kind', 'months');
  v_every int := coalesce(nullif(p->>'every_n', '')::int, 1);
  v_months int[] := '{}';
  v_start date := nullif(p->>'start_date', '')::date;
  v_techs uuid[] := '{}';
  v_billing text := coalesce(p->>'billing', 'per_visit');
  v_sub uuid := nullif(p->>'subscription_id', '')::uuid;
  v_end_kind text := coalesce(p->>'end_kind', 'never');
  v_end_count int := nullif(p->>'end_count', '')::int;
  v_end_date date := nullif(p->>'end_date', '')::date;
  v_services jsonb := '[]'::jsonb;
  v_resched boolean := false;
  v_lines jsonb := public.maintenance_clean_lines(p->'lines');
  v_alt_every int := nullif(p->>'alt_every', '')::int;
  v_alt_offset int := coalesce(nullif(p->>'alt_offset', '')::int, 0);
  v_alt_type uuid := nullif(p->>'alt_type_id', '')::uuid;
  v_alt_lines jsonb := public.maintenance_clean_lines(p->'alt_lines');
  v_alt_dur int := nullif(p->>'alt_duration_min', '')::int;
begin
  if not public.maintenance_can(p_company) then raise exception 'NO_ACCESS' using hint = 'Only the owner, a manager or the office can use maintenance plans.'; end if;
  if v_name is null then raise exception 'BAD_PLAN' using hint = 'Give the plan a name.'; end if;
  if v_start is null then raise exception 'BAD_PLAN' using hint = 'Choose the date of the first visit.'; end if;
  select c.display_name into v_cname from public.customers c where c.id = v_customer and c.company_id = p_company;
  if not found then raise exception 'BAD_PLAN' using hint = 'Choose a customer from your list.'; end if;
  if v_address is not null and not exists (select 1 from public.customer_addresses a where a.id = v_address and a.customer_id = v_customer) then
    raise exception 'BAD_PLAN' using hint = 'That job site is not from this customer.';
  end if;
  if v_type is not null and not exists (select 1 from public.job_types t where t.id = v_type and t.company_id = p_company) then v_type := null; end if;
  if v_kind not in ('days', 'months', 'seasonal') then raise exception 'BAD_PLAN' using hint = 'Choose how often the visit repeats.'; end if;
  if v_every < 1 or v_every > 366 then raise exception 'BAD_PLAN' using hint = 'Enter a number between 1 and 366.'; end if;
  if jsonb_typeof(p->'season_months') = 'array' then
    select coalesce(array_agg(distinct m order by m), '{}') into v_months from (select x::int as m from jsonb_array_elements_text(p->'season_months') x) q where m between 1 and 12;
  end if;
  if v_kind = 'seasonal' and cardinality(v_months) = 0 then raise exception 'BAD_PLAN' using hint = 'Choose at least one month.'; end if;
  if jsonb_typeof(p->'tech_ids') = 'array' then
    select coalesce(array_agg(t.id order by t.ord), '{}') into v_techs
    from (select x::uuid as id, ord from jsonb_array_elements_text(p->'tech_ids') with ordinality as e(x, ord)) t
    where exists (select 1 from public.company_members m where m.company_id = p_company and m.user_id = t.id and coalesce(m.is_active, true));
  end if;
  if v_billing not in ('per_visit', 'subscription', 'included') then v_billing := 'per_visit'; end if;
  if v_billing = 'subscription' then
    if v_sub is null or not exists (select 1 from public.subscriptions s where s.id = v_sub and s.company_id = p_company) then
      raise exception 'BAD_PLAN' using hint = 'Choose the subscription that pays for this plan.';
    end if;
  else v_sub := null;
  end if;
  if v_end_kind not in ('never', 'count', 'date') then v_end_kind := 'never'; end if;
  if v_end_kind = 'count' and coalesce(v_end_count, 0) < 1 then raise exception 'BAD_PLAN' using hint = 'Enter how many visits the plan includes.'; end if;
  if v_end_kind = 'date' and (v_end_date is null or v_end_date < v_start) then raise exception 'BAD_PLAN' using hint = 'The end date must be after the first visit.'; end if;
  if jsonb_typeof(p->'services') = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object('item_id', e->>'item_id', 'name', left(coalesce(e->>'name', ''), 200), 'qty', greatest(coalesce(nullif(e->>'qty', '')::numeric, 1), 0.01))), '[]'::jsonb)
    into v_services from jsonb_array_elements(p->'services') e where coalesce(e->>'item_id', '') <> '';
  end if;
  -- Visita especial
  if v_alt_type is not null and not exists (select 1 from public.job_types t where t.id = v_alt_type and t.company_id = p_company) then v_alt_type := null; end if;
  if v_alt_every is null or v_alt_every < 2 or v_alt_type is null then v_alt_every := null; v_alt_type := null; v_alt_lines := '[]'::jsonb; end if;
  if v_alt_every is not null and (v_alt_every > 52) then raise exception 'BAD_PLAN' using hint = 'The special visit can repeat every 2 to 52 visits.'; end if;
  v_alt_offset := case when v_alt_every is null then 0 else least(greatest(v_alt_offset, 0), v_alt_every - 1) end;

  if v_id is null then
    insert into public.maintenance_plans (company_id, name, customer_id, customer_name, address_id, job_type_id, description, tech_notes, price, services,
      freq_kind, every_n, season_months, start_date, start_min, duration_min, arrival_window_min, tech_ids, skip_closed_days,
      end_kind, end_count, end_date, billing, subscription_id, created_by, created_by_name,
      lines, calc, alt_every, alt_offset, alt_type_id, alt_price, alt_lines, alt_calc, alt_duration_min)
    values (p_company, v_name, v_customer, coalesce(v_cname, ''), v_address, v_type, nullif(btrim(coalesce(p->>'description', '')), ''), nullif(btrim(coalesce(p->>'tech_notes', '')), ''),
      greatest(coalesce(nullif(p->>'price', '')::numeric, 0), 0), v_services,
      v_kind, v_every, v_months, v_start, coalesce(nullif(p->>'start_min', '')::int, 540), coalesce(nullif(p->>'duration_min', '')::int, 120),
      coalesce(nullif(p->>'arrival_window_min', '')::int, 60), v_techs, coalesce((p->>'skip_closed_days')::boolean, true),
      v_end_kind, case when v_end_kind = 'count' then v_end_count end, case when v_end_kind = 'date' then v_end_date end, v_billing, v_sub, auth.uid(), nullif(p->>'actor', ''),
      v_lines, case when jsonb_typeof(p->'calc') = 'object' then p->'calc' end,
      v_alt_every, v_alt_offset, v_alt_type, case when v_alt_every is null then 0 else greatest(coalesce(nullif(p->>'alt_price', '')::numeric, 0), 0) end,
      v_alt_lines, case when v_alt_every is not null and jsonb_typeof(p->'alt_calc') = 'object' then p->'alt_calc' end, case when v_alt_every is not null then v_alt_dur end)
    returning id into v_id;
  else
    select * into old from public.maintenance_plans where id = v_id and company_id = p_company for update;
    if not found then raise exception 'NOT_FOUND' using hint = 'This plan no longer exists.'; end if;
    v_resched := old.freq_kind <> v_kind or old.every_n <> v_every or old.season_months <> v_months or old.start_date <> v_start;
    -- Las visitas que no han empezado se vuelven a crear con los datos nuevos (las movidas a mano se respetan si las fechas no cambian)
    perform public.maintenance_clear_future(v_id, not v_resched);
    update public.maintenance_plans set
      name = v_name, customer_id = v_customer, customer_name = coalesce(v_cname, ''), address_id = v_address, job_type_id = v_type,
      description = nullif(btrim(coalesce(p->>'description', '')), ''), tech_notes = nullif(btrim(coalesce(p->>'tech_notes', '')), ''),
      price = greatest(coalesce(nullif(p->>'price', '')::numeric, 0), 0), services = v_services,
      freq_kind = v_kind, every_n = v_every, season_months = v_months, start_date = v_start,
      start_min = coalesce(nullif(p->>'start_min', '')::int, start_min), duration_min = coalesce(nullif(p->>'duration_min', '')::int, duration_min),
      arrival_window_min = coalesce(nullif(p->>'arrival_window_min', '')::int, arrival_window_min), tech_ids = v_techs,
      skip_closed_days = coalesce((p->>'skip_closed_days')::boolean, skip_closed_days),
      end_kind = v_end_kind, end_count = case when v_end_kind = 'count' then v_end_count end, end_date = case when v_end_kind = 'date' then v_end_date end,
      billing = v_billing, subscription_id = v_sub,
      lines = v_lines, calc = case when jsonb_typeof(p->'calc') = 'object' then p->'calc' end,
      alt_every = v_alt_every, alt_offset = v_alt_offset, alt_type_id = v_alt_type,
      alt_price = case when v_alt_every is null then 0 else greatest(coalesce(nullif(p->>'alt_price', '')::numeric, 0), 0) end,
      alt_lines = v_alt_lines, alt_calc = case when v_alt_every is not null and jsonb_typeof(p->'alt_calc') = 'object' then p->'alt_calc' end,
      alt_duration_min = case when v_alt_every is not null then v_alt_dur end,
      series = case when v_resched then series + 1 else series end, next_n = case when v_resched then 0 else next_n end,
      status = case when status = 'finished' then 'active' else status end, updated_at = now()
    where id = v_id;
  end if;
  perform public.maintenance_generate_i(p_company, v_id, 60);
  return v_id;
end $function$;

-- Visitas del plan: ahora dicen si es la especial, si se saltó o si se movió
create or replace function public.maintenance_plan_jobs(p_plan uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare v_company uuid;
begin
  select company_id into v_company from public.maintenance_plans where id = p_plan;
  if not found or not public.maintenance_can(v_company) then raise exception 'NO_ACCESS'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'job_id', j.id, 'number', j.number, 'status', j.status::text, 'cancelled', j.cancelled_at is not null,
      'starts_at', (select min(v.starts_at) from public.job_visits v where v.job_id = j.id),
      'techs', coalesce((select jsonb_agg(coalesce(pr.full_name, 'Collaborator')) from public.job_visit_techs vt join public.job_visits v on v.id = vt.visit_id
          left join public.profiles pr on pr.id = vt.user_id where v.job_id = j.id), '[]'::jsonb),
      'due_date', pv.due_date, 'special', coalesce(pv.special, false), 'skipped', coalesce(pv.skipped, false), 'moved', coalesce(pv.moved, false),
      'type_name', (select t.name from public.job_types t where t.id = j.job_type_id),
      'total', j.estimated_total
    ) order by (select min(v.starts_at) from public.job_visits v where v.job_id = j.id) desc nulls first)
    from public.jobs j left join public.maintenance_plan_visits pv on pv.job_id = j.id
    where j.plan_id = p_plan), '[]'::jsonb);
end $function$;

-- Saltar una visita: queda cancelada con su motivo, el ciclo no cambia y no cuenta como visita del plan
create or replace function public.maintenance_visit_skip(p_job uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare j public.jobs%rowtype; v_made int := 0;
begin
  select * into j from public.jobs where id = p_job;
  if not found or j.plan_id is null then raise exception 'NOT_FOUND' using hint = 'This visit no longer exists.'; end if;
  if not public.maintenance_can(j.company_id) then raise exception 'NO_ACCESS'; end if;
  if j.cancelled_at is not null or j.status::text not in ('scheduled', 'unscheduled')
     or exists (select 1 from public.job_visits v where v.job_id = p_job and v.status::text not in ('scheduled', 'unscheduled')) then
    raise exception 'BAD_PLAN' using hint = 'Only visits that haven''t started can be skipped.';
  end if;
  perform public.job_cancel(p_job, 'Skipped visit (recurring plan)' || coalesce(': ' || nullif(btrim(p_reason), ''), ''));
  update public.maintenance_plan_visits set skipped = true where job_id = p_job;
  -- Si el plan termina después de N visitas, se agrega la que falta al final
  v_made := public.maintenance_generate_i(j.company_id, j.plan_id, 60);
  return jsonb_build_object('created', v_made);
end $function$;

-- Mover una visita a otro día (misma hora y duración). El resto del ciclo no cambia.
create or replace function public.maintenance_visit_move(p_job uuid, p_day date, p_start_min int default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare j public.jobs%rowtype; v record; v_tz text := 'America/Chicago'; v_start timestamptz; v_min int; v_len interval; v_old timestamptz;
begin
  select * into j from public.jobs where id = p_job;
  if not found or j.plan_id is null then raise exception 'NOT_FOUND' using hint = 'This visit no longer exists.'; end if;
  if not public.maintenance_can(j.company_id) then raise exception 'NO_ACCESS'; end if;
  if p_day is null then raise exception 'BAD_PLAN' using hint = 'Choose the new day.'; end if;
  select coalesce(nullif(to_jsonb(js)->>'timezone', ''), 'America/Chicago') into v_tz from public.job_settings js where js.company_id = j.company_id;
  v_tz := coalesce(v_tz, 'America/Chicago');
  select * into v from public.job_visits where job_id = p_job order by visit_no limit 1 for update;
  if v.id is null or j.cancelled_at is not null or v.status not in ('scheduled', 'unscheduled') then
    raise exception 'BAD_PLAN' using hint = 'Only visits that haven''t started can be moved.';
  end if;
  v_old := v.starts_at;
  v_min := coalesce(p_start_min, case when v.starts_at is not null then (extract(hour from v.starts_at at time zone v_tz) * 60 + extract(minute from v.starts_at at time zone v_tz))::int end,
                    (select start_min from public.maintenance_plans where id = j.plan_id));
  v_len := coalesce(v.ends_at - v.starts_at, make_interval(mins => (select duration_min from public.maintenance_plans where id = j.plan_id)));
  v_start := (p_day::timestamp + make_interval(mins => v_min)) at time zone v_tz;
  if v_start <= now() then raise exception 'BAD_PLAN' using hint = 'Choose a day and time that hasn''t passed.'; end if;
  update public.job_visits set starts_at = v_start, ends_at = v_start + v_len, status = 'scheduled',
    reminder_sent_at = null, customer_reply = null, customer_reply_at = null, customer_reply_note = null, updated_at = now()
  where id = v.id;
  update public.maintenance_plan_visits set moved = true where job_id = p_job;
  begin
    perform public.job_log(p_job, null, 'rescheduled', 'Visit moved',
      coalesce(to_char(v_old at time zone v_tz, 'Mon DD HH12:MI AM'), 'Unscheduled') || ' → ' || to_char(v_start at time zone v_tz, 'Mon DD HH12:MI AM'));
  exception when others then null;
  end;
  begin perform public.job_refresh(p_job); exception when others then null; end;
  return jsonb_build_object('starts_at', v_start);
end $function$;

grant execute on function public.maintenance_visit_skip(uuid, text) to authenticated;
grant execute on function public.maintenance_visit_move(uuid, date, int) to authenticated;
-- Uso interno: solo la llaman otras funciones de la base
revoke execute on function public.maintenance_clear_future(uuid, boolean) from public, anon, authenticated;
