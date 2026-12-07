-- =====================================================================
-- Paso 11.8 · Escanear la placa de un equipo (HVAC) con la cámara
-- Google Vision lee marca, modelo, serie, año de fabricación y refrigerante → el equipo se llena solo.
-- =====================================================================

-- Año de fabricación del equipo
alter table public.customer_equipment add column if not exists mfg_year smallint;
do $$ begin
  alter table public.customer_equipment add constraint customer_equipment_mfg_year_chk check (mfg_year is null or mfg_year between 1950 and 2100);
exception when duplicate_object then null; end $$;

-- Cuenta un escaneo de placa en el mismo tope mensual de escaneos (lo controla solo el super admin).
-- A diferencia de los recibos, también lo puede usar el técnico (cualquier miembro activo de la compañía).
create or replace function public.nameplate_scan_take(p_company uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_month text := to_char(now() at time zone 'America/Chicago', 'YYYY-MM');
  v_on boolean; v_all_cap int; v_co_cap int; v_all int; v_used int;
begin
  if public.inv_role(p_company) is null then raise exception 'not allowed'; end if;
  select scan_enabled, scan_monthly_cap, scan_company_cap into v_on, v_all_cap, v_co_cap from platform_settings where id = 1;
  v_on := coalesce(v_on, true); v_all_cap := coalesce(v_all_cap, 950); v_co_cap := coalesce(v_co_cap, 100);
  if not v_on or v_all_cap = 0 or v_co_cap = 0 then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  select coalesce(sum(scans), 0) into v_all from receipt_scan_usage where month = v_month;
  if v_all >= v_all_cap then return jsonb_build_object('ok', false, 'reason', 'cap'); end if;
  insert into receipt_scan_usage (company_id, month) values (p_company, v_month) on conflict do nothing;
  update receipt_scan_usage set scans = scans + 1, updated_at = now()
   where company_id = p_company and month = v_month and scans < v_co_cap returning scans into v_used;
  if v_used is null then return jsonb_build_object('ok', false, 'reason', 'limit'); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.nameplate_scan_take(uuid) from public, anon;
grant execute on function public.nameplate_scan_take(uuid) to authenticated;

-- Guardar equipo desde un trabajo: ahora también el año de fabricación
create or replace function public.tech_save_equipment(p_job uuid, p jsonb, p_id uuid default null)
returns uuid
language plpgsql security definer set search_path = public
as $function$
declare j jobs; v_id uuid := p_id;
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_view(p_job) then raise exception 'NO_ACCESS'; end if;
  if j.address_id is null then raise exception 'NO_SITE' using hint = 'This job has no Job Site. Ask the office to add the address.'; end if;
  if v_id is null then
    insert into customer_equipment (company_id, customer_id, address_id, kind, brand, model, serial, tonnage, seer, refrigerant, mfg_year,
      location_note, install_date, parts_warranty_until, labor_warranty_until, registered, notes, first_job_id, last_job_id, created_by, created_by_name)
    values (j.company_id, j.customer_id, j.address_id, coalesce(nullif(p ->> 'kind', ''), 'other'),
      nullif(btrim(p ->> 'brand'), ''), nullif(btrim(p ->> 'model'), ''), nullif(btrim(p ->> 'serial'), ''),
      nullif(p ->> 'tonnage', '')::numeric, nullif(p ->> 'seer', '')::numeric, nullif(btrim(p ->> 'refrigerant'), ''), nullif(p ->> 'mfg_year', '')::smallint,
      nullif(btrim(p ->> 'location_note'), ''), nullif(p ->> 'install_date', '')::date,
      nullif(p ->> 'parts_warranty_until', '')::date, nullif(p ->> 'labor_warranty_until', '')::date,
      coalesce((p ->> 'registered')::boolean, false), nullif(btrim(p ->> 'notes'), ''), p_job, p_job, auth.uid(), public.job_actor_name())
    returning id into v_id;
    perform public.job_log(p_job, null, 'updated', 'Equipment added', concat_ws(' · ', p ->> 'brand', p ->> 'model', 'S/N ' || (p ->> 'serial')));
  else
    update customer_equipment set
      kind = coalesce(nullif(p ->> 'kind', ''), kind), brand = nullif(btrim(p ->> 'brand'), ''), model = nullif(btrim(p ->> 'model'), ''),
      serial = nullif(btrim(p ->> 'serial'), ''), tonnage = nullif(p ->> 'tonnage', '')::numeric, seer = nullif(p ->> 'seer', '')::numeric,
      refrigerant = nullif(btrim(p ->> 'refrigerant'), ''), mfg_year = nullif(p ->> 'mfg_year', '')::smallint,
      location_note = nullif(btrim(p ->> 'location_note'), ''),
      install_date = nullif(p ->> 'install_date', '')::date, parts_warranty_until = nullif(p ->> 'parts_warranty_until', '')::date,
      labor_warranty_until = nullif(p ->> 'labor_warranty_until', '')::date, registered = coalesce((p ->> 'registered')::boolean, registered),
      notes = nullif(btrim(p ->> 'notes'), ''), is_active = coalesce((p ->> 'is_active')::boolean, is_active),
      last_job_id = p_job, updated_at = now()
    where id = v_id and address_id = j.address_id;
    if not found then raise exception 'NOT_FOUND'; end if;
  end if;
  return v_id;
end $function$;
