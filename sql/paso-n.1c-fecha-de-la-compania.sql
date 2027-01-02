-- =====================================================================
-- Paso N.1c · La fecha de "hoy" es la de la compañía, no la del servidor (UTC).
-- Después de las 6 p.m. en Texas, la factura de un trabajo terminado salía con la fecha de mañana.
-- Solo cambia current_date por company_today(...) dentro de estas funciones. No toca datos. Idempotente.
-- =====================================================================
create or replace function public.company_today(p_company uuid)
returns date language plpgsql stable security definer set search_path = public as $$
begin
  return (now() at time zone coalesce((select nullif(btrim(timezone), '') from job_settings where company_id = p_company), 'America/Chicago'))::date;
exception when others then
  return (now() at time zone 'America/Chicago')::date;
end $$;
revoke all on function public.company_today(uuid) from public, anon, authenticated;

do $$
declare x record; f record; d text;
begin
  for x in select * from (values ('job_draft_invoice', 'j.company_id'), ('_quote_deposit_invoice', 'q.company_id'), ('_construction_co_apply', 'd.company_id'),
      ('_construction_progress_invoice', 'pr.company_id'), ('mcp_create_draft', 'p_company'), ('permit_money_save', 'p.company_id'),
      ('supply_incident_decide', 'i.company_id'), ('supply_report', 's.company_id')) v(fn, co) loop
    for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.fn and p.prosrc like '%current_date%' loop
      d := replace(pg_get_functiondef(f.oid), 'current_date', 'public.company_today(' || x.co || ')');
      execute d;
    end loop;
  end loop;
end $$;
