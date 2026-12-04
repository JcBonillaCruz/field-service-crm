-- =====================================================================
-- Paso 7.6 · Equipo y suministros del equipo de trabajo (módulo Limpieza)
--   crew_supplies          = lo que la empresa presta cada día (franelas, trapeadores, aspiradoras, químicos)
--                            kind: cloth (se lava) · tool (se regresa) · consumable (se gasta)
--                            on_hand = limpio y guardado · in_laundry = esperando lavarse
--   crews.supply_kit       = lo que se lleva normalmente cada equipo de trabajo [{supply_id, qty}]
--   crew_supply_days/lines = la hoja del día: qué salió en la mañana y cómo regresó en la tarde
--   crew_supply_incidents  = dañado o faltante y la decisión: reponer · descontar del pago · la absorbe la empresa
--   crew_supply_moves      = historial de todo (nada se borra)
-- Todo cambio de cantidades pasa por las funciones de abajo.
-- =====================================================================

create table if not exists public.crew_supplies (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  kind text not null default 'tool' check (kind in ('cloth', 'tool', 'consumable')),
  unit text,
  unit_cost numeric not null default 0 check (unit_cost >= 0),
  on_hand numeric not null default 0,
  in_laundry numeric not null default 0,
  min_qty numeric not null default 0,
  is_active boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crew_supplies_company_idx on public.crew_supplies(company_id);

alter table public.crews add column if not exists supply_kit jsonb not null default '[]'::jsonb;

create table if not exists public.crew_supply_days (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  crew_id uuid not null references public.crews(id) on delete cascade,
  day date not null,
  status text not null default 'out' check (status in ('out', 'closed')),
  out_note text, in_note text,
  out_by_name text, out_at timestamptz,
  in_by_name text, in_at timestamptz,
  created_at timestamptz not null default now(),
  unique (crew_id, day)
);
create index if not exists crew_supply_days_company_idx on public.crew_supply_days(company_id, day);

create table if not exists public.crew_supply_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  day_id uuid not null references public.crew_supply_days(id) on delete cascade,
  supply_id uuid not null references public.crew_supplies(id) on delete cascade,
  qty_out numeric not null default 0,
  qty_back numeric, qty_laundry numeric, qty_used numeric, qty_damaged numeric, qty_missing numeric,
  note text,
  unique (day_id, supply_id)
);

create table if not exists public.crew_supply_incidents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  day_id uuid references public.crew_supply_days(id) on delete set null,
  crew_id uuid references public.crews(id) on delete set null,
  supply_id uuid references public.crew_supplies(id) on delete set null,
  supply_name text not null,
  kind text not null check (kind in ('damaged', 'missing')),
  qty numeric not null check (qty > 0),
  unit_cost numeric not null default 0,
  amount numeric not null default 0,
  happened_on date not null default current_date,
  note text,
  person_key text, person_name text,
  decision text not null default 'pending' check (decision in ('pending', 'replace', 'deduct', 'absorb')),
  decision_note text, decided_by_name text, decided_at timestamptz,
  expense_id uuid references public.expenses(id) on delete set null,
  reported_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists crew_supply_incidents_company_idx on public.crew_supply_incidents(company_id, happened_on);

create table if not exists public.crew_supply_moves (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  supply_id uuid not null references public.crew_supplies(id) on delete cascade,
  kind text not null, -- create · add · remove · out · back · laundry · washed · used · damaged · missing · replaced · reopen
  qty numeric not null default 0,
  crew_id uuid, day_id uuid,
  note text,
  actor_name text,
  created_at timestamptz not null default now()
);
create index if not exists crew_supply_moves_supply_idx on public.crew_supply_moves(supply_id, created_at desc);

alter table public.crew_supplies enable row level security;
alter table public.crew_supply_days enable row level security;
alter table public.crew_supply_lines enable row level security;
alter table public.crew_supply_incidents enable row level security;
alter table public.crew_supply_moves enable row level security;

-- Leer: cualquiera de la empresa (la pantalla solo la abre la oficina). Escribir: solo por las funciones.
drop policy if exists crew_supplies_select on public.crew_supplies;
create policy crew_supplies_select on public.crew_supplies for select using (public.inv_role(company_id) is not null);
drop policy if exists crew_supply_days_select on public.crew_supply_days;
create policy crew_supply_days_select on public.crew_supply_days for select using (public.inv_role(company_id) is not null);
drop policy if exists crew_supply_lines_select on public.crew_supply_lines;
create policy crew_supply_lines_select on public.crew_supply_lines for select using (public.inv_role(company_id) is not null);
drop policy if exists crew_supply_incidents_select on public.crew_supply_incidents;
create policy crew_supply_incidents_select on public.crew_supply_incidents for select using (public.job_can_manage(company_id));
drop policy if exists crew_supply_moves_select on public.crew_supply_moves;
create policy crew_supply_moves_select on public.crew_supply_moves for select using (public.job_can_manage(company_id));

-- ---------- Crear / editar un suministro ----------
create or replace function public.supply_save(p_company uuid, p_id uuid, p_name text, p_kind text, p_unit text, p_cost numeric, p_min numeric, p_initial numeric, p_active boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.job_can_manage(p_company) then raise exception 'NO_ACCESS'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'NAME_REQUIRED'; end if;
  if p_kind not in ('cloth', 'tool', 'consumable') then raise exception 'BAD_KIND'; end if;
  if coalesce(p_cost, 0) < 0 or coalesce(p_min, 0) < 0 or coalesce(p_initial, 0) < 0 then raise exception 'BAD_QTY'; end if;
  if p_id is null then
    insert into crew_supplies (company_id, name, kind, unit, unit_cost, min_qty, on_hand, position)
    values (p_company, btrim(p_name), p_kind, nullif(btrim(p_unit), ''), coalesce(p_cost, 0), coalesce(p_min, 0), coalesce(p_initial, 0),
            (select coalesce(max(position), 0) + 1 from crew_supplies where company_id = p_company))
    returning id into v_id;
    insert into crew_supply_moves (company_id, supply_id, kind, qty, note, actor_name)
    values (p_company, v_id, 'create', coalesce(p_initial, 0), null, public.job_actor_name());
  else
    update crew_supplies set name = btrim(p_name), kind = p_kind, unit = nullif(btrim(p_unit), ''), unit_cost = coalesce(p_cost, 0),
      min_qty = coalesce(p_min, 0), is_active = coalesce(p_active, true), updated_at = now()
    where id = p_id and company_id = p_company returning id into v_id;
    if v_id is null then raise exception 'NOT_FOUND'; end if;
  end if;
  return v_id;
end $$;

-- ---------- Agregar / quitar de lo guardado (compra, se rompió en bodega, corrección…) ----------
create or replace function public.supply_adjust(p_supply uuid, p_delta numeric, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare s crew_supplies%rowtype;
begin
  select * into s from crew_supplies where id = p_supply for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(s.company_id) then raise exception 'NO_ACCESS'; end if;
  if coalesce(p_delta, 0) = 0 then return; end if;
  if p_delta < 0 and coalesce(btrim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  if s.on_hand + p_delta < 0 then raise exception 'NOT_ENOUGH' using hint = s.name || ': ' || s.on_hand::text; end if;
  update crew_supplies set on_hand = on_hand + p_delta, updated_at = now() where id = p_supply;
  insert into crew_supply_moves (company_id, supply_id, kind, qty, note, actor_name)
  values (s.company_id, p_supply, case when p_delta > 0 then 'add' else 'remove' end, abs(p_delta), nullif(btrim(p_reason), ''), public.job_actor_name());
end $$;

-- ---------- Lavandería: lo lavado regresa a lo guardado ----------
create or replace function public.supply_laundry_done(p_supply uuid, p_qty numeric)
returns void language plpgsql security definer set search_path = public as $$
declare s crew_supplies%rowtype;
begin
  select * into s from crew_supplies where id = p_supply for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(s.company_id) then raise exception 'NO_ACCESS'; end if;
  if coalesce(p_qty, 0) <= 0 then raise exception 'BAD_QTY'; end if;
  if p_qty > s.in_laundry then raise exception 'NOT_ENOUGH' using hint = s.name || ': ' || s.in_laundry::text; end if;
  update crew_supplies set in_laundry = in_laundry - p_qty, on_hand = on_hand + p_qty, updated_at = now() where id = p_supply;
  insert into crew_supply_moves (company_id, supply_id, kind, qty, actor_name) values (s.company_id, p_supply, 'washed', p_qty, public.job_actor_name());
end $$;

-- ---------- Mañana: entregar al equipo de trabajo (si ya se entregó hoy y sigue afuera, se corrige) ----------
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
    update crew_supply_days set out_note = nullif(btrim(p_note), ''), out_by_name = v_actor, out_at = now() where id = d.id;
  end if;
  -- Lo que se quitó de la lista regresa a lo guardado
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

-- ---------- Tarde: recibir. Bien + a lavar/usado + dañado + falta = lo que salió ----------
create or replace function public.supply_return(p_day uuid, p_lines jsonb, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare d crew_supply_days%rowtype; l crew_supply_lines%rowtype; s crew_supplies%rowtype; r jsonb;
  b numeric; la numeric; u numeric; dm numeric; mi numeric; v_actor text := public.job_actor_name();
begin
  select * into d from crew_supply_days where id = p_day for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(d.company_id) then raise exception 'NO_ACCESS'; end if;
  if d.status = 'closed' then raise exception 'DAY_CLOSED'; end if;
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
  update crew_supply_days set status = 'closed', in_note = nullif(btrim(p_note), ''), in_by_name = v_actor, in_at = now() where id = p_day;
end $$;

-- ---------- Corregir un regreso (dueño o manager). Solo si sus daños siguen sin decisión ----------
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
  update crew_supply_days set status = 'out', in_by_name = null, in_at = null where id = p_day;
end $$;

-- ---------- Reportar un daño fuera de la hoja del día (se rompió en bodega, se perdió…) ----------
create or replace function public.supply_report(p_supply uuid, p_kind text, p_qty numeric, p_crew uuid, p_note text, p_person_key text, p_person_name text)
returns void language plpgsql security definer set search_path = public as $$
declare s crew_supplies%rowtype; v_actor text := public.job_actor_name();
begin
  select * into s from crew_supplies where id = p_supply for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(s.company_id) then raise exception 'NO_ACCESS'; end if;
  if p_kind not in ('damaged', 'missing') then raise exception 'BAD_KIND'; end if;
  if coalesce(p_qty, 0) <= 0 then raise exception 'BAD_QTY'; end if;
  if p_qty > s.on_hand then raise exception 'NOT_ENOUGH' using hint = s.name || ': ' || s.on_hand::text; end if;
  update crew_supplies set on_hand = on_hand - p_qty, updated_at = now() where id = p_supply;
  insert into crew_supply_moves (company_id, supply_id, kind, qty, crew_id, note, actor_name) values (s.company_id, s.id, p_kind, p_qty, p_crew, nullif(btrim(p_note), ''), v_actor);
  insert into crew_supply_incidents (company_id, crew_id, supply_id, supply_name, kind, qty, unit_cost, amount, happened_on, note, person_key, person_name, reported_by_name)
  values (s.company_id, p_crew, s.id, s.name, p_kind, p_qty, s.unit_cost, round(p_qty * s.unit_cost, 2), current_date, nullif(btrim(p_note), ''),
          nullif(p_person_key, ''), nullif(p_person_name, ''), v_actor);
end $$;

-- ---------- Decidir qué pasa con un daño o faltante ----------
--   replace = la empresa compra otro (gasto en Finanzas y vuelve a lo guardado)
--   deduct  = se descuenta del pago de una persona (sale en Nómina) — solo dueño o manager
--   absorb  = la empresa absorbe la pérdida
create or replace function public.supply_incident_decide(p_id uuid, p_decision text, p_amount numeric, p_person_key text, p_person_name text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare i crew_supply_incidents%rowtype; v_exp uuid; v_actor text := public.job_actor_name();
begin
  select * into i from crew_supply_incidents where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(i.company_id) then raise exception 'NO_ACCESS'; end if;
  if i.decision <> 'pending' then raise exception 'ALREADY_DECIDED'; end if;
  if p_decision not in ('replace', 'deduct', 'absorb') then raise exception 'BAD_KIND'; end if;
  if coalesce(p_amount, 0) < 0 then raise exception 'BAD_QTY'; end if;
  if p_decision = 'deduct' then
    if not public.payroll_can(i.company_id) then raise exception 'NO_ACCESS' using hint = 'Only the owner or a manager can deduct from pay.'; end if;
    if coalesce(p_person_key, '') = '' then raise exception 'PERSON_REQUIRED'; end if;
    if coalesce(p_amount, 0) <= 0 then raise exception 'BAD_QTY'; end if;
  end if;
  if p_decision = 'replace' then
    if coalesce(p_amount, 0) > 0 then
      insert into expenses (company_id, expense_date, category, vendor, amount, notes, created_by_name, cost_type)
      values (i.company_id, current_date, 'Materials & Supplies', null, round(p_amount, 2),
              'Replacement: ' || i.qty::text || ' × ' || i.supply_name || ' (' || i.kind || ', added automatically)', v_actor, 'material')
      returning id into v_exp;
    end if;
    if i.supply_id is not null then
      update crew_supplies set on_hand = on_hand + i.qty, updated_at = now() where id = i.supply_id;
      insert into crew_supply_moves (company_id, supply_id, kind, qty, crew_id, note, actor_name) values (i.company_id, i.supply_id, 'replaced', i.qty, i.crew_id, nullif(btrim(p_note), ''), v_actor);
    end if;
  end if;
  update crew_supply_incidents set decision = p_decision, amount = round(coalesce(p_amount, amount), 2),
    person_key = case when p_decision = 'deduct' then p_person_key else coalesce(nullif(p_person_key, ''), person_key) end,
    person_name = case when p_decision = 'deduct' then p_person_name else coalesce(nullif(p_person_name, ''), person_name) end,
    decision_note = nullif(btrim(p_note), ''), decided_by_name = v_actor, decided_at = now(), expense_id = v_exp
  where id = p_id;
end $$;

-- ---------- Kit normal del equipo de trabajo ----------
create or replace function public.crew_save_kit(p_crew uuid, p_kit jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare c crews%rowtype;
begin
  select * into c from crews where id = p_crew;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(c.company_id) then raise exception 'NO_ACCESS'; end if;
  update crews set supply_kit = coalesce((
    select jsonb_agg(jsonb_build_object('supply_id', x->>'supply_id', 'qty', (x->>'qty')::numeric))
    from jsonb_array_elements(coalesce(p_kit, '[]'::jsonb)) x
    where coalesce((x->>'qty')::numeric, 0) > 0 and exists (select 1 from crew_supplies s where s.id = (x->>'supply_id')::uuid and s.company_id = c.company_id)
  ), '[]'::jsonb), updated_at = now() where id = p_crew;
end $$;

grant execute on function public.supply_save(uuid, uuid, text, text, text, numeric, numeric, numeric, boolean) to authenticated;
grant execute on function public.supply_adjust(uuid, numeric, text) to authenticated;
grant execute on function public.supply_laundry_done(uuid, numeric) to authenticated;
grant execute on function public.supply_handout(uuid, date, jsonb, text) to authenticated;
grant execute on function public.supply_return(uuid, jsonb, text) to authenticated;
grant execute on function public.supply_reopen(uuid) to authenticated;
grant execute on function public.supply_report(uuid, text, numeric, uuid, text, text, text) to authenticated;
grant execute on function public.supply_incident_decide(uuid, text, numeric, text, text, text) to authenticated;
grant execute on function public.crew_save_kit(uuid, jsonb) to authenticated;
