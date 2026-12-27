-- Paso P.1 · Producto igual en Ventas e Inventario (26 dic 2026)
-- inv_create_item acepta también cuenta e impuesto (los pide Ventas). Con valores por defecto: Inventario la sigue llamando igual.
-- De paso: la categoría y la ubicación tienen que ser de la misma compañía.
-- OJO: en producción correr ANTES de subir el código a main.
begin;
drop function if exists public.inv_create_item(uuid, text, text, text, uuid, numeric, numeric, text, uuid, numeric, numeric);
create or replace function public.inv_create_item(
  p_company uuid, p_name text, p_sku text, p_unit text, p_category uuid, p_cost numeric, p_price numeric,
  p_description text, p_location uuid, p_qty numeric, p_min numeric,
  p_account text default 'Sales', p_taxable boolean default true)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare v_id uuid; v_loc uuid;
begin
  if not public.inv_can_manage(p_company) then raise exception 'NO_ACCESS'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'NAME_REQUIRED'; end if;
  if coalesce(btrim(p_sku), '') = '' then raise exception 'SKU_REQUIRED'; end if;
  if p_category is not null and not exists (select 1 from item_categories where id = p_category and company_id = p_company) then raise exception 'NO_ACCESS'; end if;
  if p_location is not null and not exists (select 1 from inventory_locations where id = p_location and company_id = p_company) then raise exception 'NO_ACCESS'; end if;
  if exists (select 1 from items where company_id = p_company and track_inventory and lower(btrim(sku)) = lower(btrim(p_sku))) then
    raise exception 'SKU_EXISTS';
  end if;

  insert into items (company_id, name, item_type, unit, sku, selling_price, account, description, is_active, track_inventory, cost_price, category_id, taxable)
  values (p_company, btrim(p_name), 'goods', nullif(btrim(p_unit), ''), btrim(p_sku), coalesce(p_price, 0), coalesce(nullif(btrim(p_account), ''), 'Sales'),
          nullif(btrim(p_description), ''), true, true, coalesce(p_cost, 0), p_category, coalesce(p_taxable, true))
  returning id into v_id;

  v_loc := coalesce(p_location, public.inv_default_location(p_company));
  insert into inventory_stock (company_id, item_id, location_id, qty, min_qty)
  values (p_company, v_id, v_loc, 0, greatest(coalesce(p_min, 0), 0))
  on conflict (item_id, location_id) do update set min_qty = excluded.min_qty;

  if coalesce(p_qty, 0) > 0 then
    perform public.inv_move(p_company, v_id, 'receive', p_qty, null, v_loc, 'Initial stock');
  end if;
  return v_id;
end $function$;
revoke all on function public.inv_create_item(uuid, text, text, text, uuid, numeric, numeric, text, uuid, numeric, numeric, text, boolean) from public, anon;
grant execute on function public.inv_create_item(uuid, text, text, text, uuid, numeric, numeric, text, uuid, numeric, numeric, text, boolean) to authenticated, service_role;
notify pgrst, 'reload schema';
commit;
