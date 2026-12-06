-- Paso 10.5i
-- 1) Avisos de pago vistos: se guardan por usuario en la base (antes solo en el navegador),
--    así al verlo en la computadora ya no sale en el celular.
create table if not exists public.alert_seen (
  user_id uuid not null references auth.users(id) on delete cascade,
  alert_id uuid not null,
  seen_at timestamptz not null default now(),
  primary key (user_id, alert_id)
);
alter table public.alert_seen enable row level security;
drop policy if exists alert_seen_own on public.alert_seen;
create policy alert_seen_own on public.alert_seen for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 2) Tiempo real: cotizaciones, facturas y cobros también avisan a las pantallas abiertas (trabajos y visitas ya lo hacían)
do $$ begin
  begin alter publication supabase_realtime add table public.sales_docs; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.sales_payments; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.alert_seen; exception when duplicate_object then null; end;
end $$;
