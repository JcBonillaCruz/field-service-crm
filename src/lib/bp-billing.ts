import type { SupabaseClient } from "@supabase/supabase-js";
import { PAID_PLANS, PLAN_MONTHS, type PlanId } from "@/lib/billing";
import { platformSettings } from "@/lib/platform";
import { stripe } from "@/lib/stripe";

// =====================================================================
// Paso 10.4 · Suscripción de BrightPro con cobro automático (Stripe Billing en la cuenta de la PLATAFORMA, no Connect).
//  - El dueño o gerente escoge un plan → Checkout en modo suscripción → Stripe cobra solo cada periodo.
//  - Si la empresa todavía tiene días (prueba o plan pagado), el primer cobro se hace 1 día antes de que se bloquee,
//    así no paga dos veces y nunca se queda sin acceso. Sin días → se cobra en ese momento.
//  - Cada cobro pagado extiende el acceso con billing_extend_stripe() (una sola vez por factura de Stripe).
//  - Cambiar tarjeta o cancelar: portal de Stripe. Cancelar = no se renueva; el acceso dura hasta su fecha.
// =====================================================================
export type PaidPlan = (typeof PAID_PLANS)[number];
export const isPaidPlan = (p: unknown): p is PaidPlan => typeof p === "string" && (PAID_PLANS as readonly string[]).includes(p);

export type AutoPay = { on: boolean; status: string | null; plan: PlanId | null; brand: string | null; last4: string | null; next: string | null; cancelAtEnd: boolean; error: string | null };

type Row = { company_id: string; plan: PlanId; access_until: string; stripe_customer_id: string | null; stripe_subscription_id: string | null; auto_renew: boolean | null;
  sub_status: string | null; sub_plan: PlanId | null; card_brand: string | null; card_last4: string | null; cancel_at_period_end: boolean | null; next_charge_at: string | null; last_charge_error: string | null };

export function autoPayOf(r: Partial<Row> | null | undefined): AutoPay | null {
  // Suscripción terminada o que nunca se completó: se vuelven a mostrar los planes
  if (!r || !r.stripe_subscription_id || ["canceled", "incomplete_expired", "incomplete"].includes(r.sub_status || "")) return null;
  return { on: Boolean(r.auto_renew), status: r.sub_status ?? null, plan: r.sub_plan ?? null, brand: r.card_brand ?? null, last4: r.card_last4 ?? null,
    next: r.next_charge_at ?? null, cancelAtEnd: Boolean(r.cancel_at_period_end), error: r.last_charge_error ?? null };
}

// Lee los datos del cobro automático (si el SQL 10.4 aún no corre en esa base, devuelve null sin romper nada)
export async function autoPayFor(db: SupabaseClient, companyId: string) {
  const { data, error } = await db.from("company_billing")
    .select("stripe_subscription_id, auto_renew, sub_status, sub_plan, card_brand, card_last4, cancel_at_period_end, next_charge_at, last_charge_error")
    .eq("company_id", companyId).maybeSingle();
  return error ? null : autoPayOf(data as Partial<Row> | null);
}

type Customer = { id: string };
type Sub = {
  id: string; status: string; customer: string; cancel_at_period_end: boolean; current_period_end?: number;
  items?: { data?: { current_period_end?: number; price?: { recurring?: { interval_count?: number } } }[] };
  metadata?: Record<string, string>; trial_end?: number | null;
  default_payment_method?: string | { card?: { brand?: string; last4?: string } } | null;
};
type Invoice = { id: string; status: string; amount_paid: number; subscription?: string | null; customer: string; billing_reason?: string;
  parent?: { subscription_details?: { subscription?: string; metadata?: Record<string, string> } } | null;
  lines?: { data?: { metadata?: Record<string, string>; period?: { end?: number } }[] } };
type Session = { id: string; mode: string; status: string; customer: string | null; subscription: string | null; metadata?: Record<string, string>; client_reference_id?: string | null };

const subIdOfInvoice = (inv: Invoice) => inv.subscription || inv.parent?.subscription_details?.subscription || null;
const subEnd = (s: Sub) => s.current_period_end ?? s.items?.data?.[0]?.current_period_end ?? null;

// Cliente de Stripe de la empresa (se crea la primera vez y se guarda)
async function customerFor(db: SupabaseClient, companyId: string, name: string, email: string) {
  const { data } = await db.from("company_billing").select("stripe_customer_id").eq("company_id", companyId).maybeSingle();
  const saved = (data as { stripe_customer_id: string | null } | null)?.stripe_customer_id;
  if (saved) return saved;
  const c = await stripe<Customer>("/v1/customers", { method: "POST", params: { name, email: email || undefined, metadata: { company_id: companyId, platform: "BrightPro" } }, idempotency: `bp-cust-${companyId}` });
  await db.from("company_billing").update({ stripe_customer_id: c.id, updated_at: new Date().toISOString() }).eq("company_id", companyId);
  return c.id;
}

export async function startCheckout(db: SupabaseClient, o: { companyId: string; companyName: string; email: string; plan: PaidPlan; origin: string; lang: "en" | "es" }) {
  const { data: b } = await db.from("company_billing").select("plan, access_until, stripe_subscription_id, sub_status").eq("company_id", o.companyId).maybeSingle();
  const bill = b as { plan: PlanId; access_until: string; stripe_subscription_id: string | null; sub_status: string | null } | null;
  if (!bill) throw new Error("This company has no billing record.");
  if (bill.plan === "courtesy") throw new Error("This account doesn't need a plan.");
  if (bill.stripe_subscription_id && ["active", "trialing", "past_due"].includes(bill.sub_status || "")) throw new Error("Automatic payment is already on. Use “Manage card” to change it.");

  const settings = await platformSettings(db);
  const price = settings.prices[o.plan];
  const months = PLAN_MONTHS[o.plan];
  const customer = await customerFor(db, o.companyId, o.companyName, o.email);
  // Primer cobro: 1 día antes del bloqueo si quedan más de 3 días; si no, en este momento
  const until = new Date(bill.access_until).getTime();
  const firstCharge = until - 86400000;
  const deferred = firstCharge - Date.now() > 3 * 86400000 ? Math.floor(firstCharge / 1000) : undefined;
  const label = o.lang === "es"
    ? { monthly: "Plan mensual", quarterly: "Plan de 3 meses", semiannual: "Plan de 6 meses", annual: "Plan anual" }[o.plan]
    : { monthly: "Monthly plan", quarterly: "3-month plan", semiannual: "6-month plan", annual: "Annual plan" }[o.plan];
  const meta = { company_id: o.companyId, plan: o.plan, months: String(months) };

  const s = await stripe<{ url: string; id: string }>("/v1/checkout/sessions", {
    method: "POST",
    params: {
      mode: "subscription",
      customer,
      client_reference_id: o.companyId,
      locale: o.lang === "es" ? "es" : "en",
      line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(price * 100), recurring: { interval: "month", interval_count: months }, product_data: { name: `BrightPro · ${label}` } } }],
      subscription_data: { metadata: meta, ...(deferred ? { trial_end: deferred, trial_settings: { end_behavior: { missing_payment_method: "cancel" } } } : {}) },
      payment_method_types: ["card"],
      payment_method_collection: "always",
      metadata: meta,
      success_url: `${o.origin}/api/billing/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${o.origin}/dashboard?billing=cancel`,
    },
  });
  return s.url;
}

// Portal de Stripe: cambiar tarjeta, ver recibos y cancelar al final del periodo
async function portalConfig(db: SupabaseClient) {
  const { data } = await db.from("platform_settings").select("stripe_portal_config").eq("id", 1).maybeSingle();
  const saved = (data as { stripe_portal_config: string | null } | null)?.stripe_portal_config;
  if (saved) return saved;
  const c = await stripe<{ id: string }>("/v1/billing_portal/configurations", {
    method: "POST",
    params: {
      business_profile: { headline: "BrightPro" },
      features: {
        payment_method_update: { enabled: true },
        invoice_history: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ["email", "name", "address"] },
        subscription_cancel: { enabled: true, mode: "at_period_end", cancellation_reason: { enabled: true, options: ["too_expensive", "missing_features", "switched_service", "unused", "other"] } },
      },
    },
  });
  await db.from("platform_settings").update({ stripe_portal_config: c.id }).eq("id", 1);
  return c.id;
}

export async function portalUrl(db: SupabaseClient, companyId: string, origin: string, lang: "en" | "es") {
  const { data } = await db.from("company_billing").select("stripe_customer_id").eq("company_id", companyId).maybeSingle();
  const customer = (data as { stripe_customer_id: string | null } | null)?.stripe_customer_id;
  if (!customer) throw new Error("No card on file yet.");
  const p = await stripe<{ url: string }>("/v1/billing_portal/sessions", { method: "POST", params: { customer, configuration: await portalConfig(db), return_url: `${origin}/dashboard`, locale: lang } });
  return p.url;
}

// Guarda el estado de la suscripción (plan, tarjeta, próxima fecha, cancelada al final…)
export async function syncSubscription(db: SupabaseClient, subId: string) {
  const s = await stripe<Sub>(`/v1/subscriptions/${subId}`, { params: { expand: ["default_payment_method"] } });
  let companyId = s.metadata?.company_id;
  if (!companyId) {
    const { data } = await db.from("company_billing").select("company_id").eq("stripe_customer_id", s.customer).maybeSingle();
    companyId = (data as { company_id: string } | null)?.company_id;
  }
  if (!companyId) return null;
  const card = typeof s.default_payment_method === "object" && s.default_payment_method ? s.default_payment_method.card : undefined;
  const alive = ["active", "trialing", "past_due", "incomplete"].includes(s.status);
  const end = subEnd(s);
  const plan = isPaidPlan(s.metadata?.plan) ? s.metadata!.plan : null;
  await db.from("company_billing").update({
    stripe_customer_id: s.customer,
    stripe_subscription_id: s.id,
    auto_renew: alive && !s.cancel_at_period_end,
    sub_status: s.status,
    sub_plan: plan,
    ...(card ? { card_brand: card.brand ?? null, card_last4: card.last4 ?? null } : {}),
    cancel_at_period_end: Boolean(s.cancel_at_period_end),
    next_charge_at: alive && !s.cancel_at_period_end && end ? new Date(end * 1000).toISOString() : null,
    updated_at: new Date().toISOString(),
  }).eq("company_id", companyId);
  return { companyId, sub: s };
}

// Un cobro pagado → extiende el acceso (una sola vez por factura)
export async function recordInvoice(db: SupabaseClient, inv: Invoice) {
  if (inv.status !== "paid" || !inv.amount_paid) return false; // la factura de $0 del periodo de espera no extiende nada
  const subId = subIdOfInvoice(inv);
  if (!subId) return false;
  const synced = await syncSubscription(db, subId);
  if (!synced) return false;
  const plan = isPaidPlan(synced.sub.metadata?.plan) ? synced.sub.metadata!.plan : "monthly";
  const months = PLAN_MONTHS[plan];
  const { error } = await db.rpc("billing_extend_stripe", { p_company: synced.companyId, p_months: months, p_amount: inv.amount_paid / 100, p_plan: plan, p_invoice: inv.id, p_note: `Stripe ${inv.billing_reason === "subscription_cycle" ? "renewal" : "first charge"}` });
  if (error) throw new Error(error.message);
  return true;
}

export async function recordFailure(db: SupabaseClient, inv: Invoice & { last_finalization_error?: { message?: string } | null }) {
  const subId = subIdOfInvoice(inv);
  if (!subId) return null;
  const synced = await syncSubscription(db, subId);
  if (!synced) return null;
  await db.from("company_billing").update({ last_charge_error: "card_declined", updated_at: new Date().toISOString() }).eq("company_id", synced.companyId);
  return synced.companyId;
}

// Regreso del Checkout: no espera al webhook (por si tarda o aún no está puesto)
export async function finishCheckout(db: SupabaseClient, sessionId: string, companyId: string) {
  const s = await stripe<Session>(`/v1/checkout/sessions/${sessionId}`);
  if (s.mode !== "subscription" || (s.metadata?.company_id || s.client_reference_id) !== companyId || !s.subscription) return false;
  await syncSubscription(db, s.subscription);
  const invs = await stripe<{ data: Invoice[] }>("/v1/invoices", { params: { subscription: s.subscription, limit: 3 } });
  for (const inv of invs.data) await recordInvoice(db, inv);
  return true;
}

export async function handleBillingEvent(db: SupabaseClient, type: string, objectId: string) {
  if (type === "checkout.session.completed") {
    const s = await stripe<Session>(`/v1/checkout/sessions/${objectId}`);
    if (s.mode !== "subscription" || !s.subscription) return;
    await syncSubscription(db, s.subscription);
  } else if (type === "invoice.paid" || type === "invoice.payment_succeeded") {
    await recordInvoice(db, await stripe<Invoice>(`/v1/invoices/${objectId}`));
  } else if (type === "invoice.payment_failed") {
    const companyId = await recordFailure(db, await stripe<Invoice>(`/v1/invoices/${objectId}`));
    if (companyId) return { failed: companyId };
  } else if (type.startsWith("customer.subscription.")) {
    await syncSubscription(db, objectId);
  }
  return null;
}
