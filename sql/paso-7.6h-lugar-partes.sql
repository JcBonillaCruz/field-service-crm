-- =====================================================================
-- Paso 7.6h · Lugar exacto (pasillo · anaquel · casilla) también para las PARTES en bodega/van
--   inventory_stock gana spot_aisle, spot_shelf, spot_bin (por producto y por ubicación).
--   Solo dueño, manager y oficina lo cambian, con inv_set_spot. La cantidad NO se toca (sigue igual: solo inv_move).
--   Los reportes de herramientas no necesitan SQL (leen work_tools y work_tool_events del 7.6g).
-- =====================================================================
alter table public.inventory_stock add column if not exists spot_aisle text;
alter table public.inventory_stock add column if not exists spot_shelf text;
alter table public.inventory_stock add column if not exists spot_bin text;

create or replace function public.inv_set_spot(p_company uuid, p_item uuid, p_location uuid, p_aisle text, p_shelf text, p_bin text)
returns void language plpgsql security definer set search_path = public as $$
declare v_a text := nullif(btrim(coalesce(p_aisle, '')), ''); v_s text := nullif(btrim(coalesce(p_shelf, '')), ''); v_b text := nullif(btrim(coalesce(p_bin, '')), '');
begin
  if not public.inv_can_manage(p_company) then raise exception 'NO_ACCESS'; end if;
  if not exists (select 1 from items where id = p_item and company_id = p_company) then raise exception 'NOT_FOUND'; end if;
  if not exists (select 1 from inventory_locations where id = p_location and company_id = p_company) then raise exception 'NOT_FOUND'; end if;
  if length(coalesce(v_a, '')) > 40 or length(coalesce(v_s, '')) > 40 or length(coalesce(v_b, '')) > 40 then raise exception 'TOO_LONG'; end if;
  insert into inventory_stock (company_id, item_id, location_id, qty, min_qty, spot_aisle, spot_shelf, spot_bin, updated_at)
  values (p_company, p_item, p_location, 0, 0, v_a, v_s, v_b, now())
  on conflict (item_id, location_id) do update set spot_aisle = v_a, spot_shelf = v_s, spot_bin = v_b, updated_at = now();
end $$;
revoke all on function public.inv_set_spot(uuid, uuid, uuid, text, text, text) from public, anon;
grant execute on function public.inv_set_spot(uuid, uuid, uuid, text, text, text) to authenticated;
