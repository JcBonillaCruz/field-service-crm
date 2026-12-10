-- =====================================================================
-- Paso C.4 — Cotización por etapas (módulo Construcción)
--  * sales_docs.staged = la cotización por etapas: plantilla, inicio planeado, etapas
--      (nombre, incluye, no incluye, cantidades, quién, días, % avance, precio) y calendario de pagos.
--    Las partidas de siempre (sales_lines) se escriben solas: una por etapa → misma plantilla PDF.
--  * construction_quote_costs = lo interno "Solo tú" (mano de obra, materiales, subcontratistas):
--    solo dueño y manager.
--  * Al aceptar y firmar (enlace del cliente o "Marcar aceptada" en la oficina) se crea el
--    PROYECTO con sus etapas y pagos, y la FACTURA DEL PAGO 1 (al firmar) en borrador.
-- Seguro de correr más de una vez.
-- =====================================================================

alter table public.sales_docs add column if not exists staged jsonb;

-- ---------- Costos internos de la cotización (solo dueño y manager) ----------
create table if not exists public.construction_quote_costs (
  quote_id uuid primary key references public.sales_docs(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  total_cost numeric(14,2) not null default 0 check (total_cost >= 0),
  updated_at timestamptz not null default now()
);
alter table public.construction_quote_costs enable row level security;
drop policy if exists construction_quote_costs_all on public.construction_quote_costs;
create policy construction_quote_costs_all on public.construction_quote_costs for all
  using (exists (select 1 from public.company_members m where m.company_id = construction_quote_costs.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager')))
  with check (exists (select 1 from public.company_members m where m.company_id = construction_quote_costs.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager'))
    and exists (select 1 from public.sales_docs d where d.id = quote_id and d.company_id = construction_quote_costs.company_id));

-- ---------- Factura de avance: versión interna (sin revisar permisos) ----------
create or replace function public._construction_progress_invoice(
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
  if pr.id is null then raise exception 'project not found'; end if;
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
revoke all on function public._construction_progress_invoice(uuid, text, numeric, int, int, numeric, text, text, jsonb, text) from public, anon, authenticated;

-- La de la app (oficina) revisa que el usuario sea de la empresa y usa la interna
create or replace function public.construction_progress_invoice(
  p_project uuid, p_payment text, p_amount numeric, p_n int, p_count int, p_percent numeric,
  p_range text, p_stages text, p_progress jsonb, p_actor text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare cid uuid;
begin
  select company_id into cid from public.construction_projects where id = p_project;
  if cid is null or not public.sales_can(cid) then raise exception 'not allowed'; end if;
  return public._construction_progress_invoice(p_project, p_payment, p_amount, p_n, p_count, p_percent, p_range, p_stages, p_progress, p_actor);
end $$;
revoke all on function public.construction_progress_invoice(uuid, text, numeric, int, int, numeric, text, text, jsonb, text) from public, anon;
grant execute on function public.construction_progress_invoice(uuid, text, numeric, int, int, numeric, text, text, jsonb, text) to authenticated;

-- ---------- Cotización por etapas aceptada → proyecto + factura del Pago 1 ----------
create or replace function public._construction_quote_project(p_quote uuid, p_actor text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  q public.sales_docs; proj uuid; st jsonb := '[]'::jsonb; pays jsonb := '[]'::jsonb; s jsonb; p jsonb;
  cur date; d0 date; ln int; pkind text; tpl uuid; nm text; cost numeric; pnum int;
  ord jsonb; total numeric; psum numeric; used numeric := 0; amt numeric; prev int := -1; si int; i int := 0; cnt int;
  snap_pays jsonb := '[]'::jsonb; snap_st jsonb; first_id text; first_pct numeric; first_amt numeric; first_sign boolean := false;
  actor text := coalesce(nullif(trim(p_actor), ''), 'BrightPro');
begin
  select * into q from public.sales_docs where id = p_quote and kind = 'quote';
  if q.id is null or q.staged is null or jsonb_typeof(q.staged->'stages') <> 'array' then return null; end if;
  if q.status not in ('accepted', 'invoiced', 'paid') then return null; end if;
  if coalesce((q.staged->>'auto_project')::boolean, true) = false then return null; end if;
  -- Ya tiene su proyecto: no se repite
  select id into proj from public.construction_projects where quote_id = q.id limit 1;
  if proj is not null then return proj; end if;
  if jsonb_array_length(q.staged->'stages') = 0 then return null; end if;

  -- Inicio planeado (si ya pasó, hoy)
  d0 := case when coalesce(q.staged->>'start_date', '') ~ '^\d{4}-\d{2}-\d{2}$' then (q.staged->>'start_date')::date else null end;
  cur := greatest(coalesce(d0, current_date), current_date);
  for s in select value from jsonb_array_elements(q.staged->'stages') loop
    ln := greatest(1, coalesce(round((s->>'days')::numeric), 1)::int);
    st := st || jsonb_build_array(jsonb_build_object(
      'id', s->>'id', 'name', coalesce(s->>'name', ''),
      'includes', concat_ws(E'\n', nullif(s->>'includes', ''), nullif((select string_agg(coalesce(x->>'t', '') || case when coalesce(x->>'q', '') <> '' then ' (' || (x->>'q') || ')' else '' end, E'\n')
        from jsonb_array_elements(case when jsonb_typeof(s->'scope') = 'array' then s->'scope' else '[]'::jsonb end) x where coalesce(x->>'t', '') <> ''), '')),
      'excludes', coalesce(s->>'excludes', ''), 'who', coalesce(s->>'who', 'us'),
      'days', ln, 'weight', coalesce((s->>'weight')::numeric, 0),
      'status', 'wait', 'progress', 0, 'start', to_char(cur, 'YYYY-MM-DD'), 'end', to_char(cur + ln - 1, 'YYYY-MM-DD'),
      'crew', '', 'note', '', 'done_at', null));
    cur := cur + ln;
  end loop;
  for p in select value from jsonb_array_elements(coalesce(q.staged->'payments', '[]'::jsonb)) loop
    pays := pays || jsonb_build_array(jsonb_build_object(
      'id', p->>'id', 'percent', coalesce((p->>'percent')::numeric, 0),
      'trigger', case when p->>'trigger' = 'stage' and exists (select 1 from jsonb_array_elements(st) e where e->>'id' = p->>'stage_id') then 'stage' else 'sign' end,
      'stage_id', case when p->>'trigger' = 'stage' and exists (select 1 from jsonb_array_elements(st) e where e->>'id' = p->>'stage_id') then p->>'stage_id' else null end,
      'paid_at', null, 'paid_amount', 0, 'invoice_id', null));
  end loop;

  pkind := coalesce(q.staged->>'kind', 'remodeling');
  if pkind not in ('construction', 'remodeling', 'painting', 'cabinets', 'roofing', 'flooring', 'other') then pkind := 'remodeling'; end if;
  select id into tpl from public.construction_templates where id::text = q.staged->>'template_id' and company_id = q.company_id;
  nm := left(coalesce(nullif(trim(q.project_name), ''), nullif(trim(q.subject), ''), 'Project · ' || coalesce(q.customer_name, q.number)), 200);

  insert into public.construction_projects (company_id, name, customer_id, address_id, template_id, quote_id, kind, status, reference,
    start_date, end_date, contract_amount, notes, stages, payments)
  values (q.company_id, nm, q.customer_id, q.address_id, tpl, q.id, pkind, 'active', coalesce(nullif(q.reference, ''), nullif(q.order_number, '')),
    greatest(coalesce(d0, current_date), current_date), cur - 1, round(coalesce(q.total, 0), 2), q.notes, st, pays)
  returning id, number into proj, pnum;

  -- Costo estimado (interno) = lo que se calculó en la cotización
  select total_cost into cost from public.construction_quote_costs where quote_id = q.id;
  if coalesce(cost, 0) > 0 then
    insert into public.construction_project_costs (project_id, company_id, est_cost) values (proj, q.company_id, round(cost, 2))
      on conflict (project_id) do update set est_cost = excluded.est_cost, updated_at = now();
  end if;

  update public.sales_docs set construction_project_id = proj where id = q.id;
  insert into public.sales_activity (company_id, entity, entity_id, message, actor_name) values
    (q.company_id, 'quote', q.id, 'Project P-' || lpad(pnum::text, 4, '0') || ' created from this quote', actor);

  -- Factura del Pago 1 (si el primer pago es "al firmar"): misma lógica de la pantalla (orden: al firmar primero, luego por etapa)
  total := round(coalesce(q.total, 0), 2);
  select coalesce(sum((v->>'percent')::numeric), 0), count(*) into psum, cnt from jsonb_array_elements(pays) v;
  if cnt = 0 or total <= 0 then return proj; end if;
  select jsonb_agg(v order by k, o) into ord from (
    select v, o, case when v->>'trigger' = 'sign' then -1
      else coalesce((select (e.o2 - 1)::int from jsonb_array_elements(st) with ordinality e(x, o2) where e.x->>'id' = v->>'stage_id'), 0) end as k
    from jsonb_array_elements(pays) with ordinality t(v, o)) z;
  for p in select value from jsonb_array_elements(ord) loop
    i := i + 1;
    amt := case when i = cnt and abs(psum - 100) < 0.01 then round(total - used, 2) else round(total * coalesce((p->>'percent')::numeric, 0) / 100, 2) end;
    used := round(used + amt, 2);
    snap_st := '[]'::jsonb;
    if p->>'trigger' = 'stage' then
      select (e.o2 - 1)::int into si from jsonb_array_elements(st) with ordinality e(x, o2) where e.x->>'id' = p->>'stage_id';
      select coalesce(jsonb_agg(jsonb_build_object('n', e.o2, 'name', e.x->>'name', 'status', 'wait', 'progress', 0, 'done_at', null) order by e.o2), '[]'::jsonb)
        into snap_st from jsonb_array_elements(st) with ordinality e(x, o2) where (e.o2 - 1) > prev and (e.o2 - 1) <= si;
      prev := si;
    end if;
    snap_pays := snap_pays || jsonb_build_array(jsonb_build_object('id', p->>'id', 'n', i, 'percent', coalesce((p->>'percent')::numeric, 0), 'amount', amt,
      'sign', p->>'trigger' <> 'stage', 'paid_at', null, 'paid_amount', 0, 'stages', snap_st));
    if i = 1 then first_id := p->>'id'; first_pct := coalesce((p->>'percent')::numeric, 0); first_amt := amt; first_sign := p->>'trigger' <> 'stage'; end if;
  end loop;
  if first_sign and first_amt > 0 then
    perform public._construction_progress_invoice(proj, first_id, first_amt, 1, cnt, first_pct, '', '',
      jsonb_build_object('v', 1, 'code', 'P-' || lpad(pnum::text, 4, '0'), 'name', nm, 'pct', 0, 'current', first_id,
        'contract', total, 'change_orders', 0, 'payments', snap_pays), actor);
  end if;
  return proj;
end $$;
revoke all on function public._construction_quote_project(uuid, text) from public, anon, authenticated;

-- La de la app (oficina "Marcar aceptada"): revisa que el usuario sea de la empresa
create or replace function public.construction_quote_project(p_quote uuid, p_actor text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare cid uuid;
begin
  select company_id into cid from public.sales_docs where id = p_quote;
  if cid is null or not public.sales_can(cid) then raise exception 'not allowed'; end if;
  return public._construction_quote_project(p_quote, p_actor);
end $$;
revoke all on function public.construction_quote_project(uuid, text) from public, anon;
grant execute on function public.construction_quote_project(uuid, text) to authenticated;

-- ---------- El cliente acepta desde el enlace: anticipo (C.0) + proyecto por etapas (C.4) ----------
create or replace function public.public_quote_respond(tok text, accept boolean, sig text default null::text, signer text default null::text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare d public.sales_docs; allowed boolean;
begin
  select * into d from public.sales_docs where share_token = tok and kind = 'quote';
  if d.id is null then return 'not_found'; end if;
  select coalesce((p.quote_settings->>'allow_customer_respond')::boolean, true) into allowed
    from public.sales_prefs p where p.company_id = d.company_id;
  if not coalesce(allowed, true) then return 'not_allowed'; end if;
  if d.status not in ('sent', 'viewed', 'draft') then return 'closed'; end if;
  if accept and (coalesce(length(sig), 0) < 100 or coalesce(length(trim(signer)), 0) < 2) then return 'signature_required'; end if;
  if length(coalesce(sig, '')) > 400000 then return 'signature_too_big'; end if;
  update public.sales_docs set status = case when accept then 'accepted' else 'declined' end,
    accepted_at = case when accept then now() else accepted_at end,
    declined_at = case when accept then declined_at else now() end,
    signature_data = case when accept then sig else signature_data end,
    signed_name = case when accept then trim(signer) else signed_name end,
    signed_at = case when accept then now() else signed_at end,
    updated_at = now()
  where id = d.id;
  insert into public.sales_activity (company_id, entity, entity_id, message, detail, actor_name)
    values (d.company_id, 'quote', d.id,
      case when accept then 'Quote accepted and signed by the customer' else 'Quote declined by the customer' end,
      case when accept then 'Signed by ' || trim(signer) else null end, coalesce(nullif(trim(signer), ''), 'Customer'));
  -- Paso C.0: factura del anticipo lista para cobrar
  if accept then
    begin
      perform public._quote_deposit_invoice(d.id, 'Customer');
    exception when others then null; -- si algo falla, la aceptación queda igual
    end;
    -- Paso C.4: cotización por etapas → proyecto + factura del Pago 1 (borrador)
    begin
      perform public._construction_quote_project(d.id, 'Customer');
    exception when others then null;
    end;
  end if;
  return case when accept then 'accepted' else 'declined' end;
end $function$;
