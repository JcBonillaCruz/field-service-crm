-- =====================================================================
-- Paso C.4f — Marca blanca para quien paga BrightPro
--  * company_white_label(cid): true si la compañía paga un plan (mensual, trimestral, semestral, anual)
--    vigente y no suspendido, o si el admin le prendió la marca blanca a mano (company_plans.white_label).
--  * Prueba, beta y cortesía (gratis) NO tienen marca blanca (salvo que el admin la prenda).
--  * Con marca blanca: sin "Powered by BrightPro" en PDF, enlace del cliente, correos, reportes y reservas;
--    la compañía pone su propio pie de página.
-- Seguro de correr más de una vez.
-- =====================================================================

create or replace function public.company_white_label(cid uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce((select cp.white_label from public.company_plans cp where cp.company_id = cid), false)
    or exists (
      select 1 from public.company_billing b
      where b.company_id = cid and not coalesce(b.suspended, false)
        and (b.sub_status = 'active'
          or (b.plan in ('monthly', 'quarterly', 'semiannual', 'annual') and b.access_until >= now()))
    );
$$;
revoke all on function public.company_white_label(uuid) from public;
grant execute on function public.company_white_label(uuid) to anon, authenticated, service_role;

-- Enlace público de la cotización / factura
create or replace function public.public_sales_doc(tok text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare d public.sales_docs; res jsonb;
begin
  select * into d from public.sales_docs where share_token = tok;
  if d.id is null or (d.share_expires_on is not null and d.share_expires_on < current_date) or d.status = 'void' then return null; end if;
  if d.viewed_at is null then
    update public.sales_docs set viewed_at = now(),
      status = case when status = 'sent' then 'viewed' else status end where id = d.id;
    insert into public.sales_activity (company_id, entity, entity_id, message, actor_name)
      values (d.company_id, d.kind, d.id, initcap(d.kind) || ' viewed by the customer', 'Customer');
    select * into d from public.sales_docs where id = d.id;
  end if;
  select jsonb_build_object(
    'doc', to_jsonb(d) - 'share_token' - 'created_by',
    'lines', coalesce((select jsonb_agg(to_jsonb(l) order by l.position) from public.sales_lines l where l.doc_id = d.id), '[]'::jsonb),
    'company', (select jsonb_build_object('name', c.name) from public.companies c where c.id = d.company_id),
    'prefs', (select jsonb_build_object('logo_url', p.logo_url, 'org_info', p.org_info, 'quote_settings', p.quote_settings,
                                        'invoice_settings', p.invoice_settings, 'pdf_settings', p.pdf_settings)
              from public.sales_prefs p where p.company_id = d.company_id),
    'white_label', public.company_white_label(d.company_id)
  ) into res;
  return res;
end $function$;

-- Reporte de servicio público
create or replace function public.public_service_report(tok text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare r job_service_reports; j jobs;
begin
  if tok is null or length(tok) < 20 then return null; end if;
  select * into r from job_service_reports where share_token = tok;
  if r.id is null or r.file_path is null then return null; end if;
  select * into j from jobs where id = r.job_id;
  if j.id is null then return null; end if;
  return jsonb_build_object(
    'job_number', j.number, 'customer_name', j.customer_name, 'lang', r.lang, 'created_at', r.created_at, 'file_path', r.file_path,
    'company', (select jsonb_build_object('name', c.name) from companies c where c.id = r.company_id),
    'logo_url', (select p.logo_url from sales_prefs p where p.company_id = r.company_id),
    'org_info', (select p.org_info from sales_prefs p where p.company_id = r.company_id),
    'white_label', public.company_white_label(r.company_id),
    'invoice_token', (select d.share_token from sales_docs d where d.id = r.invoice_id and d.status <> 'void'
                       and (d.share_expires_on is null or d.share_expires_on >= current_date)));
end $function$;
