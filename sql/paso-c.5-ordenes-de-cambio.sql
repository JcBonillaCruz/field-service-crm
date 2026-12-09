-- =====================================================================
-- Paso C.5 · Órdenes de cambio (pantalla 7 del diseño aprobado) — módulo Construcción
--  * Una orden de cambio (CO-0001…) es una cotización de siempre (misma plantilla PDF, mismo enlace,
--    misma firma y mismo historial) con sales_docs.change_order lleno y ligada al proyecto.
--      change_order = {v, title, stage_id, stage_name, details[{label,value}], options[{id,title,desc,price,pick}],
--                      chosen, billing ('next' | 'separate' | 'spread'), extra_days, lines[{name,kind,qty,rate}],
--                      applied_at, invoice_id}
--  * Solo las órdenes FIRMADAS (aceptadas) se suman al contrato: _construction_co_apply las aplica una sola vez:
--      next     → se suma al siguiente pago que falta cobrar (si ya tiene factura en borrador, se le agrega el renglón)
--      spread   → se reparte en los pagos que faltan (según su %)
--      separate → factura aparte en borrador con las partidas de la orden
--      días extra → la etapa afectada dura más y las siguientes se recorren
--  * El cliente escoge la opción (A/B/C) al firmar: public_co_choose deja esa opción como la orden.
--  * construction_co_costs: costos internos de la orden ("Solo tú"): solo dueño y manager.
-- Seguro de correr más de una vez.
-- =====================================================================

alter table public.sales_docs add column if not exists change_order jsonb;
create index if not exists sales_docs_change_order_idx on public.sales_docs (construction_project_id) where change_order is not null;
alter table public.construction_projects add column if not exists change_orders_total numeric(14,2) not null default 0;
alter table public.construction_projects add column if not exists change_orders jsonb not null default '[]'::jsonb;

-- ---------- Costos internos de cada orden (solo dueño y manager) ----------
create table if not exists public.construction_co_costs (
  doc_id uuid primary key references public.sales_docs(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  data jsonb not null default '[]'::jsonb,
  total_cost numeric(14,2) not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.construction_co_costs enable row level security;
drop policy if exists construction_co_costs_all on public.construction_co_costs;
create policy construction_co_costs_all on public.construction_co_costs for all
  using (exists (select 1 from public.company_members m where m.company_id = construction_co_costs.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager')))
  with check (exists (select 1 from public.company_members m where m.company_id = construction_co_costs.company_id
    and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'manager'))
    and exists (select 1 from public.sales_docs d where d.id = doc_id and d.company_id = construction_co_costs.company_id));

-- ---------- Aplicar una orden firmada al proyecto (interna, una sola vez) ----------
create or replace function public._construction_co_apply(p_doc uuid, p_actor text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  d public.sales_docs; co jsonb; pr public.construction_projects; amt numeric; bill text; pays jsonb; entry jsonb;
  open_pos int[]; tot_pct numeric; share numeric; used numeric := 0; k int; pos int; inv uuid; num text; p public.sales_prefs;
  stage_i int; xdays int; es boolean; lbl text; touched jsonb := '[]'::jsonb; actor text := coalesce(nullif(trim(p_actor), ''), 'BrightPro');
begin
  select * into d from public.sales_docs where id = p_doc for update;
  if d.id is null or d.change_order is null or d.construction_project_id is null then return null; end if;
  if d.status not in ('accepted', 'invoiced', 'paid') then return null; end if;
  co := d.change_order;
  if coalesce(co->>'applied_at', '') <> '' then return d.construction_project_id; end if;
  select * into pr from public.construction_projects where id = d.construction_project_id for update;
  if pr.id is null then return null; end if;

  amt := round(coalesce(d.total, 0), 2);
  bill := coalesce(nullif(co->>'billing', ''), 'next');
  select coalesce(cu.language, '') ~* '^\s*(es([-_].*)?|spa(nish)?|espa[ñn]ol)\s*$' into es from public.customers cu where cu.id = d.customer_id;
  lbl := case when coalesce(es, false) then 'Orden de cambio ' else 'Change order ' end || d.number || ' — ' || coalesce(nullif(co->>'title', ''), d.subject, '');
  pays := pr.payments;

  -- Pagos que todavía se pueden tocar: sin cobrar y sin factura (o con factura en borrador), en el orden de la pantalla
  select array_agg(o.pos order by o.sk, o.pos) into open_pos from (
    select (e.ord - 1)::int as pos,
      case when e.v->>'trigger' = 'sign' then -1
        else coalesce((select s.ord from jsonb_array_elements(pr.stages) with ordinality s(v, ord) where s.v->>'id' = e.v->>'stage_id'), 9999) end as sk
    from jsonb_array_elements(pays) with ordinality e(v, ord)
    where coalesce(e.v->>'paid_at', '') = ''
      and (coalesce(e.v->>'invoice_id', '') = '' or exists (select 1 from public.sales_docs x where x.id::text = e.v->>'invoice_id' and x.status = 'draft'))
  ) o;

  if amt > 0 and bill <> 'separate' and open_pos is not null then
    if bill = 'spread' then
      select sum(coalesce((pays->k2->>'percent')::numeric, 0)) into tot_pct from unnest(open_pos) k2;
    end if;
    for k in 1 .. array_length(open_pos, 1) loop
      pos := open_pos[k];
      if bill = 'next' then
        share := amt;
      elsif k = array_length(open_pos, 1) then
        share := round(amt - used, 2);
      elsif coalesce(tot_pct, 0) > 0 then
        share := round(amt * coalesce((pays->pos->>'percent')::numeric, 0) / tot_pct, 2);
      else
        share := round(amt / array_length(open_pos, 1), 2);
      end if;
      used := used + share;
      if share > 0 then
        pays := jsonb_set(pays, array[pos::text], (pays->pos) || jsonb_build_object(
          'co_amount', round(coalesce((pays->pos->>'co_amount')::numeric, 0) + share, 2),
          'co', coalesce(pays->pos->'co', '[]'::jsonb) || jsonb_build_object('doc', d.id::text, 'number', d.number, 'title', coalesce(co->>'title', ''), 'amount', share)));
        touched := touched || jsonb_build_object('pos', pos, 'share', share);
        -- Si ese pago ya tiene su factura en borrador: se le agrega el renglón de la orden
        if coalesce(pays->pos->>'invoice_id', '') <> '' then
          inv := (pays->pos->>'invoice_id')::uuid;
          insert into public.sales_lines (company_id, doc_id, position, name, description, quantity, rate, discount, discount_type, amount, tax_rate, tax_amount)
          values (d.company_id, inv, coalesce((select max(l.position) + 1 from public.sales_lines l where l.doc_id = inv), 1), lbl, null, 1, share, 0, 'flat', share, 0, 0);
          update public.sales_docs set subtotal = subtotal + share, total = total + share,
            progress = case when progress is null then null else jsonb_set(progress, '{change_orders}', to_jsonb(round(pr.change_orders_total + amt, 2))) end,
            updated_at = now()
            where id = inv and status = 'draft';
        end if;
      end if;
      exit when bill = 'next';
    end loop;
    inv := null;
  elsif amt > 0 then
    -- Factura aparte (o ya no queda ningún pago sin cobrar)
    insert into public.sales_prefs (company_id) values (d.company_id) on conflict (company_id) do nothing;
    update public.sales_prefs set invoice_next = invoice_next + 1 where company_id = d.company_id returning * into p;
    num := p.invoice_prefix || lpad((p.invoice_next - 1)::text, 6, '0');
    insert into public.sales_docs (company_id, kind, number, customer_id, customer_name, emails, billing_address, site_address, address_id,
      reference, order_number, doc_date, payment_terms, due_date, subject, status, discount_value, discount_type, tax_name, tax_rate, tax_amount,
      shipping, adjustment, adjustment_label, subtotal, total, quote_id, created_by_name, tax_mode, tax_breakdown, tax_rate_id,
      construction_project_id, notes, terms)
    values (d.company_id, 'invoice', num, d.customer_id, d.customer_name, d.emails, d.billing_address, d.site_address, d.address_id,
      d.number, d.order_number, current_date, coalesce(d.payment_terms, 'Due on Receipt'),
      case when coalesce(d.payment_terms, '') ~ '^Net \d+$' then current_date + substring(d.payment_terms from '\d+')::int else current_date end,
      lbl, 'draft', d.discount_value, d.discount_type, d.tax_name, d.tax_rate, d.tax_amount,
      0, coalesce(d.adjustment, 0), coalesce(d.adjustment_label, 'Adjustment'), d.subtotal, d.total, d.id, actor, d.tax_mode, coalesce(d.tax_breakdown, '[]'::jsonb), d.tax_rate_id,
      pr.id, d.notes, d.terms)
    returning id into inv;
    insert into public.sales_lines (company_id, doc_id, position, item_id, name, description, quantity, unit, rate, discount, discount_type, amount, tax_rate_id, tax_name, tax_rate, tax_amount)
      select l.company_id, inv, l.position, l.item_id, l.name, l.description, l.quantity, l.unit, l.rate, l.discount, l.discount_type, l.amount, l.tax_rate_id, l.tax_name, l.tax_rate, l.tax_amount
      from public.sales_lines l where l.doc_id = d.id;
    insert into public.sales_activity (company_id, entity, entity_id, message, actor_name) values
      (d.company_id, 'invoice', inv, 'Invoice created from change order ' || d.number, actor);
    bill := 'separate';
  end if;

  -- Días extra: la etapa afectada dura más y las siguientes se recorren
  xdays := greatest(0, coalesce((co->>'extra_days')::int, 0));
  select s.ord into stage_i from jsonb_array_elements(pr.stages) with ordinality s(v, ord) where s.v->>'id' = co->>'stage_id';
  if xdays > 0 and stage_i is not null then
    update public.construction_projects set
      stages = (select jsonb_agg(case
          when s.ord < stage_i then s.v
          when s.ord = stage_i then s.v || jsonb_build_object('days', coalesce((s.v->>'days')::int, 0) + xdays,
            'end', case when coalesce(s.v->>'end', '') ~ '^\d{4}-\d{2}-\d{2}$' then to_jsonb(((s.v->>'end')::date + xdays)::text) else s.v->'end' end)
          else s.v || jsonb_build_object(
            'start', case when coalesce(s.v->>'start', '') ~ '^\d{4}-\d{2}-\d{2}$' then to_jsonb(((s.v->>'start')::date + xdays)::text) else s.v->'start' end,
            'end', case when coalesce(s.v->>'end', '') ~ '^\d{4}-\d{2}-\d{2}$' then to_jsonb(((s.v->>'end')::date + xdays)::text) else s.v->'end' end)
        end order by s.ord) from jsonb_array_elements(stages) with ordinality s(v, ord)),
      end_date = case when end_date is null then null else end_date + xdays end
    where id = pr.id;
  end if;

  update public.construction_projects set
    payments = pays,
    change_orders_total = round(change_orders_total + amt, 2),
    change_orders = coalesce(change_orders, '[]'::jsonb) || jsonb_build_object('doc', d.id::text, 'number', d.number, 'title', coalesce(co->>'title', ''),
      'amount', amt, 'billing', bill, 'invoice_id', inv, 'days', xdays, 'applied_at', now(), 'parts', touched)
  where id = pr.id;

  update public.sales_docs set change_order = co || jsonb_build_object('applied_at', now(), 'invoice_id', inv, 'billing', bill) where id = d.id;
  insert into public.sales_activity (company_id, entity, entity_id, message, detail, actor_name) values
    (d.company_id, 'quote', d.id, 'Change order applied to project P-' || lpad(pr.number::text, 4, '0'),
     case bill when 'separate' then 'Billed on its own invoice ' || coalesce(num, '') when 'spread' then 'Spread over the remaining payments' else 'Added to the next payment' end
       || case when xdays > 0 then ' · +' || xdays || ' days' else '' end, actor);
  return pr.id;
end $$;
revoke all on function public._construction_co_apply(uuid, text) from public, anon, authenticated;

-- La oficina (al "Marcar aceptada")
create or replace function public.construction_co_apply(p_doc uuid, p_actor text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare cid uuid;
begin
  select company_id into cid from public.sales_docs where id = p_doc;
  if cid is null or not public.sales_can(cid) then raise exception 'not allowed'; end if;
  return public._construction_co_apply(p_doc, p_actor);
end $$;
revoke all on function public.construction_co_apply(uuid, text) from public, anon;
grant execute on function public.construction_co_apply(uuid, text) to authenticated;

-- ---------- El cliente escoge una opción (A/B/C) antes de firmar ----------
create or replace function public.public_co_choose(tok text, opt text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare d public.sales_docs; o jsonb; price numeric; tax numeric := 0;
begin
  select * into d from public.sales_docs where share_token = tok and kind = 'quote' for update;
  if d.id is null or d.change_order is null then return 'not_found'; end if;
  if d.status not in ('sent', 'viewed', 'draft') then return 'closed'; end if;
  select e.v into o from jsonb_array_elements(coalesce(d.change_order->'options', '[]'::jsonb)) e(v) where e.v->>'id' = opt;
  if o is null then return 'not_found'; end if;
  if coalesce(d.change_order->>'chosen', '') = opt then return 'ok'; end if;
  price := round(greatest(0, coalesce((o->>'price')::numeric, 0)), 2);
  -- La opción que preparó la oficina ya tiene sus partidas: no se tocan. Otra opción → un renglón con esa opción.
  if not coalesce((o->>'pick')::boolean, false) then
    delete from public.sales_lines where doc_id = d.id;
    insert into public.sales_lines (company_id, doc_id, position, name, description, quantity, rate, discount, discount_type, amount, tax_rate, tax_amount)
    values (d.company_id, d.id, 0, coalesce(o->>'title', ''), nullif(o->>'desc', ''), 1, price, 0, 'flat', price, 0, 0);
    if coalesce(d.tax_mode, '') = 'rate' and coalesce(d.tax_rate, 0) > 0 then tax := round(price * d.tax_rate / 100, 2); end if;
    update public.sales_docs set subtotal = price, discount_value = 0, tax_amount = tax, total = price + tax, tax_breakdown = '[]'::jsonb,
      change_order = change_order || jsonb_build_object('chosen', opt), updated_at = now() where id = d.id;
  else
    update public.sales_docs set change_order = change_order || jsonb_build_object('chosen', opt), updated_at = now() where id = d.id;
  end if;
  insert into public.sales_activity (company_id, entity, entity_id, message, actor_name)
    values (d.company_id, 'quote', d.id, 'Customer chose: ' || coalesce(o->>'title', ''), 'Customer');
  return 'ok';
end $$;
revoke all on function public.public_co_choose(text, text) from public;
grant execute on function public.public_co_choose(text, text) to anon, authenticated;

-- ---------- Firma desde el enlace: además aplica la orden de cambio ----------
create or replace function public.public_quote_respond(tok text, accept boolean, sig text default null, signer text default null)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare d public.sales_docs; allowed boolean;
begin
  select * into d from public.sales_docs where share_token = tok and kind = 'quote';
  if d.id is null then return 'not_found'; end if;
  select coalesce((p.quote_settings->>'allow_customer_respond')::boolean, true) into allowed
    from public.sales_prefs p where p.company_id = d.company_id;
  if not coalesce(allowed, true) and d.change_order is null then return 'not_allowed'; end if;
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
      case when accept then (case when d.change_order is not null then 'Change order accepted and signed by the customer' else 'Quote accepted and signed by the customer' end)
        else (case when d.change_order is not null then 'Change order declined by the customer' else 'Quote declined by the customer' end) end,
      case when accept then 'Signed by ' || trim(signer) else null end, coalesce(nullif(trim(signer), ''), 'Customer'));
  if accept then
    if d.change_order is not null then
      begin
        perform public._construction_co_apply(d.id, 'Customer');
      exception when others then null;
      end;
    else
      begin
        perform public._quote_deposit_invoice(d.id, 'Customer');
      exception when others then null;
      end;
      begin
        perform public._construction_quote_project(d.id, 'Customer');
      exception when others then null;
      end;
    end if;
  end if;
  return case when accept then 'accepted' else 'declined' end;
end $$;

-- ---------- Factura de avance: las órdenes que entran en ese pago van en su propio renglón ----------
-- (parcha _construction_progress_invoice del C.3: el renglón del pago lleva solo su parte y cada orden va aparte)
do $patch$
declare def text; old_ins text; new_ins text;
begin
  def := pg_get_functiondef('public._construction_progress_invoice(uuid,text,numeric,integer,integer,numeric,text,text,jsonb,text)'::regprocedure);
  if position('C.5 co lines' in def) > 0 then return; end if;
  old_ins := $o$  insert into public.sales_lines (company_id, doc_id, position, name, description, quantity, rate, discount, discount_type, amount, tax_rate, tax_amount)
  values (pr.company_id, inv, 0, nm, ds, 1, amt, 0, 'flat', amt, 0, 0);$o$;
  new_ins := $n$  -- C.5 co lines: cada orden de cambio de este pago en su renglón
  co_list := coalesce((select e.v->'co' from jsonb_array_elements(pr.payments) e(v) where e.v->>'id' = p_payment), '[]'::jsonb);
  co_sum := coalesce((select sum((cx->>'amount')::numeric) from jsonb_array_elements(co_list) cx), 0);
  if co_sum > 0 and co_sum < amt then
    insert into public.sales_lines (company_id, doc_id, position, name, description, quantity, rate, discount, discount_type, amount, tax_rate, tax_amount)
    values (pr.company_id, inv, 0, nm, ds, 1, round(amt - co_sum, 2), 0, 'flat', round(amt - co_sum, 2), 0, 0);
    insert into public.sales_lines (company_id, doc_id, position, name, description, quantity, rate, discount, discount_type, amount, tax_rate, tax_amount)
    select pr.company_id, inv, cx.ord::int, case when es then 'Orden de cambio ' else 'Change order ' end || (cx.v->>'number') || ' — ' || coalesce(cx.v->>'title', ''),
      null, 1, (cx.v->>'amount')::numeric, 0, 'flat', (cx.v->>'amount')::numeric, 0, 0
    from jsonb_array_elements(co_list) with ordinality cx(v, ord);
  else
    insert into public.sales_lines (company_id, doc_id, position, name, description, quantity, rate, discount, discount_type, amount, tax_rate, tax_amount)
    values (pr.company_id, inv, 0, nm, ds, 1, amt, 0, 'flat', amt, 0, 0);
  end if;$n$;
  if position(old_ins in def) = 0 then raise exception 'C.5: _construction_progress_invoice changed, patch by hand'; end if;
  def := replace(def, old_ins, new_ins);
  def := regexp_replace(def, '\ndeclare\n', E'\ndeclare\n  co_list jsonb; co_sum numeric;\n');
  execute def;
end $patch$;
