import { NextResponse } from "next/server";
import { admin, pushToUsers } from "@/lib/push";
import { verifySignature } from "@/lib/stripe";
import { handleBillingEvent } from "@/lib/bp-billing";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso 10.4 · Webhook de la CUENTA de BrightPro (no de las cuentas conectadas): suscripciones de los planes.
// Destino en Stripe: "Your account" · URL …/api/stripe/billing-webhook · secreto STRIPE_BILLING_WEBHOOK_SECRET
// Eventos: checkout.session.completed, invoice.paid, invoice.payment_failed,
//          customer.subscription.updated, customer.subscription.deleted
// Acepta eventos normales (snapshot) o "thin": siempre se vuelve a pedir el objeto a Stripe.
// =====================================================================
type Ev = { id: string; type: string; related_object?: { id: string } | null; data?: { object?: { id?: string } } | null; context?: string | null; account?: string | null };

export async function POST(req: Request) {
  const body = await req.text();
  if (!verifySignature(body, req.headers.get("stripe-signature"), process.env.STRIPE_BILLING_WEBHOOK_SECRET))
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "Server key missing" }, { status: 500 });
  let ev: Ev;
  try { ev = JSON.parse(body) as Ev; } catch { return NextResponse.json({ error: "Bad body" }, { status: 400 }); }
  if (ev.context || ev.account) return NextResponse.json({ ok: true, skipped: "connected account" });
  const type = String(ev.type || "").replace(/^v1\./, "");
  const objectId = ev.related_object?.id || ev.data?.object?.id || null;
  if (!objectId) return NextResponse.json({ ok: true, skipped: "no object" });

  const { error: dupe } = await db.from("stripe_events").insert({ id: ev.id, type });
  if (dupe) return NextResponse.json({ ok: true, duplicate: true });
  try {
    const r = await handleBillingEvent(db, type, objectId);
    // Cobro rechazado: aviso al dueño y al gerente (Stripe lo vuelve a intentar solo)
    if (r?.failed) {
      const { data: owners } = await db.from("company_members").select("user_id").eq("company_id", r.failed).in("role", ["owner", "manager"]).eq("is_active", true);
      const ids = ((owners ?? []) as { user_id: string }[]).map((o) => o.user_id);
      if (ids.length) await pushToUsers(r.failed, ids, { title: "BrightPro", body: "We couldn't charge your card for BrightPro. Tap to update it. · No pudimos cobrar tu tarjeta. Toca para cambiarla.", url: "/dashboard/billing/methods", tag: `bp-card-${r.failed}` }).catch(() => 0);
    }
  } catch (e) {
    await db.from("stripe_events").delete().eq("id", ev.id);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
