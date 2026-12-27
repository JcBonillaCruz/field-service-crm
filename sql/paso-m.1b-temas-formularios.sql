-- =====================================================================
-- Paso M.1b · Temas de la pantalla + formularios de trabajo que cada compañía personaliza
--  1. profiles.theme: el tema que escoge cada persona (claro, menú marino, marino, noche).
--  2. job_form_defs: formularios de la compañía. base = formulario de BrightPro que se cambió
--     (plumbing, tune_up…); sin base = formulario propio.
--  3. job_types.form_def_id y jobs.form_kind / form_def_id: qué formulario abre cada tipo, y el
--     que se escogió para UN trabajo ("Cambiar").
--  4. job_forms.def: copia del formulario al empezar a llenarlo. Si después se edita el formulario,
--     los trabajos ya hechos se quedan como estaban.
-- Se corre en la base BETA. En producción se corre después de paso-m.0 y ANTES de subir el código.
-- =====================================================================
alter table public.profiles add column if not exists theme text;
alter table public.profiles drop constraint if exists profiles_theme_check;
alter table public.profiles add constraint profiles_theme_check check (theme is null or theme in ('claro', 'menu', 'marino', 'noche'));

create table if not exists public.job_form_defs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  base text check (base is null or base in ('work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater')),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  icon text not null default 'work',
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array' and pg_column_size(steps) < 200000),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists job_form_defs_base_uniq on public.job_form_defs (company_id, base) where base is not null;
create index if not exists job_form_defs_company_idx on public.job_form_defs (company_id);
alter table public.job_form_defs enable row level security;
drop policy if exists job_form_defs_select on public.job_form_defs;
create policy job_form_defs_select on public.job_form_defs for select to authenticated using (public.inv_role(company_id) is not null);
drop policy if exists job_form_defs_write on public.job_form_defs;
create policy job_form_defs_write on public.job_form_defs for all to authenticated
  using (public.job_can_manage(company_id)) with check (public.job_can_manage(company_id));
revoke all on public.job_form_defs from anon;
grant select, insert, update, delete on public.job_form_defs to authenticated;

alter table public.job_types add column if not exists form_def_id uuid references public.job_form_defs(id) on delete set null;
alter table public.jobs add column if not exists form_kind text;
alter table public.jobs add column if not exists form_def_id uuid references public.job_form_defs(id) on delete set null;
alter table public.job_forms add column if not exists form_def_id uuid references public.job_form_defs(id) on delete set null;
alter table public.job_forms add column if not exists def jsonb;
create index if not exists job_types_form_def_idx on public.job_types (form_def_id) where form_def_id is not null;
create index if not exists jobs_form_def_idx on public.jobs (form_def_id) where form_def_id is not null;
create index if not exists job_forms_form_def_idx on public.job_forms (form_def_id) where form_def_id is not null;

alter table public.job_types drop constraint if exists job_types_form_kind_check;
alter table public.job_types add constraint job_types_form_kind_check
  check (form_kind = any (array['work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater', 'custom']));
alter table public.job_forms drop constraint if exists job_forms_kind_check;
alter table public.job_forms add constraint job_forms_kind_check
  check (kind = any (array['work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater', 'custom']));
alter table public.jobs drop constraint if exists jobs_form_kind_check;
alter table public.jobs add constraint jobs_form_kind_check
  check (form_kind is null or form_kind = any (array['work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater', 'custom']));

-- Un formulario solo se puede ligar a tipos y trabajos de SU compañía
create or replace function public.trg_form_def_company()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.form_def_id is not null and not exists (select 1 from job_form_defs d where d.id = new.form_def_id and d.company_id = new.company_id) then
    raise exception 'BAD_FORM';
  end if;
  return new;
end $$;
revoke all on function public.trg_form_def_company() from public, anon, authenticated;
drop trigger if exists job_types_form_def_company on public.job_types;
create trigger job_types_form_def_company before insert or update of form_def_id on public.job_types for each row execute function public.trg_form_def_company();
drop trigger if exists jobs_form_def_company on public.jobs;
create trigger jobs_form_def_company before insert or update of form_def_id on public.jobs for each row execute function public.trg_form_def_company();

-- Qué formulario le toca a un trabajo: el escogido en el trabajo; si no, el de su tipo.
-- Si es uno de BrightPro que la compañía cambió, trae su versión.
create or replace function public.job_form_for(p_job uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare j jobs; t job_types; v_kind text; v_def uuid; d job_form_defs;
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_view(p_job) then raise exception 'NO_ACCESS'; end if;
  if j.form_kind is not null and not (j.form_kind = 'custom' and j.form_def_id is null) then
    v_kind := j.form_kind; v_def := j.form_def_id;
  else
    select * into t from job_types where id = j.job_type_id;
    v_kind := t.form_kind; v_def := t.form_def_id;
  end if;
  if v_kind = 'custom' then
    select * into d from job_form_defs where id = v_def and company_id = j.company_id;
    if d.id is null then v_kind := 'work'; end if;
  end if;
  if d.id is null and v_kind is not null then
    select * into d from job_form_defs where company_id = j.company_id and base = v_kind;
  end if;
  return jsonb_build_object('kind', v_kind, 'def', case when d.id is null then null
    else jsonb_build_object('id', d.id, 'base', d.base, 'name', d.name, 'icon', d.icon, 'steps', d.steps) end);
end $$;
revoke all on function public.job_form_for(uuid) from public, anon;
grant execute on function public.job_form_for(uuid) to authenticated;

-- Guardar formularios: ahora también los de la compañía (p_def). La copia del formulario se guarda al empezarlo.
drop function if exists public.tech_save_form(uuid, text, jsonb, text[], uuid, uuid, uuid, boolean);
create or replace function public.tech_save_form(p_job uuid, p_kind text, p_data jsonb, p_alerts text[] default '{}'::text[], p_visit uuid default null::uuid,
  p_equipment uuid default null::uuid, p_form uuid default null::uuid, p_submit boolean default false, p_def uuid default null::uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare j jobs; d job_form_defs; v_id uuid := p_form; v_was_submitted boolean; v_title text;
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_view(p_job) then raise exception 'NO_ACCESS'; end if;
  if p_kind not in ('work', 'tune_up', 'plumbing', 'drain_camera', 'water_heater', 'custom') then raise exception 'BAD_KIND'; end if;
  if p_def is not null then
    select * into d from job_form_defs where id = p_def and company_id = j.company_id;
  end if;
  if v_id is null then
    if p_kind = 'custom' and d.id is null then raise exception 'BAD_KIND'; end if;
    insert into job_forms (company_id, job_id, visit_id, equipment_id, kind, data, alerts, submitted_by, submitted_by_name, submitted_at, form_def_id, def)
    values (j.company_id, p_job, p_visit, p_equipment, p_kind, coalesce(p_data, '{}'::jsonb), coalesce(p_alerts, '{}'),
            auth.uid(), public.job_actor_name(), case when p_submit then now() end, d.id,
            case when d.id is null then null else jsonb_build_object('id', d.id, 'base', d.base, 'name', d.name, 'icon', d.icon, 'steps', d.steps) end)
    returning id into v_id;
    v_was_submitted := false;
  else
    select submitted_at is not null into v_was_submitted from job_forms where id = v_id and job_id = p_job;
    if v_was_submitted is null then raise exception 'NOT_FOUND'; end if;
    update job_forms set data = coalesce(p_data, data), alerts = coalesce(p_alerts, alerts), equipment_id = coalesce(p_equipment, equipment_id),
      visit_id = coalesce(p_visit, visit_id), submitted_by = auth.uid(), submitted_by_name = public.job_actor_name(),
      submitted_at = case when p_submit then coalesce(submitted_at, now()) else submitted_at end, updated_at = now()
    where id = v_id;
  end if;
  select coalesce(f.def ->> 'name', case p_kind when 'tune_up' then 'Tune-Up form' when 'plumbing' then 'Plumbing form' when 'drain_camera' then 'Drain camera inspection'
    when 'water_heater' then 'Water heater form' else 'Work form' end) into v_title from job_forms f where f.id = v_id;
  if p_submit and not v_was_submitted then
    perform public.job_log(p_job, p_visit, 'form_saved', v_title || ' submitted',
      case when cardinality(coalesce(p_alerts, '{}')) > 0 then cardinality(p_alerts) || ' alert(s)' end);
    if cardinality(coalesce(p_alerts, '{}')) > 0 then
      insert into job_alerts (company_id, job_id, kind, title, body)
      values (j.company_id, p_job, 'tune_up_alerts', 'Repairs recommended: ' || j.number || ' · ' || j.customer_name,
              array_to_string(p_alerts, ', '));
    end if;
  end if;
  return v_id;
end $$;
revoke all on function public.tech_save_form(uuid, text, jsonb, text[], uuid, uuid, uuid, boolean, uuid) from public, anon;
grant execute on function public.tech_save_form(uuid, text, jsonb, text[], uuid, uuid, uuid, boolean, uuid) to authenticated;
notify pgrst, 'reload schema';
