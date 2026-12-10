-- =====================================================================
-- Paso C.10 · Trabajos ↔ Construcción
--   Un trabajo (visita agendada) puede ir ligado a:
--     · un proyecto por etapas + la etapa (construction_project_id + construction_stage_id)
--     · una orden del taller de gabinetes (cabinet_order_id + cabinet_visit: medición o instalación/entrega)
--   Ligado = no se factura por separado (se cobra con la factura de avance / la orden): queda "sin factura".
--   Al terminar el trabajo:
--     · etapa → aviso a la oficina "¿La etapa quedó terminada?" (la OFICINA la confirma, no se marca sola)
--     · medición → la orden pasa de Medidas a Diseño
--     · instalación / entrega → la orden pasa a Terminada
-- Correr DESPUÉS de paso-c.9b.
-- =====================================================================

alter table public.jobs add column if not exists construction_project_id uuid references public.construction_projects(id) on delete set null;
alter table public.jobs add column if not exists construction_stage_id text;
alter table public.jobs add column if not exists cabinet_order_id uuid references public.cabinet_orders(id) on delete set null;
alter table public.jobs add column if not exists cabinet_visit text check (cabinet_visit is null or cabinet_visit in ('measure', 'install'));
alter table public.jobs add column if not exists stage_check_at timestamptz; -- la oficina ya respondió "¿etapa terminada?"
create index if not exists jobs_cproject_idx on public.jobs(construction_project_id) where construction_project_id is not null;
create index if not exists jobs_cabinet_idx on public.jobs(cabinet_order_id) where cabinet_order_id is not null;

alter table public.job_notices drop constraint if exists job_notices_kind_check;
alter table public.job_notices add constraint job_notices_kind_check check (kind = any (array[
  'message', 'finished', 'customer_reply', 'agenda', 'rescheduled', 'part_used', 'assigned', 'resumed', 'on_hold', 'after_hours',
  'phase_blocked', 'paused', 'on_my_way', 'cancelled', 'unassigned', 'started', 'lead', 'route', 'cabinet_design', 'stage_check']));

-- Antes de guardar: el proyecto / la orden deben ser de la misma empresa; ligado = sin factura aparte
create or replace function public.jobs_construction_before() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.construction_project_id is not null and not exists (select 1 from public.construction_projects p where p.id = new.construction_project_id and p.company_id = new.company_id) then
    raise exception 'bad_project';
  end if;
  if new.cabinet_order_id is not null and not exists (select 1 from public.cabinet_orders o where o.id = new.cabinet_order_id and o.company_id = new.company_id) then
    raise exception 'bad_cabinet_order';
  end if;
  if new.construction_project_id is null then new.construction_stage_id := null; end if;
  if new.cabinet_order_id is null then new.cabinet_visit := null; end if;
  if (new.construction_project_id is not null or new.cabinet_order_id is not null) and new.no_invoice_at is null and new.invoice_id is null
     and (tg_op = 'INSERT' or old.construction_project_id is distinct from new.construction_project_id or old.cabinet_order_id is distinct from new.cabinet_order_id) then
    new.no_invoice_at := now();
    new.no_invoice_by_name := case when new.construction_project_id is not null then 'Progress invoice' else 'Cabinet order' end;
  end if;
  return new;
end $$;
drop trigger if exists jobs_construction_before on public.jobs;
create trigger jobs_construction_before before insert or update of construction_project_id, construction_stage_id, cabinet_order_id, cabinet_visit on public.jobs
  for each row execute function public.jobs_construction_before();

-- Al terminar el trabajo
create or replace function public.jobs_construction_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  pr record; st jsonb; o record; v_title text; v_body text; v_href text;
begin
  if new.status <> 'completed' or old.status = 'completed' then return new; end if;

  -- Etapa del proyecto → la oficina confirma
  if new.construction_project_id is not null then
    select id, name, number, stages into pr from construction_projects where id = new.construction_project_id;
    if pr.id is not null then
      select s into st from jsonb_array_elements(pr.stages) s where s->>'id' = new.construction_stage_id limit 1;
      if st is null or coalesce(st->>'status', '') <> 'done' then
        v_title := 'Visit finished · ' || coalesce(st->>'name', pr.name);
        v_body := 'P-' || lpad(pr.number::text, 4, '0') || ' · ' || pr.name || '. Is the stage done? Confirm it in the project.';
        v_href := '/dashboard/construction/projects/' || pr.id || '?check=' || new.id || '#stages';
        insert into job_notices (company_id, user_id, job_id, kind, title, body, href)
          select new.company_id, m.user_id, new.id, 'stage_check', v_title, v_body, v_href
          from company_members m where m.company_id = new.company_id and m.is_active and m.role in ('owner', 'manager', 'office');
      end if;
    end if;
  end if;

  -- Orden del taller: medición → Diseño · instalación / entrega → Terminada
  if new.cabinet_order_id is not null then
    select id, station into o from cabinet_orders where id = new.cabinet_order_id;
    if o.id is not null then
      if new.cabinet_visit = 'measure' and o.station = 'measure' then
        update cabinet_orders set station = 'design',
          station_log = station_log || jsonb_build_array(jsonb_build_object('s', 'design', 'from', 'measure', 'at', now(), 'by', 'Job ' || new.number))
        where id = o.id;
      elsif new.cabinet_visit = 'install' and o.station <> 'done' and o.station in ('ready', 'handoff') then
        update cabinet_orders set station = 'done',
          station_log = station_log || jsonb_build_array(jsonb_build_object('s', 'done', 'from', o.station, 'at', now(), 'by', 'Job ' || new.number))
        where id = o.id;
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists jobs_construction_after on public.jobs;
create trigger jobs_construction_after after update of status on public.jobs
  for each row execute function public.jobs_construction_after();

-- Al marcar la etapa terminada desde el proyecto (o "todavía no"), se apagan las preguntas pendientes de esa etapa
create or replace function public.construction_stage_ack(p_project uuid, p_stage text)
returns int
language plpgsql security definer set search_path = public as $$
declare n int; cid uuid;
begin
  select company_id into cid from construction_projects where id = p_project;
  if cid is null or not public.sales_can(cid) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update jobs set stage_check_at = now()
   where construction_project_id = p_project and construction_stage_id = p_stage and status = 'completed' and stage_check_at is null;
  get diagnostics n = row_count;
  update job_notices set read_at = now()
   where company_id = cid and kind = 'stage_check' and read_at is null
     and job_id in (select id from jobs where construction_project_id = p_project and construction_stage_id = p_stage);
  return n;
end $$;
grant execute on function public.construction_stage_ack(uuid, text) to authenticated;

-- ---------- C.10b · Gastos de la orden de gabinetes ----------
-- Cada compra (pintura, Home Depot, Amazon…) se guarda en Gastos de la compañía ligada a la orden.
alter table public.expenses add column if not exists cabinet_order_id uuid references public.cabinet_orders(id) on delete set null;
create index if not exists expenses_cabinet_idx on public.expenses(cabinet_order_id) where cabinet_order_id is not null;
alter table public.cabinet_orders add column if not exists est_cost numeric(12,2) not null default 0; -- presupuesto de costo

-- ---------- C.10c · Número de la orden configurable + costo de material inicial ----------
create table if not exists public.cabinet_shop_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  prefix text not null default 'CAB' check (length(trim(prefix)) between 1 and 12),
  next_number int not null default 1 check (next_number >= 1),
  updated_at timestamptz not null default now()
);
alter table public.cabinet_shop_settings enable row level security;
drop policy if exists cabinet_shop_settings_read on public.cabinet_shop_settings;
create policy cabinet_shop_settings_read on public.cabinet_shop_settings for select using (public.construction_member(company_id));
drop policy if exists cabinet_shop_settings_write on public.cabinet_shop_settings;
create policy cabinet_shop_settings_write on public.cabinet_shop_settings for all using (public.sales_can(company_id)) with check (public.sales_can(company_id));

alter table public.cabinet_orders add column if not exists code text;
alter table public.cabinet_orders add column if not exists initial_expense_id uuid references public.expenses(id) on delete set null;
update public.cabinet_orders set code = 'CAB-' || lpad(number::text, 4, '0') where code is null;

create or replace function public.cabinet_orders_before() returns trigger
language plpgsql set search_path = '' as $$
declare
  ord constant text[] := array['measure', 'design', 'cutting', 'assembly', 'finish', 'ready', 'handoff', 'done'];
  st record;
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('cabinet_orders:' || new.company_id::text));
    select prefix, next_number into st from public.cabinet_shop_settings where company_id = new.company_id;
    select greatest(coalesce(max(o.number), 0) + 1, coalesce(st.next_number, 1)) into new.number from public.cabinet_orders o where o.company_id = new.company_id;
    new.code := coalesce(nullif(trim(st.prefix), ''), 'CAB') || '-' || lpad(new.number::text, 4, '0');
    insert into public.cabinet_shop_settings (company_id, next_number) values (new.company_id, new.number + 1)
      on conflict (company_id) do update set next_number = greatest(public.cabinet_shop_settings.next_number, new.number + 1), updated_at = now();
    if new.station <> 'measure' then
      new.station_log := jsonb_build_array(jsonb_build_object('s', new.station, 'at', now(), 'by', coalesce(new.created_by_name, '')));
    end if;
  else
    new.company_id := old.company_id; new.number := old.number; new.code := old.code;
  end if;
  if array_position(ord, new.station) >= 3 and new.design_status <> 'approved'
     and (tg_op = 'INSERT' or array_position(ord, old.station) < 3 or old.design_status = 'approved') then
    raise exception 'design_not_approved' using errcode = 'P0001';
  end if;
  if new.station = 'done' and new.done_on is null then new.done_on := current_date; end if;
  if new.station <> 'done' then new.done_on := null; end if;
  new.updated_at := now();
  return new;
end $$;

drop function if exists public.cabinet_shop_board(uuid);
create or replace function public.cabinet_shop_board(p_company uuid)
returns table (id uuid, number int, code text, title text, customer_name text, address text, po_number text, fulfillment text, station text,
               rush boolean, promised_date date, design_status text, specs jsonb, station_log jsonb, done_on date, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, o.number, o.code, o.title, c.display_name, o.address, o.po_number, o.fulfillment, o.station,
         o.rush, o.promised_date, o.design_status, o.specs, o.station_log, o.done_on, o.updated_at
  from public.cabinet_orders o left join public.customers c on c.id = o.customer_id
  where o.company_id = p_company and public.construction_member(p_company)
    and (o.station <> 'done' or o.done_on >= current_date - 30)
  order by o.rush desc, o.promised_date nulls last, o.number;
$$;
grant execute on function public.cabinet_shop_board(uuid) to authenticated;

-- Costo de material inicial ya escrito → su gasto en Gastos de la compañía
do $$
declare r record; eid uuid;
begin
  for r in select * from public.cabinet_orders where est_cost > 0 and initial_expense_id is null loop
    insert into public.expenses (company_id, expense_date, category, vendor, amount, cost_type, payment_mode, notes, cabinet_order_id, customer_id, reference, created_by_name)
    values (r.company_id, current_date, 'Materials & Supplies', 'Material inicial', r.est_cost, 'material', null, 'Costo de material inicial de la orden', r.id, r.customer_id, r.code, r.created_by_name)
    returning id into eid;
    update public.cabinet_orders set initial_expense_id = eid where id = r.id;
  end loop;
end $$;

-- ---------- C.10f · Fecha de inicio de la orden (inicio → entrega, para medir si va a tiempo) ----------
alter table public.cabinet_orders add column if not exists start_date date;
update public.cabinet_orders set start_date = created_at::date where start_date is null;
alter table public.cabinet_orders alter column start_date set default current_date;
-- ---------- C.10g · Tipos de trabajo propios de construcción (sin Service Call / Tune-Up de HVAC) ----------
create or replace function public.construction_job_types_seed(p_company uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare es boolean; ind text;
begin
  select industry into ind from companies where id = p_company;
  if coalesce(ind, '') !~* '(construct|remodel|paint|cabinet|roof|floor|contractor|handyman)' then return; end if;
  select coalesce(pr.language, '') ilike 'es%' into es
    from company_members m join profiles pr on pr.id = m.user_id
    where m.company_id = p_company and m.role = 'owner' order by m.created_at limit 1;
  es := coalesce(es, false);
  -- Los de HVAC se apagan (no se borran: puede haber trabajos que los usan)
  update job_types set is_active = false
   where company_id = p_company and name in ('Service Call', 'Repair', 'Installation', 'Maintenance', 'HVAC Tune-Up', 'Estimate');
  insert into job_types (company_id, name, color, default_duration_min, form_kind, position)
  select p_company, x.name, x.color, x.dur, 'work', x.pos
  from (values
    (case when es then 'Medición' else 'Measurement' end, '#64748b', 60, 10),
    (case when es then 'Trabajo en la obra' else 'Site work' end, '#0f766e', 480, 11),
    (case when es then 'Instalación' else 'Install' end, '#7c3aed', 480, 12),
    (case when es then 'Entrega' else 'Delivery' end, '#2563eb', 120, 13),
    (case when es then 'Inspección' else 'Inspection' end, '#f59e0b', 60, 14),
    (case when es then 'Garantía / reparación' else 'Warranty / repair' end, '#e11d48', 120, 15),
    (case when es then 'Visita para cotizar' else 'Estimate visit' end, '#94a3b8', 60, 16)
  ) as x(name, color, dur, pos)
  where not exists (select 1 from job_types t where t.company_id = p_company and lower(t.name) = lower(x.name));
end $$;

create or replace function public.job_ensure_setup(p_company uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare ind text;
begin
  insert into job_settings (company_id) values (p_company) on conflict (company_id) do nothing;
  select industry into ind from companies where id = p_company;
  if not exists (select 1 from job_types where company_id = p_company) then
    if coalesce(ind, '') ~* '(construct|remodel|paint|cabinet|roof|floor|contractor|handyman)' then
      perform public.construction_job_types_seed(p_company);
    else
      insert into job_types (company_id, name, color, default_duration_min, form_kind, position) values
        (p_company, 'Service Call',  '#2563eb', 60,  'work',    0),
        (p_company, 'Repair',        '#e11d48', 120, 'work',    1),
        (p_company, 'Installation',  '#7c3aed', 480, 'work',    2),
        (p_company, 'Maintenance',   '#0f766e', 90,  'work',    3),
        (p_company, 'HVAC Tune-Up',  '#f59e0b', 90,  'tune_up', 4),
        (p_company, 'Estimate',      '#64748b', 60,  'work',    5);
    end if;
  end if;
  if not exists (select 1 from job_tags where company_id = p_company) then
    insert into job_tags (company_id, name, color) values
      (p_company, 'VIP', '#7c3aed'), (p_company, 'Warranty', '#0f766e'), (p_company, 'Urgent', '#e11d48'),
      (p_company, 'Builder', '#2563eb'), (p_company, 'Callback', '#f59e0b');
  end if;
end $$;

-- Empresas de construcción que ya existen
do $$ declare c record; begin
  for c in select id from companies where coalesce(industry, '') ~* '(construct|remodel|paint|cabinet|roof|floor|contractor|handyman)' loop
    perform public.construction_job_types_seed(c.id);
  end loop;
end $$;

-- ---------- C.10h · Material de la orden: "material inicial" (ya va dentro del costo inicial) o "gasto nuevo" (va a Gastos) ----------
alter table public.cabinet_order_materials add column if not exists kind text not null default 'new' check (kind in ('initial', 'new'));
alter table public.cabinet_order_materials add column if not exists expense_id uuid references public.expenses(id) on delete set null;
alter table public.cabinet_order_materials add column if not exists vendor text;
do $$
declare m record; o record; eid uuid;
begin
  for m in select * from public.cabinet_order_materials where item_id is null and expense_id is null and kind = 'new' and qty * unit_cost > 0 loop
    select * into o from public.cabinet_orders where id = m.order_id;
    insert into public.expenses (company_id, expense_date, category, vendor, amount, cost_type, notes, cabinet_order_id, customer_id, reference, created_by_name)
    values (m.company_id, current_date, 'Materials & Supplies', coalesce(m.vendor, m.name), round(m.qty * m.unit_cost, 2), 'material', m.name, m.order_id, o.customer_id, o.code, o.created_by_name)
    returning id into eid;
    update public.cabinet_order_materials set expense_id = eid where id = m.id;
  end loop;
end $$;
