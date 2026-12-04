-- =====================================================================
-- Paso 7.6c · Pago distinto cuando se trabaja en cuadrilla + gente sin app con pago por tipo de trabajo
--  · Un trabajo es "en cuadrilla" cuando lo hicieron 2 o más personas (colaboradores con app asignados a sus visitas
--    + miembros sin app marcados "Vino" en la asistencia).
--  · member_pay_rates.crew_rate: tarifa general cuando va en cuadrilla (por trabajo $ o %, según cómo cobra).
--  · member_job_rates.crew_amount: por tipo de trabajo, lo que se paga cuando va en cuadrilla (misma forma: $ o %).
--  · crew_member_job_rates: los miembros SIN app (siempre van en cuadrilla) pueden cobrar distinto por tipo de trabajo ($).
--  · job_people_counts(): cuántas personas hicieron cada trabajo (para Nómina y reportes).
-- Idempotente.
-- =====================================================================
alter table public.member_pay_rates add column if not exists crew_rate numeric check (crew_rate is null or crew_rate >= 0);
alter table public.member_job_rates add column if not exists crew_amount numeric check (crew_amount is null or crew_amount >= 0);

create table if not exists public.crew_member_job_rates (
  company_id uuid not null references public.companies(id) on delete cascade,
  member_id uuid not null references public.crew_members(id) on delete cascade,
  job_type_id uuid not null references public.job_types(id) on delete cascade,
  amount numeric not null default 0 check (amount >= 0),
  primary key (member_id, job_type_id)
);
alter table public.crew_member_job_rates enable row level security;
drop policy if exists cmjr_all on public.crew_member_job_rates;
create policy cmjr_all on public.crew_member_job_rates for all using (public.payroll_can(company_id)) with check (public.payroll_can(company_id));

-- Tarifa general en cuadrilla (dueño y manager, mismas reglas que las tarifas)
create or replace function public.team_save_crew_rate(p_company uuid, p_user uuid, p_crew_rate numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_me text; v_target text;
begin
  select m.role::text into v_me from company_members m where m.company_id = p_company and m.user_id = auth.uid() and coalesce(m.is_active, true);
  if v_me is null or v_me not in ('owner', 'manager') then raise exception 'NO_ACCESS' using hint = 'Only the owner and managers can save pay rates.'; end if;
  select m.role::text into v_target from company_members m where m.company_id = p_company and m.user_id = p_user;
  if v_target is null then raise exception 'NOT_FOUND'; end if;
  if v_me = 'manager' and (p_user = auth.uid() or v_target in ('owner', 'manager')) then raise exception 'NO_ACCESS'; end if;
  if coalesce(p_crew_rate, 0) < 0 then raise exception 'BAD_RATE' using hint = 'Rates can''t be negative.'; end if;
  update member_pay_rates set crew_rate = p_crew_rate where company_id = p_company and user_id = p_user;
end $$;
grant execute on function public.team_save_crew_rate(uuid, uuid, numeric) to authenticated;

-- Lo que se paga en cuadrilla por tipo de trabajo. Se llama después de team_save_pay_rates.
-- p_types: [{job_type_id, crew_amount}] — si el tipo no tiene regla propia, se crea con la tarifa general (misma forma $ o %).
create or replace function public.team_save_crew_amounts(p_company uuid, p_user uuid, p_types jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_me text; v_target text; t jsonb; v_type uuid; v_amt numeric; r member_pay_rates;
begin
  select m.role::text into v_me from company_members m where m.company_id = p_company and m.user_id = auth.uid() and coalesce(m.is_active, true);
  if v_me is null or v_me not in ('owner', 'manager') then raise exception 'NO_ACCESS' using hint = 'Only the owner and managers can save pay rates.'; end if;
  select m.role::text into v_target from company_members m where m.company_id = p_company and m.user_id = p_user;
  if v_target is null then raise exception 'NOT_FOUND'; end if;
  if v_me = 'manager' and (p_user = auth.uid() or v_target in ('owner', 'manager')) then raise exception 'NO_ACCESS'; end if;
  select * into r from member_pay_rates where company_id = p_company and user_id = p_user;
  if r.user_id is null or r.pay_type not in ('per_job', 'percent') then return; end if;
  update member_job_rates set crew_amount = null where company_id = p_company and user_id = p_user;
  for t in select * from jsonb_array_elements(coalesce(p_types, '[]'::jsonb)) loop
    v_type := nullif(t->>'job_type_id', '')::uuid;
    v_amt := nullif(t->>'crew_amount', '')::numeric;
    if v_type is null or v_amt is null then continue; end if;
    if v_amt < 0 then raise exception 'BAD_RATE' using hint = 'Rates can''t be negative.'; end if;
    if not exists (select 1 from job_types jt where jt.id = v_type and jt.company_id = p_company) then raise exception 'BAD_RATE'; end if;
    insert into member_job_rates (company_id, user_id, job_type_id, pay_kind, amount, percent_base, crew_amount)
    values (p_company, p_user, v_type, case when r.pay_type = 'percent' then 'percent' else 'fixed' end, r.rate, 'job', v_amt)
    on conflict (company_id, user_id, job_type_id) do update set crew_amount = excluded.crew_amount;
    if exists (select 1 from member_job_rates where company_id = p_company and user_id = p_user and job_type_id = v_type and pay_kind = 'percent' and crew_amount > 100) then
      raise exception 'BAD_RATE' using hint = 'A percentage can''t be more than 100.';
    end if;
  end loop;
end $$;
grant execute on function public.team_save_crew_amounts(uuid, uuid, jsonb) to authenticated;

-- Cuántas personas hicieron cada trabajo (con app en sus visitas + sin app presentes)
create or replace function public.job_people_counts(p_company uuid, p_jobs uuid[])
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.payroll_can(p_company) then '{}'::jsonb else coalesce((
    select jsonb_object_agg(x.job_id, x.n) from (
      select j.id job_id,
        (select count(distinct t.user_id) from job_visits v join job_visit_techs t on t.visit_id = v.id where v.job_id = j.id)
        + (select count(distinct a.member_id) from job_visits v join crew_attendance a on a.visit_id = v.id
             join crew_members cm on cm.id = a.member_id where v.job_id = j.id and a.present and cm.user_id is null) n
      from jobs j where j.company_id = p_company and j.id = any(p_jobs)) x), '{}'::jsonb) end;
$$;
grant execute on function public.job_people_counts(uuid, uuid[]) to authenticated;

-- Nómina de miembros sin app: cada visita trae su tipo de trabajo y el miembro sus tarifas por tipo
create or replace function public.crew_payroll(p_company uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'member_id', m.id, 'name', m.name, 'crew', c.name, 'worker_type', coalesce(pp.worker_type, 'employee'), 'pay_type', pp.pay_type, 'rate', pp.pay_rate,
      'type_rates', coalesce((select jsonb_object_agg(r.job_type_id, r.amount) from public.crew_member_job_rates r where r.member_id = m.id), '{}'::jsonb),
      'visits', coalesce((
        select jsonb_agg(jsonb_build_object('visit_id', v.id, 'job_id', v.job_id, 'number', j.number, 'customer', j.customer_name,
          'day', (coalesce(v.started_at, v.starts_at))::date, 'hours', a.hours,
          'revenue', coalesce((select d.total from public.sales_docs d where d.id = j.invoice_id), j.estimated_total, 0),
          'invoiced', j.invoice_id is not null, 'job_type_id', j.job_type_id,
          'type', (select jt.name from public.job_types jt where jt.id = j.job_type_id)) order by coalesce(v.started_at, v.starts_at))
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
grant execute on function public.crew_payroll(uuid, date, date) to authenticated;
notify pgrst, 'reload schema';
