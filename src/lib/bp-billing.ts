import type { SupabaseClient } from "@supabase/supabase-js";
import { PAID_PLANS, PLAN_MONTHS, type PlanId, type PlatformSettings } from "@/lib/billing";
import { platformSettings } from "@/lib/platform";
import { esc, supportInbox, supportMail } from "@/lib/support-mail";
import { STRIPE_V2_VERSION, StripeError, ensureWalletDomain, publishableKey, stripe } from "@/lib/stripe";

// =====================================================================
// Paso 10.4 → 10.4b · Plan de BrightPro con cobro automático (Stripe Billing en la cuenta de la PLATAFORMA, no Connect).
//  - Un solo plan todo incluido: 1 empresa + N usuarios (platform_settings.included_users). Periodos: 1, 3, 6 o 12 meses.
//  - Extras: usuarios ($/mes c/u, renglón con cantidad) y empresa extra (si el dueño ya paga otra empresa, esta cuesta menos).
//  - Precio especial por empresa (custom_monthly) que pone el super admin; los otros periodos guardan el mismo descuento.
//  - Si la empresa tiene días (prueba o plan pagado), el primer cobro es 1 día antes del bloqueo. Sin días → se cobra ya.
//  - Cada cobro pagado deja el acceso hasta el fin del periodo pagado + 1 día (billing_extend_stripe, una vez por factura).
//  - Fundador de por vida: pago único (solo si el super admin le puso precio), deja la empresa como cortesía para siempre.
// =====================================================================
export type PaidPlan = (typeof PAID_PLANS)[number];
export const isPaidPlan = (p: unknown): p is PaidPlan => typeof p === "string" && (PAID_PLANS as readonly string[]).includes(p);
const DAY = 86400000;

export type AutoPay = { on: boolean; status: string | null; plan: PlanId | null; brand: string | null; last4: string | null; next: string | null; cancelAtEnd: boolean; error: string | null };

type Row = { stripe_subscription_id: string | null; auto_renew: boolean | null; sub_status: string | null; sub_plan: PlanId | null; card_brand: string | null; card_last4: string | null;
  cancel_at_period_end: boolean | null; next_charge_at: string | null; last_charge_error: string | null };

export function autoPayOf(r: Partial<Row> | null | undefined): AutoPay | null {
  // Suscripción terminada o que nunca se completó: se vuelven a mostrar los planes
  if (!r || !r.stripe_subscription_id || ["canceled", "incomplete_expired", "incomplete"].includes(r.sub_status || "")) return null;
  return { on: Boolean(r.auto_renew), status: r.sub_status ?? null, plan: r.sub_plan ?? null, brand: r.card_brand ?? null, last4: r.card_last4 ?? null,
    next: r.next_charge_at ?? null, cancelAtEnd: Boolean(r.cancel_at_period_end), error: r.last_charge_error ?? null };
}

// Lee los datos del cobro automático (si el SQL aún no corre en esa base, devuelve null sin romper nada)
export async function autoPayFor(db: SupabaseClient, companyId: string) {
  const { data, error } = await db.from("company_billing")
    .select("stripe_subscription_id, auto_renew, sub_status, sub_plan, card_brand, card_last4, cancel_at_period_end, next_charge_at, last_charge_error")
    .eq("company_id", companyId).maybeSingle();
  return error ? null : autoPayOf(data as Partial<Row> | null);
}

// ---------------------------------------------------------------------
// Precios
// ---------------------------------------------------------------------
export type Quote = { plan: PaidPlan; months: number; base: number; extraUsers: number; extraUserEach: number; total: number; extraCompany: boolean; custom: boolean };
const r2 = (n: number) => Math.round(n * 100) / 100;

// ¿El dueño ya paga otra empresa a precio normal? Entonces esta es "empresa extra".
// (Una que se paga como extra no cuenta: si contara, las dos saldrían a precio de extra.)
async function ownsOtherPaid(db: SupabaseClient, companyId: string) {
  const { data: co } = await db.from("companies").select("owner_id").eq("id", companyId).maybeSingle();
  const owner = (co as { owner_id: string } | null)?.owner_id;
  if (!owner) return false;
  const { data: others } = await db.from("companies").select("id").eq("owner_id", owner).neq("id", companyId);
  const ids = ((others ?? []) as { id: string }[]).map((o) => o.id);
  if (!ids.length) return false;
  const { data: bills } = await db.from("company_billing").select("plan, access_until, auto_renew, extra_company").in("company_id", ids);
  return ((bills ?? []) as { plan: string; access_until: string; auto_renew: boolean | null; extra_company: boolean | null }[])
    .some((b) => !b.extra_company && (b.auto_renew || (isPaidPlan(b.plan) && new Date(b.access_until).getTime() > Date.now())));
}

// Paso N.7 · La compañía principal del mismo dueño: la que ya paga con tarjeta. Las extras se pueden cobrar a esa tarjeta.
export type MainPayer = { id: string; name: string; customer: string; subscription: string; brand: string; last4: string };
export async function mainPayer(db: SupabaseClient, companyId: string): Promise<MainPayer | null> {
  const { data: co } = await db.from("companies").select("owner_id").eq("id", companyId).maybeSingle();
  const owner = (co as { owner_id: string } | null)?.owner_id;
  return owner ? mainPayerOf(db, owner, companyId) : null;
}
export async function mainPayerOf(db: SupabaseClient, owner: string, skip?: string): Promise<MainPayer | null> {
  const { data: others } = await db.from("companies").select("id, name").eq("owner_id", owner).order("created_at");
  const list = ((others ?? []) as { id: string; name: string }[]).filter((c) => c.id !== skip);
  if (!list.length) return null;
  const { data: bills } = await db.from("company_billing").select("company_id, stripe_customer_id, stripe_subscription_id, sub_status, auto_renew, extra_company, paid_by, card_brand, card_last4").in("company_id", list.map((c) => c.id));
  const rows = (bills ?? []) as { company_id: string; stripe_customer_id: string | null; stripe_subscription_id: string | null; sub_status: string | null; auto_renew: boolean | null; extra_company: boolean | null; paid_by: string | null; card_brand: string | null; card_last4: string | null }[];
  for (const c of list) {
    const b = rows.find((r) => r.company_id === c.id);
    if (b?.auto_renew && !b.extra_company && !b.paid_by && b.stripe_customer_id && b.stripe_subscription_id && b.card_last4 && ["active", "trialing"].includes(b.sub_status || ""))
      return { id: c.id, name: c.name, customer: b.stripe_customer_id, subscription: b.stripe_subscription_id, brand: b.card_brand || "card", last4: b.card_last4 };
  }
  return null;
}

export async function quoteFor(db: SupabaseClient, companyId: string, plan: PaidPlan, settings?: PlatformSettings, extraUsersOverride?: number, asMain = false): Promise<Quote> {
  const s = settings ?? await platformSettings(db);
  const { data } = await db.from("company_billing").select("custom_monthly, extra_users, extra_company, stripe_subscription_id, sub_status").eq("company_id", companyId).maybeSingle();
  const b = (data ?? {}) as { custom_monthly?: number | null; extra_users?: number | null; extra_company?: boolean | null; stripe_subscription_id?: string | null; sub_status?: string | null };
  const months = PLAN_MONTHS[plan];
  // Con pago automático andando se respeta el precio con el que se contrató
  const live = Boolean(b.stripe_subscription_id) && ["active", "trialing", "past_due"].includes(b.sub_status || "");
  const extraCompany = asMain ? false : live ? Boolean(b.extra_company) : await ownsOtherPaid(db, companyId);
  const custom = b.custom_monthly != null;
  // El mismo descuento del periodo se aplica a la empresa extra y al precio especial
  const ratio = s.prices.monthly > 0 ? s.prices[plan] / s.prices.monthly : months;
  const monthly = custom ? Number(b.custom_monthly) : extraCompany ? (s.extra_company_price ?? 10) : s.prices.monthly;
  const base = custom || extraCompany ? r2(monthly * ratio) : s.prices[plan];
  const extraUsers = Math.max(0, extraUsersOverride ?? Number(b.extra_users ?? 0));
  const extraUserEach = r2((s.extra_user_price ?? 5) * months);
  return { plan, months, base, extraUsers, extraUserEach, total: r2(base + extraUsers * extraUserEach), extraCompany, custom };
}

const label = (plan: PaidPlan, lang: "en" | "es") => (lang === "es"
  ? { monthly: "Plan mensual", quarterly: "Plan de 3 meses", semiannual: "Plan de 6 meses", annual: "Plan anual" }
  : { monthly: "Monthly plan", quarterly: "3-month plan", semiannual: "6-month plan", annual: "Annual plan" })[plan];
const extraLabel = (lang: "en" | "es") => (lang === "es" ? "Usuario extra" : "Extra user");
function items(q: Quote, lang: "en" | "es") {
  const recurring = { interval: "month", interval_count: q.months };
  const list: Record<string, unknown>[] = [{ quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(q.base * 100), recurring, product_data: { name: `BrightPro · ${label(q.plan, lang)}` } } }];
  if (q.extraUsers > 0) list.push({ quantity: q.extraUsers, price_data: { currency: "usd", unit_amount: Math.round(q.extraUserEach * 100), recurring, product_data: { name: `BrightPro · ${extraLabel(lang)}` } } });
  return list;
}

// Al cambiar una suscripción, Stripe pide un producto ya creado (no product_data)
async function productFor(name: string) {
  return (await stripe<{ id: string }>("/v1/products", { method: "POST", params: { name } })).id;
}

// Cliente de Stripe de la empresa (se crea la primera vez y se guarda)
async function customerFor(db: SupabaseClient, companyId: string, name: string, email: string) {
  const { data } = await db.from("company_billing").select("stripe_customer_id").eq("company_id", companyId).maybeSingle();
  const saved = (data as { stripe_customer_id: string | null } | null)?.stripe_customer_id;
  if (saved) return saved;
  const c = await stripe<{ id: string }>("/v1/customers", { method: "POST", params: { name, email: email || undefined, metadata: { company_id: companyId, platform: "BrightPro" } }, idempotency: `bp-cust-${companyId}` });
  await db.from("company_billing").update({ stripe_customer_id: c.id, updated_at: new Date().toISOString() }).eq("company_id", companyId);
  return c.id;
}

type Ctx = { companyId: string; companyName: string; email: string; origin: string; lang: "en" | "es"; embedded?: boolean };

// 2 ene 2027 · El pago del plan se hace DENTRO de BrightPro (el mismo formulario de las facturas, CardForm).
// Si falta la llave pública o Stripe no deja, se usa la página de Stripe como antes, para que siempre se pueda pagar.
export type PayStart = { url: string } | { clientSecret: string; publishableKey: string; version: string };
async function openSession(o: Ctx, params: Record<string, unknown>, cancel: string): Promise<PayStart> {
  const back = `${o.origin}/api/billing/return?session_id={CHECKOUT_SESSION_ID}`;
  const pk = o.embedded ? publishableKey() : null;
  if (pk) {
    try {
      const [s] = await Promise.all([
        stripe<{ client_secret?: string | null }>("/v1/checkout/sessions", { method: "POST", version: STRIPE_V2_VERSION, params: { ...params, ui_mode: "elements", return_url: back } }),
        ensureWalletDomain(undefined, new URL(o.origin).hostname),
      ]);
      if (s.client_secret) return { clientSecret: s.client_secret, publishableKey: pk, version: STRIPE_V2_VERSION };
    } catch (e) { console.error("[billing] embedded form failed, using Stripe page:", (e as Error).message); }
  }
  const s = await stripe<{ url: string }>("/v1/checkout/sessions", { method: "POST", params: { ...params, locale: o.lang, success_url: back, cancel_url: cancel } });
  return { url: s.url };
}

// Lo que se revisa antes de contratar: que no tenga ya un plan andando, su precio y desde cuándo se le cobra
async function readyToPay(db: SupabaseClient, o: { companyId: string; plan: PaidPlan; extraUsers?: number }) {
  const { data: b } = await db.from("company_billing").select("plan, access_until, stripe_subscription_id, sub_status").eq("company_id", o.companyId).maybeSingle();
  const bill = b as { plan: PlanId; access_until: string; stripe_subscription_id: string | null; sub_status: string | null } | null;
  if (!bill) throw new Error("This company has no billing record.");
  if (bill.plan === "courtesy") throw new Error("This account doesn't need a plan.");
  if (bill.stripe_subscription_id && ["active", "trialing", "past_due"].includes(bill.sub_status || "")) throw new Error("Automatic payment is already on. Change the plan in Billing.");
  if (o.extraUsers != null) await db.from("company_billing").update({ extra_users: Math.max(0, Math.min(500, Math.round(o.extraUsers))) }).eq("company_id", o.companyId);

  const q = await quoteFor(db, o.companyId, o.plan);
  // Primer cobro: 1 día antes del bloqueo si quedan más de 3 días; si no, en este momento
  const firstCharge = new Date(bill.access_until).getTime() - DAY;
  const deferred = firstCharge - Date.now() > 3 * DAY ? Math.floor(firstCharge / 1000) : undefined;
  const meta = { company_id: o.companyId, plan: o.plan, months: String(q.months), ...(q.extraCompany ? { extra_company: "1" } : {}) } as Record<string, string>;
  return { q, deferred, meta };
}

// Paso N.7 · Activar una compañía extra con la tarjeta de la principal: sin volver a escribirla. Es un cobro aparte en la misma tarjeta.
// Si la tarjeta no pasa, no se activa nada (error_if_incomplete) y se ofrece usar otra.
export async function startWithMain(db: SupabaseClient, o: { companyId: string; companyName: string; plan: PaidPlan; extraUsers?: number; lang: "en" | "es"; mainId: string }) {
  const { q, deferred, meta } = await readyToPay(db, o);
  const main = await mainPayer(db, o.companyId);
  if (!main || main.id !== o.mainId) throw new Error(o.lang === "es" ? "Tu compañía principal ya no tiene una tarjeta activa. Usa otra tarjeta." : "Your main company no longer has an active card. Use another card.");
  // Las extras usan la tarjeta predeterminada del cliente de Stripe: así, al cambiarla en la principal, cambia para todas
  const cust = await stripe<{ invoice_settings?: { default_payment_method?: string | null } }>(`/v1/customers/${main.customer}`);
  if (!cust.invoice_settings?.default_payment_method) {
    const ms = await stripe<Sub>(`/v1/subscriptions/${main.subscription}`);
    const pm = typeof ms.default_payment_method === "string" ? ms.default_payment_method : ms.default_payment_method?.id;
    if (!pm) throw new Error("Card not found.");
    await stripe(`/v1/customers/${main.customer}`, { method: "POST", params: { invoice_settings: { default_payment_method: pm } } });
  }
  const recurring = { interval: "month", interval_count: q.months };
  const line = async (quantity: number, each: number, name: string) => ({ quantity, price_data: { currency: "usd", unit_amount: Math.round(each * 100), recurring, product: await productFor(`BrightPro · ${name} · ${o.companyName}`.slice(0, 240)) } });
  const its = [await line(1, q.base, label(o.plan, o.lang)), ...(q.extraUsers > 0 ? [await line(q.extraUsers, q.extraUserEach, extraLabel(o.lang))] : [])];
  const s = await stripe<Sub>("/v1/subscriptions", { method: "POST", idempotency: `bp-main-${o.companyId}-${o.plan}-${q.extraUsers}-${Math.floor(Date.now() / 60000)}`, params: {
    customer: main.customer, items: its, off_session: true, payment_behavior: "error_if_incomplete", metadata: { ...meta, paid_by: main.id }, ...(deferred ? { trial_end: deferred } : {}),
  } }).catch(async (e) => {
    if (e instanceof StripeError && e.status === 402) throw new Error(o.lang === "es" ? "Esa tarjeta no pasó y no se activó nada. Usa otra tarjeta." : "That card was declined and nothing was activated. Use another card.");
    // Se cortó a medias: ¿Stripe sí la creó? Si sí, se sigue con ella (si no, quedaría cobrando sin compañía)
    const l = await stripe<{ data: Sub[] }>("/v1/subscriptions", { params: { customer: main.customer, limit: 100 } });
    const made = l.data.find((x) => x.metadata?.company_id === o.companyId && ["active", "trialing"].includes(x.status));
    if (made) return made;
    throw e;
  });
  // Ya está pagada: si anotarla falla, no se repite el cobro; el aviso de Stripe (webhook) la termina de anotar
  await db.from("company_billing").update({ stripe_subscription_id: s.id }).eq("company_id", o.companyId);
  try {
    await syncSubscription(db, s.id);
    const invs = await stripe<{ data: Invoice[] }>("/v1/invoices", { params: { subscription: s.id, limit: 3 } });
    for (const inv of invs.data) await recordInvoice(db, inv);
  } catch (e) { console.error("[billing] activada pero no anotada", s.id, (e as Error).message); }
}

export async function startCheckout(db: SupabaseClient, o: Ctx & { plan: PaidPlan; extraUsers?: number }) {
  const { q, deferred, meta } = await readyToPay(db, o);
  const customer = await customerFor(db, o.companyId, o.companyName, o.email);
  return openSession(o, {
      mode: "subscription", customer, client_reference_id: o.companyId,
      line_items: items(q, o.lang),
      subscription_data: { metadata: meta, ...(deferred ? { trial_end: deferred, trial_settings: { end_behavior: { missing_payment_method: "cancel" } } } : {}) },
      allowed_payment_method_types: ["card"], billing_address_collection: "required", customer_update: { address: "auto", name: "auto" }, payment_method_collection: "always", allow_promotion_codes: true,
      metadata: meta,
  }, `${o.origin}/dashboard/billing?billing=cancel`);
}

// Fundador de por vida: un solo pago (solo si el super admin le puso precio y quedan lugares)
export async function founderLeft(db: SupabaseClient, s?: PlatformSettings) {
  const st = s ?? await platformSettings(db);
  if (!st.founder_price) return 0;
  const { count } = await db.from("billing_payments").select("id", { count: "exact", head: true }).eq("plan", "founder");
  return Math.max(0, (st.founder_limit ?? 50) - (count ?? 0));
}
export async function startFounder(db: SupabaseClient, o: Ctx) {
  const st = await platformSettings(db);
  if (!st.founder_price || (await founderLeft(db, st)) <= 0) throw new Error("The founder offer is not available.");
  const customer = await customerFor(db, o.companyId, o.companyName, o.email);
  return openSession(o, {
      mode: "payment", customer, client_reference_id: o.companyId, allowed_payment_method_types: ["card"], billing_address_collection: "required", customer_update: { address: "auto", name: "auto" },
      invoice_creation: { enabled: true },
      line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(st.founder_price * 100), product_data: { name: o.lang === "es" ? "BrightPro · Fundador de por vida" : "BrightPro · Lifetime founder" } } }],
      metadata: { company_id: o.companyId, plan: "founder" },
  }, `${o.origin}/dashboard/billing?billing=cancel`);
}

// ---------------------------------------------------------------------
// Suscripción: leer, guardar, cambiar de plan, extras, cancelar / volver a renovar
// ---------------------------------------------------------------------
type Sub = {
  id: string; status: string; customer: string; cancel_at_period_end: boolean; current_period_end?: number; trial_end?: number | null;
  items: { data: { id: string; quantity: number; current_period_end?: number; price: { unit_amount: number | null; product: string; recurring?: { interval_count?: number } } }[] };
  metadata?: Record<string, string>;
  default_payment_method?: string | { id: string; card?: { brand?: string; last4?: string; exp_month?: number; exp_year?: number } } | null;
};
type Invoice = { id: string; number: string | null; status: string; amount_paid: number; amount_due: number; total: number; created: number; subscription?: string | null; customer: string; billing_reason?: string;
  hosted_invoice_url?: string | null; invoice_pdf?: string | null; status_transitions?: { paid_at?: number | null };
  parent?: { subscription_details?: { subscription?: string } } | null;
  lines?: { data?: { period?: { end?: number }; description?: string | null }[] } };
type Session = { id: string; mode: string; status: string; payment_status?: string; customer: string | null; subscription: string | null; invoice?: string | null; amount_total?: number | null; metadata?: Record<string, string>; client_reference_id?: string | null };

const subIdOfInvoice = (inv: Invoice) => inv.subscription || inv.parent?.subscription_details?.subscription || null;
const subEnd = (s: Sub) => s.current_period_end ?? s.items?.data?.[0]?.current_period_end ?? null;

async function companyOfSub(db: SupabaseClient, s: Sub) {
  if (s.metadata?.company_id) return s.metadata.company_id;
  const { data } = await db.from("company_billing").select("company_id").eq("stripe_customer_id", s.customer).maybeSingle();
  return (data as { company_id: string } | null)?.company_id ?? null;
}

export async function syncSubscription(db: SupabaseClient, subId: string) {
  const s = await stripe<Sub>(`/v1/subscriptions/${subId}`, { params: { expand: ["default_payment_method"] } });
  const companyId = await companyOfSub(db, s);
  if (!companyId) return null;
  let card = typeof s.default_payment_method === "object" && s.default_payment_method ? s.default_payment_method.card : undefined;
  if (!card) {
    const c = await stripe<{ invoice_settings?: { default_payment_method?: { card?: { brand?: string; last4?: string } } | null } }>(`/v1/customers/${s.customer}`, { params: { expand: ["invoice_settings.default_payment_method"] } }).catch(() => null);
    card = c?.invoice_settings?.default_payment_method?.card;
  }
  const alive = ["active", "trialing", "past_due", "incomplete"].includes(s.status);
  const end = subEnd(s);
  const plan = isPaidPlan(s.metadata?.plan) ? s.metadata!.plan : null;
  const extra = s.items.data.find((i) => i.price && s.items.data.indexOf(i) > 0);
  // Una extra que se cobra a la tarjeta de la principal usa el cliente de Stripe de la principal: no se anota como suyo
  const by = s.metadata?.paid_by && s.metadata.paid_by !== companyId ? ((await db.from("companies").select("id").eq("id", s.metadata.paid_by).maybeSingle()).data as { id: string } | null)?.id ?? null : null;
  await db.from("company_billing").update({
    ...(by ? {} : { stripe_customer_id: s.customer }), paid_by: alive ? by : null, stripe_subscription_id: s.id,
    auto_renew: alive && !s.cancel_at_period_end, sub_status: s.status, sub_plan: plan, extra_company: alive && s.metadata?.extra_company === "1",
    ...(card ? { card_brand: card.brand ?? null, card_last4: card.last4 ?? null } : {}),
    ...(alive ? { extra_users: extra?.quantity ?? 0 } : {}),
    cancel_at_period_end: Boolean(s.cancel_at_period_end),
    next_charge_at: alive && !s.cancel_at_period_end && end ? new Date(end * 1000).toISOString() : null,
    updated_at: new Date().toISOString(),
  }).eq("company_id", companyId);
  return { companyId, sub: s };
}

async function liveSub(db: SupabaseClient, companyId: string) {
  const { data } = await db.from("company_billing").select("stripe_subscription_id, sub_status").eq("company_id", companyId).maybeSingle();
  const r = data as { stripe_subscription_id: string | null; sub_status: string | null } | null;
  if (!r?.stripe_subscription_id || ["canceled", "incomplete_expired"].includes(r.sub_status || "")) return null;
  return stripe<Sub>(`/v1/subscriptions/${r.stripe_subscription_id}`);
}

// Cambiar de plan (o de periodo) con la suscripción activa: se cobra la diferencia y el periodo nuevo empieza hoy
export async function changePlan(db: SupabaseClient, companyId: string, plan: PaidPlan, lang: "en" | "es") {
  const sub = await liveSub(db, companyId);
  if (!sub) throw new Error("There's no automatic payment to change.");
  const q = await quoteFor(db, companyId, plan);
  const [main, extra] = sub.items.data;
  const recurring = { interval: "month", interval_count: q.months };
  const its: Record<string, unknown>[] = [{ id: main.id, quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(q.base * 100), recurring, product: await productFor(`BrightPro · ${label(plan, lang)}`) } }];
  if (extra) its.push(q.extraUsers > 0 ? { id: extra.id, quantity: q.extraUsers, price_data: { currency: "usd", unit_amount: Math.round(q.extraUserEach * 100), recurring, product: await productFor(`BrightPro · ${extraLabel(lang)}`) } } : { id: extra.id, deleted: true });
  else if (q.extraUsers > 0) its.push({ quantity: q.extraUsers, price_data: { currency: "usd", unit_amount: Math.round(q.extraUserEach * 100), recurring, product: await productFor(`BrightPro · ${extraLabel(lang)}`) } });
  const trialing = sub.status === "trialing";
  // error_if_incomplete: si la tarjeta no pasa, Stripe contesta 402 y no cambia nada (pending_if_incomplete no acepta price_data)
  await stripe<Sub>(`/v1/subscriptions/${sub.id}`, { method: "POST", version: STRIPE_V2_VERSION, params: {
    items: its, metadata: { ...(sub.metadata ?? {}), plan, months: String(q.months) }, cancel_at_period_end: false,
    ...(trialing ? { proration_behavior: "none" } : { proration_behavior: "always_invoice", billing_cycle_anchor: { type: "now" }, payment_behavior: "error_if_incomplete" }),
  } }).catch((e) => {
    if (e instanceof StripeError && e.status === 402) throw new Error(lang === "es" ? "Tu tarjeta no pasó y tu plan no cambió. Agrega otra tarjeta en Formas de pago e intenta otra vez." : "Your card was declined and your plan didn't change. Add another card in Payment methods and try again.");
    throw e;
  });
  await syncSubscription(db, sub.id);
}

// Devolvieron un cambio de plan (Paso N.4b): regresa al plan de antes, que ya está pagado hasta `until`. Hoy no se cobra nada;
// el siguiente cobro es 1 día antes de que termine ese acceso, como siempre.
export async function backToPlan(db: SupabaseClient, companyId: string, plan: PaidPlan, until: string, lang: "en" | "es") {
  const sub = await liveSub(db, companyId);
  if (!sub) throw new Error("There's no automatic payment to change.");
  const q = await quoteFor(db, companyId, plan);
  const [main, extra] = sub.items.data;
  const recurring = { interval: "month", interval_count: q.months };
  const its: Record<string, unknown>[] = [{ id: main.id, quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(q.base * 100), recurring, product: await productFor(`BrightPro · ${label(plan, lang)}`) } }];
  if (extra) its.push(q.extraUsers > 0 ? { id: extra.id, quantity: q.extraUsers, price_data: { currency: "usd", unit_amount: Math.round(q.extraUserEach * 100), recurring, product: await productFor(`BrightPro · ${extraLabel(lang)}`) } } : { id: extra.id, deleted: true });
  await stripe<Sub>(`/v1/subscriptions/${sub.id}`, { method: "POST", params: {
    items: its, metadata: { ...(sub.metadata ?? {}), plan, months: String(q.months) }, proration_behavior: "none", trial_end: Math.floor((new Date(until).getTime() - DAY) / 1000),
  } });
  await syncSubscription(db, sub.id);
  const { error } = await db.from("company_billing").update({ plan, access_until: until, updated_at: new Date().toISOString() }).eq("company_id", companyId);
  if (error) throw new Error(error.message);
}

// Usuarios extra: con suscripción se ajusta el renglón (se prorratea en el próximo cobro); sin ella solo se guarda
export async function setExtraUsers(db: SupabaseClient, companyId: string, n: number, lang: "en" | "es") {
  const qty = Math.max(0, Math.min(500, Math.round(n)));
  const sub = await liveSub(db, companyId);
  if (!sub) { await db.from("company_billing").update({ extra_users: qty }).eq("company_id", companyId); return; }
  const plan = isPaidPlan(sub.metadata?.plan) ? sub.metadata!.plan : "monthly";
  const q = await quoteFor(db, companyId, plan, undefined, qty);
  const extra = sub.items.data[1];
  const recurring = { interval: "month", interval_count: q.months };
  const its = extra
    ? [qty > 0 ? { id: extra.id, quantity: qty } : { id: extra.id, deleted: true }]
    : qty > 0 ? [{ quantity: qty, price_data: { currency: "usd", unit_amount: Math.round(q.extraUserEach * 100), recurring, product: await productFor(`BrightPro · ${extraLabel(lang)}`) } }] : [];
  if (its.length) await stripe(`/v1/subscriptions/${sub.id}`, { method: "POST", params: { items: its, proration_behavior: "create_prorations" } });
  await db.from("company_billing").update({ extra_users: qty }).eq("company_id", companyId);
  await syncSubscription(db, sub.id);
}

// ---------------------------------------------------------------------
// Paso N.8 · El dueño ya no tiene una compañía a precio normal: su extra más antigua pasa a ser la principal, a precio normal.
//  - Siempre con 7 días o más de aviso por correo: si su próximo cobro es antes, ese cobro sale igual y el cambio queda para el siguiente
//    (esto corre al terminar la principal y otra vez cada día).
//  - No cobra nada hoy. No aplica si tiene una compañía de cortesía o si la extra tiene precio especial.
// ---------------------------------------------------------------------
const NOTICE = 7 * DAY;
export async function promoteExtras(db: SupabaseClient, onlyOwner?: string) {
  const { data } = await db.from("company_billing").select("company_id, custom_monthly, companies!company_billing_company_id_fkey!inner(owner_id, name, created_at)").eq("extra_company", true).eq("auto_renew", true).in("sub_status", ["active", "trialing"]);
  type R = { company_id: string; custom_monthly: number | null; companies: { owner_id: string; name: string; created_at: string } };
  const rows = ((data ?? []) as unknown as R[]).filter((r) => !onlyOwner || r.companies.owner_id === onlyOwner).sort((a, b) => a.companies.created_at.localeCompare(b.companies.created_at));
  let n = 0;
  for (const owner of Array.from(new Set(rows.map((r) => r.companies.owner_id)))) {
    try {
      const r = rows.find((x) => x.companies.owner_id === owner)!;
      if (r.custom_monthly != null || (await ownsOtherPaid(db, r.company_id))) continue;
      const { data: all } = await db.from("companies").select("id").eq("owner_id", owner);
      const { count: free } = await db.from("company_billing").select("company_id", { count: "exact", head: true }).eq("plan", "courtesy").in("company_id", ((all ?? []) as { id: string }[]).map((c) => c.id));
      if (free) continue;
      const sub = await liveSub(db, r.company_id);
      const next = sub ? subEnd(sub) : null;
      if (!sub || sub.cancel_at_period_end || !next || next * 1000 - Date.now() < NOTICE) continue;
      const plan = isPaidPlan(sub.metadata?.plan) ? sub.metadata!.plan : "monthly";
      const before = await quoteFor(db, r.company_id, plan), q = await quoteFor(db, r.company_id, plan, undefined, undefined, true);
      const { data: info } = await db.rpc("admin_companies", { p_company: r.company_id });
      const who = ((info ?? []) as { owner_email: string | null; owner_language: string | null }[])[0];
      const es = who?.owner_language !== "en", lang = es ? "es" : "en";
      await stripe(`/v1/subscriptions/${sub.id}`, { method: "POST", params: {
        items: [{ id: sub.items.data[0].id, quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(q.base * 100), recurring: { interval: "month", interval_count: q.months }, product: await productFor(`BrightPro · ${label(plan, lang)} · ${r.companies.name}`.slice(0, 240)) } }],
        metadata: { ...(sub.metadata ?? {}), extra_company: "" }, proration_behavior: "none" } });
      await syncSubscription(db, sub.id);
      n++;
      if (who?.owner_email) {
        const usd = (x: number) => `$${x.toFixed(2)}`, day = new Date(next * 1000).toLocaleDateString(es ? "es-US" : "en-US", { timeZone: "America/Chicago", day: "numeric", month: "long", year: "numeric" });
        const m = es
          ? { s: `Cambia el precio de ${r.companies.name} en BrightPro`, p: [`${r.companies.name} tenía precio de compañía extra porque pagabas otra compañía a precio normal. Como esa ya no está activa, ${r.companies.name} pasa a ser tu compañía principal.`, `Desde el ${day} pagas ${usd(q.total)} en lugar de ${usd(before.total)}. Hoy no se te cobra nada.`, "Si no quieres seguir, cancela la renovación en Facturación antes de esa fecha."] }
          : { s: `The price of ${r.companies.name} in BrightPro is changing`, p: [`${r.companies.name} had the extra-company price because you were paying for another company at the regular price. Since that one is no longer active, ${r.companies.name} becomes your main company.`, `From ${day} you pay ${usd(q.total)} instead of ${usd(before.total)}. Nothing is charged today.`, "If you don't want to continue, cancel the renewal in Billing before that date."] };
        const sent = await supportMail({ to: who.owner_email, replyTo: supportInbox(), subject: m.s, text: m.p.join("\n\n"),
          html: `<div style="font-family:Arial,sans-serif;color:#0b1f3a;max-width:560px;font-size:15px;line-height:1.55"><h2 style="margin:0 0 12px">${esc(m.s)}</h2>${m.p.map((x) => `<p style="margin:0 0 12px">${esc(x)}</p>`).join("")}</div>` });
        if (!sent) console.error("[billing] no salió el aviso de cambio de precio", r.company_id);
      }
    } catch (e) { console.error("[billing] promoteExtras", owner, (e as Error).message); }
  }
  return n;
}

// Si esta es la única a precio normal, ¿qué extra subiría al cancelarla? (para decirlo antes de que confirme)
export async function wouldRise(db: SupabaseClient, companyId: string): Promise<{ name: string; price: number; plan: PaidPlan } | null> {
  const { data: me } = await db.from("companies").select("owner_id, company_billing!company_billing_company_id_fkey(extra_company)").eq("id", companyId).maybeSingle();
  const m = me as unknown as { owner_id: string; company_billing: { extra_company: boolean } | { extra_company: boolean }[] | null } | null;
  const mine = Array.isArray(m?.company_billing) ? m?.company_billing[0] : m?.company_billing;
  if (!m || mine?.extra_company) return null;
  const { data: cos } = await db.from("companies").select("id, name").eq("owner_id", m.owner_id).neq("id", companyId).order("created_at");
  const list = (cos ?? []) as { id: string; name: string }[];
  if (!list.length) return null;
  const { data: bs } = await db.from("company_billing").select("company_id, plan, access_until, auto_renew, extra_company, sub_status, sub_plan, custom_monthly").in("company_id", list.map((c) => c.id));
  const b = (bs ?? []) as { company_id: string; plan: string; access_until: string; auto_renew: boolean | null; extra_company: boolean | null; sub_status: string | null; sub_plan: string | null; custom_monthly: number | null }[];
  if (b.some((x) => x.plan === "courtesy" || (!x.extra_company && (x.auto_renew || (isPaidPlan(x.plan) && new Date(x.access_until).getTime() > Date.now()))))) return null;
  const c = list.find((l) => b.some((x) => x.company_id === l.id && x.extra_company && x.auto_renew && ["active", "trialing"].includes(x.sub_status || "")));
  const x = c && b.find((y) => y.company_id === c.id);
  if (!c || !x || x.custom_monthly != null) return null;
  const plan = isPaidPlan(x.sub_plan) ? x.sub_plan : "monthly";
  return { name: c.name, plan, price: (await quoteFor(db, c.id, plan, undefined, undefined, true)).total };
}

// La compañía se va a borrar: se cancela su suscripción hoy mismo, para que nunca se le vuelva a cobrar
export async function stopBilling(db: SupabaseClient, companyId: string) {
  const sub = await liveSub(db, companyId);
  if (sub && !["canceled", "incomplete_expired"].includes(sub.status)) await stripe(`/v1/subscriptions/${sub.id}`, { method: "DELETE" });
}

export async function setRenewal(db: SupabaseClient, companyId: string, renew: boolean) {
  const sub = await liveSub(db, companyId);
  if (!sub) throw new Error("There's no automatic payment.");
  await stripe(`/v1/subscriptions/${sub.id}`, { method: "POST", params: { cancel_at_period_end: !renew } });
  await syncSubscription(db, sub.id);
}

// Nombre y dirección para las facturas de BrightPro (también en el cliente de Stripe, que las imprime)
export async function setDetails(db: SupabaseClient, companyId: string, name: string, address: string) {
  const n = name.trim().slice(0, 120), a = address.trim().slice(0, 240);
  await db.from("company_billing").update({ billing_name: n || null, billing_address: a || null, updated_at: new Date().toISOString() }).eq("company_id", companyId);
  const customer = await customerOf(db, companyId);
  if (customer) await stripe(`/v1/customers/${customer}`, { method: "POST", params: { ...(n ? { name: n } : {}), ...(a ? { address: { line1: a } } : {}) } }).catch(() => null);
}

// ---------------------------------------------------------------------
// Facturas y tarjetas (para el apartado Facturación)
// ---------------------------------------------------------------------
async function customerOf(db: SupabaseClient, companyId: string) {
  const { data } = await db.from("company_billing").select("stripe_customer_id").eq("company_id", companyId).maybeSingle();
  return (data as { stripe_customer_id: string | null } | null)?.stripe_customer_id ?? null;
}

export type BillInvoice = { id: string; number: string; status: string; amount: number; date: string; pdf: string | null; url: string | null; what: string };
export async function listInvoices(db: SupabaseClient, companyId: string): Promise<BillInvoice[]> {
  const { data: b } = await db.from("company_billing").select("stripe_customer_id, stripe_subscription_id, paid_by").eq("company_id", companyId).maybeSingle();
  const row = b as { stripe_customer_id: string | null; stripe_subscription_id: string | null; paid_by: string | null } | null;
  // La principal ve todas las facturas de su tarjeta; una extra, solo las suyas
  const which = row?.paid_by && row.stripe_subscription_id ? { subscription: row.stripe_subscription_id } : row?.stripe_customer_id ? { customer: row.stripe_customer_id } : null;
  if (!which) return [];
  const r = await stripe<{ data: Invoice[] }>("/v1/invoices", { params: { ...which, limit: 100 } });
  return r.data.filter((i) => i.status !== "draft" && (i.total > 0 || i.amount_paid > 0)).map((i) => ({
    id: i.id, number: i.number || i.id.slice(-8).toUpperCase(),
    status: i.status === "paid" ? "paid" : i.status === "open" ? (i.amount_due > 0 ? "due" : "open") : i.status,
    amount: (i.status === "paid" ? i.amount_paid : i.total) / 100,
    date: new Date(((i.status_transitions?.paid_at ?? null) || i.created) * 1000).toISOString(),
    pdf: i.invoice_pdf ?? null, url: i.hosted_invoice_url ?? null, what: i.lines?.data?.[0]?.description ?? "",
  }));
}

export type BillCard = { id: string; brand: string; last4: string; exp: string; isDefault: boolean; expiresBeforeRenewal: boolean };
export async function listCards(db: SupabaseClient, companyId: string): Promise<BillCard[]> {
  const customer = await customerOf(db, companyId);
  if (!customer) return [];
  const [pms, cust, ap] = await Promise.all([
    stripe<{ data: { id: string; card?: { brand: string; last4: string; exp_month: number; exp_year: number } }[] }>(`/v1/customers/${customer}/payment_methods`, { params: { type: "card", limit: 20 } }),
    stripe<{ invoice_settings?: { default_payment_method?: string | null } }>(`/v1/customers/${customer}`),
    autoPayFor(db, companyId),
  ]);
  const def = cust.invoice_settings?.default_payment_method ?? null;
  const next = ap?.next ? new Date(ap.next).getTime() : null;
  return pms.data.filter((p) => p.card).map((p, i) => {
    const c = p.card!;
    const endOfExp = new Date(c.exp_year, c.exp_month, 1).getTime(); // primer día del mes siguiente
    return { id: p.id, brand: c.brand, last4: c.last4, exp: `${String(c.exp_month).padStart(2, "0")}/${c.exp_year}`,
      isDefault: def ? p.id === def : i === 0, expiresBeforeRenewal: next != null && endOfExp <= next };
  });
}

// Agregar tarjeta: Checkout en modo "setup" (Stripe guarda la tarjeta; BrightPro nunca la ve)
export async function startAddCard(db: SupabaseClient, o: Ctx) {
  const { data: pb } = await db.from("company_billing").select("paid_by").eq("company_id", o.companyId).maybeSingle();
  if ((pb as { paid_by: string | null } | null)?.paid_by) throw new Error(o.lang === "es" ? "Esta compañía se paga con la tarjeta de tu compañía principal. Cámbiala ahí." : "This company is paid with your main company's card. Change it there.");
  const customer = await customerFor(db, o.companyId, o.companyName, o.email);
  return openSession(o, {
    mode: "setup", customer, currency: "usd", allowed_payment_method_types: ["card"], billing_address_collection: "required", metadata: { company_id: o.companyId, purpose: "card" },
  }, `${o.origin}/dashboard/billing/methods`);
}

export async function setDefaultCard(db: SupabaseClient, companyId: string, pm: string) {
  const customer = await customerOf(db, companyId);
  if (!customer) throw new Error("No card on file yet.");
  const p = await stripe<{ customer: string | null }>(`/v1/payment_methods/${pm}`);
  if (p.customer !== customer) throw new Error("Card not found.");
  await stripe(`/v1/customers/${customer}`, { method: "POST", params: { invoice_settings: { default_payment_method: pm } } });
  const sub = await liveSub(db, companyId);
  if (sub) { await stripe(`/v1/subscriptions/${sub.id}`, { method: "POST", params: { default_payment_method: pm } }); await syncSubscription(db, sub.id); }
  // Si un cobro quedó pendiente por tarjeta rechazada, se intenta otra vez con la nueva
  if (sub && sub.status === "past_due") {
    const open = await stripe<{ data: { id: string }[] }>("/v1/invoices", { params: { subscription: sub.id, status: "open", limit: 3 } });
    for (const inv of open.data) await stripe(`/v1/invoices/${inv.id}/pay`, { method: "POST", params: { payment_method: pm } }).catch(() => null);
  }
  // Las compañías extra que se cobran a esta tarjeta ya toman la nueva; si alguna tenía un cobro pendiente, se intenta otra vez
  for (const id of await extrasOf(db, companyId)) {
    const open = await stripe<{ data: { id: string }[] }>("/v1/invoices", { params: { subscription: id, status: "open", limit: 3 } });
    for (const inv of open.data) await stripe(`/v1/invoices/${inv.id}/pay`, { method: "POST", params: { payment_method: pm } }).catch(() => null);
    await syncSubscription(db, id);
  }
}

// Suscripciones vivas de las compañías extra que se cobran a la tarjeta de esta
export async function extrasOf(db: SupabaseClient, companyId: string) {
  const { data } = await db.from("company_billing").select("stripe_subscription_id, sub_status").eq("paid_by", companyId);
  return ((data ?? []) as { stripe_subscription_id: string | null; sub_status: string | null }[]).filter((r) => r.stripe_subscription_id && ["active", "trialing", "past_due"].includes(r.sub_status || "")).map((r) => r.stripe_subscription_id as string);
}

export async function removeCard(db: SupabaseClient, companyId: string, pm: string) {
  const cards = await listCards(db, companyId);
  const c = cards.find((x) => x.id === pm);
  if (!c) throw new Error("Card not found.");
  const ap = await autoPayFor(db, companyId);
  if (c.isDefault && cards.length === 1 && (ap?.on || (await extrasOf(db, companyId)).length > 0)) throw new Error("Add another card first: automatic payment needs one.");
  if (c.isDefault && cards.length > 1) await setDefaultCard(db, companyId, cards.find((x) => x.id !== pm)!.id);
  await stripe(`/v1/payment_methods/${pm}/detach`, { method: "POST" });
}

// ---------------------------------------------------------------------
// Cobros: extender el acceso, fallas, regreso del Checkout y webhook
// ---------------------------------------------------------------------
export async function recordInvoice(db: SupabaseClient, inv: Invoice) {
  if (inv.status !== "paid" || !inv.amount_paid) return false; // la factura de $0 del periodo de espera no extiende nada
  const subId = subIdOfInvoice(inv);
  if (!subId) return false;
  const synced = await syncSubscription(db, subId);
  if (!synced) return false;
  const plan = isPaidPlan(synced.sub.metadata?.plan) ? synced.sub.metadata!.plan : "monthly";
  const end = Math.max(...(inv.lines?.data ?? []).map((l) => l.period?.end ?? 0), subEnd(synced.sub) ?? 0);
  const until = new Date(end * 1000 + DAY).toISOString(); // 1 día de colchón para que el siguiente cobro llegue antes del bloqueo
  const note = inv.billing_reason === "subscription_cycle" ? "Stripe renewal" : inv.billing_reason === "subscription_update" ? "Stripe plan change" : "Stripe first charge";
  const { error } = await db.rpc("billing_extend_stripe", { p_company: synced.companyId, p_until: until, p_amount: inv.amount_paid / 100, p_plan: plan, p_invoice: inv.id, p_note: note, p_months: PLAN_MONTHS[plan] });
  if (error) throw new Error(error.message);
  return true;
}

export async function recordFailure(db: SupabaseClient, inv: Invoice) {
  const subId = subIdOfInvoice(inv);
  if (!subId) return null;
  const synced = await syncSubscription(db, subId);
  if (!synced) return null;
  // Falló un cambio de plan (no la renovación): el plan actual sigue pagado, no se marca como cobro rechazado
  if (inv.billing_reason === "subscription_update" && ["active", "trialing"].includes(synced.sub.status)) return null;
  await db.from("company_billing").update({ last_charge_error: "card_declined", updated_at: new Date().toISOString() }).eq("company_id", synced.companyId);
  return synced.companyId;
}

async function recordFounder(db: SupabaseClient, s: Session) {
  const companyId = s.metadata?.company_id || s.client_reference_id;
  if (!companyId || s.payment_status !== "paid") return false;
  const ref = s.invoice || s.id;
  const { data: dupe } = await db.from("billing_payments").select("id").eq("stripe_invoice_id", ref).maybeSingle();
  if (dupe) return true;
  await db.from("company_billing").update({ plan: "courtesy", founder: true, access_until: "2099-12-31T06:00:00Z", suspended: false, suspended_reason: null, updated_at: new Date().toISOString() }).eq("company_id", companyId);
  await db.from("billing_payments").insert({ company_id: companyId, amount: (s.amount_total ?? 0) / 100, months: 0, plan: "founder", method: "Card", note: "Lifetime founder", recorded_by: "Stripe", stripe_invoice_id: ref });
  // Si tenía pago automático, se cancela: ya no tiene que pagar más
  const sub = await liveSub(db, companyId).catch(() => null);
  if (sub) { await stripe(`/v1/subscriptions/${sub.id}`, { method: "DELETE" }).catch(() => null); await syncSubscription(db, sub.id).catch(() => null); }
  return true;
}

// Tarjeta nueva desde "Añadir método de pago": queda como predeterminada
async function recordSetup(db: SupabaseClient, s: Session & { setup_intent?: string | null }) {
  const companyId = s.metadata?.company_id;
  if (!companyId || !s.setup_intent) return false;
  const si = await stripe<{ payment_method: string | null }>(`/v1/setup_intents/${s.setup_intent}`);
  if (si.payment_method) await setDefaultCard(db, companyId, si.payment_method);
  return true;
}

// Regreso del Checkout: no espera al webhook (por si tarda o aún no está puesto)
export async function finishCheckout(db: SupabaseClient, sessionId: string, companyId: string) {
  const s = await stripe<Session & { setup_intent?: string | null }>(`/v1/checkout/sessions/${sessionId}`);
  if ((s.metadata?.company_id || s.client_reference_id) !== companyId) return null;
  if (s.mode === "setup") return (await recordSetup(db, s)) ? "card" : null;
  if (s.mode === "payment" && s.metadata?.plan === "founder") return (await recordFounder(db, s)) ? "founder" : null;
  if (s.mode !== "subscription" || !s.subscription) return null;
  await syncSubscription(db, s.subscription);
  const invs = await stripe<{ data: Invoice[] }>("/v1/invoices", { params: { subscription: s.subscription, limit: 3 } });
  for (const inv of invs.data) await recordInvoice(db, inv);
  return "ok";
}

export async function handleBillingEvent(db: SupabaseClient, type: string, objectId: string) {
  if (type === "checkout.session.completed") {
    const s = await stripe<Session & { setup_intent?: string | null }>(`/v1/checkout/sessions/${objectId}`);
    if (s.mode === "subscription" && s.subscription) await syncSubscription(db, s.subscription);
    else if (s.mode === "payment" && s.metadata?.plan === "founder") await recordFounder(db, s);
    else if (s.mode === "setup") await recordSetup(db, s);
  } else if (type === "invoice.paid" || type === "invoice.payment_succeeded") {
    await recordInvoice(db, await stripe<Invoice>(`/v1/invoices/${objectId}`));
  } else if (type === "invoice.payment_failed") {
    const companyId = await recordFailure(db, await stripe<Invoice>(`/v1/invoices/${objectId}`));
    if (companyId) return { failed: companyId };
  } else if (type.startsWith("customer.subscription.")) {
    const r = await syncSubscription(db, objectId);
    if (r && r.sub.status === "canceled") {
      const { data: co } = await db.from("companies").select("owner_id").eq("id", r.companyId).maybeSingle();
      if (co) await promoteExtras(db, (co as { owner_id: string }).owner_id);
    }
  }
  return null;
}
