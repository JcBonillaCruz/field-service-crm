-- =====================================================================
-- Paso 7.3c · Los cupones se cuentan en el momento en que se aplican
--  * coupon_uses: cada vez que un código se pone en un trabajo, limpieza recurrente, cotización o factura.
--  * coupons.redemptions = cuántos usos tiene (se recalcula solo). Al quitarlo, se descuenta.
--  * No se cuenta doble: cotización → factura, cotización → trabajo, trabajo → factura y las visitas
--    de una limpieza recurrente cuentan como UN solo uso.
--  * Un trabajo cancelado o borrado, una factura anulada o borrada liberan el código.
-- =====================================================================

create table if not exists public.coupon_uses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  kind text not null check (kind in ('job', 'plan', 'quote', 'invoice')),
  ref_id uuid not null,
  ref_number text,
  customer_name text,
  amount numeric not null default 0,
  created_at timestamptz not null default now(),
  created_by_name text,
  unique (coupon_id, kind, ref_id)
);
create index if not exists coupon_uses_ref on public.coupon_uses (kind, ref_id);
create index if not exists coupon_uses_company on public.coupon_uses (company_id, created_at desc);
alter table public.coupon_uses enable row level security;
drop policy if exists coupon_uses_select on public.coupon_uses;
create policy coupon_uses_select on public.coupon_uses for select using (
  exists (select 1 from public.company_members m where m.company_id = coupon_uses.company_id and m.user_id = auth.uid() and coalesce(m.is_active, true))
);
-- Solo se escribe desde las funciones de abajo
revoke insert, update, delete on public.coupon_uses from anon, authenticated;

-- Contador del cupón
create or replace function public.coupon_uses_recount() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    update public.coupons set redemptions = (select count(*) from public.coupon_uses u where u.coupon_id = new.coupon_id) where id = new.coupon_id;
  end if;
  if tg_op in ('DELETE', 'UPDATE') then
    update public.coupons set redemptions = (select count(*) from public.coupon_uses u where u.coupon_id = old.coupon_id) where id = old.coupon_id;
  end if;
  return null;
end $$;
drop trigger if exists coupon_uses_recount on public.coupon_uses;
create trigger coupon_uses_recount after insert or update or delete on public.coupon_uses for each row execute function public.coupon_uses_recount();

-- Nombre y número del documento (para la pestaña Transacciones del cupón)
create or replace function public.coupon_ref_info(p_kind text, p_ref uuid)
returns table (num text, cust text) language sql stable security definer set search_path to 'public' as $$
  select j.number, j.customer_name from public.jobs j where p_kind = 'job' and j.id = p_ref
  union all select pl.name, pl.customer_name from public.maintenance_plans pl where p_kind = 'plan' and pl.id = p_ref
  union all select d.number, d.customer_name from public.sales_docs d where p_kind in ('quote', 'invoice') and d.id = p_ref
  limit 1;
$$;

-- ¿Se puede usar este código aquí? (si este mismo trabajo/plan ya lo tiene, sí)
create or replace function public.coupon_check(p_company uuid, p_code text, p_kind text default null, p_ref uuid default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare c public.coupons%rowtype; v_tz text; v_today date; v_mine boolean := false;
begin
  if not exists (select 1 from public.company_members m where m.company_id = p_company and m.user_id = auth.uid() and coalesce(m.is_active, true)) then
    raise exception 'NO_ACCESS';
  end if;
  select * into c from public.coupons where company_id = p_company and lower(code) = lower(btrim(p_code)) limit 1;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  select coalesce(nullif(to_jsonb(js)->>'timezone', ''), 'America/Chicago') into v_tz from public.job_settings js where js.company_id = p_company;
  v_today := (now() at time zone coalesce(v_tz, 'America/Chicago'))::date;
  if p_ref is not null then
    v_mine := exists (select 1 from public.coupon_uses u where u.coupon_id = c.id and u.kind = p_kind and u.ref_id = p_ref);
  end if;
  if not c.is_active then return jsonb_build_object('ok', false, 'reason', 'inactive'); end if;
  if c.expires_on is not null and c.expires_on < v_today then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  if not v_mine and c.max_redemptions is not null and c.redemptions >= c.max_redemptions then return jsonb_build_object('ok', false, 'reason', 'maxed'); end if;
  return jsonb_build_object('ok', true, 'code', c.code, 'name', c.name, 'discount_type', c.discount_type, 'discount_value', c.discount_value);
end $$;

-- Poner un código en un trabajo, limpieza recurrente, cotización o factura (cuenta 1 al momento)
create or replace function public.coupon_apply(p_company uuid, p_code text, p_kind text, p_ref uuid, p_amount numeric default 0)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v jsonb; c public.coupons%rowtype; r record;
begin
  if not public.job_can_manage(p_company) then raise exception 'NO_ACCESS' using hint = 'Only the owner, a manager or the office can apply codes.'; end if;
  if p_kind not in ('job', 'plan', 'quote', 'invoice') or p_ref is null then raise exception 'BAD_COUPON' using hint = 'Nothing to apply the code to.'; end if;
  v := public.coupon_check(p_company, p_code, p_kind, p_ref);
  if not (v->>'ok')::boolean then
    raise exception 'BAD_COUPON' using hint = case v->>'reason' when 'not_found' then 'That code doesn''t exist.' when 'inactive' then 'That code is inactive.'
      when 'expired' then 'That code expired.' else 'That code reached its limit.' end;
  end if;
  select * into c from public.coupons where company_id = p_company and lower(code) = lower(btrim(p_code)) limit 1;
  -- Un solo código por documento: si tenía otro, se libera
  delete from public.coupon_uses where kind = p_kind and ref_id = p_ref and coupon_id <> c.id;
  select * into r from public.coupon_ref_info(p_kind, p_ref);
  insert into public.coupon_uses (company_id, coupon_id, kind, ref_id, ref_number, customer_name, amount, created_by_name)
  values (p_company, c.id, p_kind, p_ref, r.num, r.cust, greatest(coalesce(p_amount, 0), 0), public.job_actor_name())
  on conflict (coupon_id, kind, ref_id) do update set amount = excluded.amount, ref_number = excluded.ref_number, customer_name = excluded.customer_name;
  return jsonb_build_object('ok', true, 'code', c.code, 'used', (select redemptions from public.coupons where id = c.id), 'max', c.max_redemptions);
end $$;

-- Quitar el código de un documento (vuelve a quedar disponible)
create or replace function public.coupon_release(p_company uuid, p_kind text, p_ref uuid)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  if not public.job_can_manage(p_company) then raise exception 'NO_ACCESS'; end if;
  delete from public.coupon_uses where company_id = p_company and kind = p_kind and ref_id = p_ref;
  get diagnostics n = row_count;
  return n;
end $$;

-- Quitar el cupón de un trabajo: regresa el descuento al renglón y al estimado, y libera el código
create or replace function public.job_coupon_remove(p_job uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare j public.jobs%rowtype; u record; l record; v_back numeric := 0;
begin
  select * into j from public.jobs where id = p_job for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(j.company_id) then raise exception 'NO_ACCESS'; end if;
  if j.invoice_id is not null then raise exception 'BAD_COUPON' using hint = 'This job already has an invoice. Change the code in the invoice.'; end if;
  select cu.*, c.code into u from public.coupon_uses cu join public.coupons c on c.id = cu.coupon_id where cu.kind = 'job' and cu.ref_id = p_job limit 1;
  if u.id is null then return jsonb_build_object('removed', false); end if;
  -- El renglón que trae el código en su descripción
  select * into l from public.job_lines where job_id = p_job and description ilike '%' || u.code || '%' order by position limit 1 for update;
  if l.id is not null then
    v_back := least(coalesce(u.amount, 0), case when l.discount_type = 'flat' then coalesce(l.discount, 0) else coalesce(u.amount, 0) end);
    update public.job_lines set
      discount = case when discount_type = 'flat' then greatest(coalesce(discount, 0) - v_back, 0) else discount end,
      amount = coalesce(amount, 0) + v_back,
      description = btrim(regexp_replace(description, '\s*·?\s*[^·]*' || u.code || '[^·]*', '', 'i'), ' ·')
    where id = l.id;
    update public.jobs set estimated_total = coalesce(estimated_total, 0) + v_back, updated_at = now() where id = p_job;
  end if;
  delete from public.coupon_uses where id = u.id;
  begin perform public.job_log(p_job, null, 'coupon', 'Promo code removed', u.code); exception when others then null; end;
  return jsonb_build_object('removed', true, 'code', u.code, 'back', v_back);
end $$;

-- Trabajos: cancelado o borrado libera el código; al facturarlo no se cuenta doble
create or replace function public.coupon_uses_job_sync() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.coupon_uses where kind = 'job' and ref_id = old.id;
    return old;
  end if;
  if new.cancelled_at is not null and old.cancelled_at is null then
    delete from public.coupon_uses where kind = 'job' and ref_id = new.id;
  end if;
  if new.invoice_id is not null and new.invoice_id is distinct from old.invoice_id then
    delete from public.coupon_uses i where i.kind = 'invoice' and i.ref_id = new.invoice_id
      and exists (select 1 from public.coupon_uses jj where jj.kind = 'job' and jj.ref_id = new.id and jj.coupon_id = i.coupon_id);
  end if;
  return new;
end $$;
drop trigger if exists coupon_uses_job_upd on public.jobs;
create trigger coupon_uses_job_upd after update of cancelled_at, invoice_id on public.jobs for each row execute function public.coupon_uses_job_sync();
drop trigger if exists coupon_uses_job_del on public.jobs;
create trigger coupon_uses_job_del after delete on public.jobs for each row execute function public.coupon_uses_job_sync();

-- Limpiezas recurrentes borradas o canceladas liberan el código
create or replace function public.coupon_uses_plan_sync() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'DELETE' then delete from public.coupon_uses where kind = 'plan' and ref_id = old.id; return old; end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then delete from public.coupon_uses where kind = 'plan' and ref_id = new.id; end if;
  return new;
end $$;
drop trigger if exists coupon_uses_plan_upd on public.maintenance_plans;
create trigger coupon_uses_plan_upd after update of status on public.maintenance_plans for each row execute function public.coupon_uses_plan_sync();
drop trigger if exists coupon_uses_plan_del on public.maintenance_plans;
create trigger coupon_uses_plan_del after delete on public.maintenance_plans for each row execute function public.coupon_uses_plan_sync();

-- Cotizaciones y facturas: el código del documento cuenta al guardarlo; anulada, rechazada o borrada lo libera
create or replace function public.coupon_uses_doc_sync() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare c public.coupons%rowtype; v_dup boolean;
begin
  if tg_op = 'DELETE' then
    delete from public.coupon_uses where kind = old.kind and ref_id = old.id;
    return old;
  end if;
  if new.kind not in ('quote', 'invoice') then return new; end if;
  if coalesce(btrim(new.coupon_code), '') = '' or new.voided_at is not null or new.declined_at is not null or new.status in ('void', 'declined') then
    delete from public.coupon_uses where kind = new.kind and ref_id = new.id;
    return new;
  end if;
  select * into c from public.coupons where company_id = new.company_id and lower(code) = lower(btrim(new.coupon_code)) limit 1;
  if not found then delete from public.coupon_uses where kind = new.kind and ref_id = new.id; return new; end if;
  delete from public.coupon_uses where kind = new.kind and ref_id = new.id and coupon_id <> c.id;
  -- Ya se contó en la cotización o en el trabajo de donde viene
  v_dup := exists (select 1 from public.coupon_uses u where u.coupon_id = c.id and (
      (u.kind = 'quote' and new.quote_id is not null and u.ref_id = new.quote_id and new.kind = 'invoice')
      or (u.kind = 'job' and u.ref_id in (select jb.id from public.jobs jb where jb.invoice_id = new.id or (new.quote_id is not null and jb.quote_id = new.quote_id)))));
  if v_dup then
    delete from public.coupon_uses where kind = new.kind and ref_id = new.id;
  else
    insert into public.coupon_uses (company_id, coupon_id, kind, ref_id, ref_number, customer_name, created_by_name)
    values (new.company_id, c.id, new.kind, new.id, new.number, new.customer_name, new.created_by_name)
    on conflict (coupon_id, kind, ref_id) do update set ref_number = excluded.ref_number, customer_name = excluded.customer_name;
  end if;
  return new;
end $$;
drop trigger if exists coupon_uses_doc_ins on public.sales_docs;
create trigger coupon_uses_doc_ins after insert on public.sales_docs for each row execute function public.coupon_uses_doc_sync();
drop trigger if exists coupon_uses_doc_upd on public.sales_docs;
create trigger coupon_uses_doc_upd after update of coupon_code, status, voided_at, declined_at, number, customer_name on public.sales_docs for each row execute function public.coupon_uses_doc_sync();
drop trigger if exists coupon_uses_doc_del on public.sales_docs;
create trigger coupon_uses_doc_del after delete on public.sales_docs for each row execute function public.coupon_uses_doc_sync();

-- Trabajo que nace de una cotización con código: no se cuenta otra vez (se queda con el uso de la cotización)
-- Lista de cupones con su estado (para elegir el código en la calculadora)
create or replace function public.coupon_list(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare v_tz text; v_today date;
begin
  if not exists (select 1 from public.company_members m where m.company_id = p_company and m.user_id = auth.uid() and coalesce(m.is_active, true)) then
    raise exception 'NO_ACCESS';
  end if;
  select coalesce(nullif(to_jsonb(js)->>'timezone', ''), 'America/Chicago') into v_tz from public.job_settings js where js.company_id = p_company;
  v_today := (now() at time zone coalesce(v_tz, 'America/Chicago'))::date;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'code', c.code, 'name', c.name, 'discount_type', c.discount_type, 'discount_value', c.discount_value,
      'expires_on', c.expires_on, 'max', c.max_redemptions, 'used', c.redemptions,
      'state', case when not c.is_active then 'inactive' when c.expires_on is not null and c.expires_on < v_today then 'expired'
                    when c.max_redemptions is not null and c.redemptions >= c.max_redemptions then 'maxed' else 'active' end)
    order by (c.is_active and (c.expires_on is null or c.expires_on >= v_today) and (c.max_redemptions is null or c.redemptions < c.max_redemptions)) desc, c.created_at desc)
    from public.coupons c where c.company_id = p_company), '[]'::jsonb);
end $$;

grant execute on function public.coupon_check(uuid, text, text, uuid) to authenticated;
grant execute on function public.coupon_apply(uuid, text, text, uuid, numeric) to authenticated;
grant execute on function public.coupon_release(uuid, text, uuid) to authenticated;
grant execute on function public.job_coupon_remove(uuid) to authenticated;
grant execute on function public.coupon_list(uuid) to authenticated;
revoke execute on function public.coupon_ref_info(text, uuid) from public, anon, authenticated;

-- Poner al día los contadores con los documentos que ya tienen código
insert into public.coupon_uses (company_id, coupon_id, kind, ref_id, ref_number, customer_name, created_by_name)
select d.company_id, c.id, d.kind, d.id, d.number, d.customer_name, d.created_by_name
from public.sales_docs d join public.coupons c on c.company_id = d.company_id and lower(c.code) = lower(btrim(d.coupon_code))
where d.kind in ('quote', 'invoice') and coalesce(btrim(d.coupon_code), '') <> '' and d.voided_at is null and d.declined_at is null
  and not (d.kind = 'invoice' and d.quote_id is not null and exists (select 1 from public.sales_docs q where q.id = d.quote_id and lower(btrim(q.coupon_code)) = lower(c.code)))
on conflict do nothing;
update public.coupons c set redemptions = (select count(*) from public.coupon_uses u where u.coupon_id = c.id);

-- Trabajos que ya traen un código en sus renglones (creados con la calculadora antes de este paso)
insert into public.coupon_uses (company_id, coupon_id, kind, ref_id, ref_number, customer_name, amount, created_by_name)
select distinct on (c.id, j.id) j.company_id, c.id, 'job', j.id, j.number, j.customer_name,
  case when c.discount_type = 'percent' then 0 else c.discount_value end, j.created_by_name
from public.jobs j
join public.job_lines l on l.job_id = j.id
join public.coupons c on c.company_id = j.company_id and l.description ilike '%' || c.code || '%'
where j.cancelled_at is null and j.plan_id is null
  and not exists (select 1 from public.coupon_uses u where u.coupon_id = c.id and u.kind = 'invoice' and u.ref_id = j.invoice_id)
on conflict do nothing;
update public.coupons c set redemptions = (select count(*) from public.coupon_uses u where u.coupon_id = c.id);

-- Limpiezas recurrentes que ya traen código (guardado en la calculadora del plan)
insert into public.coupon_uses (company_id, coupon_id, kind, ref_id, ref_number, customer_name, amount, created_by_name)
select pl.company_id, c.id, 'plan', pl.id, pl.name, pl.customer_name, case when c.discount_type = 'percent' then 0 else c.discount_value end, pl.created_by_name
from public.maintenance_plans pl join public.coupons c on c.company_id = pl.company_id
  and (lower(c.code) = lower(pl.calc->'coupon'->>'code') or lower(c.code) = lower(pl.alt_calc->'coupon'->>'code'))
where pl.status <> 'cancelled'
on conflict do nothing;
