-- =====================================================================
-- Paso M.5e2 · Editar todo el cliente desde su ficha de Marketing: la empresa y la persona que la administra.
--  Se corre DESPUÉS de paso-m.5e-reporte-pdf.sql y ANTES de subir el código. Se puede correr dos veces. No borra datos.
-- =====================================================================
-- La ficha ahora también trae a la persona (nombre, teléfono y correo principales). Lo demás, igual que en la M.5a.
create or replace function public.seo_client_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients; hoy date;
begin
  select * into c from seo_clients where id = p_id;
  if c.id is null or not seo_can(c.company_id) then return null; end if;
  hoy := seo_ensure_month(c.company_id);
  return jsonb_build_object('today', hoy, 'client', to_jsonb(c) - 'plan_from' - 'planned_month' - 'created_by_name',
    'customer', (select jsonb_build_object('id', cu.id, 'name', cu.display_name, 'language', cu.language, 'phone', cu.phone, 'email', cu.email, 'first', cu.first_name, 'last', cu.last_name,
      'number', (select number from customer_phones where customer_id = cu.id order by is_primary desc, position limit 1)) from customers cu where cu.id = c.customer_id),
    'package', (select name from seo_packages where id = c.package_id),
    'board', seo_board(c.company_id, hoy, c.id) -> 'tasks',
    'activity', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'what', what, 'detail', detail, 'who', who, 'at', created_at) order by id desc) from (select * from seo_activity where client_id = c.id order by id desc limit 12) q), '[]'::jsonb),
    'subs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'number', number, 'name', profile_name, 'total', total, 'every', bill_every, 'unit', bill_unit, 'status', status, 'next', next_billing_date) order by created_at desc) from subscriptions where company_id = c.company_id and customer_id = c.customer_id), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'number', number, 'date', doc_date, 'due_date', due_date, 'status', status, 'total', total, 'amount_paid', coalesce(amount_paid, 0), 'written_off', coalesce(written_off, 0)) order by doc_date desc, number desc)
      from (select * from sales_docs where company_id = c.company_id and customer_id = c.customer_id and kind = 'invoice' order by doc_date desc, number desc limit 24) d), '[]'::jsonb));
end $$;
revoke all on function public.seo_client_get(uuid) from public, anon;
grant execute on function public.seo_client_get(uuid) to authenticated;

-- Guarda todo junto o nada. p (solo lo que cambia): {nap:{…}, name, person:{first,last,phone,email,language}}
-- name = nombre del cliente en todo BrightPro. Solo se toca su teléfono y su correo principal: los demás se quedan.
create or replace function public.seo_client_edit(p_client uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c seo_clients := seo_mine(p_client); v text; x jsonb := p -> 'person'; v_row uuid;
begin
  if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p) > 20000 then raise exception 'BAD_DATA'; end if;
  if p ? 'nap' then perform seo_client_save(p_client, jsonb_build_object('nap', p -> 'nap')); end if;
  if p ? 'name' then
    v := left(btrim(coalesce(p ->> 'name', '')), 160);
    if v = '' then raise exception 'NO_NAME'; end if;
    update customers set display_name = v, company_name = v where id = c.customer_id and company_id = c.company_id;
  end if;
  if jsonb_typeof(x) = 'object' then
    update customers set first_name = case when x ? 'first' then nullif(left(btrim(x ->> 'first'), 80), '') else first_name end, last_name = case when x ? 'last' then nullif(left(btrim(x ->> 'last'), 80), '') else last_name end,
      language = coalesce(nullif(left(btrim(x ->> 'language'), 40), ''), language) where id = c.customer_id and company_id = c.company_id;
    if x ? 'phone' then
      v := left(btrim(coalesce(x ->> 'phone', '')), 40);
      select id into v_row from customer_phones where customer_id = c.customer_id order by is_primary desc, position limit 1;
      if v = '' then delete from customer_phones where id = v_row;
      elsif length(regexp_replace(v, '\D', '', 'g')) not between 7 and 15 then raise exception 'BAD_PHONE';
      elsif v_row is null then insert into customer_phones (customer_id, company_id, label, country, dial_code, number, is_primary, position) values (c.customer_id, c.company_id, 'Main', 'US', '+1', v, true, 1);
      else update customer_phones set number = v where id = v_row; end if;
    end if;
    if x ? 'email' then
      v := lower(left(btrim(coalesce(x ->> 'email', '')), 160)); v_row := null;
      select id into v_row from customer_emails where customer_id = c.customer_id order by is_primary desc, position limit 1;
      if v = '' then delete from customer_emails where id = v_row;
      elsif v !~ '^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$' then raise exception 'BAD_EMAIL';
      elsif v_row is null then insert into customer_emails (customer_id, company_id, label, email, is_primary, position) values (c.customer_id, c.company_id, 'Main', v, true, 1);
      else update customer_emails set email = v where id = v_row; end if;
    end if;
    -- Si se quitó el principal, el que sigue toma su lugar
    update customer_phones a set is_primary = true where a.id = (select id from customer_phones where customer_id = c.customer_id order by is_primary desc, position limit 1) and not a.is_primary;
    update customer_emails a set is_primary = true where a.id = (select id from customer_emails where customer_id = c.customer_id order by is_primary desc, position limit 1) and not a.is_primary;
    perform sync_customer_contacts(c.customer_id);
    insert into seo_activity (company_id, client_id, what, who) values (c.company_id, c.id, 'contact', job_actor_name());
  end if;
  update seo_clients set updated_at = now() where id = c.id; -- las pantallas abiertas se enteran
  update seo_links set rev = rev + 1 where client_id = c.id;
end $$;
revoke all on function public.seo_client_edit(uuid, jsonb) from public, anon;
grant execute on function public.seo_client_edit(uuid, jsonb) to authenticated;
notify pgrst, 'reload schema';
