-- Paso 10.5g · La cotización sigue a su factura:
--   · en cuanto existe una factura de esa cotización (directa o desde el trabajo) → "invoiced" (Facturada)
--   · cuando todas sus facturas (sin contar depósitos ni anuladas) quedan pagadas → "paid" (Pagada)
--   · si se borra o anula la factura → vuelve a "accepted"
create or replace function public.quote_sync_status(p_quote uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_n int; v_open int; v_cur text;
begin
  if p_quote is null then return; end if;
  select status into v_cur from sales_docs where id = p_quote and kind = 'quote';
  if v_cur is null or v_cur not in ('draft', 'sent', 'viewed', 'accepted', 'invoiced', 'paid') then return; end if;
  select count(*),
         count(*) filter (where not (status in ('paid', 'written_off')
                          or (coalesce(total, 0) > 0 and coalesce(total, 0) - coalesce(amount_paid, 0) - coalesce(written_off, 0) <= 0.005)))
    into v_n, v_open
  from sales_docs where kind = 'invoice' and quote_id = p_quote and coalesce(is_deposit, false) = false and status <> 'void';
  if v_n = 0 then
    if v_cur in ('invoiced', 'paid') then update sales_docs set status = 'accepted', updated_at = now() where id = p_quote; end if;
  elsif v_open = 0 then
    if v_cur <> 'paid' then update sales_docs set status = 'paid', updated_at = now() where id = p_quote; end if;
  elsif v_cur <> 'invoiced' then
    update sales_docs set status = 'invoiced', updated_at = now() where id = p_quote;
  end if;
end $$;

create or replace function public.quote_sync_trg()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op in ('INSERT', 'UPDATE') and new.kind = 'invoice' then perform public.quote_sync_status(new.quote_id); end if;
  if tg_op in ('UPDATE', 'DELETE') and old.kind = 'invoice' and old.quote_id is not null
     and (tg_op = 'DELETE' or old.quote_id is distinct from new.quote_id) then perform public.quote_sync_status(old.quote_id); end if;
  return null;
end $$;

drop trigger if exists quote_sync on public.sales_docs;
create trigger quote_sync after insert or delete or update of status, quote_id, amount_paid, written_off, total, is_deposit on public.sales_docs
  for each row execute function public.quote_sync_trg();

-- Ponerse al día con las que ya existen
select public.quote_sync_status(id) from sales_docs where kind = 'quote' and id in (select quote_id from sales_docs where kind = 'invoice' and quote_id is not null);
