-- =====================================================================
-- Paso N.1d · Segunda parte de N.1c: el resto de las funciones que guardan o comparan "hoy".
-- Nómina, financiamiento, gastos fijos, permisos, garantías, taller, proyectos y enlaces que vencen.
-- Solo cambia current_date por company_today(...). No toca datos. Idempotente. Va después de N.1b y N.1c.
-- =====================================================================
grant execute on function public.company_today(uuid) to authenticated; -- la usa un disparador que corre con el usuario

do $$
declare x record; f record; d text;
begin
  for x in select * from (values ('_construction_quote_project', 'q.company_id'), ('cabinet_orders_before', 'new.company_id'), ('financing_auto_run', 'p_company'),
      ('financing_pay', 'f.company_id'), ('financing_save', 'p_company'), ('financing_set_auto', 'v_company'), ('payroll_mark_paid', 'p_company'),
      ('payroll_pay', 'p_company'), ('permit_result', 'p.company_id'), ('public_sales_doc', 'd.company_id'), ('public_service_report', 'r.company_id'),
      ('recurring_expenses_make', 'p_company'), ('recurring_pay', 'r.company_id'), ('tech_job', 'j.company_id')) v(fn, co) loop
    for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.fn and p.prosrc like '%current_date%' loop
      d := replace(pg_get_functiondef(f.oid), 'current_date', 'public.company_today(' || x.co || ')');
      execute d;
    end loop;
  end loop;
end $$;
