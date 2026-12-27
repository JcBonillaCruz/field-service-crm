-- =====================================================================
-- Paso M.0b · Permisos de la ciudad (HVAC, Plomería, Electricidad, Construcción/Remodelación, Restauración)
--  1. job_types.permit: ¿el tipo lleva permiso? (yes / no / depends) y de qué clase.
--  2. city_permits: el permiso de un trabajo o de un proyecto. Verde = pasó · rojo = no pasó · anaranjado = falta algo.
--  3. city_permit_costs y job_type_permit_costs: lo que cobra la ciudad y lo que se cobra al cliente.
--     SOLO dueño y gerente (ni la oficina ni el técnico los leen).
--  4. Un trabajo nuevo cuyo tipo lleva permiso ya nace con su permiso pendiente.
--  5. Con el candado encendido, un trabajo con permiso abierto queda "Esperando inspección" y se cierra solo cuando pasa.
--  6. sales_docs.permit: lo que el cliente lee del permiso en la cotización.
-- Se corre después de paso-m.1b y ANTES de subir el código.
-- =====================================================================
create or replace function public.permit_module(p_company uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public.company_module(industry) in ('hvac', 'plumbing', 'electrical', 'construction', 'restoration') from companies where id = p_company), false);
$$;
revoke all on function public.permit_module(uuid) from public, anon;
grant execute on function public.permit_module(uuid) to authenticated;
create or replace function public.permit_boss(p_company uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from company_members m where m.company_id = p_company and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager'));
$$;
revoke all on function public.permit_boss(uuid) from public, anon;
grant execute on function public.permit_boss(uuid) to authenticated;

alter table public.job_types add column if not exists permit text;
alter table public.job_types add column if not exists permit_kind text;
alter table public.job_types drop constraint if exists job_types_permit_check;
alter table public.job_types add constraint job_types_permit_check check (permit is null or permit in ('yes', 'no', 'depends'));
alter table public.job_types drop constraint if exists job_types_permit_kind_check;
alter table public.job_types add constraint job_types_permit_kind_check check (permit_kind is null or permit_kind in ('electrical', 'plumbing', 'mechanical', 'building', 'gas', 'other'));
alter table public.job_settings add column if not exists permit_lock boolean not null default true;
alter table public.sales_docs add column if not exists permit jsonb;

create table if not exists public.city_permits (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete cascade,
  project_id uuid references public.construction_projects(id) on delete cascade,
  stage_id text,
  kind text not null default 'building' check (kind in ('electrical', 'plumbing', 'mechanical', 'building', 'gas', 'other')),
  status text not null default 'needed' check (status in ('check', 'needed', 'requested', 'approved', 'scheduled', 'passed', 'failed', 'not_required')),
  city text check (char_length(city) <= 80),
  number text check (char_length(number) <= 60),
  requested_on date, approved_on date,
  inspect_on date, inspect_from time, inspect_to time, inspect_by uuid references auth.users(id) on delete set null,
  result_note text check (char_length(result_note) <= 1000), result_photo text, result_at timestamptz, result_by_name text,
  file_path text, file_name text,
  source text not null default 'manual' check (source in ('manual', 'type', 'quote')),
  history jsonb not null default '[]'::jsonb,
  created_by_name text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((job_id is null) <> (project_id is null))
);
create index if not exists city_permits_company_idx on public.city_permits (company_id, status);
create index if not exists city_permits_job_idx on public.city_permits (job_id) where job_id is not null;
create index if not exists city_permits_project_idx on public.city_permits (project_id) where project_id is not null;
create index if not exists city_permits_inspect_idx on public.city_permits (company_id, inspect_on) where inspect_on is not null;
alter table public.city_permits enable row level security;
drop policy if exists city_permits_read on public.city_permits;
create policy city_permits_read on public.city_permits for select to authenticated
  using (public.job_can_manage(company_id) or (job_id is not null and public.job_is_assigned(job_id)) or (project_id is not null and public.construction_member(company_id)));
drop policy if exists city_permits_write on public.city_permits;
create policy city_permits_write on public.city_permits for all to authenticated
  using (public.job_can_manage(company_id)) with check (public.job_can_manage(company_id));
revoke all on public.city_permits from anon;
grant select, insert, update, delete on public.city_permits to authenticated;

create table if not exists public.city_permit_costs (
  permit_id uuid primary key references public.city_permits(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  city_cost numeric(12,2) check (city_cost >= 0), client_price numeric(12,2) check (client_price >= 0),
  expense_id uuid references public.expenses(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists city_permit_costs_expense_idx on public.city_permit_costs (expense_id);
create index if not exists city_permit_costs_company_idx on public.city_permit_costs (company_id);
alter table public.city_permit_costs enable row level security;
drop policy if exists city_permit_costs_boss on public.city_permit_costs;
create policy city_permit_costs_boss on public.city_permit_costs for select to authenticated using (public.permit_boss(company_id));
revoke all on public.city_permit_costs from anon, authenticated;
grant select on public.city_permit_costs to authenticated; -- se escribe solo con permit_money_save

create table if not exists public.job_type_permit_costs (
  job_type_id uuid primary key references public.job_types(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  cost numeric(12,2) check (cost >= 0)
);
create index if not exists job_type_permit_costs_company_idx on public.job_type_permit_costs (company_id);
alter table public.job_type_permit_costs enable row level security;
drop policy if exists job_type_permit_costs_boss on public.job_type_permit_costs;
create policy job_type_permit_costs_boss on public.job_type_permit_costs for all to authenticated
  using (public.permit_boss(company_id))
  with check (public.permit_boss(company_id) and exists (select 1 from public.job_types t where t.id = job_type_id and t.company_id = job_type_permit_costs.company_id));
revoke all on public.job_type_permit_costs from anon;
grant select, insert, update, delete on public.job_type_permit_costs to authenticated;

-- ---------- Tipos que normalmente llevan permiso (cada compañía lo cambia; la ciudad decide) ----------
create or replace function public.permit_type_default(p_module text, p_name text) returns text[]
language sql immutable set search_path = public as $$
  select case
    when p_module = 'electrical' and p_name ~* '^(panel upgrade|ev charger|generator|rewire)$' then array['yes', 'electrical']
    when p_module = 'electrical' and p_name ~* '^lighting$' then array['depends', 'electrical']
    when p_module = 'plumbing' and p_name ~* '^(water heater|repipe|sewer line)$' then array['yes', 'plumbing']
    when p_module = 'plumbing' and p_name ~* '^fixture install$' then array['depends', 'plumbing']
    when p_module = 'hvac' and p_name ~* '^(installation|instalaci[oó]n)$' then array['yes', 'mechanical']
    else array['no', case p_module when 'electrical' then 'electrical' when 'plumbing' then 'plumbing' when 'hvac' then 'mechanical' else 'building' end] end;
$$;
create or replace function public.trg_job_type_permit() returns trigger language plpgsql security definer set search_path = public as $$
declare d text[];
begin
  if new.permit is null then
    select public.permit_type_default(public.company_module(c.industry), new.name) into d from companies c where c.id = new.company_id;
    new.permit := d[1]; new.permit_kind := coalesce(new.permit_kind, d[2]);
  end if;
  return new;
end $$;
revoke all on function public.trg_job_type_permit() from public, anon, authenticated;
drop trigger if exists job_types_permit on public.job_types;
create trigger job_types_permit before insert on public.job_types for each row execute function public.trg_job_type_permit();
update public.job_types t set permit = x.d[1], permit_kind = x.d[2]
  from (select t2.id, public.permit_type_default(public.company_module(c.industry), t2.name) d from public.job_types t2 join public.companies c on c.id = t2.company_id) x
  where x.id = t.id and t.permit is null;

-- ---------- El permiso: que sea de su compañía, historial y registro ----------
create or replace function public.trg_city_permit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (new.company_id <> old.company_id or new.job_id is distinct from old.job_id or new.project_id is distinct from old.project_id) then raise exception 'BAD_PERMIT'; end if;
  if new.job_id is not null and not exists (select 1 from jobs j where j.id = new.job_id and j.company_id = new.company_id) then raise exception 'BAD_PERMIT'; end if;
  if new.project_id is not null and not exists (select 1 from construction_projects p where p.id = new.project_id and p.company_id = new.company_id) then raise exception 'BAD_PERMIT'; end if;
  if new.inspect_by is not null and not exists (select 1 from company_members m where m.company_id = new.company_id and m.user_id = new.inspect_by) then new.inspect_by := null; end if;
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_by_name := public.job_actor_name();
    new.history := '[]'::jsonb;
  else
    new.history := old.history;
  end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status or new.inspect_on is distinct from old.inspect_on then
    if new.status in ('passed', 'failed') and (tg_op = 'INSERT' or new.status is distinct from old.status) then
      new.result_at := now(); new.result_by_name := public.job_actor_name();
    end if;
    new.history := (case when jsonb_array_length(new.history) > 60 then '[]'::jsonb else new.history end) || jsonb_build_array(jsonb_build_object('at', now(), 'by', public.job_actor_name(), 'status', new.status, 'on', new.inspect_on,
      'note', case when new.status in ('passed', 'failed') then new.result_note end));
  end if;
  return new;
end $$;
revoke all on function public.trg_city_permit() from public, anon, authenticated;
drop trigger if exists city_permits_before on public.city_permits;
create trigger city_permits_before before insert or update on public.city_permits for each row execute function public.trg_city_permit();

create or replace function public.permit_job_open(p_job uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from city_permits where job_id = p_job and status not in ('passed', 'not_required'));
$$;
revoke all on function public.permit_job_open(uuid) from public, anon, authenticated;

-- Candado: un trabajo con permiso abierto no se cierra; queda "Esperando inspección"
alter table public.jobs drop constraint if exists jobs_hold_reason_check;
alter table public.jobs add constraint jobs_hold_reason_check check (hold_reason = any (array['waiting_part', 'out_of_time', 'customer_request', 'needs_approval', 'weather', 'other', 'permit']));
create or replace function public.trg_job_permit_lock() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.completed_at is not null and old.completed_at is null and new.cancelled_at is null
     and public.permit_job_open(new.id) and coalesce((select permit_lock from job_settings where company_id = new.company_id), true) then
    new.completed_at := null; new.hold_at := now(); new.hold_reason := 'permit'; new.hold_note := null;
    new.hold_by := auth.uid(); new.hold_by_name := public.job_actor_name(); new.needs_followup := false;
  end if;
  return new;
end $$;
revoke all on function public.trg_job_permit_lock() from public, anon, authenticated;
drop trigger if exists jobs_permit_lock on public.jobs;
create trigger jobs_permit_lock before update of completed_at on public.jobs for each row execute function public.trg_job_permit_lock();

-- Al pasar (o quitar) el último permiso, el trabajo que solo esperaba eso se cierra solo
create or replace function public.permit_release(p_job uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_job is null or public.permit_job_open(p_job) then return; end if;
  update jobs set completed_at = now(), hold_at = null, hold_reason = null, hold_note = null, hold_by = null, hold_by_name = null
    where id = p_job and hold_reason = 'permit' and completed_at is null and cancelled_at is null
      and not exists (select 1 from job_visits v where v.job_id = p_job and v.status in ('scheduled', 'on_my_way', 'in_progress', 'paused'));
  if found then perform public.job_refresh(p_job); end if;
end $$;
revoke all on function public.permit_release(uuid) from public, anon, authenticated;
create or replace function public.trg_city_permit_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from jobs where id = old.job_id) then perform public.permit_release(old.job_id); end if;
    return old;
  end if;
  if new.job_id is not null and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    if tg_op = 'UPDATE' then
      perform public.job_log(new.job_id, null, 'permit', case new.status when 'passed' then 'City inspection passed' when 'failed' then 'City inspection failed' when 'scheduled' then 'City inspection scheduled'
        when 'approved' then 'City permit approved' when 'requested' then 'City permit requested' when 'not_required' then 'City permit not required' else 'City permit pending' end,
        nullif(concat_ws(' · ', new.number, case when new.status in ('passed', 'failed') then new.result_note end), ''));
    end if;
    perform public.permit_release(new.job_id);
  end if;
  return new;
end $$;
revoke all on function public.trg_city_permit_after() from public, anon, authenticated;
drop trigger if exists city_permits_after on public.city_permits;
create trigger city_permits_after after insert or update or delete on public.city_permits for each row execute function public.trg_city_permit_after();

-- ---------- El trabajo nace con su permiso ----------
create or replace function public.trg_job_permit_make() returns trigger language plpgsql security definer set search_path = public as $$
declare t job_types; q jsonb; v_id uuid; v_need text; v_kind text; v_src text := 'type'; v_price numeric; v_cost numeric;
begin
  if new.construction_project_id is not null or not public.permit_module(new.company_id) then return new; end if; -- las obras llevan sus permisos en el proyecto
  if tg_op = 'UPDATE' then
    if new.job_type_id is not distinct from old.job_type_id then return new; end if;
    delete from city_permits where job_id = new.id and source = 'type' and status in ('check', 'needed') and number is null and file_path is null;
  end if;
  if exists (select 1 from city_permits where job_id = new.id) then return new; end if;
  select * into t from job_types where id = new.job_type_id;
  if t.permit in ('yes', 'depends') then v_need := t.permit; v_kind := t.permit_kind; end if;
  if tg_op = 'INSERT' and new.quote_id is not null then
    select permit into q from sales_docs where id = new.quote_id and company_id = new.company_id;
    if q ->> 'show' in ('line', 'included', 'confirm') then
      v_src := 'quote'; v_need := case when q ->> 'show' = 'confirm' then 'depends' else 'yes' end; v_kind := coalesce(q ->> 'kind', v_kind);
      if q ->> 'show' = 'line' then v_price := nullif(q ->> 'price', '')::numeric; end if;
    end if;
  end if;
  if v_need is null then return new; end if;
  insert into city_permits (company_id, job_id, kind, status, city, source)
    values (new.company_id, new.id, coalesce(v_kind, 'building'), case when v_need = 'depends' then 'check' else 'needed' end, left(new.site_address ->> 'city', 80), v_src) returning id into v_id;
  select cost into v_cost from job_type_permit_costs where job_type_id = new.job_type_id;
  if v_cost is not null or v_price is not null then
    insert into city_permit_costs (permit_id, company_id, city_cost, client_price) values (v_id, new.company_id, v_cost, greatest(v_price, 0));
  end if;
  return new;
end $$;
revoke all on function public.trg_job_permit_make() from public, anon, authenticated;
drop trigger if exists jobs_permit_make on public.jobs;
create trigger jobs_permit_make after insert or update of job_type_id on public.jobs for each row execute function public.trg_job_permit_make();

-- ---------- El técnico (o la oficina) anota cómo salió la inspección ----------
create or replace function public.permit_result(p_permit uuid, p_passed boolean, p_note text default null, p_photo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p city_permits;
begin
  select * into p from city_permits where id = p_permit for update;
  if p.id is null then raise exception 'NOT_FOUND'; end if;
  if not (public.job_can_manage(p.company_id) or (p.job_id is not null and public.job_is_assigned(p.job_id)) or (p.inspect_by = auth.uid() and public.construction_member(p.company_id))) then raise exception 'NO_ACCESS'; end if;
  if p_photo is not null and not coalesce(p_photo like p.company_id || '/' || p.job_id || '/%', false) and not coalesce(p_photo like 'construction/' || p.company_id || '/' || p.project_id || '/%', false) then raise exception 'BAD_PERMIT'; end if;
  update city_permits set status = case when p_passed then 'passed' else 'failed' end, result_note = nullif(btrim(left(p_note, 1000)), ''), result_photo = p_photo,
    inspect_on = coalesce(inspect_on, current_date) where id = p_permit;
end $$;
revoke all on function public.permit_result(uuid, boolean, text, text) from public, anon;
grant execute on function public.permit_result(uuid, boolean, text, text) to authenticated;

-- ---------- Dinero del permiso (solo dueño y gerente): el costo real queda como gasto ----------
create or replace function public.permit_money_save(p_permit uuid, p_cost numeric, p_price numeric, p_paid boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare p city_permits; c city_permit_costs; j jobs; v_exp uuid; v_cust uuid;
begin
  select * into p from city_permits where id = p_permit;
  if p.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.permit_boss(p.company_id) then raise exception 'NO_ACCESS'; end if;
  if p_cost < 0 or p_price < 0 then raise exception 'BAD_RATE'; end if;
  select * into c from city_permit_costs where permit_id = p_permit for update;
  v_exp := c.expense_id;
  if coalesce(p_paid, false) and coalesce(p_cost, 0) > 0 then
    if v_exp is not null then
      update expenses set amount = p_cost, updated_at = now() where id = v_exp and company_id = p.company_id;
    else
      if p.job_id is not null then select customer_id into v_cust from jobs where id = p.job_id;
      else select customer_id into v_cust from construction_projects where id = p.project_id; end if;
      insert into expenses (company_id, expense_date, category, vendor, amount, reference, notes, created_by_name, customer_id, cost_type, job_id, project_id, stage_id)
      values (p.company_id, current_date, 'Permits & Fees', nullif(p.city, ''), p_cost, p.number, 'City permit', public.job_actor_name(), v_cust, 'other', p.job_id, p.project_id, p.stage_id)
      returning id into v_exp;
    end if;
  elsif v_exp is not null then
    delete from expenses where id = v_exp and company_id = p.company_id;
    v_exp := null;
  end if;
  insert into city_permit_costs (permit_id, company_id, city_cost, client_price, expense_id) values (p_permit, p.company_id, p_cost, p_price, v_exp)
  on conflict (permit_id) do update set city_cost = excluded.city_cost, client_price = excluded.client_price, expense_id = excluded.expense_id, updated_at = now();
end $$;
revoke all on function public.permit_money_save(uuid, numeric, numeric, boolean) from public, anon;
grant execute on function public.permit_money_save(uuid, numeric, numeric, boolean) to authenticated;

-- "Marcar como terminado" desde la oficina también respeta el candado (avisa en lugar de fingir que se cerró)
do $$ declare d text := replace(pg_get_functiondef('public.job_mark_completed(uuid, text)'::regprocedure), chr(13), '');
  a text := 'if j.cancelled_at is not null then raise exception ''JOB_CANCELLED''; end if;';
begin
  if position('PERMIT_OPEN' in d) = 0 then
    if position(a in d) = 0 then raise exception 'job_mark_completed cambió: revisar el candado de permisos'; end if;
    execute replace(d, a, a || chr(10) || '  if public.permit_job_open(p_job) and coalesce((select permit_lock from job_settings where company_id = j.company_id), true) then
    raise exception ''PERMIT_OPEN'' using hint = ''The city inspection is still pending.''; end if;');
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'city_permits') then
    alter publication supabase_realtime add table public.city_permits;
  end if;
end $$;
notify pgrst, 'reload schema';
