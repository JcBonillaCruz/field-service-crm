-- =====================================================================
-- Paso P.2 — Prospectos separados de Clientes + marca blanca para acceso de por vida
--  * NO hay tabla nueva: los prospectos son los mismos "leads" (reserva en línea o escritos a mano).
--    Se agregan columnas a leads y una a sales_docs (lead_id). Un prospecto nunca aparece en customers hasta convertirlo.
--  * leads.stage = los 8 estados que se ven; leads.status sigue igual para todo lo que ya lo usa (los dos se mantienen de acuerdo).
--  * Las cotizaciones mueven solas el estado del prospecto (enviada, vista, aceptada, no contratado).
--  * prospect_convert pasa TODO al cliente (nuevo o existente) sin copiar documentos: solo cambia a quién pertenecen.
-- Seguro de correr más de una vez.
-- =====================================================================
alter table public.leads
  add column if not exists stage text not null default 'new',
  add column if not exists service_item_id uuid references public.items(id) on delete set null,
  add column if not exists follow_up_at timestamptz,
  add column if not exists follow_up_note text,
  add column if not exists follow_up_sent_at timestamptz,
  add column if not exists last_activity_at timestamptz not null default now(),
  add column if not exists created_by_name text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'leads_stage_chk') then
    update public.leads set stage = case status when 'contacted' then 'contacted' when 'converted' then 'converted' when 'discarded' then 'lost' else 'new' end,
      last_activity_at = greatest(created_at, coalesce(contacted_at, created_at), coalesce(converted_at, created_at), coalesce(discarded_at, created_at));
    alter table public.leads add constraint leads_stage_chk
      check (stage in ('new', 'contacted', 'quote_sent', 'quote_viewed', 'follow_up', 'accepted', 'lost', 'converted'));
  end if;
end $$;
create index if not exists leads_follow_idx on public.leads (follow_up_at) where follow_up_at is not null and follow_up_sent_at is null;
create index if not exists leads_company_stage_idx on public.leads (company_id, stage);

alter table public.sales_docs add column if not exists lead_id uuid references public.leads(id) on delete set null;
create index if not exists sales_docs_lead_idx on public.sales_docs (lead_id) where lead_id is not null;

-- ---------- stage y status siempre de acuerdo ----------
create or replace function public.leads_stage_sync() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'new' and new.stage = 'new' then
      new.stage := case new.status when 'contacted' then 'contacted' when 'converted' then 'converted' else 'lost' end;
    end if;
    new.phone_digits := coalesce(nullif(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), ''), new.phone_digits);
    return new;
  end if;
  if new.stage is distinct from old.stage then
    new.status := case new.stage when 'new' then 'new' when 'lost' then 'discarded' when 'converted' then 'converted' else 'contacted' end;
  elsif new.status is distinct from old.status then
    new.stage := case new.status when 'new' then 'new' when 'contacted' then 'contacted' when 'converted' then 'converted' else 'lost' end;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'contacted' then new.contacted_at := coalesce(new.contacted_at, now()); end if;
    if new.status = 'converted' then new.converted_at := coalesce(new.converted_at, now()); end if;
    if new.status = 'discarded' then new.discarded_at := coalesce(new.discarded_at, now()); else new.discarded_at := null; new.discard_reason := null; end if;
  end if;
  if new.phone is distinct from old.phone then new.phone_digits := nullif(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), ''); end if;
  if new.follow_up_at is distinct from old.follow_up_at then new.follow_up_sent_at := null; end if;
  if new.stage is distinct from old.stage or new.phone is distinct from old.phone or new.email is distinct from old.email or new.note is distinct from old.note
     or new.follow_up_at is distinct from old.follow_up_at then new.last_activity_at := now(); end if;
  return new;
end $$;
create or replace trigger leads_stage_sync before insert or update on public.leads for each row execute function public.leads_stage_sync();

-- Notas y archivos guardados en la ficha cuentan como actividad
create or replace function public.lead_touch_activity() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.entity = 'lead' then update leads set last_activity_at = now() where id = new.entity_id and company_id = new.company_id; end if;
  return null;
end $$;
revoke all on function public.lead_touch_activity() from public, anon, authenticated;
create or replace trigger lead_touch after insert on public.sales_comments for each row execute function public.lead_touch_activity();
create or replace trigger lead_touch after insert on public.sales_files for each row execute function public.lead_touch_activity();

-- ---------- Cotización de un prospecto ----------
create or replace function public.sales_docs_lead_guard() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare l leads;
begin
  -- La factura que sale de la cotización de un prospecto (por ejemplo, el anticipo) también es de ese prospecto
  if tg_op = 'INSERT' and new.kind = 'invoice' and new.customer_id is null and new.lead_id is null and new.quote_id is not null then
    select q.lead_id into new.lead_id from sales_docs q where q.id = new.quote_id and q.company_id = new.company_id;
  end if;
  if new.lead_id is null then return new; end if;
  select * into l from leads where id = new.lead_id;
  if l.id is null or l.company_id <> new.company_id then raise exception 'PROSPECT_NOT_FOUND'; end if;
  if l.stage = 'converted' and l.customer_id is not null and new.customer_id is null then new.customer_id := l.customer_id; end if;
  return new;
end $$;
revoke all on function public.sales_docs_lead_guard() from public, anon, authenticated;
create or replace trigger sales_docs_lead_guard before insert or update of lead_id, customer_id, company_id on public.sales_docs for each row execute function public.sales_docs_lead_guard();

create or replace function public.sales_docs_lead_stage() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare l leads; st text; msg text;
begin
  if new.kind <> 'quote' or new.lead_id is null then return null; end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status and new.lead_id is not distinct from old.lead_id then return null; end if;
  select * into l from leads where id = new.lead_id for update;
  if l.id is null then return null; end if;
  if tg_op = 'INSERT' or old.lead_id is distinct from new.lead_id then msg := 'Quote ' || new.number || ' created';
  else msg := 'Quote ' || new.number || ' ' || new.status; end if;
  insert into sales_activity (company_id, entity, entity_id, message, detail, actor_name)
    values (l.company_id, 'lead', l.id, msg, null, coalesce(case when auth.uid() is not null then public.job_actor_name() end, 'Customer'));
  st := l.stage;
  if l.stage <> 'converted' then
    if new.status = 'draft' and l.stage = 'new' then st := 'contacted';
    elsif new.status = 'sent' and l.stage <> 'accepted' then st := 'quote_sent';
    elsif new.status = 'viewed' and l.stage in ('new', 'contacted', 'quote_sent') then st := 'quote_viewed';
    elsif new.status in ('accepted', 'invoiced', 'paid') then st := 'accepted';
    elsif new.status = 'declined' and not exists (select 1 from sales_docs d where d.lead_id = l.id and d.kind = 'quote' and d.id <> new.id and d.status in ('draft', 'sent', 'viewed', 'accepted', 'invoiced')) then st := 'lost';
    end if;
  end if;
  update leads set stage = st, last_activity_at = now(),
    discard_reason = case when st = 'lost' and l.stage <> 'lost' then 'Quote ' || new.number || ' declined' else discard_reason end where id = l.id;
  return null;
end $$;
revoke all on function public.sales_docs_lead_stage() from public, anon, authenticated;
create or replace trigger sales_docs_lead_stage after insert or update of status, lead_id on public.sales_docs for each row execute function public.sales_docs_lead_stage();

-- Cotizaciones que salieron de un lead antes de este paso
update public.sales_docs d set lead_id = l.id from public.leads l where l.quote_id = d.id and d.lead_id is null and d.company_id = l.company_id;

-- ---------- Crear o completar un prospecto (solo el nombre es obligatorio) ----------
create or replace function public.prospect_save(p_company uuid, p_lead uuid, p jsonb) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v uuid; nm text; ad jsonb; it uuid; who text := public.job_actor_name();
begin
  if not public.bp_member(p_company, array['owner', 'manager', 'office']) then raise exception 'NO_ACCESS'; end if;
  if p ? 'name' or p_lead is null then
    nm := left(btrim(coalesce(p->>'name', '')), 120);
    if nm = '' then raise exception 'NAME_REQUIRED'; end if;
  end if;
  if coalesce(btrim(p->>'email'), '') <> '' and btrim(p->>'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID'; end if;
  if jsonb_typeof(p->'address') = 'object' and exists (select 1 from jsonb_each_text(p->'address') e where btrim(coalesce(e.value, '')) <> '') then
    ad := jsonb_strip_nulls(jsonb_build_object('street', nullif(left(btrim(p->'address'->>'street'), 200), ''), 'unit', nullif(left(btrim(p->'address'->>'unit'), 40), ''),
      'city', nullif(left(btrim(p->'address'->>'city'), 80), ''), 'state', nullif(left(btrim(p->'address'->>'state'), 40), ''), 'zip', nullif(left(btrim(p->'address'->>'zip'), 12), '')));
  end if;
  if coalesce(p->>'service_item_id', '') <> '' then select id into it from items where id = (p->>'service_item_id')::uuid and company_id = p_company; end if;
  if p_lead is null then
    -- alerts_sent = 3: lo escribió la oficina, no hace falta avisarle a la oficina
    insert into leads (company_id, source, name, phone, email, address, zip, service, service_item_id, note, lang, alerts_sent, handled_by, handled_by_name, created_by_name)
    values (p_company, 'manual', nm, nullif(left(btrim(p->>'phone'), 40), ''), nullif(lower(left(btrim(p->>'email'), 200)), ''), ad, ad->>'zip',
      nullif(left(btrim(p->>'service'), 200), ''), it, nullif(left(btrim(p->>'note'), 4000), ''), case when p->>'lang' = 'es' then 'es' else 'en' end, 3, auth.uid(), who, who)
    returning id into v;
    insert into sales_activity (company_id, entity, entity_id, message, actor_name) values (p_company, 'lead', v, 'Prospect created', who);
    return v;
  end if;
  update leads set
    name = coalesce(nm, name),
    phone = case when p ? 'phone' then nullif(left(btrim(p->>'phone'), 40), '') else phone end,
    email = case when p ? 'email' then nullif(lower(left(btrim(p->>'email'), 200)), '') else email end,
    address = case when p ? 'address' then ad else address end,
    zip = case when p ? 'address' then ad->>'zip' else zip end,
    service = case when p ? 'service' then nullif(left(btrim(p->>'service'), 200), '') else service end,
    service_item_id = case when p ? 'service_item_id' then it else service_item_id end,
    note = case when p ? 'note' then nullif(left(btrim(p->>'note'), 4000), '') else note end,
    lang = case when p ? 'lang' then case when p->>'lang' = 'es' then 'es' else 'en' end else lang end
  where id = p_lead and company_id = p_company returning id into v;
  if v is null then raise exception 'PROSPECT_NOT_FOUND'; end if;
  -- El nombre de sus cotizaciones se mantiene igual al de la ficha mientras sea prospecto
  update sales_docs set customer_name = nm where nm is not null and lead_id = v and customer_id is null and customer_name <> nm;
  return v;
end $$;

-- ---------- ¿Ya es cliente? (mismo teléfono o correo) ----------
create or replace function public.prospect_matches(p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare l leads; ph text; em text;
begin
  select * into l from leads where id = p_lead;
  if l.id is null or not public.bp_member(l.company_id, array['owner', 'manager', 'office']) then raise exception 'NO_ACCESS'; end if;
  ph := case when length(coalesce(l.phone_digits, '')) >= 7 then right(l.phone_digits, 10) end;
  em := nullif(lower(btrim(coalesce(l.email, ''))), '');
  return coalesce((select jsonb_agg(x) from (
    select c.id, coalesce(c.display_name, '') as name, c.phone, c.email, m.by_phone, m.by_email from customers c
    cross join lateral (select
      ph is not null and (right(coalesce(c.phone_digits, ''), 10) = ph or exists (select 1 from customer_phones p where p.customer_id = c.id and right(coalesce(p.digits, ''), 10) = ph)) as by_phone,
      em is not null and (lower(coalesce(c.email, '')) = em or exists (select 1 from customer_emails e where e.customer_id = c.id and lower(e.email) = em)) as by_email) m
    where c.company_id = l.company_id and (m.by_phone or m.by_email)
    order by (m.by_phone and m.by_email) desc, c.is_archived, c.created_at limit 5) x), '[]'::jsonb);
end $$;

-- Pasa al cliente lo que era del prospecto (nada se copia: solo cambia a quién pertenece)
create or replace function public._prospect_link(p_lead uuid, p_customer uuid, p_address uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare l leads; nm text; q uuid[];
begin
  select * into l from leads where id = p_lead;
  select coalesce(nullif(display_name, ''), l.name) into nm from customers where id = p_customer and company_id = l.company_id;
  if nm is null then raise exception 'CUSTOMER_NOT_FOUND'; end if;
  select coalesce(array_agg(id), '{}') into q from sales_docs where lead_id = l.id;
  update sales_docs set customer_id = p_customer, customer_name = nm, address_id = coalesce(address_id, case when site_address is not null then p_address end)
    where id = any (q) and customer_id is null;
  update jobs set customer_id = p_customer, customer_name = nm, address_id = coalesce(address_id, p_address), customer_phone = coalesce(nullif(customer_phone, ''), l.phone)
    where company_id = l.company_id and quote_id = any (q) and customer_id is null;
  update construction_projects set customer_id = p_customer, address_id = coalesce(address_id, p_address) where company_id = l.company_id and quote_id = any (q) and customer_id is null;
end $$;

-- ---------- Convertir en cliente ----------
create or replace function public.prospect_convert(p_lead uuid, p_customer uuid default null, p_new boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare l leads; cid uuid; aid uuid; v_first text; v_last text; src uuid; v_code text; extra text; who text := public.job_actor_name(); nq int;
begin
  select * into l from leads where id = p_lead for update;
  if l.id is null or not public.bp_member(l.company_id, array['owner', 'manager', 'office']) then raise exception 'NO_ACCESS'; end if;
  if l.stage = 'converted' and l.customer_id is not null then return jsonb_build_object('customer_id', l.customer_id, 'already', true); end if;
  if p_customer is not null then
    select id into cid from customers where id = p_customer and company_id = l.company_id;
    if cid is null then raise exception 'CUSTOMER_NOT_FOUND'; end if;
  else
    cid := l.customer_id; -- ya se había ligado a un cliente (por ejemplo, al hacerle un trabajo)
    if cid is null and not p_new and jsonb_array_length(public.prospect_matches(p_lead)) > 0 then raise exception 'MATCH_FOUND'; end if;
  end if;
  extra := nullif(btrim(concat_ws(E'\n', l.service, l.note)), '');
  if cid is null then
    v_first := split_part(btrim(l.name), ' ', 1);
    v_last := nullif(btrim(substr(btrim(l.name), length(v_first) + 1)), '');
    v_code := case l.source when 'google' then 'google_maps' when 'facebook' then 'facebook' when 'instagram' then 'instagram' when 'nextdoor' then 'nextdoor' when 'web' then 'website' when 'manual' then null else 'other' end;
    if v_code is not null then
      perform public.lead_sources_ensure(l.company_id);
      select id into src from lead_sources where company_id = l.company_id and code = v_code limit 1;
    end if;
    insert into customers (company_id, customer_type, first_name, last_name, display_name, phone, email, language, lead_source_id, notes, created_by)
    values (l.company_id, 'residential', v_first, v_last, btrim(l.name), l.phone, l.email, case when l.lang = 'es' then 'Spanish' else 'English' end, src, extra, auth.uid())
    returning id into cid;
  elsif extra is not null then
    update customers set notes = concat_ws(E'\n\n', nullif(notes, ''), extra) where id = cid and position(extra in coalesce(notes, '')) = 0;
  end if;
  if length(coalesce(l.phone_digits, '')) >= 7 and not exists (select 1 from customer_phones p where p.customer_id = cid and right(p.digits, 10) = right(l.phone_digits, 10)) then
    insert into customer_phones (customer_id, company_id, number, is_primary) values (cid, l.company_id, l.phone, not exists (select 1 from customer_phones where customer_id = cid));
  end if;
  if coalesce(l.email, '') <> '' and not exists (select 1 from customer_emails e where e.customer_id = cid and lower(e.email) = lower(l.email)) then
    insert into customer_emails (customer_id, company_id, email, is_primary) values (cid, l.company_id, lower(l.email), not exists (select 1 from customer_emails where customer_id = cid));
  end if;
  perform public.sync_customer_contacts(cid);
  if coalesce(l.address->>'street', '') <> '' then
    select id into aid from customer_addresses where customer_id = cid and lower(btrim(street)) = lower(btrim(l.address->>'street')) and lower(coalesce(unit, '')) = lower(coalesce(l.address->>'unit', '')) limit 1;
    if aid is null then
      insert into customer_addresses (customer_id, company_id, label, street, unit, city, state, zip, country, lat, lng, is_primary)
      values (cid, l.company_id, null, l.address->>'street', nullif(l.address->>'unit', ''), coalesce(l.address->>'city', ''), nullif(l.address->>'state', ''),
        coalesce(nullif(l.address->>'zip', ''), l.zip), 'US', nullif(l.address->>'lat', '')::double precision, nullif(l.address->>'lng', '')::double precision,
        not exists (select 1 from customer_addresses where customer_id = cid))
      returning id into aid;
    end if;
  end if;
  perform public._prospect_link(l.id, cid, aid);
  update leads set stage = 'converted', customer_id = cid, follow_up_at = null, handled_by = auth.uid(), handled_by_name = who where id = l.id;
  select count(*) into nq from sales_docs where lead_id = l.id and kind = 'quote';
  insert into sales_activity (company_id, entity, entity_id, message, actor_name) values (l.company_id, 'lead', l.id, 'Converted to customer', who);
  return jsonb_build_object('customer_id', cid, 'address_id', aid, 'quotes', nq);
end $$;

-- El lead que se vuelve trabajo (Paso 9.3) también pasa sus cotizaciones al cliente
do $$ declare d text; begin
  select pg_get_functiondef('public.lead_customer(uuid)'::regprocedure) into d;
  if position('_prospect_link' in d) = 0 then
    d := replace(d, 'update leads set customer_id = cid where id = p_lead;', 'update leads set customer_id = cid where id = p_lead;' || E'\n  perform public._prospect_link(p_lead, cid, aid);');
    if position('_prospect_link' in d) = 0 then raise exception 'lead_customer: no se encontró dónde agregar el cambio'; end if;
    execute d;
  end if;
  -- Un trabajo es para un cliente: la cotización de un prospecto primero se convierte
  select pg_get_functiondef('public.job_from_quote(uuid)'::regprocedure) into d;
  if position('PROSPECT_FIRST' in d) = 0 then
    d := replace(d, 'perform public.job_ensure_setup(q.company_id);', 'if q.customer_id is null and q.lead_id is not null then raise exception ''PROSPECT_FIRST'' using hint = ''Convert the prospect to a customer first.''; end if;' || E'\n  perform public.job_ensure_setup(q.company_id);');
    if position('PROSPECT_FIRST' in d) = 0 then raise exception 'job_from_quote: no se encontró dónde agregar el cambio'; end if;
    execute d;
  end if;
  -- La factura del anticipo sale en el idioma del prospecto
  select pg_get_functiondef('public._quote_deposit_invoice(uuid,text)'::regprocedure) into d;
  if position('from public.leads' in d) = 0 then
    d := replace(d, 'pct := case when q.deposit_type', 'if es is null and q.lead_id is not null then select l.lang = ''es'' into es from public.leads l where l.id = q.lead_id; end if;' || E'\n  pct := case when q.deposit_type');
    if position('from public.leads' in d) = 0 then raise exception '_quote_deposit_invoice: no se encontró dónde agregar el cambio'; end if;
    execute d;
  end if;
end $$;

revoke all on function public.prospect_save(uuid, uuid, jsonb), public.prospect_matches(uuid), public.prospect_convert(uuid, uuid, boolean), public._prospect_link(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.prospect_save(uuid, uuid, jsonb), public.prospect_matches(uuid), public.prospect_convert(uuid, uuid, boolean) to authenticated;

-- ---------- Marca blanca: también con acceso de por vida ----------
-- "De por vida" = acceso a más de 20 años (cortesía o prueba sin fin que da el admin). La prueba normal y la cortesía por unos días no la tienen.
create or replace function public.company_white_label(cid uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((select cp.white_label from public.company_plans cp where cp.company_id = cid), false)
    or exists (
      select 1 from public.company_billing b
      where b.company_id = cid and not coalesce(b.suspended, false)
        and (b.sub_status = 'active'
          or (b.plan in ('monthly', 'quarterly', 'semiannual', 'annual') and b.access_until >= now())
          or (b.plan in ('courtesy', 'trial') and b.access_until >= now() + interval '20 years'))
    );
$$;
-- ¿Se quita "BrightPro" de lo que ve el cliente? Tiene marca blanca Y no pidió dejarlo a la vista
create or replace function public.company_hides_brand(cid uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.company_white_label(cid) and not coalesce((select (p.pdf_settings->>'show_powered')::boolean from public.sales_prefs p where p.company_id = cid), false);
$$;
revoke all on function public.company_white_label(uuid), public.company_hides_brand(uuid) from public;
grant execute on function public.company_white_label(uuid), public.company_hides_brand(uuid) to anon, authenticated, service_role;
do $$ declare d text; begin
  select pg_get_functiondef('public.public_service_report(text)'::regprocedure) into d;
  if position('company_hides_brand' in d) = 0 then execute replace(d, 'public.company_white_label(r.company_id)', 'public.company_hides_brand(r.company_id)'); end if;
end $$;
