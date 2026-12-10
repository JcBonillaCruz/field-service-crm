-- =====================================================================
-- Paso C.3 — Pagos por etapa + factura de avance (módulo Construcción)
--  * La factura de avance es una factura normal (misma plantilla PDF de siempre)
--    que además lleva el bloque "Project progress" (foto del avance al crearla).
--  * Se crea desde la tarjeta del pago (teal = listo para cobrar) en el Proyecto.
--  * Al cobrarla (pago manual, Stripe, lo que sea) el pago del proyecto queda verde
--    solo: payments[].paid_at / paid_amount / invoice_id.
--  * Si la factura se anula o se borra, el pago vuelve a quedar listo para cobrar.
-- Seguro de correr más de una vez.
-- =====================================================================

alter table public.sales_docs add column if not exists construction_project_id uuid references public.construction_projects(id) on delete set null;
alter table public.sales_docs add column if not exists construction_payment_id text;
alter table public.sales_docs add column if not exists progress jsonb;
create index if not exists sales_docs_construction_idx on public.sales_docs (construction_project_id) where construction_project_id is not null;

-- ---------- Crear (o devolver) la factura de avance de un pago ----------
-- p_progress = foto del avance que sale en el PDF (la arma la app con la misma lógica de la pantalla)
create or replace function public.construction_progress_invoice(
  p_project uuid, p_payment text, p_amount numeric, p_n int, p_count int, p_percent numeric,
  p_range text, p_stages text, p_progress jsonb, p_actor text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  pr public.construction_projects; p public.sales_prefs; c record; inv uuid; num text; es boolean;
  bill jsonb; site jsonb; mails text[]; terms text; due date; amt numeric; code text; nm text; ds text; subj text; pos int;
begin
  select * into pr from public.construction_projects where id = p_project;
  if pr.id is null or not public.sales_can(pr.company_id) then raise exception 'not allowed'; end if;
  select ordinality - 1 into pos from jsonb_array_elements(pr.payments) with ordinality e(v, ordinality) where e.v->>'id' = p_payment;
  if pos is null then raise exception 'payment not found'; end if;

  -- Ya tiene su factura (que no esté anulada): se devuelve; si sigue en borrador se refresca el avance
  select id into inv from public.sales_docs
    where construction_project_id = pr.id and construction_payment_id = p_payment and kind = 'invoice' and status <> 'void'
    order by created_at desc limit 1;
  if inv is not null then
    update public.sales_docs set progress = p_progress where id = inv and status = 'draft' and p_progress is not null;
    update public.construction_projects set payments = jsonb_set(payments, array[pos::text, 'invoice_id'], to_jsonb(inv::text)) where id = pr.id;
    return inv;
  end if;

  amt := round(coalesce(p_amount, 0), 2);
  if amt <= 0 then raise exception 'amount must be positive'; end if;

  select cu.display_name, cu.email, cu.payment_terms, cu.language into c from public.customers cu where cu.id = pr.customer_id;
  es := coalesce(c.language, '') ~* '^\s*(es([-_].*)?|spa(nish)?|espa[ñn]ol)\s*$';
  select jsonb_build_object('label', a.label, 'street', a.street, 'unit', a.unit, 'city', a.city, 'state', a.state, 'zip', a.zip, 'country', a.country)
    into bill from public.customer_addresses a where a.customer_id = pr.customer_id order by a.is_primary desc nulls last, a.created_at limit 1;
  select jsonb_build_object('label', a.label, 'street', a.street, 'unit', a.unit, 'city', a.city, 'state', a.state, 'zip', a.zip, 'country', a.country)
    into site from public.customer_addresses a where a.id = pr.address_id;
  select array_agg(x) into mails from (
    select e.email as x from public.customer_emails e where e.customer_id = pr.customer_id and coalesce(e.email, '') <> '' order by e.is_primary desc nulls last, e.position limit 1
  ) z;
  if mails is null and coalesce(c.email, '') <> '' then mails := array[c.email]; end if;
  terms := coalesce(nullif(c.payment_terms, ''), 'Due on Receipt');
  due := case when terms ~ '^Net \d+$' then current_date + substring(terms from '\d+')::int else current_date end;

  insert into public.sales_prefs (company_id) values (pr.company_id) on conflict (company_id) do nothing;
  update public.sales_prefs set invoice_next = invoice_next + 1 where company_id = pr.company_id returning * into p;
  num := p.invoice_prefix || lpad((p.invoice_next - 1)::text, 6, '0');
  code := 'P-' || lpad(pr.number::text, 4, '0');

  if es then
    nm := 'Pago ' || p_n || ' de ' || p_count || ' — ' || trim_scale(p_percent)::text || '% del contrato';
    ds := code || ' · ' || pr.name || E'\n' || case when coalesce(p_range, '') = '' then 'Al firmar el contrato'
      else 'Etapas ' || p_range || ' terminadas' || case when coalesce(p_stages, '') <> '' then ': ' || p_stages else '' end end;
    subj := 'Factura de avance · Pago ' || p_n || ' de ' || p_count || ' — ' || pr.name;
  else
    nm := 'Payment ' || p_n || ' of ' || p_count || ' — ' || trim_scale(p_percent)::text || '% of contract';
    ds := code || ' · ' || pr.name || E'\n' || case when coalesce(p_range, '') = '' then 'Due on contract signing'
      else 'Stages ' || p_range || ' complete' || case when coalesce(p_stages, '') <> '' then ': ' || p_stages else '' end end;
    subj := 'Progress invoice · Payment ' || p_n || ' of ' || p_count || ' — ' || pr.name;
  end if;

  insert into public.sales_docs (company_id, kind, number, customer_id, customer_name, emails, billing_address, site_address, address_id,
    reference, order_number, doc_date, payment_terms, due_date, subject, status, discount_value, discount_type, tax_name, tax_rate, tax_amount,
    shipping, adjustment, adjustment_label, subtotal, total, quote_id, created_by_name, tax_mode, tax_breakdown,
    construction_project_id, construction_payment_id, progress)
  values (pr.company_id, 'invoice', num, pr.customer_id, coalesce(c.display_name, ''), coalesce(mails, '{}'), bill, site, pr.address_id,
    code, nullif(pr.reference, ''), current_date, terms, due, subj, 'draft', 0, 'flat', null, 0, 0,
    0, 0, 'Adjustment', amt, amt, pr.quote_id, coalesce(nullif(trim(p_actor), ''), 'BrightPro'), 'none', '[]'::jsonb,
    pr.id, p_payment, p_progress)
  returning id into inv;

  insert into public.sales_lines (company_id, doc_id, position, name, description, quantity, rate, discount, discount_type, amount, tax_rate, tax_amount)
  values (pr.company_id, inv, 0, nm, ds, 1, amt, 0, 'flat', amt, 0, 0);

  update public.construction_projects set payments = jsonb_set(payments, array[pos::text, 'invoice_id'], to_jsonb(inv::text)) where id = pr.id;

  insert into public.sales_activity (company_id, entity, entity_id, message, actor_name) values
    (pr.company_id, 'invoice', inv, 'Progress invoice created from project ' || code || ' (payment ' || p_n || ' of ' || p_count || ')', coalesce(nullif(trim(p_actor), ''), 'BrightPro'));
  return inv;
end $$;
revoke all on function public.construction_progress_invoice(uuid, text, numeric, int, int, numeric, text, text, jsonb, text) from public, anon;
grant execute on function public.construction_progress_invoice(uuid, text, numeric, int, int, numeric, text, text, jsonb, text) to authenticated;

-- ---------- Cobrada / anulada / borrada → el pago del proyecto se pone al día solo ----------
create or replace function public.construction_invoice_sync()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare d public.sales_docs; gone boolean; paid boolean; pos int; cur jsonb;
begin
  d := case when tg_op = 'DELETE' then old else new end;
  if d.construction_project_id is null or d.construction_payment_id is null then return null; end if;
  select ordinality - 1, e.v into pos, cur from public.construction_projects pr, jsonb_array_elements(pr.payments) with ordinality e(v, ordinality)
    where pr.id = d.construction_project_id and e.v->>'id' = d.construction_payment_id;
  if pos is null then return null; end if;
  -- Solo si este pago apunta a esta factura (o a ninguna)
  if coalesce(cur->>'invoice_id', '') not in ('', d.id::text) then return null; end if;

  gone := tg_op = 'DELETE' or d.status = 'void';
  paid := not gone and coalesce(d.total, 0) > 0 and round(coalesce(d.total, 0) - coalesce(d.amount_paid, 0) - coalesce(d.written_off, 0), 2) <= 0;

  update public.construction_projects set payments = jsonb_set(payments, array[pos::text],
    cur || jsonb_build_object(
      'invoice_id', case when gone then null else d.id::text end,
      'paid_at', case when paid then coalesce(cur->>'paid_at', to_char(now() at time zone 'America/Chicago', 'YYYY-MM-DD')) else null end,
      'paid_amount', case when gone then 0 else coalesce(d.amount_paid, 0) end))
  where id = d.construction_project_id;
  return null;
end $$;

drop trigger if exists construction_invoice_sync on public.sales_docs;
create trigger construction_invoice_sync after update of status, amount_paid, written_off, total or delete on public.sales_docs
  for each row execute function public.construction_invoice_sync();
