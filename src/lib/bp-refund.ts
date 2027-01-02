import type { SupabaseClient } from "@supabase/supabase-js";
import { syncSubscription } from "@/lib/bp-billing";
import { STRIPE_V2_VERSION, StripeError, stripe } from "@/lib/stripe";

// =====================================================================
// Paso N.4 · Devolver un pago del plan de BrightPro (solo super admin).
//  - Pagos con tarjeta: el dinero sale del saldo de Stripe de BrightPro. Stripe NO regresa su tarifa del cobro original.
//  - Zelle, efectivo o cheque: solo se anota; el dinero se devuelve por fuera.
//  - Stripe manda: lo devuelto se copia de ahí (también lo que se haya devuelto desde el panel de Stripe).
// =====================================================================
type Pay = { id: string; company_id: string; amount: number; refunded: number; plan: string | null; method: string | null; stripe_invoice_id: string | null };
type Intent = { id: string; latest_charge: { amount: number; amount_refunded: number; balance_transaction: { fee: number } | null } | null };
export type RefundInfo = { card: boolean; paid: number; refunded: number; left: number; fee: number };
const r2 = (n: number) => Math.round(n * 100) / 100;

async function intentOf(ref: string) {
  if (ref.startsWith("cs_")) return (await stripe<{ payment_intent: string | null }>(`/v1/checkout/sessions/${ref}`)).payment_intent;
  const l = await stripe<{ data: { payment?: { payment_intent?: string | null } }[] }>("/v1/invoice_payments", { version: STRIPE_V2_VERSION, params: { invoice: ref, status: "paid", limit: 1 } });
  return l.data[0]?.payment?.payment_intent ?? null;
}
const readIntent = (id: string) => stripe<Intent>(`/v1/payment_intents/${id}`, { params: { expand: ["latest_charge.balance_transaction"] } });

async function load(db: SupabaseClient, id: string) {
  const { data } = await db.from("billing_payments").select("id, company_id, amount, refunded, plan, method, stripe_invoice_id").eq("id", id).maybeSingle();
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

export async function refundInfo(db: SupabaseClient, id: string) {
  const { pay, info } = await load(db, id);
  if (info.refunded > Number(pay.refunded)) await db.from("billing_payments").update({ refunded: info.refunded, refunded_at: new Date().toISOString(), refunded_by: "Stripe" }).eq("id", id);
  return info;
}

// end = cancelar su plan y quitar el acceso hoy (la cuenta queda en solo ver y descargar)
export async function refundPayment(db: SupabaseClient, o: { id: string; amount: number; end: boolean; note: string; by: string }) {
  const { pay, intent, info } = await load(db, o.id);
  const amount = r2(o.amount);
  if (!(amount > 0) || amount > info.left + 0.004) throw new Error("amount");
  let refunded = r2(info.refunded + amount), pending = false;
  if (intent) {
    const re = await stripe<{ status: string }>("/v1/refunds", { method: "POST", idempotency: `bp-refund-${pay.id}-${Math.round(refunded * 100)}`,
      params: { payment_intent: intent.id, amount: Math.round(amount * 100), reason: "requested_by_customer", metadata: { company_id: pay.company_id, by: o.by } } });
    if (re.status === "failed" || re.status === "canceled") throw new StripeError("The refund failed.", 402, "refund_failed");
    pending = re.status === "pending";
    const now = await readIntent(intent.id).catch(() => null);
    if (now?.latest_charge) refunded = Math.max(refunded, now.latest_charge.amount_refunded / 100);
  }
  const { error } = await db.from("billing_payments").update({ refunded, refunded_at: new Date().toISOString(), refunded_by: o.by, refund_note: o.note || null }).eq("id", pay.id);
  let warn = Boolean(error); // el dinero ya salió: lo que falle después se avisa, no se repite el reembolso
  if (error) console.error("[bp-refund] no se anotó", pay.id, error.message);
  if (o.end) {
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
  return { amount, card: Boolean(intent), pending, warn, companyId: pay.company_id };
}
