-- =====================================================================
-- Paso V.5 (25 dic 2026) · Permisos más rápidos
-- Antes: las reglas preguntaban "¿esta persona es de esta compañía?" UNA VEZ POR CADA FILA.
-- Ahora: se pregunta una sola vez por consulta (bp_my = mis compañías con ese rol) y se compara la lista.
-- Quién ve y quién cambia qué queda EXACTAMENTE igual. Se puede correr dos veces sin problema.
-- =====================================================================
create or replace function public.bp_my(p_roles text[] default null) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.company_id), '{}'::uuid[]) from public.company_members m
  where m.user_id = (select auth.uid()) and m.is_active and (p_roles is null or m.role::text = any (p_roles));
$$;
revoke all on function public.bp_my(text[]) from public;
grant execute on function public.bp_my(text[]) to anon, authenticated, service_role;

create or replace function pg_temp.fast(e text, t text) returns text language plpgsql as $f$
declare
  a text := '(company_id = any ((select public.bp_my())::uuid[]))';
  omo text := '(company_id = any ((select public.bp_my(''{owner,manager,office}''::text[]))::uuid[]))';
  om text := '(company_id = any ((select public.bp_my(''{owner,manager}''::text[]))::uuid[]))';
  ow text := '(company_id = any ((select public.bp_my(''{owner}''::text[]))::uuid[]))';
  l text := '(company_id = any ((select public.bp_my((ARRAY[\1])::text[]))::uuid[]))';
begin
  if e is null then return null; end if;
  e := regexp_replace(e, 'COALESCE\(\(inv_role\(company_id\) = ANY \(ARRAY\[([^\]]*)\]\)\), false\)', l, 'g');
  e := regexp_replace(e, '\(inv_role\(company_id\) = ANY \(ARRAY\[([^\]]*)\]\)\)', l, 'g');
  e := regexp_replace(e, 'COALESCE\(\(inv_role\(company_id\) = ''owner''::text\), false\)', ow, 'g');
  e := regexp_replace(e, '\(inv_role\(company_id\) = ''owner''::text\)', ow, 'g');
  e := regexp_replace(e, '\(inv_role\(company_id\) IS NOT NULL\)', a, 'g');
  e := regexp_replace(e, '\y(?:has_company_role|bp_member)\((company_id|id), ARRAY\[([^\]]*)\]\)', '(\1 = any ((select public.bp_my((ARRAY[\2])::text[]))::uuid[]))', 'g');
  e := regexp_replace(e, '\ybp_member\(company_id\)', a, 'g');
  e := regexp_replace(e, '\yis_company_member\((company_id|id)\)', '(\1 = any ((select public.bp_my())::uuid[]))', 'g');
  e := regexp_replace(e, '\y(?:construction_member|tax_member)\(company_id\)', a, 'g');
  e := regexp_replace(e, '\ycatalog_can\(company_id, false\)', a, 'g');
  e := regexp_replace(e, '\ycatalog_can\(company_id, true\)', omo, 'g');
  e := regexp_replace(e, '\y(?:job_can_manage|inv_can_manage|sales_can|finance_office_can|loc_can_see|maintenance_can)\(company_id\)', omo, 'g');
  e := regexp_replace(e, '\y(?:payroll_can|pay_rates_can|permit_boss|tax_admin)\(company_id\)', om, 'g');
  e := regexp_replace(e, '\(EXISTS \( SELECT 1\s+FROM company_members m\s+WHERE \(\(m\.company_id = ' || t || '\.company_id\) AND \(m\.user_id = \( SELECT auth\.uid\(\) AS uid\)\) AND (?:m\.is_active|COALESCE\(m\.is_active, true\)) AND \(m\.role = ANY \(ARRAY\[([^\]]*)\]\)\)\)\)\)', l, 'g');
  e := regexp_replace(e, '\(EXISTS \( SELECT 1\s+FROM company_members m\s+WHERE \(\(m\.company_id = ' || t || '\.company_id\) AND \(m\.user_id = \( SELECT auth\.uid\(\) AS uid\)\) AND (?:m\.is_active|COALESCE\(m\.is_active, true\))\)\)\)', a, 'g');
  return e;
end $f$;

do $$
declare p record; q text; w text; n int := 0;
begin
  for p in select * from pg_policies where schemaname = 'public' loop
    q := pg_temp.fast(p.qual, p.tablename); w := pg_temp.fast(p.with_check, p.tablename);
    if q is distinct from p.qual or w is distinct from p.with_check then
      execute format('alter policy %I on public.%I', p.policyname, p.tablename)
        || case when q is not null then ' using (' || q || ')' else '' end
        || case when w is not null then ' with check (' || w || ')' else '' end;
      n := n + 1;
    end if;
  end loop;
  raise notice 'reglas cambiadas: %', n;
end $$;

create index if not exists city_permits_inspect_by_idx on public.city_permits (inspect_by) where inspect_by is not null;
