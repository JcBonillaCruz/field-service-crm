-- =====================================================================
-- Paso V.9 · Inicio en UNA llamada (antes unas 20 consultas del servidor cada vez que se abría).
-- Junta: avisos de trabajos, inventario, facturas, planes, cotizaciones y permisos + ingresos sumados por día + el mes en curso.
-- security invoker: las tablas se leen con los permisos de cada persona, igual que antes. Las funciones que ya revisan el permiso lo siguen revisando.
-- Los ingresos ya vienen sumados por día (antes viajaba todo el historial y se cortaba en 1000 filas).
-- Sin este SQL la app sigue con las consultas de siempre.
-- =====================================================================
create or replace function public.home_page(p_company uuid, p_finance boolean, p_inventory boolean, p_quotes boolean, p_today date, p_from date) returns jsonb
language plpgsql volatile security invoker set search_path = public as $$
declare
  v_digest jsonb; v_plans jsonb; v_fin jsonb; v_money jsonb;
  v_rev date := least(date_trunc('year', p_today)::date, p_today - 7);
begin
  begin v_plans := public.maintenance_plans_list(p_company); exception when others then v_plans := '[]'::jsonb; end;
  if p_finance then
    -- Los gastos que se repiten (renta, seguro…) y ya tocan se crean antes de sumar
    begin perform public.recurring_expenses_run(p_company, p_today); exception when others then null; end;
    begin v_digest := public.get_company_notifications_digest(p_company); exception when others then v_digest := null; end;
    begin v_fin := public.financing_list(p_company); exception when others then v_fin := null; end;
    select jsonb_build_object(
      'invoices', coalesce((select jsonb_agg(jsonb_build_object('date', x.d, 'amount', x.a)) from (select doc_date d, sum(total) a from sales_docs where company_id = p_company and kind::text = 'invoice' and status::text not in ('draft','void') and doc_date >= v_rev group by doc_date) x), '[]'),
      'payments', coalesce((select jsonb_agg(jsonb_build_object('date', x.d, 'amount', x.a)) from (select d, sum(a) a from (
          select paid_on d, amount a from sales_payments where company_id = p_company and kind::text = 'payment' and paid_on >= v_rev
          union all select income_date, amount from other_income where company_id = p_company and income_date >= v_rev) y group by d) x), '[]'),
      'expenses', coalesce((select jsonb_agg(jsonb_build_object('date', x.d, 'amount', x.a)) from (select expense_date d, sum(amount) a from expenses where company_id = p_company and expense_date >= v_rev group by expense_date) x), '[]'),
      'open', coalesce((select jsonb_agg(jsonb_build_object('due', x.d, 'balance', x.b)) from (select coalesce(due_date, doc_date) d, sum(round(total - amount_paid - written_off, 2)) b from sales_docs
          where company_id = p_company and kind::text = 'invoice' and status::text not in ('draft','void','written_off') and round(total - amount_paid - written_off, 2) > 0 group by 1) x), '[]'),
      'rep_payments', coalesce((select jsonb_agg(jsonb_build_object('amount', amount, 'paid_on', paid_on, 'invoice_id', invoice_id) order by paid_on, id) from sales_payments where company_id = p_company and kind::text = 'payment' and paid_on between p_from and (date_trunc('month', p_today) + interval '1 month - 1 day')::date), '[]'),
      'rep_docs', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'total', d.total, 'tax_amount', d.tax_amount)) from sales_docs d where d.company_id = p_company and d.kind::text = 'invoice' and d.tax_amount > 0
          and d.id in (select invoice_id from sales_payments where company_id = p_company and kind::text = 'payment' and paid_on >= p_from)), '[]'),
      'rep_income', coalesce((select jsonb_agg(jsonb_build_object('amount', amount, 'income_date', income_date, 'category', category) order by income_date, id) from other_income where company_id = p_company and income_date between p_from and (date_trunc('month', p_today) + interval '1 month - 1 day')::date), '[]'),
      'rep_expenses', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'amount', amount, 'expense_date', expense_date, 'category', category, 'cost_type', cost_type, 'doc_id', doc_id, 'customer_id', customer_id) order by expense_date, id) from expenses where company_id = p_company and expense_date between p_from and (date_trunc('month', p_today) + interval '1 month - 1 day')::date), '[]'),
      'rep_finpays', coalesce((select jsonb_agg(jsonb_build_object('expense_id', f.expense_id, 'purchase_id', f.purchase_id)) from financing_payments f join expenses e on e.id = f.expense_id where f.company_id = p_company and e.expense_date >= p_from), '[]'),
      'financing', v_fin
    ) into v_money;
  end if;
  return jsonb_build_object(
    'jobs', coalesce((select jsonb_agg(to_jsonb(x)) from (select id, job_id, kind, title, body, created_at from job_alerts where company_id = p_company and resolved_at is null order by created_at desc limit 30) x), '[]'),
    'stock', case when p_inventory then coalesce((select jsonb_agg(to_jsonb(x)) from (select a.id, a.qty, a.min_qty, a.created_at, a.item_id,
        (select jsonb_build_object('name', i.name) from items i where i.id = a.item_id) items, (select jsonb_build_object('name', l.name) from inventory_locations l where l.id = a.location_id) inventory_locations
        from inventory_alerts a where a.company_id = p_company and a.resolved_at is null order by a.created_at desc limit 30) x), '[]') else '[]' end,
    'digest', v_digest, 'plans', v_plans,
    'quotes', case when p_quotes then coalesce((select jsonb_agg(to_jsonb(x)) from (select q.id, q.number, q.customer_name, q.total, q.status, q.doc_date, q.expiry_date, q.sent_at, q.viewed_at, q.accepted_at, q.declined_at, q.updated_at,
        (q.status::text = 'accepted' and exists (select 1 from jobs j where j.quote_id = q.id and j.cancelled_at is null)) as has_job
        from sales_docs q where q.company_id = p_company and q.kind::text = 'quote' and q.status::text in ('sent','viewed','accepted','declined') order by q.updated_at desc limit 400) x), '[]') else '[]' end,
    'permits', coalesce((select jsonb_agg(to_jsonb(x)) from (select c.id, c.job_id, c.project_id, c.status, c.number, c.city, c.inspect_on, c.updated_at,
        (select jsonb_build_object('number', j.number, 'customer_name', j.customer_name, 'title', j.title, 'cancelled_at', j.cancelled_at) from jobs j where j.id = c.job_id) jobs,
        (select jsonb_build_object('name', p.name, 'status', p.status) from construction_projects p where p.id = c.project_id) construction_projects
        from city_permits c where c.company_id = p_company and c.status::text in ('failed','scheduled') limit 200) x), '[]'),
    'money', v_money);
end $$;
revoke all on function public.home_page(uuid, boolean, boolean, boolean, date, date) from public, anon;
grant execute on function public.home_page(uuid, boolean, boolean, boolean, date, date) to authenticated;
