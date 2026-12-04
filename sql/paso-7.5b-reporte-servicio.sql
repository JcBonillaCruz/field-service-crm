-- =====================================================================
-- Paso 7.5b · Reporte de servicio a la medida + historial
-- Cada vez que la oficina guarda, descarga, imprime o manda el reporte queda un renglón con la plantilla y
-- lo que se eligió incluir (secciones, fotos, notas, mensaje). La última versión es la que se usa la próxima vez.
-- Solo dueño, manager y oficina (job_can_manage). Idempotente.
-- =====================================================================
create table if not exists public.job_service_reports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  action text not null check (action in ('saved', 'sent', 'downloaded', 'printed')),
  template text not null default 'classic',
  lang text not null default 'en',
  options jsonb not null default '{}'::jsonb,
  invoice_id uuid,
  sent_to text,
  created_by uuid default auth.uid(),
  created_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists job_service_reports_job on public.job_service_reports(job_id, created_at desc);
alter table public.job_service_reports enable row level security;
drop policy if exists jsr_select on public.job_service_reports;
create policy jsr_select on public.job_service_reports for select using (public.job_can_manage(company_id));

create or replace function public.service_report_log(p_job uuid, p_action text, p_template text, p_lang text, p_options jsonb,
  p_invoice uuid default null, p_sent_to text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare j jobs; v_id uuid;
begin
  select * into j from jobs where id = p_job;
  if j.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.job_can_manage(j.company_id) then raise exception 'NO_ACCESS'; end if;
  insert into job_service_reports (company_id, job_id, action, template, lang, options, invoice_id, sent_to, created_by, created_by_name)
  values (j.company_id, p_job, p_action, coalesce(nullif(p_template, ''), 'classic'), coalesce(nullif(p_lang, ''), 'en'),
          coalesce(p_options, '{}'::jsonb), p_invoice, nullif(btrim(p_sent_to), ''), auth.uid(), public.job_actor_name())
  returning id into v_id;
  if p_action = 'sent' then
    perform public.job_log(p_job, null, 'service_report', 'Service report sent', nullif(btrim(p_sent_to), ''), null, null);
  end if;
  return v_id;
end $$;
grant execute on function public.service_report_log(uuid, text, text, text, jsonb, uuid, text) to authenticated;

-- Al terminar un trabajo se crea solo el borrador de la factura (si todavía no tiene y no se marcó "No invoice needed").
-- Antes, si el colaborador terminaba sin crear el borrador, ya no podía hacerlo y el trabajo quedaba sin factura.
-- La oficina lo revisa, lo convierte y lo manda; el trabajo sigue en "To invoice" hasta que la factura sale.
do $$
declare def text; anchor text := 'perform public.job_log(j.id, p_visit, ''finished'', ''Job finished''';
begin
  def := pg_get_functiondef('public.tech_action(uuid,text,double precision,double precision,real,text,text)'::regprocedure);
  if position('AUTO_DRAFT_INVOICE' in def) = 0 then
    if position(anchor in def) = 0 then raise exception 'tech_action: finish anchor not found'; end if;
    def := replace(def, anchor, E'-- AUTO_DRAFT_INVOICE (Paso 7.5b)\n'
      || E'    if j.invoice_id is null and j.customer_id is not null and j.no_invoice_at is null then\n'
      || E'      begin perform public.job_draft_invoice(j.id); exception when others then raise warning ''auto draft invoice: %'', sqlerrm; end;\n'
      || E'    end if;\n    ' || anchor);
    execute def;
  end if;
end $$;
