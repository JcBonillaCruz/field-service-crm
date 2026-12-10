import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { originOf } from "@/lib/stripe";
import { finishCheckout } from "@/lib/bp-billing";

export const dynamic = "force-dynamic";

// Paso 10.4 · Regreso del Checkout del plan: guarda la suscripción y el primer cobro sin esperar al webhook
export async function GET(req: Request) {
  const origin = originOf(req);
  const id = new URL(req.url).searchParams.get("session_id") || "";
  const { current } = await getSession();
  const db = admin();
  let r: string | null = null;
  if (current && db && /^cs_[A-Za-z0-9_]+$/.test(id)) r = await finishCheckout(db, id, current.id).catch(() => null);
  // Paso 10.4b: siempre regresa al apartado Facturación (tarjeta nueva → Formas de pago)
  const to = r === "card" ? "/dashboard/billing/methods?billing=card-ok" : `/dashboard/billing?billing=${r ?? "check"}`;
  return NextResponse.redirect(`${origin}${to}`, 303);
}
