-- =====================================================================
-- Paso 7.4 · Cuadrillas (grupos de trabajo) — módulo Limpieza
--   crews            = la cuadrilla (nombre, color, encargada)
--   crew_members     = miembros: con app (user_id) o sin app (solo nombre/teléfono + pago)
--   job_visits.crew_id / maintenance_plans.crew_id = a qué cuadrilla va la visita / el plan
--   crew_attendance  = asistencia por visita (la encargada la marca por los que no tienen app)
-- Los miembros CON app siguen cobrando con su tarifa de Team (como hoy).
-- Los miembros SIN app cobran con la tarifa guardada aquí y salen en Finances → Payroll.
-- =====================================================================

create table if not exists public.crews (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  color text not null default '#14a39a',
  lead_id uuid,
  notes text,
  is_active boolean not null default true,
  position integer not null default 0,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crews_company_idx on public.crews(company_id);

create table if not exists public.crew_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid,
  name text,
  phone text,
  is_active boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  check (user_id is not null or coalesce(btrim(name), '') <> '')
);
create index if not exists crew_members_crew_idx on public.crew_members(crew_id);
create unique index if not exists crew_members_user_uq on public.crew_members(crew_id, user_id) where user_id is not null;

-- Pago de los miembros SIN app: tabla aparte, solo dueño/manager (payroll_can). La oficina y los técnicos no lo ven.
create table if not exists public.crew_member_pay (
  member_id uuid primary key references public.crew_members(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  worker_type text not null default 'employee' check (worker_type in ('employee', 'subcontractor')),
  pay_type text check (pay_type in ('hourly', 'percent', 'per_job')),
  pay_rate numeric check (pay_rate is null or pay_rate >= 0),
  updated_at timestamptz not null default now()
);
alter table public.crew_member_pay enable row level security;
drop policy if exists crew_member_pay_all on public.crew_member_pay;
create policy crew_member_pay_all on public.crew_member_pay for all using (public.payroll_can(company_id)) with check (public.payroll_can(company_id));

alter table public.job_visits add column if not exists crew_id uuid references public.crews(id) on delete set null;
alter table public.maintenance_plans add column if not exists crew_id uuid references public.crews(id) on delete set null;

create table if not exists public.crew_attendance (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  visit_id uuid not null references public.job_visits(id) on delete cascade,
  member_id uuid not null references public.crew_members(id) on delete cascade,
  present boolean not null default true,
  hours numeric,
  note text,
  marked_by uuid,
  marked_by_name text,
  marked_at timestamptz not null default now(),
  unique (visit_id, member_id)
);
create index if not exists crew_attendance_company_idx on public.crew_attendance(company_id, marked_at);

alter table public.crews enable row level security;
alter table public.crew_members enable row level security;
alter table public.crew_attendance enable row level security;

drop policy if exists crews_select on public.crews;
create policy crews_select on public.crews for select using (public.inv_role(company_id) is not null);
drop policy if exists crews_write on public.crews;
create policy crews_write on public.crews for all using (public.job_can_manage(company_id)) with check (public.job_can_manage(company_id));

-- El pago de los miembros sin app solo lo ven quienes administran trabajos (la app solo lo muestra a dueño/manager)
drop policy if exists crew_members_select on public.crew_members;
create policy crew_members_select on public.crew_members for select using (public.inv_role(company_id) is not null);
drop policy if exists crew_members_write on public.crew_members;
create policy crew_members_write on public.crew_members for all using (public.job_can_manage(company_id)) with check (public.job_can_manage(company_id));

drop policy if exists crew_attendance_select on public.crew_attendance;
create policy crew_attendance_select on public.crew_attendance for select using (public.inv_role(company_id) is not null);
drop policy if exists crew_attendance_write on public.crew_attendance;
create policy crew_attendance_write on public.crew_attendance for all using (public.job_can_manage(company_id)) with check (public.job_can_manage(company_id));

-- ---------- ¿Puede marcar asistencia en esta visita? (oficina/dueño o la encargada de la visita/cuadrilla) ----------
create or replace function public.crew_can_mark(p_visit uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.job_visits v
    where v.id = p_visit and (
      public.job_can_manage(v.company_id)
      or exists (select 1 from public.job_visit_techs t where t.visit_id = v.id and t.user_id = auth.uid() and t.is_lead)
      or exists (select 1 from public.crews c where c.id = v.crew_id and c.lead_id = auth.uid())
    )
  );
$$;

-- ---------- Lista de la cuadrilla de una visita con su asistencia ----------
create or replace function public.crew_visit_roster(p_visit uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.job_visits%rowtype; c public.crews%rowtype;
begin
  select * into v from public.job_visits where id = p_visit;
  if not found then return null; end if;
  if not (public.job_can_manage(v.company_id)
          or exists (select 1 from public.job_visit_techs t where t.visit_id = v.id and t.user_id = auth.uid())) then
    raise exception 'NO_ACCESS';
  end if;
  if v.crew_id is null then return null; end if;
  select * into c from public.crews where id = v.crew_id;
  return jsonb_build_object(
    'crew', jsonb_build_object('id', c.id, 'name', c.name, 'color', c.color, 'lead_id', c.lead_id,
                               'lead_name', (select pr.full_name from public.profiles pr where pr.id = c.lead_id)),
    'can_mark', public.crew_can_mark(p_visit),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'user_id', m.user_id, 'name', coalesce(pr.full_name, m.name, 'Member'), 'phone', m.phone,
        'has_app', m.user_id is not null, 'is_lead', m.user_id is not null and m.user_id = c.lead_id,
        'present', a.present, 'hours', a.hours, 'note', a.note, 'marked_by_name', a.marked_by_name, 'marked_at', a.marked_at
      ) order by (m.user_id is not null and m.user_id = c.lead_id) desc, m.position, coalesce(pr.full_name, m.name))
      from public.crew_members m
      left join public.profiles pr on pr.id = m.user_id
      left join public.crew_attendance a on a.visit_id = v.id and a.member_id = m.id
      where m.crew_id = c.id and (m.is_active or a.id is not null)), '[]'::jsonb)
  );
end $$;

-- ---------- Marcar asistencia ----------
create or replace function public.crew_attendance_set(p_visit uuid, p_member uuid, p_present boolean, p_hours numeric, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.job_visits%rowtype; v_actor text;
begin
  select * into v from public.job_visits where id = p_visit;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.crew_can_mark(p_visit) then
    raise exception 'NO_ACCESS' using hint = 'Only the crew lead or the office can mark attendance.';
  end if;
  if not exists (select 1 from public.crew_members m where m.id = p_member and m.crew_id = v.crew_id) then
    raise exception 'BAD_MEMBER' using hint = 'This person is not in the crew of this visit.';
  end if;
  if p_hours is not null and (p_hours < 0 or p_hours > 24) then
    raise exception 'BAD_HOURS' using hint = 'Hours must be between 0 and 24.';
  end if;
  select coalesce(nullif(btrim(pr.full_name), ''), 'Team') into v_actor from public.profiles pr where pr.id = auth.uid();
  if p_present is null then
    delete from public.crew_attendance where visit_id = p_visit and member_id = p_member;
    return;
  end if;
  insert into public.crew_attendance (company_id, visit_id, member_id, present, hours, note, marked_by, marked_by_name, marked_at)
  values (v.company_id, p_visit, p_member, p_present, case when p_present then p_hours end, nullif(btrim(coalesce(p_note, '')), ''), auth.uid(), coalesce(v_actor, 'Team'), now())
  on conflict (visit_id, member_id) do update set present = excluded.present, hours = excluded.hours, note = excluded.note,
    marked_by = excluded.marked_by, marked_by_name = excluded.marked_by_name, marked_at = now();
end $$;

-- ---------- Poner la cuadrilla en una visita (o en todas las visitas del trabajo) ----------
create or replace function public.visit_set_crew(p_job uuid, p_visit uuid, p_crew uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_company uuid;
begin
  select company_id into v_company from public.jobs where id = p_job;
  if not found or not public.job_can_manage(v_company) then raise exception 'NO_ACCESS'; end if;
  if p_crew is not null and not exists (select 1 from public.crews c where c.id = p_crew and c.company_id = v_company) then
    raise exception 'BAD_CREW';
  end if;
  update public.job_visits set crew_id = p_crew where job_id = p_job and (p_visit is null or id = p_visit);
end $$;

-- ---------- Al cambiar una cuadrilla: las visitas que vienen (no empezadas) toman sus miembros con app ----------
-- Devuelve los trabajos donde entró alguien nuevo (para avisarle).
create or replace function public.crew_sync_visits(p_crew uuid)
returns uuid[] language plpgsql security definer set search_path = public as $$
declare c public.crews%rowtype; v record; v_techs uuid[]; v_jobs uuid[] := '{}'; v_old uuid[];
begin
  select * into c from public.crews where id = p_crew;
  if not found or not public.job_can_manage(c.company_id) then raise exception 'NO_ACCESS'; end if;
  select coalesce(array_agg(x.uid order by x.ord), '{}') into v_techs from (
    select m.user_id uid, case when m.user_id = c.lead_id then 0 else 1 end * 1000 + m.position ord
    from public.crew_members m
    join public.company_members cm on cm.company_id = c.company_id and cm.user_id = m.user_id and coalesce(cm.is_active, true)
    where m.crew_id = c.id and m.is_active and m.user_id is not null) x;
  if cardinality(v_techs) = 0 then return v_jobs; end if;
  for v in select jv.id, jv.job_id from public.job_visits jv join public.jobs j on j.id = jv.job_id
           where jv.crew_id = c.id and jv.started_at is null and jv.finished_at is null
             and coalesce(jv.starts_at, now()) >= now() - interval '2 hours'
             and j.cancelled_at is null and j.status not in ('completed', 'cancelled') loop
    select coalesce(array_agg(user_id), '{}') into v_old from public.job_visit_techs where visit_id = v.id;
    delete from public.job_visit_techs where visit_id = v.id;
    insert into public.job_visit_techs (visit_id, user_id, company_id, is_lead)
    select v.id, t.uid, c.company_id, t.ord = 1 from unnest(v_techs) with ordinality as t(uid, ord);
    if exists (select 1 from unnest(v_techs) u where not (u = any (v_old))) then v_jobs := v_jobs || v.job_id; end if;
  end loop;
  return v_jobs;
end $$;

-- ---------- Asistencia del periodo para Payroll (miembros SIN app con pago guardado) ----------
create or replace function public.crew_payroll(p_company uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'member_id', m.id, 'name', m.name, 'crew', c.name, 'worker_type', coalesce(pp.worker_type, 'employee'), 'pay_type', pp.pay_type, 'rate', pp.pay_rate,
      'visits', coalesce((
        select jsonb_agg(jsonb_build_object('visit_id', v.id, 'job_id', v.job_id, 'number', j.number, 'customer', j.customer_name,
          'day', (coalesce(v.started_at, v.starts_at))::date, 'hours', a.hours,
          'revenue', coalesce((select d.total from public.sales_docs d where d.id = j.invoice_id), j.estimated_total, 0),
          'invoiced', j.invoice_id is not null) order by coalesce(v.started_at, v.starts_at))
        from public.crew_attendance a
        join public.job_visits v on v.id = a.visit_id
        join public.jobs j on j.id = v.job_id
        where a.member_id = m.id and a.present and j.cancelled_at is null
          and (coalesce(v.started_at, v.starts_at))::date between p_from and p_to), '[]'::jsonb)
    ) order by m.name)
    from public.crew_members m join public.crews c on c.id = m.crew_id
    left join public.crew_member_pay pp on pp.member_id = m.id
    where m.company_id = p_company and m.user_id is null), '[]'::jsonb);
end $$;

-- ---------- Payroll: "Mark as paid" también acepta a un miembro de cuadrilla sin app ----------
do $patch$
declare d text; n text;
begin
  d := pg_get_functiondef('public.payroll_mark_paid'::regproc);
  if position('crew_members' in d) = 0 then
    n := replace(d,
      'if not exists (select 1 from public.company_members m where m.company_id = p_company and m.user_id = p_user) then',
      'if not exists (select 1 from public.company_members m where m.company_id = p_company and m.user_id = p_user)
     and not exists (select 1 from public.crew_members cmx where cmx.company_id = p_company and cmx.id = p_user) then');
    if n = d then raise exception 'payroll_mark_paid patch did not apply'; end if;
    execute n;
  end if;

  -- Planes recurrentes: guardar la cuadrilla del plan antes de crear las visitas
  d := pg_get_functiondef('public.maintenance_plan_save'::regproc);
  if position('crew_id' in d) = 0 then
    n := replace(d,
      '  perform public.maintenance_generate_i(p_company, v_id, 60);',
      '  update public.maintenance_plans set crew_id = (select c.id from public.crews c where c.company_id = p_company and c.id = nullif(p->>''crew_id'', '''')::uuid) where id = v_id;
  perform public.maintenance_generate_i(p_company, v_id, 60);');
    if n = d then raise exception 'maintenance_plan_save patch did not apply'; end if;
    execute n;
  end if;

  -- Cada visita del plan: si tiene cuadrilla, van sus miembros con app (encargada primero) y la visita queda con la cuadrilla
  d := pg_get_functiondef('public.maintenance_make_job'::regproc);
  if position('crew_id' in d) = 0 then
    n := replace(d,
      '  v_visit := jsonb_build_object(''starts_at''',
      '  if pl.crew_id is not null then
    select coalesce(array_agg(x.uid order by x.ord), v_techs) into v_techs from (
      select m.user_id uid, case when m.user_id = cr.lead_id then 0 else 1 end * 1000 + m.position ord
      from public.crew_members m join public.crews cr on cr.id = m.crew_id
      join public.company_members cm on cm.company_id = pl.company_id and cm.user_id = m.user_id and coalesce(cm.is_active, true)
      where m.crew_id = pl.crew_id and m.is_active and m.user_id is not null) x;
  end if;
  v_visit := jsonb_build_object(''starts_at''');
    n := replace(n,
      '  update public.jobs set plan_id = pl.id where id = v_job;',
      '  update public.jobs set plan_id = pl.id where id = v_job;
  if pl.crew_id is not null then update public.job_visits set crew_id = pl.crew_id where job_id = v_job; end if;');
    if position('pl.crew_id' in n) = 0 or position('set crew_id = pl.crew_id' in n) = 0 then raise exception 'maintenance_make_job patch did not apply'; end if;
    execute n;
  end if;
end $patch$;

grant execute on function public.crew_can_mark(uuid) to authenticated;
grant execute on function public.crew_visit_roster(uuid) to authenticated;
grant execute on function public.crew_attendance_set(uuid, uuid, boolean, numeric, text) to authenticated;
grant execute on function public.visit_set_crew(uuid, uuid, uuid) to authenticated;
grant execute on function public.crew_sync_visits(uuid) to authenticated;
grant execute on function public.crew_payroll(uuid, date, date) to authenticated;

notify pgrst, 'reload schema';
