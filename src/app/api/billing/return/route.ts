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
  let ok = false;
  if (current && db && /^cs_[A-Za-z0-9_]+$/.test(id)) ok = await finishCheckout(db, id, current.id).catch(() => false);
  return NextResponse.redirect(`${origin}/dashboard?billing=${ok ? "ok" : "check"}`, 303);
}
