-- Paso 11.7 — "Usar una pieza" también desde la bodega
-- Antes: solo se buscaba en la van asignada al usuario. El dueño/oficina (sin van) o una compañía sin vans
-- veía "tu van está vacía" aunque la pieza estuviera en la bodega.
-- Ahora:
--   * Dueño / gerente / oficina: ven las piezas de todas las ubicaciones activas (su van primero, luego bodegas y vans).
--   * Técnico con van: solo su van (como siempre).
--   * Técnico SIN van: puede usar piezas de las bodegas (ubicaciones sin persona asignada).
-- tech_use_part ahora valida que la ubicación elegida sea de la compañía y permitida para ese usuario.

create or replace function public.job_part_stock(p_company uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_manage boolean; v_has_van boolean;
begin
  if public.inv_role(p_company) is null then raise exception 'NO_ACCESS'; end if;
  v_manage := public.job_can_manage(p_company);
  v_has_van := exists (select 1 from inventory_locations where company_id = p_company and assigned_user_id = auth.uid() and is_active);
  return jsonb_build_object(
    'has_van', v_has_van,
    'stock', coalesce((select jsonb_agg(x order by (x->>'mine')::boolean desc, x->>'location_name', x->>'name') from (
      select jsonb_build_object(
        'item_id', i.id, 'name', i.name, 'sku', i.sku, 'unit', i.unit, 'image_url', i.image_url,
        'location_id', l.id, 'location_name', l.name, 'mine', coalesce(l.assigned_user_id = auth.uid(), false),
        'qty', s.qty) as x
      from inventory_stock s
      join items i on i.id = s.item_id
      join inventory_locations l on l.id = s.location_id
      where s.company_id = p_company and l.is_active and i.track_inventory and s.qty > 0
        and (
          l.assigned_user_id = auth.uid()
          or v_manage
          or (not v_has_van and l.assigned_user_id is null)
        )
    ) t), '[]'::jsonb)
  );
end $$;
grant execute on function public.job_part_stock(uuid) to authenticated;

create or replace function public.tech_use_part(p_visit uuid, p_item uuid, p_qty numeric, p_note text default null, p_from uuid default null)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare v job_visits; j jobs; v_from uuid := p_from; v_mov uuid; it items; v_line uuid; loc inventory_locations;
        v_manage boolean; v_has_van boolean;
begin
  select * into v from job_visits where id = p_visit;
  if v.id is null then raise exception 'NOT_FOUND'; end if;
  select * into j from jobs where id = v.job_id;
  v_manage := public.job_can_manage(v.company_id);
  if not (exists (select 1 from job_visit_techs where visit_id = p_visit and user_id = auth.uid()) or v_manage) then
    raise exception 'NO_ACCESS' using hint = 'This visit is not assigned to you.';
  end if;
  if j.cancelled_at is not null or v.status in ('cancelled') then raise exception 'JOB_CLOSED'; end if;
  v_has_van := exists (select 1 from inventory_locations where company_id = v.company_id and assigned_user_id = auth.uid() and is_active);

  if v_from is null then
    select id into v_from from inventory_locations where company_id = v.company_id and assigned_user_id = auth.uid() and is_active order by name limit 1;
    if v_from is null and (v_manage or not v_has_van) then
      select l.id into v_from from inventory_locations l join inventory_stock s on s.location_id = l.id and s.item_id = p_item
       where l.company_id = v.company_id and l.is_active and l.assigned_user_id is null and s.qty > 0
       order by s.qty desc limit 1;
    end if;
    if v_from is null then raise exception 'NO_VAN' using hint = 'You don''t have a van assigned. Ask the office to assign one.'; end if;
  end if;

  -- La ubicación debe ser de esta compañía y permitida para quien usa la pieza
  select * into loc from inventory_locations where id = v_from;
  if loc.id is null or loc.company_id <> v.company_id or not loc.is_active then raise exception 'NOT_FOUND'; end if;
  if not (coalesce(loc.assigned_user_id = auth.uid(), false) or v_manage or (not v_has_van and loc.assigned_user_id is null)) then
    raise exception 'NO_ACCESS' using hint = 'You can only use parts from your own van.';
  end if;

  v_mov := public.inv_move(v.company_id, p_item, 'use', p_qty, v_from, null, 'Used on a job',
             coalesce(nullif(btrim(p_note), ''), j.number), j.id, j.customer_id);
  update inventory_movements set job_id = j.id, customer_id = j.customer_id, visit_id = p_visit, address_id = j.address_id where id = v_mov;

  -- La pieza entra como material del trabajo (para la factura en borrador); si ya estaba, suma la cantidad
  select * into it from items where id = p_item;
  select id into v_line from job_lines where job_id = j.id and item_id = p_item and source = 'scan' limit 1;
  if v_line is null then
    insert into job_lines (company_id, job_id, position, item_id, kind, name, description, quantity, unit, rate, amount, source, movement_id, created_by_name)
    values (v.company_id, j.id, coalesce((select max(position) + 1 from job_lines where job_id = j.id), 0), p_item, 'material',
            it.name, it.description, p_qty, it.unit, coalesce(it.selling_price, 0), round(coalesce(it.selling_price, 0) * p_qty, 2), 'scan', v_mov, public.job_actor_name());
  else
    update job_lines set quantity = quantity + p_qty, amount = round(rate * (quantity + p_qty), 2) where id = v_line;
  end if;
  perform public.job_log(j.id, p_visit, 'part_used', 'Part used: ' || it.name,
    'Qty ' || p_qty::text || coalesce(' · SKU ' || it.sku, '') || ' · From ' || loc.name);
  return v_mov;
end $$;
