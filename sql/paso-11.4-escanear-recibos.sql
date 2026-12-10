-- =====================================================================
-- Paso 11.4 · Escanear recibos y facturas de proveedores (todos los módulos)
-- Foto → Google Cloud Vision lee proveedor, fecha, total, impuesto, renglones y últimos 4 de la tarjeta
-- → el gasto se llena solo y se puede ligar a un TRABAJO (no solo a una factura).
-- =====================================================================

-- ---------- Gastos: datos nuevos que vienen del recibo ----------
alter table public.expenses add column if not exists job_id uuid references public.jobs(id) on delete set null;
alter table public.expenses add column if not exists tax_amount numeric(12,2);
alter table public.expenses add column if not exists card_last4 text;
alter table public.expenses add column if not exists line_items jsonb;      -- [{ "d": "Copper 3/4", "q": 2, "a": 18.40 }]
alter table public.expenses add column if not exists scanned_at timestamptz; -- se llenó leyendo el recibo
create index if not exists expenses_job_idx on public.expenses (job_id) where job_id is not null;
do $$ begin
  alter table public.expenses add constraint expenses_card_last4_chk check (card_last4 is null or card_last4 ~ '^[0-9]{4}$');
exception when duplicate_object then null; end $$;

-- ---------- Topes que controla solo el super admin ----------
alter table public.platform_settings add column if not exists scan_enabled boolean not null default true;
alter table public.platform_settings add column if not exists scan_monthly_cap integer not null default 950;  -- todo BrightPro (Google da 1,000 gratis al mes)
alter table public.platform_settings add column if not exists scan_company_cap integer not null default 100; -- cada compañía al mes

create table if not exists public.receipt_scan_usage (
  company_id uuid not null references public.companies(id) on delete cascade,
  month text not null,                 -- 'YYYY-MM' (hora de Texas)
  scans integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (company_id, month)
);
alter table public.receipt_scan_usage enable row level security;
-- Nadie la lee desde la app: el conteo y los topes son solo para el super admin (service role)
revoke all on public.receipt_scan_usage from anon, authenticated;

-- Cuenta un escaneo si todavía se puede. Los clientes nunca ven topes ni conteos.
create or replace function public.receipt_scan_take(p_company uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_month text := to_char(now() at time zone 'America/Chicago', 'YYYY-MM');
  v_on boolean; v_all_cap int; v_co_cap int; v_all int; v_used int;
begin
  if not public.sales_can(p_company) then raise exception 'not allowed'; end if;
  select scan_enabled, scan_monthly_cap, scan_company_cap into v_on, v_all_cap, v_co_cap from platform_settings where id = 1;
  v_on := coalesce(v_on, true); v_all_cap := coalesce(v_all_cap, 950); v_co_cap := coalesce(v_co_cap, 100);
  if not v_on or v_all_cap = 0 or v_co_cap = 0 then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  select coalesce(sum(scans), 0) into v_all from receipt_scan_usage where month = v_month;
  if v_all >= v_all_cap then return jsonb_build_object('ok', false, 'reason', 'cap'); end if;
  insert into receipt_scan_usage (company_id, month) values (p_company, v_month) on conflict do nothing;
  update receipt_scan_usage set scans = scans + 1, updated_at = now()
   where company_id = p_company and month = v_month and scans < v_co_cap returning scans into v_used;
  if v_used is null then return jsonb_build_object('ok', false, 'reason', 'limit'); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.receipt_scan_take(uuid) from public, anon;
grant execute on function public.receipt_scan_take(uuid) to authenticated;

-- ---------- Ganancia del trabajo: cuenta los gastos ligados al TRABAJO o a su factura (sin contar doble) ----------
create or replace function public.job_profit(p_job uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare j jobs; inv sales_docs; v_lines numeric; v_rev numeric; v_src text; v_mat numeric; v_labor numeric := 0;
  v_people jsonb; v_missing int := 0; v_salaried int := 0; v_exp numeric := 0; v_exp_n int := 0;
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if coalesce(public.inv_role(j.company_id), '') not in ('owner', 'manager') then raise exception 'NO_ACCESS'; end if;

  if j.invoice_id is not null then select * into inv from sales_docs where id = j.invoice_id and status <> 'void'; end if;
  select coalesce(sum(amount), 0) into v_lines from job_lines where job_id = p_job;
  if inv.id is not null then v_rev := coalesce(inv.total, 0) - coalesce(inv.tax_amount, 0); v_src := 'invoice';
  elsif v_lines > 0 then v_rev := v_lines; v_src := 'lines';
  elsif coalesce(j.estimated_total, 0) > 0 then v_rev := j.estimated_total; v_src := 'estimate';
  else v_rev := 0; v_src := 'none'; end if;

  select coalesce(sum(l.quantity * coalesce(i.cost_price, 0)), 0) into v_mat
  from job_lines l join items i on i.id = l.item_id where l.job_id = p_job and l.kind = 'material';

  with people as (
    select t.user_id,
           coalesce((select sum(extract(epoch from (coalesce(e.ended_at, now()) - e.started_at)) / 3600)
                     from tech_time_entries e where e.job_id = p_job and e.user_id = t.user_id and e.kind = 'on_site'), 0) as hours,
           coalesce((select sum(extract(epoch from (coalesce(e.ended_at, now()) - e.started_at)) / 3600)
                     from tech_time_entries e where e.job_id = p_job and e.user_id = t.user_id and e.kind = 'travel'), 0) as travel
    from job_visits v join job_visit_techs t on t.visit_id = v.id
    where v.job_id = p_job and v.status <> 'cancelled' group by t.user_id
  ),
  cost as (
    select p.user_id, p.hours, p.travel, pr.pay_type, pr.rate,
           round((case pr.pay_type when 'hourly' then p.hours * pr.rate when 'per_job' then pr.rate
                                   when 'percent' then v_rev * pr.rate / 100 else 0 end)::numeric, 2) as cost
    from people p left join member_pay_rates pr on pr.company_id = j.company_id and pr.user_id = p.user_id
  )
  select coalesce(sum(c.cost), 0), count(*) filter (where c.pay_type is null), count(*) filter (where c.pay_type = 'salary'),
         coalesce(jsonb_agg(jsonb_build_object('user_id', c.user_id, 'name', public.job_member_name(c.user_id),
           'hours', round(c.hours::numeric, 2), 'travel', round(c.travel::numeric, 2), 'pay_type', c.pay_type, 'rate', c.rate, 'cost', c.cost)
           order by c.cost desc), '[]'::jsonb)
  into v_labor, v_missing, v_salaried, v_people from cost c;

  -- Paso 11.4: gastos ligados al trabajo (recibos escaneados) o a su factura; cada gasto cuenta una sola vez
  begin
    execute 'select coalesce(sum(amount), 0), count(*) from expenses where company_id = $1 and (job_id = $2 or ($3 is not null and doc_id = $3))'
      into v_exp, v_exp_n using j.company_id, p_job, inv.id;
  exception when undefined_table or undefined_column then v_exp := 0; v_exp_n := 0;
  end;

  return jsonb_build_object(
    'revenue', v_rev, 'revenue_source', v_src, 'tax', coalesce(inv.tax_amount, 0),
    'invoice_number', inv.number, 'invoice_status', inv.status, 'collected', coalesce(inv.amount_paid, 0),
    'materials', round(v_mat, 2), 'labor', v_labor, 'people', v_people, 'missing_rates', v_missing, 'salaried', v_salaried,
    'expenses', round(v_exp, 2), 'expenses_count', v_exp_n,
    'profit', round(v_rev - v_mat - v_labor - v_exp, 2), 'status', j.status);
end $function$;
