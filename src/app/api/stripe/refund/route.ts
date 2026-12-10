import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { round2 } from "@/lib/sales";
import { stripe, stripeReady } from "@/lib/stripe";
import { syncRefund } from "@/lib/stripe-sync";

export const dynamic = "force-dynamic";

// Paso 10.3 · Reembolso total o parcial de un pago en línea (dueño o gerente)
//   POST { payment_id (sales_payments.id), amount }
export async function POST(req: Request) {
  if (!stripeReady()) return NextResponse.json({ error: "Online payments aren't set up yet." }, { status: 501 });
  const { current, user } = await getSession();
  const db = admin();
  if (!current || !db) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  if (current.role !== "owner" && current.role !== "manager") return NextResponse.json({ error: "Only the owner or a manager can refund." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { payment_id?: unknown; amount?: unknown };
  const paymentId = typeof body.payment_id === "string" ? body.payment_id : "";
  const { data: sp } = await db.from("stripe_payments").select("id, account_id, payment_intent_id, amount, applied, refunded, status, app_fee")
    .eq("sales_payment_id", paymentId).eq("company_id", current.id).maybeSingle();
  if (!sp?.payment_intent_id) return NextResponse.json({ error: "This payment wasn't made online." }, { status: 404 });
  // La oficina escribe cuánto se le regresa de la FACTURA; si pagó el precio con tarjeta, Stripe regresa la parte proporcional
  const charged = Number(sp.amount) || 0;
  const applied = sp.applied == null ? charged : Number(sp.applied);
  const scale = applied > 0 ? charged / applied : 1;
  const chargedLeft = round2(charged - Number(sp.refunded));
  const left = round2(chargedLeft / scale);
  const asked = round2(Number(body.amount));
  if (!Number.isFinite(asked) || asked <= 0) return NextResponse.json({ error: "Enter the amount to refund." }, { status: 400 });
  if (asked > left + 0.004) return NextResponse.json({ error: `You can refund up to $${left.toFixed(2)}.` }, { status: 400 });
  const amount = asked >= left - 0.004 ? chargedLeft : Math.min(round2(asked * scale), chargedLeft);
  try {
    await stripe("/v1/refunds", {
      method: "POST", account: sp.account_id, idempotency: `refund-${sp.id}-${Math.round((Number(sp.refunded) + amount) * 100)}`,
      params: { payment_intent: sp.payment_intent_id, amount: Math.round(amount * 100), refund_application_fee: Number(sp.app_fee) > 0 ? "true" : undefined, metadata: { by: user.email } },
    });
    // El webhook también lo registra; aquí se hace de una vez para que la factura cambie ya
    const pi = await stripe<{ latest_charge: string }>(`/v1/payment_intents/${sp.payment_intent_id}`, { account: sp.account_id });
    const charge = await stripe<Parameters<typeof syncRefund>[1]>(`/v1/charges/${pi.latest_charge}`, { account: sp.account_id });
    await syncRefund(db, charge, sp.account_id, user.fullName || user.email || "Office");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || "Stripe error" }, { status: 502 });
  }
}
