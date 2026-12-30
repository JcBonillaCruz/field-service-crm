-- Paso F.4 (29 dic 2026) · Nueva compra a pagos CON sus pagos anteriores, todo junto: o se guarda completo o no se guarda nada.
-- Usa financing_save y financing_add_past tal como están (ellas revisan el permiso). Se puede correr dos veces. Va ANTES del código.
create or replace function public.financing_create(p_company uuid, p_name text, p_vendor text, p_category text, p_purchased_on date, p_total numeric, p_down numeric, p_opening_paid numeric,
  p_monthly numeric, p_first_due date, p_notes text, p_down_expense boolean, p_expenses uuid[], p_rows jsonb)
returns uuid language plpgsql set search_path to 'public' as $function$
declare
  v_id uuid;
begin
  v_id := public.financing_save(null::uuid, p_company, p_name, p_vendor, p_category, p_purchased_on, p_total, p_down, p_opening_paid, p_monthly, p_first_due, p_notes, p_down_expense);
  if coalesce(array_length(p_expenses, 1), 0) + jsonb_array_length(coalesce(p_rows, '[]'::jsonb)) > 0 then
    perform public.financing_add_past(v_id, p_expenses, p_rows, false); -- lo "pagado sin fecha" va aparte de estos pagos
  end if;
  return v_id;
end;
$function$;
revoke all on function public.financing_create(uuid, text, text, text, date, numeric, numeric, numeric, numeric, date, text, boolean, uuid[], jsonb) from public, anon;
grant execute on function public.financing_create(uuid, text, text, text, date, numeric, numeric, numeric, numeric, date, text, boolean, uuid[], jsonb) to authenticated, service_role;
