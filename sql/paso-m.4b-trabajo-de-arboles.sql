-- =====================================================================
-- Paso M.4b · El trabajo de árboles: cables de luz, seguridad y cierre.
--  1. tree_jobs: un renglón por trabajo. Sus árboles se copian solos de la visita con la que se cotizó (sin precios: esto lo ve la cuadrilla).
--  2. tree_job_page: todo lo del trabajo en una llamada.  3. tree_job_save: cables, seguridad y cierre.
--  4. Candados en la base (no solo en la pantalla): no se empieza sin los 5 puntos de seguridad, un árbol con cables no se marca hecho
--     sin confirmar la línea, y no se termina sin el cierre.
--  5. Al terminar, los árboles que no se hicieron pasan con su precio a un trabajo nuevo sin agendar: la factura sale solo con lo terminado.
-- Se corre ANTES de subir el código. Se puede correr dos veces.
-- =====================================================================
create table if not exists public.tree_jobs (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  tree_visit_id uuid references public.tree_visits(id) on delete set null,
  parent_job_id uuid references public.jobs(id) on delete set null, -- de qué trabajo vienen estos árboles
  trees jsonb not null default '[]'::jsonb check (jsonb_typeof(trees) = 'array'), -- [{id,name,n,work,height,dbh,stump,wires,risks,photo,lines[],line_at,line_by,done_at,done_by}]
  moved jsonb not null default '[]'::jsonb,                                       -- [{job_id,number,names[]}]
  days jsonb not null default '{}'::jsonb,                                        -- {visita:{gear[],safety[],safe_at,safe_by,loads,photos[],final[],closed_at,closed_by}}
  wood text not null default 'haul', loads smallint not null default 0, permit text not null default 'no',
  updated_at timestamptz not null default now()
);
create index if not exists tree_jobs_company_idx on public.tree_jobs (company_id);
create index if not exists tree_jobs_visit_idx on public.tree_jobs (tree_visit_id) where tree_visit_id is not null;
create index if not exists tree_jobs_parent_idx on public.tree_jobs (parent_job_id) where parent_job_id is not null;
alter table public.tree_jobs enable row level security;
drop policy if exists tree_jobs_read on public.tree_jobs;
create policy tree_jobs_read on public.tree_jobs for select to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager,office}'::text[]))::uuid[]) or public.job_is_assigned(job_id));
revoke all on public.tree_jobs from anon, authenticated;
grant select on public.tree_jobs to authenticated;
drop trigger if exists bp_live on public.tree_jobs;
create trigger bp_live after insert or update or delete on public.tree_jobs for each row execute function public.bp_live();

alter table public.job_alerts drop constraint if exists job_alerts_kind_check;
alter table public.job_alerts add constraint job_alerts_kind_check check (kind = any (array['needs_followup', 'tune_up_alerts', 'unscanned_parts', 'tree_hold', 'tree_loads']));

-- ---------- Copia los árboles la primera vez (interna) ----------
create or replace function public.tree_job_ensure(p_job uuid) returns public.tree_jobs
language plpgsql security definer set search_path = public, pg_temp as $$
declare r tree_jobs; j jobs; tv tree_visits; t jsonb; i int := 0; v_name text; v_used uuid[] := '{}'; v_ids uuid[]; v_out jsonb := '[]'::jsonb; v_text text;
begin
  select * into r from tree_jobs where job_id = p_job;
  if found then return r; end if;
  select * into j from jobs where id = p_job;
  if j.quote_id is null then return null; end if;
  select * into tv from tree_visits where quote_id = j.quote_id and company_id = j.company_id order by updated_at desc limit 1;
  if tv.id is null then return null; end if;
  select lower(string_agg(name || E'\n' || coalesce(description, ''), E'\n')) into v_text from job_lines where job_id = p_job;
  for t in select value from jsonb_array_elements(tv.trees) loop
    i := i + 1; v_name := nullif(btrim(t ->> 'name'), '');
    -- Sus renglones: "Quitar: Encino" y, si lleva, "Moler tocón: Encino" (en orden, por si dos árboles se llaman igual)
    select coalesce(array_agg(x.id), '{}') into v_ids from (select l.id from job_lines l
      where l.job_id = p_job and not (l.id = any (v_used)) and position(': ' in l.name) > 0 and lower(btrim(substr(l.name, position(': ' in l.name) + 2))) = any (case when v_name is null then array['árbol ' || i, 'tree ' || i] else array[lower(v_name)] end)
      order by l.position, l.created_at limit case when t ->> 'work' = 'remove' and coalesce((t ->> 'stump')::boolean, false) then 2 else 1 end) x;
    -- La oficina lo quitó de la cotización: no va en el trabajo
    if v_ids = '{}' and v_text is not null and position(lower(coalesce(v_name, 'árbol ' || i)) in v_text) = 0 and position(lower(coalesce(v_name, 'tree ' || i)) in v_text) = 0 then continue; end if;
    v_used := v_used || v_ids;
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', t ->> 'id', 'name', coalesce(v_name, ''), 'n', i, 'work', t ->> 'work', 'height', t -> 'height', 'dbh', t -> 'dbh', 'stump', coalesce((t ->> 'stump')::boolean, false),
      'wires', t ->> 'work' <> 'stump' and coalesce(t -> 'risks' ? 'wires', false), 'risks', coalesce(t -> 'risks', '[]'::jsonb), 'photo', t -> 'photo', 'lines', to_jsonb(v_ids)));
  end loop;
  if v_out = '[]'::jsonb then return null; end if;
  insert into tree_jobs (job_id, company_id, tree_visit_id, trees, wood, loads, permit) values (p_job, j.company_id, tv.id, v_out, tv.wood, case when tv.wood = 'haul' then tv.loads else 0 end, tv.permit)
    on conflict (job_id) do nothing;
  select * into r from tree_jobs where job_id = p_job;
  return r;
end $$;
revoke all on function public.tree_job_ensure(uuid) from public, anon, authenticated;

-- Quién puede llenar la visita: la oficina, el líder, o cualquiera de la visita si no hay líder (interna)
create or replace function public.tree_can_fill(p_visit uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from job_visits v where v.id = p_visit and public.job_can_manage(v.company_id))
    or exists (select 1 from job_visit_techs t join company_members m on m.company_id = t.company_id and m.user_id = t.user_id and m.is_active
      where t.visit_id = p_visit and t.user_id = auth.uid() and (t.is_lead or not exists (select 1 from job_visit_techs x where x.visit_id = p_visit and x.is_lead)));
$$;
revoke all on function public.tree_can_fill(uuid) from public, anon, authenticated;

-- ---------- Todo lo del trabajo en una llamada ----------
create or replace function public.tree_job_page(p_job uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r tree_jobs;
begin
  if not public.job_can_view(p_job) then raise exception 'NO_ACCESS'; end if;
  r := public.tree_job_ensure(p_job);
  if r.job_id is null then return null; end if;
  return jsonb_build_object('trees', (select jsonb_agg(t - 'lines' order by o) from jsonb_array_elements(r.trees) with ordinality x(t, o)), 'days', r.days, 'wood', r.wood, 'loads', r.loads, 'permit', r.permit, 'moved', r.moved,
    'parent', (select jsonb_build_object('id', id, 'number', number) from jobs where id = r.parent_job_id),
    'fill', coalesce((select jsonb_object_agg(id, public.tree_can_fill(id)) from job_visits where job_id = p_job), '{}'::jsonb));
end $$;
revoke all on function public.tree_job_page(uuid) from public, anon;
grant execute on function public.tree_job_page(uuid) to authenticated;

-- ---------- Guardar: 'line' (cables) · 'gear' (equipo) · 'safety' · 'close' ----------
create or replace function public.tree_job_save(p_job uuid, p_visit uuid, p_what text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare j jobs; r tree_jobs; v job_visits; d jsonb; who text := public.job_actor_name(); v_ids text[]; v_loads int; v_names text;
begin
  select * into j from jobs where id = p_job for update;
  if j.id is null or not public.job_can_view(p_job) then raise exception 'NO_ACCESS'; end if;
  if p_visit is null then
    if p_what <> 'line' or not public.job_can_manage(j.company_id) then raise exception 'NO_ACCESS'; end if;
  else
    select * into v from job_visits where id = p_visit and job_id = p_job;
    if v.id is null or not public.tree_can_fill(p_visit) then raise exception 'NO_ACCESS' using hint = 'Only the crew leader can fill this in.'; end if;
  end if;
  if j.cancelled_at is not null then raise exception 'JOB_CANCELLED' using hint = 'This job was cancelled.'; end if;
  if public.job_tech_locked(p_job) then raise exception 'JOB_CLOSED' using hint = 'This job is finished and can''t be changed.'; end if;
  perform public.tree_job_ensure(p_job);
  select * into r from tree_jobs where job_id = p_job for update;
  if r.job_id is null then raise exception 'NOT_FOUND'; end if;
  if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p) > 20000 then raise exception 'BAD_DATA'; end if;
  d := coalesce(r.days -> p_visit::text, '{}'::jsonb);

  if p_what = 'line' then
    if not exists (select 1 from jsonb_array_elements(r.trees) t where t ->> 'id' = p ->> 'tree' and (t ->> 'wires')::boolean) then raise exception 'NOT_FOUND'; end if;
    select t ->> 'name' into v_names from jsonb_array_elements(r.trees) t where t ->> 'id' = p ->> 'tree';
    r.trees := (select jsonb_agg(case when t ->> 'id' <> p ->> 'tree' then t when coalesce((p ->> 'ok')::boolean, false) then t || jsonb_build_object('line_at', now(), 'line_by', who) else (t - 'line_at' - 'line_by' - 'done_at' - 'done_by') end order by o)
      from jsonb_array_elements(r.trees) with ordinality x(t, o));
    if coalesce((p ->> 'ok')::boolean, false) then perform public.job_log(p_job, p_visit, 'updated', 'Power line cut or covered: ok to work', nullif(v_names, ''));
    else perform public.job_log(p_job, p_visit, 'updated', 'Tree on hold: the power line is still live', nullif(v_names, '')); end if;
    if exists (select 1 from jsonb_array_elements(r.trees) t where (t ->> 'wires')::boolean and t ->> 'line_at' is null) then
      if not coalesce((p ->> 'ok')::boolean, false) and not exists (select 1 from job_alerts where job_id = p_job and kind = 'tree_hold' and resolved_at is null) then
        insert into job_alerts (company_id, job_id, kind, title, body) values (j.company_id, p_job, 'tree_hold', 'Tree on hold (power line): ' || j.number || ' · ' || j.customer_name, nullif(v_names, ''));
      end if;
    else update job_alerts set resolved_at = now(), resolved_by_name = who where job_id = p_job and kind = 'tree_hold' and resolved_at is null; end if;

  elsif p_what = 'gear' then
    d := d || jsonb_build_object('gear', (select coalesce(jsonb_agg(distinct x), '[]'::jsonb) from jsonb_array_elements_text(coalesce(p -> 'on', '[]'::jsonb)) x where x in ('chipper', 'saws', 'ropes', 'grinder')));

  elsif p_what = 'safety' then
    if (select count(distinct x) from jsonb_array_elements_text(coalesce(p -> 'on', '[]'::jsonb)) x where x in ('ppe', 'zone', 'ropes', 'plan', 'aid')) < 5 then raise exception 'TREE_SAFETY' using hint = 'Check all 5 safety points before cutting.'; end if;
    d := d || jsonb_build_object('safety', '["ppe","zone","ropes","plan","aid"]'::jsonb, 'safe_at', now(), 'safe_by', who);
    perform public.job_log(p_job, p_visit, 'updated', 'Safety check done: 5 of 5');

  elsif p_what = 'close' then
    if v.status not in ('in_progress', 'paused', 'completed') then raise exception 'BAD_STEP' using hint = 'Start the job before finishing it.'; end if;
    select coalesce(array_agg(x), '{}') into v_ids from jsonb_array_elements_text(coalesce(p -> 'done', '[]'::jsonb)) x;
    if exists (select 1 from jsonb_array_elements(r.trees) t where t ->> 'id' = any (v_ids) and (t ->> 'wires')::boolean and t ->> 'line_at' is null) then
      raise exception 'TREE_WIRES' using hint = 'A tree next to a live power line can''t be marked as finished.'; end if;
    if not exists (select 1 from jsonb_array_elements(r.trees) t where t ->> 'id' = any (v_ids)) then raise exception 'TREE_NONE' using hint = 'No tree is finished. Use "Can''t finish" instead.'; end if;
    if (select count(distinct x) from jsonb_array_elements_text(coalesce(p -> 'final', '[]'::jsonb)) x where x in ('clean', 'damage', 'shown')) < 2
      or not (coalesce(p -> 'final', '[]'::jsonb) ? 'clean') then raise exception 'TREE_FINAL' using hint = 'Check the final review before leaving.'; end if;
    if not (p -> 'final' ? 'damage') and coalesce(btrim(p ->> 'note'), '') = '' then raise exception 'TREE_FINAL' using hint = 'Write down what was damaged.'; end if;
    v_loads := coalesce((p ->> 'loads')::int, 0);
    if v_loads not between 0 and 200 then raise exception 'BAD_DATA'; end if;
    r.trees := (select jsonb_agg(case when t ->> 'id' = any (v_ids) then case when t ->> 'done_at' is null then t || jsonb_build_object('done_at', now(), 'done_by', who) else t end else t - 'done_at' - 'done_by' end order by o)
      from jsonb_array_elements(r.trees) with ordinality x(t, o));
    d := d || jsonb_build_object('loads', v_loads, 'final', p -> 'final', 'note', nullif(left(btrim(p ->> 'note'), 1000), ''), 'closed_at', now(), 'closed_by', who);
    select coalesce(sum((value ->> 'loads')::int), 0) into v_loads from jsonb_each(r.days || jsonb_build_object(p_visit::text, d));
    update job_alerts set resolved_at = now(), resolved_by_name = who where job_id = p_job and kind = 'tree_loads' and resolved_at is null;
    if r.wood = 'haul' and v_loads > r.loads then
      insert into job_alerts (company_id, job_id, kind, title, body) values (j.company_id, p_job, 'tree_loads', 'Extra truckloads: ' || j.number || ' · ' || j.customer_name, v_loads || ' hauled, ' || r.loads || ' quoted'); end if;
    perform public.job_log(p_job, p_visit, 'updated', 'Tree work closed: ' || cardinality(v_ids) || ' of ' || jsonb_array_length(r.trees) || ' trees finished', concat_ws(' · ', v_loads || ' truckloads', nullif(btrim(p ->> 'note'), '')));
  else raise exception 'BAD_ACTION';
  end if;

  if p_visit is not null and p_what <> 'line' then r.days := r.days || jsonb_build_object(p_visit::text, d); end if;
  update tree_jobs set trees = r.trees, days = r.days, updated_at = now() where job_id = p_job;
  return public.tree_job_page(p_job);
end $$;
revoke all on function public.tree_job_save(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.tree_job_save(uuid, uuid, text, jsonb) to authenticated;

-- ---------- Lo que no se hizo pasa, con su precio, a un trabajo nuevo sin agendar (interna) ----------
create or replace function public.tree_job_split(p_job uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare j jobs; r tree_jobs; v_left jsonb; v_new uuid; v_num text; v_names text; v_lines uuid[]; v_total numeric; v_wires boolean;
begin
  select * into r from tree_jobs where job_id = p_job for update;
  if r.job_id is null then return null; end if;
  select jsonb_agg(t order by o), string_agg(coalesce(nullif(t ->> 'name', ''), '#' || (t ->> 'n')), ', ' order by o), bool_or((t ->> 'wires')::boolean and t ->> 'line_at' is null)
    into v_left, v_names, v_wires from jsonb_array_elements(r.trees) with ordinality x(t, o) where t ->> 'done_at' is null;
  if v_left is null or jsonb_array_length(v_left) = jsonb_array_length(r.trees) then return null; end if;
  select * into j from jobs where id = p_job for update;
  select coalesce(array_agg(x::uuid), '{}') into v_lines from jsonb_array_elements(v_left) t, jsonb_array_elements_text(t -> 'lines') x;
  -- Si la factura ya estaba hecha, los renglones se quedan donde están: ya se cobraron
  if j.invoice_id is not null and exists (select 1 from sales_docs where id = j.invoice_id) then v_lines := '{}'; end if;
  select coalesce(sum(amount), 0) into v_total from job_lines where job_id = p_job and id = any (v_lines);
  insert into jobs (company_id, number, customer_id, customer_name, customer_phone, address_id, site_address, job_type_id, title, description, office_notes, tech_notes, priority, estimated_total, source, created_by, created_by_name)
  values (j.company_id, public.job_next_number(j.company_id), j.customer_id, j.customer_name, j.customer_phone, j.address_id, j.site_address, j.job_type_id, left(v_names, 200), j.description, j.office_notes, j.tech_notes, j.priority, v_total, 'manual', auth.uid(), public.job_actor_name())
  returning id, number into v_new, v_num;
  update job_lines set job_id = v_new where job_id = p_job and id = any (v_lines);
  update jobs set estimated_total = greatest(coalesce(estimated_total, 0) - v_total, 0) where id = p_job;
  insert into job_visits (company_id, job_id, visit_no, arrival_window_min) values (j.company_id, v_new, 1, coalesce((select default_arrival_window_min from job_settings where company_id = j.company_id), 60));
  insert into tree_jobs (job_id, company_id, tree_visit_id, parent_job_id, trees, wood, loads, permit) values (v_new, j.company_id, r.tree_visit_id, p_job, v_left, r.wood, 0, r.permit)
    on conflict (job_id) do nothing;
  update tree_jobs set trees = (select jsonb_agg(t order by o) from jsonb_array_elements(r.trees) with ordinality x(t, o) where t ->> 'done_at' is not null),
    moved = r.moved || jsonb_build_array(jsonb_build_object('job_id', v_new, 'number', v_num, 'names', v_names, 'wires', v_wires, 'priced', v_lines <> '{}')), updated_at = now() where job_id = p_job;
  update job_alerts set resolved_at = now(), resolved_by_name = public.job_actor_name() where job_id = p_job and kind = 'tree_hold' and resolved_at is null;
  insert into job_alerts (company_id, job_id, kind, title, body) values (j.company_id, v_new, 'tree_hold', 'Tree to schedule: ' || v_num || ' · ' || j.customer_name, v_names || case when v_lines = '{}' then ' · check the price' else '' end);
  perform public.job_log(p_job, null, 'updated', 'Unfinished trees moved to ' || v_num, v_names);
  perform public.job_log(v_new, null, 'created', 'Trees left from job ' || j.number, v_names);
  perform public.job_refresh(v_new);
  return v_new;
end $$;
revoke all on function public.tree_job_split(uuid) from public, anon, authenticated;

-- ---------- Candados al empezar y al terminar ----------
create or replace function public.trg_tree_visit_guard() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare r tree_jobs; d jsonb; v_mine boolean;
begin
  if public.company_module((select industry from companies where id = new.company_id)) <> 'landscaping' then return new; end if;
  r := public.tree_job_ensure(new.job_id);
  if r.job_id is null then return new; end if;
  d := coalesce(r.days -> new.id::text, '{}'::jsonb);
  v_mine := exists (select 1 from job_visit_techs where visit_id = new.id and user_id = auth.uid());
  if new.status = 'in_progress' then
    if old.status = 'on_hold' and not v_mine then return new; end if; -- la oficina lo regresa a "trabajando"
    if coalesce((d ->> 'safe_at')::timestamptz, '-infinity') < now() - interval '16 hours' then raise exception 'TREE_SAFETY' using hint = 'The crew leader must check the 5 safety points before cutting.'; end if;
    if not exists (select 1 from jsonb_array_elements(r.trees) t where t ->> 'done_at' is null and (not (t ->> 'wires')::boolean or t ->> 'line_at' is not null)) then
      raise exception 'TREE_WIRES' using hint = 'Every tree is waiting for the power company to cut or cover the line.'; end if;
  elsif d ->> 'closed_at' is null then
    if v_mine then raise exception 'TREE_CLOSE' using hint = 'Mark which trees are finished before leaving.'; end if;
    -- La oficina lo termina sin cierre: se da por hecho todo, menos lo que espera por los cables
    update tree_jobs set trees = (select jsonb_agg(case when t ->> 'done_at' is null and (not (t ->> 'wires')::boolean or t ->> 'line_at' is not null) then t || jsonb_build_object('done_at', now(), 'done_by', public.job_actor_name()) else t end order by o)
      from jsonb_array_elements(trees) with ordinality x(t, o)), updated_at = now() where job_id = new.job_id;
  end if;
  return new;
end $$;
revoke all on function public.trg_tree_visit_guard() from public, anon, authenticated;
drop trigger if exists job_visits_tree_guard on public.job_visits;
create trigger job_visits_tree_guard before update of status on public.job_visits for each row
  when ((new.status = 'in_progress' and old.status in ('scheduled', 'on_my_way', 'on_hold')) or (new.status = 'completed' and old.status is distinct from 'completed')) execute function public.trg_tree_visit_guard();

create or replace function public.trg_tree_visit_done() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from tree_jobs where job_id = new.job_id) then return null; end if;
  -- Quedan más días de trabajo: los árboles se siguen haciendo en este mismo trabajo
  if exists (select 1 from job_visits where job_id = new.job_id and id <> new.id and status in ('scheduled', 'on_my_way', 'in_progress', 'paused')) then return null; end if;
  perform public.tree_job_split(new.job_id);
  return null;
end $$;
revoke all on function public.trg_tree_visit_done() from public, anon, authenticated;
drop trigger if exists job_visits_tree_done on public.job_visits;
create trigger job_visits_tree_done after update of status on public.job_visits for each row
  when (new.status = 'completed' and old.status is distinct from 'completed') execute function public.trg_tree_visit_done();
-- ---------- Varios días: el borrador de la factura se hace al terminar el último (así solo lleva lo terminado). Los demás oficios siguen igual ----------
do $m$
declare f text := pg_get_functiondef('public.tech_action(uuid,text,double precision,double precision,real,text,text)'::regprocedure);
  a text := 'if j.invoice_id is null and j.customer_id is not null and j.no_invoice_at is null then';
  b text := 'if j.invoice_id is null and j.customer_id is not null and j.no_invoice_at is null and (v_pending = 0 or not exists (select 1 from tree_jobs where job_id = j.id)) then';
begin
  if position(b in f) > 0 then return; end if;
  if position(a in f) = 0 then raise exception 'tech_action cambió: revisar a mano'; end if;
  execute replace(f, a, b);
end $m$;
notify pgrst, 'reload schema';
