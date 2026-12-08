-- =====================================================================
-- Paso C.0 — Anticipo en la cotización normal (todos los módulos menos limpieza)
--  * Dos notas nuevas en la cotización que salen en el PDF:
--      deposit_note = "Qué cubre el anticipo"
--      final_note   = "Qué cubre el pago final"
--  * Al aceptar la cotización (el cliente firma desde el enlace, o la oficina
--    la marca como aceptada) se crea sola la factura del anticipo (borrador),
--    igual que el botón "Create deposit invoice" de siempre.
-- Seguro de correr más de una vez.
-- =====================================================================

alter table public.sales_docs add column if not exists deposit_note text;
alter table public.sales_docs add column if not exists final_note text;

-- ---------- Factura del anticipo (interna, sin revisar permisos) ----------
create or replace function public._quote_deposit_invoice(p_quote uuid, p_actor text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  q public.sales_docs; p public.sales_prefs; amt numeric; num text; inv uuid; es boolean; pct text;
begin
  select * into q from public.sales_docs where id = p_quote and kind = 'quote';
  if q.id is null or q.deposit_type is null or coalesce(q.deposit_value, 0) <= 0 or coalesce(q.total, 0) <= 0 then return null; end if;
  -- Ya tiene su factura de anticipo (que no esté anulada): no se repite
  select id into inv from public.sales_docs
    where quote_id = q.id and kind = 'invoice' and is_deposit and status <> 'void' limit 1;
  if inv is not null then return inv; end if;

  amt := round(least(q.total, case when q.deposit_type = 'percent' then q.total * least(100, q.deposit_value) / 100 else q.deposit_value end), 2);
  if amt <= 0 then return null; end if;

  insert into public.sales_prefs (company_id) values (q.company_id) on conflict (company_id) do nothing;
  update public.sales_prefs set invoice_next = invoice_next + 1 where company_id = q.company_id returning * into p;
  num := p.invoice_prefix || lpad((p.invoice_next - 1)::text, 6, '0');

  select coalesce(c.language, '') ~* '^\s*(es([-_].*)?|spa(nish)?|espa[ñn]ol)\s*$' into es from public.customers c where c.id = q.customer_id;
  pct := case when q.deposit_type = 'percent' then trim_scale(q.deposit_value::numeric)::text || '%' else null end;

  insert into public.sales_docs (company_id, kind, number, customer_id, customer_name, emails, billing_address, site_address, address_id,
    reference, doc_date, payment_terms, due_date, salesperson, subject, status, discount_value, discount_type, tax_name, tax_rate, tax_amount,
    shipping, adjustment, adjustment_label, subtotal, total, notes, quote_id, created_by_name, is_deposit, tax_mode, tax_breakdown)
  values (q.company_id, 'invoice', num, q.customer_id, q.customer_name, q.emails, q.billing_address, q.site_address, q.address_id,
    q.number, current_date, 'Due on Receipt', current_date, q.salesperson, q.subject, 'draft', 0, 'flat', null, 0, 0,
    0, 0, 'Adjustment', amt, amt, coalesce(q.deposit_note, q.notes), q.id, coalesce(nullif(trim(p_actor), ''), 'Customer'), true, 'none', '[]'::jsonb)
  returning id into inv;

  insert into public.sales_lines (company_id, doc_id, position, name, description, quantity, rate, discount, discount_type, amount, tax_rate, tax_amount)
  values (q.company_id, inv, 0,
    case when coalesce(es, false) then 'Depósito de la cotización ' || q.number else 'Deposit for quote ' || q.number end,
    case when pct is null then null when coalesce(es, false) then pct || ' del total de la cotización' else pct || ' of the quote total' end,
    1, amt, 0, 'flat', amt, 0, 0);

  insert into public.sales_activity (company_id, entity, entity_id, message, actor_name) values
    (q.company_id, 'quote', q.id, 'Deposit invoice ' || num || ' created for $' || to_char(amt, 'FM999,999,990.00'), coalesce(nullif(trim(p_actor), ''), 'Customer')),
    (q.company_id, 'invoice', inv, 'Deposit invoice created from quote ' || q.number, coalesce(nullif(trim(p_actor), ''), 'Customer'));
  return inv;
end $$;
revoke all on function public._quote_deposit_invoice(uuid, text) from public, anon, authenticated;

-- ---------- Para la app (oficina): revisa que el usuario sea de la empresa ----------
create or replace function public.quote_deposit_invoice(p_quote uuid, p_actor text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare cid uuid;
begin
  select company_id into cid from public.sales_docs where id = p_quote;
  if cid is null or not public.sales_can(cid) then raise exception 'not allowed'; end if;
  return public._quote_deposit_invoice(p_quote, p_actor);
end $$;
revoke all on function public.quote_deposit_invoice(uuid, text) from public, anon;
grant execute on function public.quote_deposit_invoice(uuid, text) to authenticated;

-- ---------- El cliente acepta desde el enlace: además crea la factura del anticipo ----------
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
  end if;
  return case when accept then 'accepted' else 'declined' end;
end $function$;
