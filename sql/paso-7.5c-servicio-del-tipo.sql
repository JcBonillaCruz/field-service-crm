-- =====================================================================
-- Paso 7.5c · Un trabajo nunca llega a la factura "vacío"
-- Si el trabajo no tiene servicios cargados, el tipo de trabajo (Deep cleaning, Move-in…) entra como el servicio a cobrar:
--   · con el precio estimado del trabajo, si lo tiene;
--   · si no, en empresas de limpieza, con el precio MÍNIMO de ese servicio en Precios de limpieza;
--   · si tampoco hay, en $0 para que la oficina ponga el precio en el borrador.
-- Antes, si el colaborador terminaba un trabajo sin estimado, el borrador salía en $0 y sin renglones (JOB-000002).
-- Idempotente.
-- =====================================================================
create or replace function public.job_seed_lines(p_job uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare j jobs; v_name text; v_key text; v_rates jsonb; v_custom jsonb; v_price numeric := 0; v_from text := 'estimate';
begin
  select * into j from jobs where id = p_job;
  if j.id is null or exists (select 1 from job_lines where job_id = p_job) then return false; end if;
  select name into v_name from job_types where id = j.job_type_id;
  if coalesce(j.estimated_total, 0) > 0 then
    v_price := j.estimated_total;
  elsif public.company_is_cleaning(j.company_id) and v_name is not null then
    select data->'rates', data->'custom' into v_rates, v_custom from cleaning_prices where company_id = j.company_id;
    v_key := case
      when v_name ~* 'move.?in' then 'move_in'
      when v_name ~* 'move.?out|mudanza' then 'move_out'
      when v_name ~* 'post' then 'post'
      when v_name ~* 'new.?constr|nueva' then 'new'
      when v_name ~* 'deep|profund' then 'deep'
      when v_name ~* 'office|oficina|comercial' then 'office'
      when v_name ~* 'airbnb|turnover' then 'turnover'
      when v_name ~* 'regular' then 'regular' end;
    if v_key is null and v_custom is not null then
      select c->>'id' into v_key from jsonb_array_elements(v_custom) c where lower(btrim(c->>'name')) = lower(btrim(v_name)) limit 1;
    end if;
    if v_key is not null and v_rates ? v_key then
      v_price := coalesce(nullif(v_rates->v_key->>'min', '')::numeric, nullif(v_rates->v_key->>'base', '')::numeric, 0);
      v_from := 'minimum';
    end if;
  end if;
  if v_price <= 0 then v_from := 'none'; end if;
  insert into job_lines (company_id, job_id, position, kind, name, description, quantity, rate, discount, discount_type, amount, source, created_by_name)
  values (j.company_id, p_job, 0, 'service', coalesce(nullif(btrim(v_name), ''), nullif(btrim(j.title), ''), 'Service'),
    case when v_name is not null and nullif(btrim(j.title), '') is not null and lower(btrim(j.title)) <> lower(btrim(v_name)) then btrim(j.title) end,
    1, v_price, 0, 'percent', v_price, 'office', public.job_actor_name());
  perform public.job_log(p_job, null, 'note', case v_from
    when 'estimate' then 'Service line added from the estimate'
    when 'minimum' then 'Service line added at the minimum price of this service: review it before sending'
    else 'Service line added without a price: set the price before sending' end);
  return true;
end $$;

-- Trabajos de limpieza ya terminados que quedaron sin servicio: se les agrega el renglón
-- (el borrador de factura lo muestra como renglón pendiente para agregar).
do $$ declare r record; begin
  for r in select j.id from jobs j where public.company_is_cleaning(j.company_id) and j.status = 'completed'
    and not exists (select 1 from job_lines l where l.job_id = j.id) loop
    perform public.job_seed_lines(r.id);
  end loop;
end $$;
