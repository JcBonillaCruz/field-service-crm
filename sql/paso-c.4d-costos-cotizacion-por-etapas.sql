-- =====================================================================
-- Paso C.4d · PENDIENTE DE CORRER (beta y producción).
-- La regla de guardar comparaba "d.id = d.quote_id" (sales_docs también tiene una columna quote_id) en vez de la cotización.
-- Por eso los costos internos de la cotización por etapas nunca se guardaban y el proyecto nacía con ganancia de 100%.
-- Se puede correr dos veces.
-- =====================================================================
drop policy if exists construction_quote_costs_all on public.construction_quote_costs;
create policy construction_quote_costs_all on public.construction_quote_costs for all to authenticated
  using (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[]))
  with check (company_id = any ((select public.bp_my('{owner,manager}'::text[]))::uuid[])
    and exists (select 1 from public.sales_docs d where d.id = construction_quote_costs.quote_id and d.company_id = construction_quote_costs.company_id));
