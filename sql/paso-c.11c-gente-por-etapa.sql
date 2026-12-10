-- =====================================================================
-- Paso C.11c · Construcción — Gente por etapa y costo de mano de obra
--   construction_stage_crew = quién trabaja en cada etapa del proyecto:
--     · con app  (user_id)        → sus horas salen solas del reloj (tiempo "en sitio" de los trabajos ligados a esa etapa)
--     · sin app  (crew_member_id o solo nombre) → las horas se escriben a mano (manual_hours)
--     · pay_type 'hourly'  = (horas del reloj + horas a mano) × tarifa
--       pay_type 'per_job' = monto fijo por la etapa (rate)
--   construction_stage_hours(p_project) = minutos del reloj por etapa y persona.
--   Solo dueño y manager (igual que Costo vs. presupuesto).
-- Correr DESPUÉS de paso-c.11b.
-- =====================================================================

create table if not exists public.construction_stage_crew (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.construction_projects(id) on delete cascade,
  stage_id text not null,
  user_id uuid references auth.users(id) on delete set null,
  crew_member_id uuid references public.crew_members(id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  pay_type text not null default 'hourly' check (pay_type in ('hourly', 'per_job')),
  rate numeric(12,2) not null default 0 check (rate >= 0),
  manual_hours numeric(10,2) not null default 0 check (manual_hours >= 0),
  note text,
  position int not null default 0,
  created_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists construction_stage_crew_project_idx on public.construction_stage_crew(project_id, stage_id, position);
create unique index if not exists construction_stage_crew_user_uq on public.construction_stage_crew(project_id, stage_id, user_id) where user_id is not null;

alter table public.construction_stage_crew enable row level security;
drop policy if exists construction_stage_crew_all on public.construction_stage_crew;
create policy construction_stage_crew_all on public.construction_stage_crew for all
  using (exists (select 1 from public.company_members m where m.company_id = construction_stage_crew.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager')))
  with check (exists (select 1 from public.company_members m where m.company_id = construction_stage_crew.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager'))
    and exists (select 1 from public.construction_projects p where p.id = project_id and p.company_id = construction_stage_crew.company_id));
grant select, insert, update, delete on public.construction_stage_crew to authenticated;

-- Minutos del reloj por etapa y persona: tiempo "en sitio" de los trabajos ligados a cada etapa del proyecto.
-- Un registro abierto cuenta hasta ahora; si lleva más de 14 h abierto es un olvido y no suma (igual que Timesheets).
create or replace function public.construction_stage_hours(p_project uuid)
returns table (stage_id text, user_id uuid, minutes numeric, open_now boolean, first_day date, last_day date)
language plpgsql stable security definer set search_path = public as $$
declare v_company uuid;
begin
  select company_id into v_company from public.construction_projects where id = p_project;
  if v_company is null then return; end if;
  if not exists (select 1 from public.company_members m where m.company_id = v_company and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager')) then
    raise exception 'NO_ACCESS';
  end if;
  return query
    select j.construction_stage_id, e.user_id,
      round(sum(case
        when e.ended_at is not null then extract(epoch from (e.ended_at - e.started_at)) / 60
        when now() - e.started_at <= interval '14 hours' then extract(epoch from (now() - e.started_at)) / 60
        else 0 end)::numeric, 1),
      bool_or(e.ended_at is null and now() - e.started_at <= interval '14 hours'),
      min(e.started_at)::date, max(e.started_at)::date
    from public.tech_time_entries e
    join public.jobs j on j.id = e.job_id
    where j.construction_project_id = p_project and j.construction_stage_id is not null
      and e.company_id = v_company and e.kind = 'on_site'
    group by j.construction_stage_id, e.user_id;
end $$;
grant execute on function public.construction_stage_hours(uuid) to authenticated;
