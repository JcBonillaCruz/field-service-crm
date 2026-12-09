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
