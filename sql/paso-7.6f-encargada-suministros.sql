-- =====================================================================
-- Paso 7.6f · La encargada recibe y regresa los suministros desde su celular
--   Mañana: confirma lo que recibió ("Sí, lo recibí") o avisa que no está completo (con nota).
--   Tarde: ella misma hace el regreso (bien · a lavar · se usó · dañado · falta).
--   La oficina ve todo y sigue decidiendo los daños. Si la oficina corrige la entrega, la encargada confirma otra vez.
--   La encargada nunca ve costos.
-- =====================================================================

alter table public.crew_supply_days add column if not exists ack_ok boolean;
alter table public.crew_supply_days add column if not exists ack_note text;
alter table public.crew_supply_days add column if not exists ack_by_name text;
alter table public.crew_supply_days add column if not exists ack_at timestamptz;
alter table public.crew_supply_days add column if not exists in_by_lead boolean not null default false;

-- ¿Puede trabajar la hoja de este equipo? Oficina/dueño/manager o la encargada del equipo
create or replace function public.crew_supply_can(p_crew uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.crews c where c.id = p_crew and (public.job_can_manage(c.company_id) or c.lead_id = auth.uid()));
$$;

-- ---------- Mañana: la encargada confirma ----------
create or replace function public.supply_ack(p_day uuid, p_ok boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare d crew_supply_days%rowtype;
begin
  select * into d from crew_supply_days where id = p_day for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.crew_supply_can(d.crew_id) then raise exception 'NO_ACCESS'; end if;
  if d.status = 'closed' then raise exception 'DAY_CLOSED'; end if;
  if not coalesce(p_ok, false) and coalesce(btrim(p_note), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  update crew_supply_days set ack_ok = coalesce(p_ok, false), ack_note = nullif(btrim(p_note), ''), ack_by_name = public.job_actor_name(), ack_at = now() where id = p_day;
end $$;

-- ---------- Entregar (igual que 7.6; al corregir, la encargada vuelve a confirmar) ----------
create or replace function public.supply_handout(p_crew uuid, p_day date, p_lines jsonb, p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c crews%rowtype; d crew_supply_days%rowtype; r jsonb; v_sup uuid; v_qty numeric; v_old numeric; s crew_supplies%rowtype; v_actor text := public.job_actor_name();
begin
  select * into c from crews where id = p_crew;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(c.company_id) then raise exception 'NO_ACCESS'; end if;
  select * into d from crew_supply_days where crew_id = p_crew and day = p_day for update;
  if found and d.status = 'closed' then raise exception 'DAY_CLOSED'; end if;
  if not found then
    insert into crew_supply_days (company_id, crew_id, day, out_note, out_by_name, out_at)
    values (c.company_id, p_crew, p_day, nullif(btrim(p_note), ''), v_actor, now()) returning * into d;
  else
    update crew_supply_days set out_note = nullif(btrim(p_note), ''), out_by_name = v_actor, out_at = now(),
      ack_ok = null, ack_note = null, ack_by_name = null, ack_at = null where id = d.id;
  end if;
  for v_sup, v_old in select supply_id, qty_out from crew_supply_lines where day_id = d.id
      and supply_id not in (select (x->>'supply_id')::uuid from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) x where coalesce((x->>'qty')::numeric, 0) > 0) loop
    update crew_supplies set on_hand = on_hand + v_old, updated_at = now() where id = v_sup;
    insert into crew_supply_moves (company_id, supply_id, kind, qty, crew_id, day_id, note, actor_name) values (c.company_id, v_sup, 'back', v_old, p_crew, d.id, 'Removed from the handout', v_actor);
    delete from crew_supply_lines where day_id = d.id and supply_id = v_sup;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_sup := (r->>'supply_id')::uuid; v_qty := coalesce((r->>'qty')::numeric, 0);
    if v_qty < 0 then raise exception 'BAD_QTY'; end if;
    if v_qty = 0 then continue; end if;
    select * into s from crew_supplies where id = v_sup and company_id = c.company_id for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    select qty_out into v_old from crew_supply_lines where day_id = d.id and supply_id = v_sup;
    v_old := coalesce(v_old, 0);
    if v_qty - v_old > s.on_hand then raise exception 'NOT_ENOUGH' using hint = s.name || ': ' || s.on_hand::text; end if;
    if v_qty <> v_old then
      update crew_supplies set on_hand = on_hand - (v_qty - v_old), updated_at = now() where id = v_sup;
      insert into crew_supply_moves (company_id, supply_id, kind, qty, crew_id, day_id, actor_name)
      values (c.company_id, v_sup, case when v_qty > v_old then 'out' else 'back' end, abs(v_qty - v_old), p_crew, d.id, v_actor);
    end if;
    insert into crew_supply_lines (company_id, day_id, supply_id, qty_out) values (c.company_id, d.id, v_sup, v_qty)
    on conflict (day_id, supply_id) do update set qty_out = excluded.qty_out;
  end loop;
  if not exists (select 1 from crew_supply_lines where day_id = d.id) then
    delete from crew_supply_days where id = d.id;
    return null;
  end if;
  return d.id;
end $$;

-- ---------- Recibir: ahora también la encargada ----------
create or replace function public.supply_return(p_day uuid, p_lines jsonb, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare d crew_supply_days%rowtype; l crew_supply_lines%rowtype; s crew_supplies%rowtype; r jsonb;
  b numeric; la numeric; u numeric; dm numeric; mi numeric; v_actor text := public.job_actor_name(); v_lead boolean;
begin
  select * into d from crew_supply_days where id = p_day for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.crew_supply_can(d.crew_id) then raise exception 'NO_ACCESS'; end if;
  if d.status = 'closed' then raise exception 'DAY_CLOSED'; end if;
  v_lead := not public.job_can_manage(d.company_id);
  for l in select * from crew_supply_lines where day_id = p_day loop
    select x into r from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) x where (x->>'line_id')::uuid = l.id limit 1;
    if r is null then raise exception 'BAD_SUM' using hint = l.id::text; end if;
    select * into s from crew_supplies where id = l.supply_id for update;
    b := coalesce((r->>'back')::numeric, 0); la := coalesce((r->>'laundry')::numeric, 0); u := coalesce((r->>'used')::numeric, 0);
    dm := coalesce((r->>'damaged')::numeric, 0); mi := coalesce((r->>'missing')::numeric, 0);
    if least(b, la, u, dm, mi) < 0 then raise exception 'BAD_QTY'; end if;
    if s.kind <> 'cloth' then la := 0; end if;
    if s.kind <> 'consumable' then u := 0; end if;
    if b + la + u + dm + mi <> l.qty_out then raise exception 'BAD_SUM' using hint = s.name; end if;
    update crew_supply_lines set qty_back = b, qty_laundry = la, qty_used = u, qty_damaged = dm, qty_missing = mi, note = nullif(btrim(r->>'note'), '') where id = l.id;
    update crew_supplies set on_hand = on_hand + b, in_laundry = in_laundry + la, updated_at = now() where id = s.id;
    if b > 0 then insert into crew_supply_moves (company_id, supply_id, kind, qty, crew_id, day_id, actor_name) values (d.company_id, s.id, 'back', b, d.crew_id, d.id, v_actor); end if;
    if la > 0 then insert into crew_supply_moves (company_id, supply_id, kind, qty, crew_id, day_id, actor_name) values (d.company_id, s.id, 'laundry', la, d.crew_id, d.id, v_actor); end if;
    if u > 0 then insert into crew_supply_moves (company_id, supply_id, kind, qty, crew_id, day_id, actor_name) values (d.company_id, s.id, 'used', u, d.crew_id, d.id, v_actor); end if;
    if dm > 0 then
      insert into crew_supply_moves (company_id, supply_id, kind, qty, crew_id, day_id, note, actor_name) values (d.company_id, s.id, 'damaged', dm, d.crew_id, d.id, nullif(btrim(r->>'note'), ''), v_actor);
      insert into crew_supply_incidents (company_id, day_id, crew_id, supply_id, supply_name, kind, qty, unit_cost, amount, happened_on, note, person_key, person_name, reported_by_name)
      values (d.company_id, d.id, d.crew_id, s.id, s.name, 'damaged', dm, s.unit_cost, round(dm * s.unit_cost, 2), d.day, nullif(btrim(r->>'note'), ''),
              nullif(r->>'person_key', ''), nullif(r->>'person_name', ''), v_actor);
    end if;
    if mi > 0 then
      insert into crew_supply_moves (company_id, supply_id, kind, qty, crew_id, day_id, note, actor_name) values (d.company_id, s.id, 'missing', mi, d.crew_id, d.id, nullif(btrim(r->>'note'), ''), v_actor);
      insert into crew_supply_incidents (company_id, day_id, crew_id, supply_id, supply_name, kind, qty, unit_cost, amount, happened_on, note, person_key, person_name, reported_by_name)
      values (d.company_id, d.id, d.crew_id, s.id, s.name, 'missing', mi, s.unit_cost, round(mi * s.unit_cost, 2), d.day, nullif(btrim(r->>'note'), ''),
              nullif(r->>'person_key', ''), nullif(r->>'person_name', ''), v_actor);
    end if;
  end loop;
  update crew_supply_days set status = 'closed', in_note = nullif(btrim(p_note), ''), in_by_name = v_actor, in_at = now(), in_by_lead = v_lead where id = p_day;
end $$;

-- Al corregir un regreso, se limpia también si lo hizo la encargada
create or replace function public.supply_reopen(p_day uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d crew_supply_days%rowtype; l crew_supply_lines%rowtype; v_actor text := public.job_actor_name();
begin
  select * into d from crew_supply_days where id = p_day for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.payroll_can(d.company_id) then raise exception 'NO_ACCESS' using hint = 'Only the owner or a manager can correct a return.'; end if;
  if d.status <> 'closed' then return; end if;
  if exists (select 1 from crew_supply_incidents where day_id = p_day and decision <> 'pending') then raise exception 'REOPEN_DECIDED'; end if;
  for l in select * from crew_supply_lines where day_id = p_day loop
    update crew_supplies set on_hand = on_hand - coalesce(l.qty_back, 0), in_laundry = greatest(0, in_laundry - coalesce(l.qty_laundry, 0)), updated_at = now() where id = l.supply_id;
    insert into crew_supply_moves (company_id, supply_id, kind, qty, crew_id, day_id, note, actor_name)
    values (d.company_id, l.supply_id, 'reopen', l.qty_out, d.crew_id, d.id, 'Return reopened to correct it', v_actor);
  end loop;
  update crew_supply_lines set qty_back = null, qty_laundry = null, qty_used = null, qty_damaged = null, qty_missing = null where day_id = p_day;
  delete from crew_supply_incidents where day_id = p_day and decision = 'pending';
  update crew_supply_days set status = 'out', in_by_name = null, in_at = null, in_by_lead = false where id = p_day;
end $$;

-- ---------- Lo que ve la encargada (sin costos) ----------
--   Sus equipos de trabajo, la hoja de hoy y cualquier día anterior que siga sin regresar.
create or replace function public.crew_supply_lead_view(p_company uuid, p_day date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if public.inv_role(p_company) is null then raise exception 'NO_ACCESS'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'crew', jsonb_build_object('id', c.id, 'name', c.name, 'color', c.color, 'lead_id', c.lead_id, 'supply_kit', c.supply_kit,
        'members', coalesce((select jsonb_agg(jsonb_build_object('key', coalesce(m.user_id::text, m.id::text), 'name', coalesce(pr.full_name, m.name, '—')) order by m.position)
                             from crew_members m left join profiles pr on pr.id = m.user_id where m.crew_id = c.id and m.is_active), '[]'::jsonb)),
      'days', coalesce((select jsonb_agg(jsonb_build_object(
          'id', d.id, 'crew_id', d.crew_id, 'day', d.day, 'status', d.status, 'out_note', d.out_note, 'in_note', d.in_note,
          'out_by_name', d.out_by_name, 'out_at', d.out_at, 'in_by_name', d.in_by_name, 'in_at', d.in_at,
          'ack_ok', d.ack_ok, 'ack_note', d.ack_note, 'ack_by_name', d.ack_by_name, 'ack_at', d.ack_at, 'in_by_lead', d.in_by_lead,
          'lines', coalesce((select jsonb_agg(to_jsonb(l) order by s.position, s.name) from crew_supply_lines l join crew_supplies s on s.id = l.supply_id where l.day_id = d.id), '[]'::jsonb)
        ) order by d.day desc)
        from crew_supply_days d where d.crew_id = c.id and (d.day = p_day or d.status = 'out')), '[]'::jsonb)
    ) order by c.position, c.name)
    from crews c where c.company_id = p_company and c.is_active and c.lead_id = auth.uid()
  ), '[]'::jsonb);
end $$;

create or replace function public.crew_supply_lead_supplies(p_company uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.inv_role(p_company) is null then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'kind', s.kind, 'unit', s.unit, 'unit_cost', 0, 'on_hand', 0, 'in_laundry', 0,
                                        'min_qty', 0, 'is_active', s.is_active, 'position', s.position) order by s.position, s.name)
    from crew_supplies s where s.company_id = p_company), '[]'::jsonb) end;
$$;

grant execute on function public.crew_supply_can(uuid) to authenticated;
grant execute on function public.supply_ack(uuid, boolean, text) to authenticated;
grant execute on function public.crew_supply_lead_view(uuid, date) to authenticated;
grant execute on function public.crew_supply_lead_supplies(uuid) to authenticated;
