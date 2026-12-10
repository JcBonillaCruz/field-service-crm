-- =====================================================================
-- Paso 11.6 · Pipeline de ventas (todos los módulos)
-- Lead nuevo → Contactado → Cotización enviada → Seguimiento → Ganado / Perdido
-- La etapa se calcula sola con lo que ya existe (leads + cotizaciones). Aquí solo se agregan:
--   · seguimiento automático de cotizaciones sin respuesta (contador y fecha)
--   · marca manual "en seguimiento" (cuando lo arrastran a esa columna)
--   · razón de pérdida de la cotización
-- Los ajustes (encendido, días) viven en sales_prefs.quote_settings (jsonb), sin columnas nuevas.
-- =====================================================================
alter table public.sales_docs add column if not exists followups_sent integer not null default 0;
alter table public.sales_docs add column if not exists last_followup_at timestamptz;
alter table public.sales_docs add column if not exists pipeline_followup boolean not null default false;
alter table public.sales_docs add column if not exists lost_reason text;

-- Para el tablero y el cron: cotizaciones abiertas por compañía
create index if not exists sales_docs_quote_pipeline_idx on public.sales_docs (company_id, status, sent_at) where kind = 'quote';
create index if not exists leads_quote_idx on public.leads (quote_id) where quote_id is not null;
