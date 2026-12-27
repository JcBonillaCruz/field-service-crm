-- =====================================================================
-- Paso M.3c · Rutas de albercas: ver el día por técnico, mover una ruta completa y "No se pudo hacer".
--  1. pool_misses: cada vez que no se pudo dar el servicio (por qué, foto de prueba, cuándo regresa).
--  2. pool_routes_page: toda la pantalla de Rutas en una llamada. pool_my_day: lo mismo para el técnico, solo lo suyo.
--  3. pool_route_plan calcula las horas nuevas (no cambia nada) y pool_route_move las aplica: todas o ninguna.
--  4. pool_miss: guarda el motivo, libera la visita y agenda el regreso, todo o nada.
-- Se corre después de paso-m.3b y ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
create table if not exists public.pool_misses (
  visit_id uuid primary key references public.job_visits(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  reason text not null check (reason in ('gate', 'dog', 'weather', 'refused', 'other')),
  note text check (char_length(note) <= 500),
  photo text not null,
  back text not null check (back in ('tomorrow', 'end', 'office')),
  new_visit_id uuid references public.job_visits(id) on delete set null,
  by_id uuid references auth.users(id) on delete set null, by_name text,
  created_at timestamptz not null default now(),
  notified_at timestamptz -- ya se le avisó al cliente y a la oficina (no se repite)
);
create index if not exists pool_misses_company_idx on public.pool_misses (company_id, created_at desc);
create index if not exists pool_misses_job_idx on public.pool_misses (job_id);
create index if not exists pool_misses_new_idx on public.pool_misses (new_visit_id);
create index if not exists pool_misses_by_idx on public.pool_misses (by_id);
alter table public.pool_misses enable row level security;
drop policy if exists pool_misses_read on public.pool_misses;
create policy pool_misses_read on public.pool_misses for select to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]));
revoke all on public.pool_misses from anon, authenticated;
grant select on public.pool_misses to authenticated; -- se escribe solo con pool_miss

create or replace function public.pool_tz(p_company uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select timezone from job_settings where company_id = p_company), 'America/Chicago');
$$;
revoke all on function public.pool_tz(uuid) from public, anon, authenticated;

-- Las albercas de una visita, con lo que toca y lo último que se midió (solo la llaman las funciones de abajo)
create or replace function public.pool_stop_json(p_company uuid, p_visit uuid, p_customer uuid, p_address uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'gallons', p.gallons, 'water', p.water,
      'gate_code', p.gate_code, 'gate_note', p.gate_note, 'dog', p.dog, 'note', p.note,
      'saved', (select v.readings from pool_visits v where v.visit_id = p_visit and v.pool_id = p.id),
      'last', (select jsonb_build_object('at', v.done_at, 'readings', v.readings) from pool_visits v where v.company_id = p_company and v.pool_id = p.id and v.visit_id <> p_visit order by v.done_at desc limit 1),
      'tasks_last', coalesce((select jsonb_object_agg(x.id, x.at) from (select t ->> 'id' id, max(v.done_at) at from pool_visits v, jsonb_array_elements(v.tasks) t
          where v.company_id = p_company and v.pool_id = p.id and v.visit_id <> p_visit and (t ->> 'on')::boolean group by 1) x), '{}'::jsonb)
    ) order by p.name nulls first, p.created_at), '[]'::jsonb)
  from pools p where p.company_id = p_company and ((p_address is not null and p.address_id = p_address) or (p_address is null and p.customer_id = p_customer));
$$;
revoke all on function public.pool_stop_json(uuid, uuid, uuid, uuid) from public, anon, authenticated;

-- ---------- La pantalla de Rutas ----------
create or replace function public.pool_routes_page(p_company uuid, p_day date, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public set plan_cache_mode = force_generic_plan as $$
declare z text := public.pool_tz(p_company); d0 timestamptz := p_day::timestamp at time zone z; d1 timestamptz := (p_day + 1)::timestamp at time zone z;
begin
  if not (p_company = any (public.bp_my('{owner,manager,office}'::text[]))) then raise exception 'NO_ACCESS'; end if;
  if p_to - p_from > 62 then raise exception 'BAD_RANGE'; end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(s) from pool_settings s where s.company_id = p_company),
    'days', coalesce((select jsonb_object_agg(q.d, jsonb_build_object('n', q.n, 'techs', q.t)) from (
      select x.d, sum(x.n)::int n, jsonb_object_agg(x.u, x.n) t from (
        select (v.starts_at at time zone z)::date d, coalesce(l.user_id::text, 'none') u, count(*)::int n
          from job_visits v join jobs j on j.id = v.job_id and j.cancelled_at is null
          left join lateral (select t.user_id from job_visit_techs t where t.visit_id = v.id order by t.is_lead desc, t.user_id limit 1) l on true
         where v.company_id = p_company and v.starts_at >= p_from::timestamp at time zone z and v.starts_at < (p_to + 1)::timestamp at time zone z and v.status not in ('cancelled', 'unscheduled') group by 1, 2) x
      group by x.d) q), '{}'::jsonb),
    'stops', coalesce((select jsonb_agg(jsonb_build_object('visit_id', v.id, 'job_id', j.id, 'number', j.number, 'title', j.title, 'customer', j.customer_name, 'phone', j.customer_phone, 'site', j.site_address,
        'starts_at', v.starts_at, 'ends_at', v.ends_at, 'status', v.status, 'started_at', v.started_at, 'finished_at', v.finished_at, 'lat', a.lat, 'lng', a.lng, 'techs', public.job_visit_tech_json(v.id),
        'miss', (select jsonb_build_object('reason', m.reason, 'note', m.note, 'back', m.back) from pool_misses m where m.visit_id = v.id),
        'pools', public.pool_stop_json(p_company, v.id, j.customer_id, j.address_id)) order by v.starts_at, v.id)
      from job_visits v join jobs j on j.id = v.job_id and j.cancelled_at is null left join customer_addresses a on a.id = j.address_id
      where v.company_id = p_company and v.starts_at >= d0 and v.starts_at < d1 and v.status not in ('cancelled', 'unscheduled')), '[]'::jsonb),
    'routes', coalesce((select jsonb_object_agg(r.user_id, jsonb_build_object('miles', r.miles, 'drive_min', r.drive_min, 'geometry', r.geometry, 'start', r.start_point, 'end', r.end_point, 'visit_ids', r.visit_ids))
      from job_routes r where r.company_id = p_company and r.day = p_day), '{}'::jsonb));
end $$;
revoke all on function public.pool_routes_page(uuid, date, date, date) from public, anon;
grant execute on function public.pool_routes_page(uuid, date, date, date) to authenticated;

-- ---------- Mi ruta: solo las visitas de la persona ----------
create or replace function public.pool_my_day(p_company uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public set plan_cache_mode = force_generic_plan as $$
begin
  if not (p_company = any (public.bp_my())) then raise exception 'NO_ACCESS'; end if;
  if p_to - p_from > interval '3 days' then raise exception 'BAD_RANGE'; end if;
  return jsonb_build_object('settings', (select to_jsonb(s) from pool_settings s where s.company_id = p_company),
    'stops', coalesce((select jsonb_object_agg(v.id, jsonb_build_object('pools', public.pool_stop_json(p_company, v.id, j.customer_id, j.address_id),
        'miss', (select m.reason from pool_misses m where m.visit_id = v.id)))
      from job_visits v join job_visit_techs t on t.visit_id = v.id and t.user_id = auth.uid() join jobs j on j.id = v.job_id and j.cancelled_at is null
      where v.company_id = p_company and ((v.starts_at >= p_from and v.starts_at < p_to) or v.status in ('on_my_way', 'in_progress', 'paused')) and v.status not in ('cancelled', 'unscheduled')), '{}'::jsonb));
end $$;
revoke all on function public.pool_my_day(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.pool_my_day(uuid, timestamptz, timestamptz) to authenticated;

-- ---------- Mover una ruta: primero el cálculo ----------
-- p_techs vacío = cada quien se queda con las suyas · uno = todas para esa persona · varios = se reparten parejo.
-- Cada parada conserva su hora; si la persona ya tiene trabajo a esa hora, va después de su última parada (con 10 minutos de manejo).
create or replace function public.pool_route_plan(p_company uuid, p_visits uuid[], p_to_day date, p_techs uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare z text := public.pool_tz(p_company); today date := (now() at time zone z)::date; r record; c jsonb := '{}'::jsonb; best text; s timestamptz; cur timestamptz; v_out jsonb := '[]'::jsonb; ids uuid[]; q record;
begin
  if not (p_company = any (public.bp_my('{owner,manager,office}'::text[]))) then raise exception 'NO_ACCESS'; end if;
  if p_to_day is null or p_to_day < today or p_to_day > today + 366 then raise exception 'BAD_DAY'; end if;
  if coalesce(cardinality(p_visits), 0) not between 1 and 200 or coalesce(cardinality(p_techs), 0) > 60 then raise exception 'BAD_RANGE'; end if;
  -- Lo que cada persona ya tiene ese día (sin contar las que se están moviendo)
  for q in select coalesce(l.user_id::text, 'none') u, max(v.ends_at) e, count(*)::int n from job_visits v join jobs j on j.id = v.job_id and j.cancelled_at is null
      left join lateral (select t.user_id from job_visit_techs t where t.visit_id = v.id order by t.is_lead desc, t.user_id limit 1) l on true
     where v.company_id = p_company and v.starts_at >= p_to_day::timestamp at time zone z and v.starts_at < (p_to_day + 1)::timestamp at time zone z
       and v.status not in ('cancelled', 'unscheduled', 'on_hold') and not (v.id = any (p_visits)) group by 1 loop
    c := c || jsonb_build_object(q.u, jsonb_build_object('e', q.e, 'n', q.n));
  end loop;
  for r in select v.id, v.job_id, v.starts_at, v.ends_at, l.user_id lead, (select array_agg(t.user_id order by t.is_lead desc, t.user_id) from job_visit_techs t where t.visit_id = v.id) techs
      from job_visits v join jobs j on j.id = v.job_id and j.cancelled_at is null
      left join lateral (select t.user_id from job_visit_techs t where t.visit_id = v.id order by t.is_lead desc, t.user_id limit 1) l on true
     where v.id = any (p_visits) and v.company_id = p_company and v.status = 'scheduled' and v.starts_at is not null order by v.starts_at, v.id loop
    if coalesce(cardinality(p_techs), 0) = 0 then best := coalesce(r.lead::text, 'none');
    else select u::text into best from unnest(p_techs) with ordinality x(u, i) order by coalesce((c -> u::text ->> 'n')::int, 0), i limit 1; end if;
    s := (p_to_day + (r.starts_at at time zone z)::time) at time zone z;
    cur := (c -> best ->> 'e')::timestamptz;
    if cur is not null and cur > s then s := cur + interval '10 minutes'; end if;
    if s < now() then s := date_trunc('hour', now()) + ceil(extract(minute from now()) / 5 + 0.2) * interval '5 minutes'; end if;
    ids := case when best = 'none' then null when best = r.lead::text then r.techs else array[best::uuid] || array_remove(array_remove(coalesce(r.techs, '{}'), r.lead), best::uuid) end;
    c := c || jsonb_build_object(best, jsonb_build_object('e', s + (r.ends_at - r.starts_at), 'n', coalesce((c -> best ->> 'n')::int, 0) + 1));
    v_out := v_out || jsonb_build_array(jsonb_build_object('visit_id', r.id, 'job_id', r.job_id, 'was', r.starts_at, 'was_tech', r.lead, 'starts_at', s, 'ends_at', s + (r.ends_at - r.starts_at), 'tech', nullif(best, 'none'), 'techs', to_jsonb(ids)));
  end loop;
  return v_out;
end $$;
revoke all on function public.pool_route_plan(uuid, uuid[], date, uuid[]) from public, anon;
grant execute on function public.pool_route_plan(uuid, uuid[], date, uuid[]) to authenticated;

create or replace function public.pool_route_move(p_company uuid, p_visits uuid[], p_to_day date, p_techs uuid[], p_reason text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare z text := public.pool_tz(p_company); m jsonb; plan jsonb; v_label text;
begin
  if not (p_company = any (public.bp_my('{owner,manager,office}'::text[]))) then raise exception 'NO_ACCESS'; end if;
  v_label := case p_reason when 'rain' then 'Rain' when 'tech' then 'Technician out' when 'truck' then 'Truck broke down' when 'other' then 'Other' end;
  if v_label is null then raise exception 'REASON_REQUIRED'; end if;
  perform 1 from job_visits where id = any (p_visits) and company_id = p_company order by id for update;
  plan := public.pool_route_plan(p_company, p_visits, p_to_day, p_techs);
  -- Si un técnico ya empezó una de ellas mientras se escogía, no se mueve ninguna: la pantalla se actualiza y se vuelve a escoger
  if jsonb_array_length(plan) <> (select count(distinct x) from unnest(p_visits) x) then raise exception 'ROUTE_CHANGED'; end if;
  for m in select value from jsonb_array_elements(plan) loop
    perform public.visit_schedule((m ->> 'visit_id')::uuid, (m ->> 'starts_at')::timestamptz, (m ->> 'ends_at')::timestamptz, null,
      case when m ->> 'tech' is distinct from m ->> 'was_tech' then (select array_agg(x::uuid) from jsonb_array_elements_text(m -> 'techs') x) end, (m ->> 'tech')::uuid);
    perform public.job_log((m ->> 'job_id')::uuid, (m ->> 'visit_id')::uuid, 'updated', 'Route moved · ' || v_label, nullif(btrim(left(p_note, 300)), ''));
  end loop;
  -- Las millas guardadas de esos días ya no sirven: se vuelven a sacar con "Optimizar rutas"
  delete from job_routes r where r.company_id = p_company and exists (select 1 from jsonb_array_elements(plan) x where (r.user_id = (x ->> 'was_tech')::uuid and r.day = ((x ->> 'was')::timestamptz at time zone z)::date) or (r.user_id = (x ->> 'tech')::uuid and r.day = p_to_day));
  return plan;
end $$;
revoke all on function public.pool_route_move(uuid, uuid[], date, uuid[], text, text) from public, anon;
grant execute on function public.pool_route_move(uuid, uuid[], date, uuid[], text, text) to authenticated;

-- ---------- No se pudo hacer ----------
create or replace function public.pool_next_day(p_company uuid, p_day date) returns date
language sql stable security definer set search_path = public as $$
  select coalesce((select p_day + i from generate_series(1, 7) i where extract(dow from p_day + i)::int = any ((select business_days from job_settings where company_id = p_company)::int[]) order by i limit 1), p_day + 1);
$$;
revoke all on function public.pool_next_day(uuid, date) from public, anon, authenticated;

create or replace function public.pool_miss(p_visit uuid, p_reason text, p_note text, p_photo text, p_back text, p_lat double precision default null, p_lng double precision default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v job_visits; j jobs; z text; v_label text; v_lead uuid; v_techs uuid[]; v_new uuid; s timestamptz; dur interval; v_no int;
begin
  select * into v from job_visits where id = p_visit;
  if v.id is null then raise exception 'NOT_FOUND'; end if;
  select * into j from jobs where id = v.job_id for update;
  select * into v from job_visits where id = p_visit for update;
  if not (public.job_can_manage(j.company_id) or exists (select 1 from job_visit_techs where visit_id = p_visit and user_id = auth.uid())) then raise exception 'NO_ACCESS'; end if;
  if public.company_module((select industry from companies where id = j.company_id)) <> 'pool' then raise exception 'NO_ACCESS'; end if;
  if j.cancelled_at is not null then raise exception 'JOB_CANCELLED'; end if;
  if v.status not in ('scheduled', 'on_my_way', 'in_progress', 'paused') or exists (select 1 from pool_misses where visit_id = p_visit) then raise exception 'VISIT_CLOSED'; end if;
  if exists (select 1 from pool_visits where visit_id = p_visit) then raise exception 'POOL_SAVED'; end if; -- ya hay lecturas: sí se hizo
  if p_photo is null or p_photo not like j.company_id || '/' || j.id || '/%' or p_photo like '%..%' then raise exception 'PHOTO_REQUIRED'; end if;
  if p_back is null or p_back not in ('tomorrow', 'end', 'office') then raise exception 'BAD_BACK'; end if;
  v_label := case p_reason when 'gate' then 'Gate locked' when 'dog' then 'Dog loose' when 'weather' then 'Rain or lightning' when 'refused' then 'Not allowed in' when 'other' then 'Other' end;
  if v_label is null then raise exception 'REASON_REQUIRED'; end if;
  if p_reason = 'other' and coalesce(btrim(p_note), '') = '' then raise exception 'NOTE_REQUIRED'; end if;
  z := public.pool_tz(j.company_id);
  dur := greatest(coalesce(v.ends_at - v.starts_at, interval '30 minutes'), interval '15 minutes');
  select array_agg(user_id order by is_lead desc, user_id) into v_techs from job_visit_techs where visit_id = p_visit;
  v_lead := v_techs[1];

  -- Cierra los tiempos abiertos y deja la visita como "no se hizo" (con su alerta para la oficina)
  perform public.job_put_on_hold(j.id, p_visit, case when p_reason = 'weather' then 'weather' else 'other' end, concat_ws(' — ', v_label, nullif(btrim(left(p_note, 500)), '')), p_lat, p_lng);

  if p_back <> 'office' then
    if p_back = 'tomorrow' then
      s := (public.pool_next_day(j.company_id, (now() at time zone z)::date) + (coalesce(v.starts_at, now()) at time zone z)::time) at time zone z;
    else
      s := greatest(now() + interval '15 minutes', coalesce((select max(o.ends_at) + interval '10 minutes' from job_visits o join job_visit_techs t on t.visit_id = o.id and t.user_id = v_lead
        where o.company_id = j.company_id and o.status in ('scheduled', 'on_my_way', 'in_progress', 'paused') and o.starts_at >= (now() at time zone z)::date::timestamp at time zone z
          and o.starts_at < ((now() at time zone z)::date + 1)::timestamp at time zone z), now()));
      s := to_timestamp(ceil(extract(epoch from s) / 300) * 300);
    end if;
    select coalesce(max(visit_no), 0) + 1 into v_no from job_visits where job_id = j.id;
    insert into job_visits (company_id, job_id, visit_no, arrival_window_min) values (j.company_id, j.id, v_no, v.arrival_window_min) returning id into v_new;
    perform public.job_put_techs(v_new, coalesce((select array_agg(u) from unnest(v_techs) u where exists (select 1 from company_members m where m.company_id = j.company_id and m.user_id = u and m.is_active)), '{}'), v_lead);
    update job_visits set starts_at = s, ends_at = s + dur, status = 'scheduled', updated_at = now() where id = v_new;
    -- El regreso ya tiene fecha: la oficina no tiene nada que resolver
    update jobs set hold_at = null, hold_reason = null, hold_note = null, hold_by = null, hold_by_name = null, needs_followup = false, completed_at = null where id = j.id;
    update job_alerts set resolved_at = now(), resolved_by_name = public.job_actor_name() where job_id = j.id and kind = 'needs_followup' and resolved_at is null;
    perform public.job_log(j.id, v_new, 'scheduled', 'Visit ' || v_no || ' scheduled', to_char(s at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || ' → ' || to_char((s + dur) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  end if;
  insert into pool_misses (visit_id, company_id, job_id, reason, note, photo, back, new_visit_id, by_id, by_name)
    values (p_visit, j.company_id, j.id, p_reason, nullif(btrim(left(p_note, 500)), ''), p_photo, p_back, v_new, auth.uid(), public.job_actor_name());
  perform public.job_refresh(j.id);
  return jsonb_build_object('new_visit_id', v_new, 'starts_at', s);
end $$;
revoke all on function public.pool_miss(uuid, text, text, text, text, double precision, double precision) from public, anon;
grant execute on function public.pool_miss(uuid, text, text, text, text, double precision, double precision) to authenticated;

-- El técnico también ve en el trabajo si no se pudo, y qué día es "mañana" (el siguiente día que abre la compañía)
do $$ declare d text := pg_get_functiondef('public.pool_visit_page(uuid)'::regprocedure); a text := '''formulas'', coalesce('; begin
  if position('''misses''' in d) = 0 then
    if position(a in d) = 0 then raise exception 'pool_visit_page cambió'; end if;
    execute replace(d, a, '''next_day'', public.pool_next_day(j.company_id, (now() at time zone public.pool_tz(j.company_id))::date),
    ''misses'', coalesce((select jsonb_object_agg(m.visit_id, to_jsonb(m)) from pool_misses m where m.job_id = j.id), ''{}''::jsonb),
    ' || a);
  end if;
end $$;
notify pgrst, 'reload schema';
