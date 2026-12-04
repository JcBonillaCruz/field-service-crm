-- =====================================================================
-- Paso 7.5 · Checklists del trabajo (módulo Limpieza)
--  1. Revisión al llegar: "Todo bien" o "Encontré algo" (cuarto + nota + fotos). Protege a la empresa.
--  2. Checklist por cuarto: ya existe (job_checklist guarda quién y a qué hora); la pantalla lo agrupa por cuarto.
--  3. Revisión final de la encargada (o la oficina) antes de que el cliente revise.
--  4. Firma del cliente (opcional).
-- Para terminar un trabajo de limpieza se pide la revisión al llegar y la revisión final.
-- Idempotente: se puede correr varias veces.
-- =====================================================================

create or replace function public.company_is_cleaning(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select industry ~* '(clean|limpi|janitor|maid)' from companies where id = p_company), false);
$$;

create table if not exists public.job_clean_reviews (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  arrival_status text check (arrival_status in ('ok', 'issues')),
  arrival_at timestamptz, arrival_by uuid, arrival_by_name text, arrival_visit uuid,
  final_at timestamptz, final_by uuid, final_by_name text, final_note text, final_visit uuid,
  sign_name text, sign_path text, sign_at timestamptz, sign_by_name text,
  updated_at timestamptz not null default now()
);

create table if not exists public.job_arrival_issues (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  visit_id uuid,
  area text not null default '',
  note text not null default '',
  photos text[] not null default '{}',
  created_by uuid, created_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists job_arrival_issues_job on public.job_arrival_issues(job_id, created_at);

alter table public.job_clean_reviews enable row level security;
alter table public.job_arrival_issues enable row level security;
drop policy if exists jcr_select on public.job_clean_reviews;
create policy jcr_select on public.job_clean_reviews for select using (public.job_can_view(job_id));
drop policy if exists jai_select on public.job_arrival_issues;
create policy jai_select on public.job_arrival_issues for select using (public.job_can_view(job_id));
-- Escribir solo por las funciones de abajo (security definer)

-- ¿Puede marcar la revisión final? Encargada de la cuadrilla, líder de la visita o dueño/manager/oficina.
-- Sin cuadrilla: cualquier colaborador asignado a la visita.
create or replace function public.clean_can_final(p_job uuid, p_visit uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from jobs j where j.id = p_job and public.job_can_manage(j.company_id))
      or (p_visit is not null and public.crew_can_mark(p_visit))
      or (p_visit is not null and exists (select 1 from job_visits v where v.id = p_visit and v.job_id = p_job and v.crew_id is null
                                          and exists (select 1 from job_visit_techs t where t.visit_id = v.id and t.user_id = auth.uid())));
$$;

create or replace function public.clean_review_get(p_job uuid, p_visit uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare j jobs; r job_clean_reviews; v_missing int;
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_view(p_job) then raise exception 'NO_ACCESS'; end if;
  if not public.company_is_cleaning(j.company_id) then return jsonb_build_object('enabled', false); end if;
  select * into r from job_clean_reviews where job_id = p_job;
  select count(*) into v_missing from job_checklist where job_id = p_job and is_required and not done;
  return jsonb_build_object(
    'enabled', true,
    'locked', public.job_tech_locked(p_job) or j.status = 'cancelled',
    'can_manage', public.job_can_manage(j.company_id),
    'can_final', public.clean_can_final(p_job, p_visit),
    'me', auth.uid(),
    'missing', v_missing,
    'review', case when r.job_id is null then null else to_jsonb(r) end,
    'issues', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from job_arrival_issues i where i.job_id = p_job), '[]'::jsonb)
  );
end $$;

create or replace function public.clean_guard(p_job uuid)
returns jobs language plpgsql stable security definer set search_path = public as $$
declare j jobs;
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_view(p_job) then raise exception 'NO_ACCESS'; end if;
  if j.status = 'cancelled' then raise exception 'JOB_CANCELLED' using hint = 'This job was cancelled.'; end if;
  if public.job_tech_locked(p_job) then raise exception 'JOB_CLOSED' using hint = 'This job is finished and can''t be changed.'; end if;
  return j;
end $$;

-- 1 · Revisión al llegar: 'ok' / 'issues' / null (deshacer)
create or replace function public.clean_arrival_set(p_job uuid, p_visit uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare j jobs;
begin
  j := public.clean_guard(p_job);
  if p_status is not null and p_status not in ('ok', 'issues') then raise exception 'BAD_STEP'; end if;
  if p_status = 'ok' and exists (select 1 from job_arrival_issues where job_id = p_job) then p_status := 'issues'; end if;
  insert into job_clean_reviews (job_id, company_id) values (p_job, j.company_id) on conflict (job_id) do nothing;
  update job_clean_reviews set arrival_status = p_status,
    arrival_at = case when p_status is null then null else now() end,
    arrival_by = case when p_status is null then null else auth.uid() end,
    arrival_by_name = case when p_status is null then null else public.job_actor_name() end,
    arrival_visit = case when p_status is null then null else p_visit end, updated_at = now()
  where job_id = p_job;
  if p_status is not null then
    perform public.job_log(p_job, p_visit, 'arrival_check',
      case when p_status = 'ok' then 'Arrival check: all good' else 'Arrival check: issues reported' end, null, null, null);
  end if;
end $$;

-- Algo dañado o fuera de lugar (nuevo o editar)
create or replace function public.clean_issue_save(p_job uuid, p_visit uuid, p_id uuid, p_area text, p_note text, p_photos text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare j jobs; v_id uuid := p_id; i job_arrival_issues;
begin
  j := public.clean_guard(p_job);
  if coalesce(btrim(p_note), '') = '' and coalesce(array_length(p_photos, 1), 0) = 0 then
    raise exception 'NOTE_REQUIRED' using hint = 'Add a note or a photo.';
  end if;
  if exists (select 1 from unnest(coalesce(p_photos, '{}')) x where x not like j.company_id::text || '/' || p_job::text || '/%') then
    raise exception 'NO_ACCESS';
  end if;
  if v_id is null then
    insert into job_arrival_issues (company_id, job_id, visit_id, area, note, photos, created_by, created_by_name)
    values (j.company_id, p_job, p_visit, coalesce(btrim(p_area), ''), coalesce(btrim(p_note), ''), coalesce(p_photos, '{}'), auth.uid(), public.job_actor_name())
    returning id into v_id;
    perform public.job_log(p_job, p_visit, 'arrival_issue', 'Arrival issue reported',
      nullif(concat_ws(' · ', nullif(btrim(p_area), ''), nullif(btrim(p_note), '')), ''), null, null);
  else
    select * into i from job_arrival_issues where id = v_id and job_id = p_job;
    if i.id is null then raise exception 'NOT_FOUND'; end if;
    if i.created_by is distinct from auth.uid() and not public.job_can_manage(j.company_id) then raise exception 'NO_ACCESS'; end if;
    update job_arrival_issues set area = coalesce(btrim(p_area), ''), note = coalesce(btrim(p_note), ''), photos = coalesce(p_photos, '{}') where id = v_id;
  end if;
  insert into job_clean_reviews (job_id, company_id, arrival_status, arrival_at, arrival_by, arrival_by_name, arrival_visit)
  values (p_job, j.company_id, 'issues', now(), auth.uid(), public.job_actor_name(), p_visit)
  on conflict (job_id) do update set arrival_status = 'issues',
    arrival_at = coalesce(job_clean_reviews.arrival_at, now()), arrival_by = coalesce(job_clean_reviews.arrival_by, auth.uid()),
    arrival_by_name = coalesce(job_clean_reviews.arrival_by_name, public.job_actor_name()),
    arrival_visit = coalesce(job_clean_reviews.arrival_visit, p_visit), updated_at = now();
  return v_id;
end $$;

-- Quitar un reporte (quien lo hizo o dueño/manager/oficina). Devuelve las fotos para borrarlas del almacenamiento.
create or replace function public.clean_issue_remove(p_id uuid)
returns text[] language plpgsql security definer set search_path = public as $$
declare i job_arrival_issues; j jobs;
begin
  select * into i from job_arrival_issues where id = p_id;
  if i.id is null then raise exception 'NOT_FOUND'; end if;
  j := public.clean_guard(i.job_id);
  if i.created_by is distinct from auth.uid() and not public.job_can_manage(j.company_id) then raise exception 'NO_ACCESS'; end if;
  delete from job_arrival_issues where id = p_id;
  perform public.job_log(i.job_id, i.visit_id, 'arrival_issue', 'Arrival issue removed',
    nullif(concat_ws(' · ', nullif(i.area, ''), nullif(i.note, '')), ''), null, null);
  return i.photos;
end $$;

-- 3 · Revisión final de la encargada (p_done=false la quita)
create or replace function public.clean_final_set(p_job uuid, p_visit uuid, p_done boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare j jobs; v_missing text;
begin
  j := public.clean_guard(p_job);
  if not public.clean_can_final(p_job, p_visit) then
    raise exception 'NO_ACCESS' using hint = 'Only the crew lead or the office can do the final check.';
  end if;
  if p_done then
    if not exists (select 1 from job_clean_reviews where job_id = p_job and arrival_status is not null) then
      raise exception 'ARRIVAL_REQUIRED' using hint = 'Do the arrival check first.';
    end if;
    select string_agg(label, ', ' order by position) into v_missing from job_checklist where job_id = p_job and is_required and not done;
    if v_missing is not null then raise exception 'CHECKLIST_REQUIRED' using hint = 'Complete the required checklist items: ' || v_missing; end if;
  end if;
  insert into job_clean_reviews (job_id, company_id) values (p_job, j.company_id) on conflict (job_id) do nothing;
  update job_clean_reviews set
    final_at = case when p_done then now() end, final_by = case when p_done then auth.uid() end,
    final_by_name = case when p_done then public.job_actor_name() end,
    final_note = case when p_done then nullif(btrim(p_note), '') end, final_visit = case when p_done then p_visit end,
    updated_at = now()
  where job_id = p_job;
  perform public.job_log(p_job, p_visit, 'final_check', case when p_done then 'Final check approved' else 'Final check undone' end,
    case when p_done then nullif(btrim(p_note), '') end, null, null);
end $$;

-- 4 · Firma del cliente (opcional). p_path null = quitar la firma.
create or replace function public.clean_sign_set(p_job uuid, p_visit uuid, p_name text, p_path text)
returns text language plpgsql security definer set search_path = public as $$
declare j jobs; v_old text;
begin
  j := public.clean_guard(p_job);
  if p_path is not null then
    if coalesce(btrim(p_name), '') = '' then raise exception 'NAME_REQUIRED' using hint = 'Write the customer''s name.'; end if;
    if p_path not like j.company_id::text || '/' || p_job::text || '/%' then raise exception 'NO_ACCESS'; end if;
  end if;
  insert into job_clean_reviews (job_id, company_id) values (p_job, j.company_id) on conflict (job_id) do nothing;
  select sign_path into v_old from job_clean_reviews where job_id = p_job;
  update job_clean_reviews set sign_path = p_path,
    sign_name = case when p_path is null then null else btrim(p_name) end,
    sign_at = case when p_path is null then null else now() end,
    sign_by_name = case when p_path is null then null else public.job_actor_name() end, updated_at = now()
  where job_id = p_job;
  perform public.job_log(p_job, p_visit, 'customer_signed',
    case when p_path is null then 'Customer signature removed' else 'Customer signed' end,
    case when p_path is null then null else btrim(p_name) end, null, null);
  return case when v_old is distinct from p_path then v_old end;
end $$;

grant execute on function public.company_is_cleaning(uuid), public.clean_can_final(uuid, uuid), public.clean_review_get(uuid, uuid),
  public.clean_arrival_set(uuid, uuid, text), public.clean_issue_save(uuid, uuid, uuid, text, text, text[]),
  public.clean_issue_remove(uuid), public.clean_final_set(uuid, uuid, boolean, text), public.clean_sign_set(uuid, uuid, text, text) to authenticated;
revoke execute on function public.clean_guard(uuid) from public, anon;

-- Terminar un trabajo de limpieza pide la revisión al llegar y la revisión final
do $$
declare def text; anchor text := 'if v_missing is not null then raise exception ''CHECKLIST_REQUIRED'' using hint = ''Complete the required checklist items: '' || v_missing; end if;';
begin
  def := pg_get_functiondef('public.tech_action(uuid,text,double precision,double precision,real,text,text)'::regprocedure);
  if position('ARRIVAL_REQUIRED' in def) = 0 then
    if position(anchor in def) = 0 then raise exception 'tech_action: anchor not found'; end if;
    def := replace(def, anchor, anchor || E'\n    if public.company_is_cleaning(j.company_id) then\n'
      || E'      if not exists (select 1 from job_clean_reviews where job_id = j.id and arrival_status is not null) then\n'
      || E'        raise exception ''ARRIVAL_REQUIRED'' using hint = ''Do the arrival check before finishing.''; end if;\n'
      || E'      if not exists (select 1 from job_clean_reviews where job_id = j.id and final_at is not null) then\n'
      || E'        raise exception ''FINAL_REQUIRED'' using hint = ''The crew lead must approve the final check before finishing.''; end if;\n'
      || E'    end if;');
    execute def;
  end if;
end $$;

-- Las revisiones al llegar y final ahora son tarjetas propias: se quitan de los checklists de fábrica de limpieza
do $$
declare def text;
  labels text[] := array['Arrival check: photos of anything damaged or out of place', 'Tell the office if something looks wrong before starting',
    'Lead final check: whole checklist done', 'Revisión al llegar: fotos de algo dañado o fuera de lugar',
    'Avisar a la oficina si hay algo raro antes de empezar', 'Revisión final de la encargada: todo el checklist completo'];
begin
  update job_checklist_templates t set items = coalesce((select jsonb_agg(e order by o) from jsonb_array_elements(t.items) with ordinality x(e, o)
      where not (e->>'label' = any(labels))), '[]'::jsonb)
  where exists (select 1 from jsonb_array_elements(t.items) e where e->>'label' = any(labels));
  delete from job_checklist c where c.label = any(labels) and not c.done
    and exists (select 1 from jobs j where j.id = c.job_id and j.status not in ('completed', 'cancelled'));

  def := pg_get_functiondef('public.cleaning_setup(uuid)'::regprocedure);
  if position('Lead final check' in def) > 0 then
    def := replace(def, '[{"label":"Revisión al llegar: fotos de algo dañado o fuera de lugar","required":true},{"label":"Avisar a la oficina si hay algo raro antes de empezar","required":false}]', '[]');
    def := replace(def, '[{"label":"Arrival check: photos of anything damaged or out of place","required":true},{"label":"Tell the office if something looks wrong before starting","required":false}]', '[]');
    def := replace(def, '{"label":"Revisión final de la encargada: todo el checklist completo","required":true},', '');
    def := replace(def, '{"label":"Lead final check: whole checklist done","required":true},', '');
    execute def;
  end if;
end $$;
