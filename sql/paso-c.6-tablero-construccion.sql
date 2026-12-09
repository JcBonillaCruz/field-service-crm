-- =====================================================================
-- Paso C.6 · Tablero de Construcción — alertas vistas
-- Las alertas se calculan solas (proyecto atrasado, detenido, factura vencida, etapa lista para cobrar,
-- orden de cambio esperando firma o rechazada). Aquí solo se guarda cuáles ya vio cada usuario,
-- para que el contador baje (4 → 3) y no vuelva a salir. Si la alerta cambia (ej. de "en riesgo" a "atrasado")
-- tiene otra clave y vuelve a salir.
-- =====================================================================

create table if not exists public.construction_alert_seen (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  key text not null,
  seen_at timestamptz not null default now(),
  primary key (company_id, user_id, key)
);

alter table public.construction_alert_seen enable row level security;

drop policy if exists construction_alert_seen_own on public.construction_alert_seen;
create policy construction_alert_seen_own on public.construction_alert_seen for all
  using (user_id = auth.uid() and exists (select 1 from public.company_members m
    where m.company_id = construction_alert_seen.company_id and m.user_id = auth.uid() and m.is_active))
  with check (user_id = auth.uid() and exists (select 1 from public.company_members m
    where m.company_id = construction_alert_seen.company_id and m.user_id = auth.uid() and m.is_active));

grant select, insert, update, delete on public.construction_alert_seen to authenticated;
