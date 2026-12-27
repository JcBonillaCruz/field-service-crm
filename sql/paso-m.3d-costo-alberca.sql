-- =====================================================================
-- Paso M.3d · Costo por alberca (solo dueño y gerente): químicos + tiempo contra lo que paga el cliente.
--   · Químicos: de cada visita, lo que se echó por su costo (items.cost_price). Real, del inventario.
--   · Tiempo: minutos en la alberca (de la visita) por el costo de mano de obra que ponga la compañía. Sin ese costo: solo minutos.
--   · Lo que paga el cliente: del plan de mantenimiento ligado a la alberca (por visita o al mes).
-- security invoker donde se puede; la función revisa el rol. Se corre en beta, después de m.3a/b/c y antes del código.
-- =====================================================================
alter table public.pool_settings add column if not exists labor_cost numeric(10,2) check (labor_cost is null or (labor_cost >= 0 and labor_cost <= 100000));
comment on column public.pool_settings.labor_cost is 'Costo de mano de obra por hora, para el costo por alberca. Vacío = no contar el tiempo en dinero.';

-- Lo que entró y salió de UNA alberca entre p_since y hoy. Solo dueño y gerente.
create or replace function public.pool_cost(p_company uuid, p_pool uuid, p_since date) returns jsonb
language plpgsql stable security definer set search_path = public set plan_cache_mode = force_generic_plan as $$
declare v_rate numeric; v_chem numeric := 0; v_min numeric := 0; v_n int := 0; v_rev numeric; v_plan record; v_months numeric;
begin
  if not public.payroll_can(p_company) then raise exception 'NO_ACCESS'; end if;
  if not exists (select 1 from pools where id = p_pool and company_id = p_company) then raise exception 'NOT_FOUND'; end if;
  select labor_cost into v_rate from pool_settings where company_id = p_company;

  -- Visitas hechas en el periodo: cuántas, químicos (costo real) y minutos en sitio
  select count(*),
    coalesce(sum((select sum(round((d ->> 'qty')::numeric * coalesce(i.cost_price, 0), 2))
        from jsonb_array_elements(pv.doses) d join items i on i.id = (d ->> 'item_id')::uuid where d ->> 'item_id' is not null)), 0),
    coalesce(sum(case when jv.started_at is not null and jv.finished_at is not null and jv.finished_at > jv.started_at
        then extract(epoch from jv.finished_at - jv.started_at) / 60 end), 0)
  into v_n, v_chem, v_min
  from pool_visits pv join job_visits jv on jv.id = pv.visit_id
  where pv.company_id = p_company and pv.pool_id = p_pool and pv.done_at >= p_since;

  -- Lo que paga el cliente: el plan de mantenimiento de esta alberca (por cliente y, si lo tiene, por dirección)
  select mp.price, mp.billing, mp.freq_kind, mp.every_n, s.total s_total, s.bill_every, s.bill_unit
    into v_plan
  from pools p
  join maintenance_plans mp on mp.company_id = p.company_id and mp.customer_id = p.customer_id
    and (mp.address_id is null or mp.address_id = p.address_id) and mp.status = 'active'
  left join subscriptions s on s.id = mp.subscription_id
  where p.id = p_pool order by (mp.address_id is not null) desc, mp.created_at desc limit 1;

  v_months := greatest((current_date - p_since)::numeric / 30.44, 0.1);
  if v_plan.billing = 'per_visit' then
    v_rev := round(coalesce(v_plan.price, 0) * v_n, 2);              -- por visita × visitas del periodo
  elsif v_plan.s_total is not null then                             -- suscripción: su total llevado a meses
    v_rev := round(v_plan.s_total / greatest(v_plan.bill_every, 1)
             * (case v_plan.bill_unit when 'week' then 52.0/12 when 'year' then 1.0/12 else 1 end) * v_months, 2);
  elsif v_plan.price is not null then
    v_rev := round(v_plan.price * v_months, 2);                     -- plan mensual sin suscripción
  else v_rev := null; end if;                                       -- sin plan: no se sabe lo que paga

  return jsonb_build_object(
    'since', p_since, 'visits', v_n,
    'chem', v_chem,
    'minutes', round(v_min),
    'labor', case when v_rate is not null then round(v_min / 60 * v_rate, 2) end,
    'rate', v_rate,
    'cost', round(v_chem + case when v_rate is not null then v_min / 60 * v_rate else 0 end, 2),
    'revenue', v_rev,
    'has_plan', v_plan.price is not null or v_plan.s_total is not null,
    'per_visit', v_plan.billing = 'per_visit');
end $$;
revoke all on function public.pool_cost(uuid, uuid, date) from public, anon;
grant execute on function public.pool_cost(uuid, uuid, date) to authenticated;

-- ---------- Alertas de alberca para el Inicio ----------
-- Dos visitas seguidas con lecturas malas (pH fuera de rango o cloro fuera de 2..máximo) y equipo viejo.
create or replace function public.pool_home_alerts(p_company uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  with st as (
    select coalesce((ranges->'ph'->>'min')::numeric, 7.2) phmin, coalesce((ranges->'ph'->>'max')::numeric, 7.8) phmax,
           coalesce((ranges->>'fcMax')::numeric, 4) fcmax, coalesce(old_years, 10) oy, coalesce(old_alert, true) oa
    from pool_settings where company_id = p_company),
  s as (select phmin, phmax, fcmax, oy, oa from st union all select 7.2, 7.8, 4, 10, true where not exists (select 1 from st)),
  v as (select pv.pool_id, pv.readings, pv.done_at, row_number() over (partition by pv.pool_id order by pv.done_at desc) rn
        from pool_visits pv where pv.company_id = p_company),
  bad as (
    select v.pool_id, max(v.done_at) at, count(*) n,
      bool_and((v.readings->>'ph') is not null and (
        (v.readings->>'ph')::numeric < (select phmin from s) or (v.readings->>'ph')::numeric > (select phmax from s)
        or (v.readings->>'fc')::numeric < 2 or (v.readings->>'fc')::numeric > (select fcmax from s))) allbad
    from v where v.rn <= 2 group by v.pool_id),
  oldeq as (
    select e.pool_id, max(extract(year from now())::int - coalesce(e.mfg_year, extract(year from e.install_date)::int)) age
    from customer_equipment e
    where e.company_id = p_company and e.pool_id is not null and e.is_active and e.kind like 'pool_%'
      and coalesce(e.mfg_year, extract(year from e.install_date)::int) is not null
    group by e.pool_id),
  nameof as (select p.id, concat_ws(' · ', coalesce(nullif(c.display_name, ''), c.company_name, 'Cliente'), p.name) title from pools p left join customers c on c.id = p.customer_id where p.company_id = p_company)
  select coalesce(jsonb_agg(a order by a->>'kind'), '[]'::jsonb) from (
    select jsonb_build_object('pool_id', b.pool_id, 'kind', 'pool_bad', 'at', b.at, 'title', n.title) a
      from bad b join nameof n on n.id = b.pool_id where b.n >= 2 and b.allbad
    union all
    select jsonb_build_object('pool_id', o.pool_id, 'kind', 'pool_old', 'years', o.age, 'title', n.title) a
      from oldeq o join nameof n on n.id = o.pool_id, s where s.oa and o.age >= s.oy
  ) a;
$$;
revoke all on function public.pool_home_alerts(uuid) from public, anon;
grant execute on function public.pool_home_alerts(uuid) to authenticated;

-- IMPORTANTE para producción: después de correr paso-v.9 (crea home_page), recrear home_page agregando la línea
--   'pool', public.pool_home_alerts(p_company),  justo antes de  'money', v_money);
-- (ya aplicado en beta por migración). Sin esa línea, el Inicio no muestra las alertas de alberca, pero no falla.

-- ---------- Correo al cliente después de la visita ----------
alter table public.pool_visits add column if not exists emailed_at timestamptz;
alter table public.pool_settings add column if not exists email_client boolean not null default true;
comment on column public.pool_visits.emailed_at is 'Cuando se envio el correo de resumen al cliente (para no mandarlo dos veces).';
comment on column public.pool_settings.email_client is 'Mandar el correo de resumen al cliente despues de cada visita.';
-- El armado y envío del correo es del lado del servidor (/api/jobs/pool-visit, src/lib/pool-mail.ts): no necesita SQL extra.
