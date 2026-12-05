import { NextResponse } from "next/server";
import { admin } from "@/lib/push";
import { originOf, stripe, verifySignature } from "@/lib/stripe";
import { failSession, getSession, recordSession, syncAccount, syncRefund } from "@/lib/stripe-sync";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso 10.3 · Webhook de Stripe (destino "BrightPro Beta": cuentas conectadas, eventos "thin").
// Un evento thin solo trae el tipo, la cuenta (context) y el id del objeto: aquí se pide el objeto actualizado a Stripe.
// También acepta eventos normales (snapshot) por si algún día se cambia el destino.
// =====================================================================
type ThinEvent = {
  id: string; type: string; context?: string | null; account?: string | null;
  related_object?: { id: string; type: string } | null;
  data?: { object?: { id?: string } } | null;
};

export async function POST(req: Request) {
  const body = await req.text();
  if (!verifySignature(body, req.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET))
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "Server key missing" }, { status: 500 });

  let ev: ThinEvent;
  try { ev = JSON.parse(body) as ThinEvent; } catch { return NextResponse.json({ error: "Bad body" }, { status: 400 }); }
  const type = String(ev.type || "").replace(/^v1\./, "");
  const objectId = ev.related_object?.id || ev.data?.object?.id || null;
  const account = ev.context || ev.account || (type.startsWith("v2.core.account") ? objectId : null);
  if (!account || !objectId) return NextResponse.json({ ok: true, skipped: "no account/object" });

  // Ya procesado: Stripe a veces repite el mismo evento
  const { error: dupe } = await db.from("stripe_events").insert({ id: ev.id, type });
  if (dupe) return NextResponse.json({ ok: true, duplicate: true });

  const origin = originOf(req);
  try {
    switch (type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        await recordSession(db, await getSession(objectId, account), account, origin);
        break;
      case "checkout.session.async_payment_failed":
        await failSession(db, await getSession(objectId, account), account, origin);
        break;
      case "charge.refunded":
        await syncRefund(db, await stripe(`/v1/charges/${objectId}`, { account }), account);
        break;
      case "account.updated":
        await syncAccount(db, objectId.startsWith("acct_") ? objectId : account);
        break;
      default:
        // Eventos de Accounts v2 (v2.core.account…): se vuelve a leer el estado de la cuenta
        if (type.startsWith("v2.core.account")) await syncAccount(db, objectId.startsWith("acct_") ? objectId : account);
    }
  } catch (e) {
    // Se borra la marca para que Stripe lo reintente
    await db.from("stripe_events").delete().eq("id", ev.id);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
