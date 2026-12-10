-- Paso 10.5e · Calculadora de precios también al EDITAR un trabajo (ej. trabajo creado desde una cotización).
-- Cambia los renglones de oficina/cotización por los de la calculadora y pone el estimado. Los que agregó el técnico no se tocan.
create or replace function public.job_replace_lines(p_job uuid, p_lines jsonb, p_total numeric)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_company uuid;
begin
  select company_id into v_company from jobs where id = p_job;
  if v_company is null or not public.job_can_manage(v_company) then raise exception 'NO_ACCESS'; end if;
  delete from job_lines where job_id = p_job and source in ('office', 'quote');
  insert into job_lines (company_id, job_id, position, item_id, kind, name, description, quantity, unit, rate, discount, discount_type, amount, source, created_by_name)
    select v_company, p_job, (e.ord - 1)::int, nullif(e.l ->> 'item_id', '')::uuid, coalesce(nullif(e.l ->> 'kind', ''), 'service'),
           coalesce(nullif(btrim(e.l ->> 'name'), ''), 'Item'), nullif(e.l ->> 'description', ''), coalesce((e.l ->> 'quantity')::numeric, 1),
           nullif(e.l ->> 'unit', ''), coalesce((e.l ->> 'rate')::numeric, 0), coalesce((e.l ->> 'discount')::numeric, 0),
           coalesce(nullif(e.l ->> 'discount_type', ''), 'percent'), coalesce((e.l ->> 'amount')::numeric, 0), 'office', public.job_actor_name()
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) with ordinality e(l, ord);
  update jobs set estimated_total = coalesce(p_total, 0), updated_at = now() where id = p_job;
  perform public.job_log(p_job, null, 'updated', 'Price recalculated');
end $$;
grant execute on function public.job_replace_lines(uuid, jsonb, numeric) to authenticated;
