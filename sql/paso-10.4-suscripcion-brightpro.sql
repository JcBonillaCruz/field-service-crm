-- =====================================================================
-- Paso 10.4 · Suscripción de BrightPro con cobro automático (Stripe Billing, cuenta de la plataforma)
--   company_billing  → cliente y suscripción de Stripe de cada empresa, tarjeta y próxima fecha de cobro
--   billing_payments → stripe_invoice_id (para no anotar el mismo cobro dos veces)
--   platform_settings → id de la configuración del portal de Stripe (cambiar tarjeta / cancelar)
--   billing_extend_stripe() → extiende el acceso con un cobro de Stripe (una sola vez por factura)
-- Lo escribe solo el servidor (llave de servicio).
-- =====================================================================

alter table public.company_billing
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_subscription_id text,
  add column if not exists auto_renew boolean not null default false,
  add column if not exists sub_status text,
  add column if not exists sub_plan text,
  add column if not exists card_brand text,
  add column if not exists card_last4 text,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists next_charge_at timestamptz,
  add column if not exists last_charge_error text;

create unique index if not exists company_billing_stripe_customer on public.company_billing (stripe_customer_id) where stripe_customer_id is not null;
create unique index if not exists company_billing_stripe_sub on public.company_billing (stripe_subscription_id) where stripe_subscription_id is not null;

alter table public.billing_payments add column if not exists stripe_invoice_id text;
create unique index if not exists billing_payments_stripe_invoice on public.billing_payments (stripe_invoice_id) where stripe_invoice_id is not null;

alter table public.platform_settings add column if not exists stripe_portal_config text;

create or replace function public.billing_extend_stripe(p_company uuid, p_months int, p_amount numeric, p_plan text, p_invoice text, p_note text)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare cur timestamptz; base timestamptz; nxt timestamptz;
begin
  select access_until into cur from company_billing where company_id = p_company for update;
  if cur is null then raise exception 'no billing row'; end if;
  -- Ya anotado: Stripe repite eventos y el regreso del Checkout también llama aquí
  if p_invoice is not null and exists (select 1 from billing_payments where stripe_invoice_id = p_invoice) then return cur; end if;
  base := greatest(cur, bp_midnight(0));
  nxt := base + make_interval(months => p_months);
  update company_billing set access_until = nxt, plan = coalesce(p_plan, plan), suspended = false, suspended_reason = null,
    last_charge_error = null, updated_at = now() where company_id = p_company;
  insert into billing_payments (company_id, amount, months, plan, method, note, period_from, period_to, recorded_by, stripe_invoice_id)
  values (p_company, coalesce(p_amount, 0), p_months, p_plan, 'Card (automatic)', p_note, base, nxt, 'Stripe', p_invoice);
  return nxt;
end $$;
revoke all on function public.billing_extend_stripe(uuid, int, numeric, text, text, text) from public, anon, authenticated;
