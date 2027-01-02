import type { SupabaseClient } from "@supabase/supabase-js";
import { backToPlan, isPaidPlan, quoteFor, syncSubscription, type PaidPlan } from "@/lib/bp-billing";
import { STRIPE_V2_VERSION, StripeError, stripe } from "@/lib/stripe";

// =====================================================================
// Paso N.4 · Devolver un pago del plan de BrightPro (solo super admin).
//  - Pagos con tarjeta: el dinero sale del saldo de Stripe de BrightPro. Stripe NO regresa su tarifa del cobro original.
//  - Zelle, efectivo o cheque: solo se anota; el dinero se devuelve por fuera.
//  - Si se devuelve un CAMBIO de plan, se puede regresar al plan anterior hasta la fecha que ya tenía pagada (N.4b).
//  - Stripe manda: lo devuelto se copia de ahí (también lo que se haya devuelto desde el panel de Stripe).
// =====================================================================
type Pay = { id: string; company_id: string; amount: number; refunded: number; plan: string | null; method: string | null; stripe_invoice_id: string | null; created_at: string };
type Intent = { id: string; latest_charge: { amount: number; amount_refunded: number; balance_transaction: { fee: number } | null } | null };
export type PrevPlan = { plan: PaidPlan; until: string; next: string; price: number };
export type RefundInfo = { card: boolean; paid: number; refunded: number; left: number; fee: number; prev?: PrevPlan | null };
export type AccountAfter = "end" | "back" | "keep";
const DAY = 86400000;
const r2 = (n: number) => Math.round(n * 100) / 100;

async function intentOf(ref: string) {
  if (ref.startsWith("cs_")) return (await stripe<{ payment_intent: string | null }>(`/v1/checkout/sessions/${ref}`)).payment_intent;
  const l = await stripe<{ data: { payment?: { payment_intent?: string | null } }[] }>("/v1/invoice_payments", { version: STRIPE_V2_VERSION, params: { invoice: ref, status: "paid", limit: 1 } });
  return l.data[0]?.payment?.payment_intent ?? null;
}
const readIntent = (id: string) => stripe<Intent>(`/v1/payment_intents/${id}`, { params: { expand: ["latest_charge.balance_transaction"] } });

async function load(db: SupabaseClient, id: string) {
  const { data } = await db.from("billing_payments").select("id, company_id, amount, refunded, plan, method, stripe_invoice_id, created_at").eq("id", id).maybeSingle();
  const pay = data as Pay | null;
  if (!pay) throw new Error("missing");
  if (!pay.stripe_invoice_id) return { pay, intent: null, info: { card: false, paid: Number(pay.amount), refunded: Number(pay.refunded), left: r2(Number(pay.amount) - Number(pay.refunded)), fee: 0 } as RefundInfo };
  const pi = await intentOf(pay.stripe_invoice_id);
  const intent = pi ? await readIntent(pi) : null;
  const ch = intent?.latest_charge;
  if (!intent || !ch) throw new Error("no_charge");
  const info: RefundInfo = { card: true, paid: ch.amount / 100, refunded: ch.amount_refunded / 100, left: r2((ch.amount - ch.amount_refunded) / 100), fee: r2((ch.balance_transaction?.fee ?? 0) / 100) };
  return { pay, intent, info };
}

// El plan que tenía antes de este pago, si sigue pagado: solo cuando este pago es el último y es el plan que corre hoy
async function previousPlan(db: SupabaseClient, pay: Pay): Promise<PrevPlan | null> {
  const [{ data: rows }, { data: b }] = await Promise.all([
    db.from("billing_payments").select("id, amount, refunded, plan, period_to, stripe_invoice_id").eq("company_id", pay.company_id).order("created_at", { ascending: false }).limit(10),
    db.from("company_billing").select("plan, access_until, stripe_subscription_id, sub_status").eq("company_id", pay.company_id).maybeSingle(),
  ]);
  const l = (rows ?? []) as { id: string; amount: number; refunded: number; plan: string | null; period_to: string | null; stripe_invoice_id: string | null }[];
  const bill = b as { plan: string; access_until: string; stripe_subscription_id: string | null; sub_status: string | null } | null;
  if (!bill?.stripe_subscription_id || !["active", "trialing"].includes(bill.sub_status ?? "") || bill.plan !== pay.plan || l[0]?.id !== pay.id) return null;
  const old = l.slice(1).find((p) => p.stripe_invoice_id && Number(p.refunded) < Number(p.amount));
  const to = old?.period_to ? new Date(old.period_to).getTime() : 0;
  if (!old?.period_to || !isPaidPlan(old.plan) || to < Date.now() + 2 * DAY || to >= new Date(bill.access_until).getTime()) return null;
  return { plan: old.plan, until: old.period_to, next: new Date(to - DAY).toISOString(), price: (await quoteFor(db, pay.company_id, old.plan)).total };
}

export async function refundInfo(db: SupabaseClient, id: string) {
  const { pay, info } = await load(db, id);
  if (info.refunded > Number(pay.refunded)) await db.from("billing_payments").update({ refunded: info.refunded, refunded_at: new Date().toISOString(), refunded_by: "Stripe" }).eq("id", id);
  return { ...info, prev: info.card ? await previousPlan(db, pay) : null };
}

// account: end = cancelar su plan y quitar el acceso hoy (queda en solo ver y descargar) · back = regresar al plan que ya tenía pagado · keep = solo el dinero
// Un pago que ya se devolvió completo se puede abrir otra vez (amount 0) solo para arreglar la cuenta
export async function refundPayment(db: SupabaseClient, o: { id: string; amount: number; account: AccountAfter; lang: "en" | "es"; note: string; by: string }) {
  const { pay, intent, info } = await load(db, o.id);
  const amount = r2(o.amount);
  const only = info.left <= 0 && amount === 0 && o.account !== "keep";
  if (!only && (!(amount > 0) || amount > info.left + 0.004)) throw new Error("amount");
  const prev = o.account === "back" ? await previousPlan(db, pay) : null;
  if (o.account === "back" && !prev) throw new Error("no_previous_plan"); // antes de mover dinero
  let refunded = r2(info.refunded + amount), pending = false;
  if (intent && !only) {
    const re = await stripe<{ status: string }>("/v1/refunds", { method: "POST", idempotency: `bp-refund-${pay.id}-${Math.round(refunded * 100)}`,
      params: { payment_intent: intent.id, amount: Math.round(amount * 100), reason: "requested_by_customer", metadata: { company_id: pay.company_id, by: o.by } } });
    if (re.status === "failed" || re.status === "canceled") throw new StripeError("The refund failed.", 402, "refund_failed");
    pending = re.status === "pending";
    const now = await readIntent(intent.id).catch(() => null);
    if (now?.latest_charge) refunded = Math.max(refunded, now.latest_charge.amount_refunded / 100);
  }
  const { error } = only ? { error: null } : await db.from("billing_payments").update({ refunded, refunded_at: new Date().toISOString(), refunded_by: o.by, refund_note: o.note || null }).eq("id", pay.id);
  let warn = Boolean(error); // el dinero ya salió: lo que falle después se avisa, no se repite el reembolso
  if (error) console.error("[bp-refund] no se anotó", pay.id, error.message);
  if (prev) {
    try { await backToPlan(db, pay.company_id, prev.plan, prev.until, o.lang); } catch (e) { warn = true; console.error("[bp-refund] no regresó al plan anterior", pay.company_id, (e as Error).message); }
  }
  if (o.account === "end") {
    try {
      const { data: b } = await db.from("company_billing").select("plan, stripe_subscription_id").eq("company_id", pay.company_id).maybeSingle();
      const bill = b as { plan: string; stripe_subscription_id: string | null } | null;
      if (bill?.stripe_subscription_id) {
        const s = await stripe<{ status: string }>(`/v1/subscriptions/${bill.stripe_subscription_id}`);
        if (!["canceled", "incomplete_expired"].includes(s.status)) await stripe(`/v1/subscriptions/${bill.stripe_subscription_id}`, { method: "DELETE" });
        await syncSubscription(db, bill.stripe_subscription_id);
      }
      const { error: e } = await db.from("company_billing").update({ access_until: new Date().toISOString(), ...(bill?.plan === "courtesy" ? { plan: "monthly", founder: false } : {}), updated_at: new Date().toISOString() }).eq("company_id", pay.company_id);
      if (e) throw new Error(e.message);
    } catch (e) { warn = true; console.error("[bp-refund] no se cerró el plan", pay.company_id, (e as Error).message); }
  }
  return { amount, card: Boolean(intent), pending, warn, companyId: pay.company_id, prev: warn ? null : prev };
}
