-- Paso S.4b · company_access es solo para leer: la vista se salta las reglas de company_billing,
-- y Supabase da escritura por defecto a las vistas nuevas (un empleado podía cambiar el plan de su compañía).
revoke all on public.company_access from public, anon, authenticated;
grant select on public.company_access to authenticated;
