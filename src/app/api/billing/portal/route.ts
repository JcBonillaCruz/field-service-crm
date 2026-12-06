import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { originOf, stripeReady } from "@/lib/stripe";
import { portalUrl } from "@/lib/bp-billing";

export const dynamic = "force-dynamic";

// Paso 10.4 · "Administrar tarjeta": portal de Stripe para cambiar la tarjeta, ver recibos o cancelar la renovación
export async function POST(req: Request) {
  if (!stripeReady()) return NextResponse.json({ error: "Card payments aren't available yet." }, { status: 501 });
  const { current, language } = await getSession();
  if (!current) return NextResponse.json({ error: "No company selected." }, { status: 400 });
  if (current.role !== "owner" && current.role !== "manager") return NextResponse.json({ error: "Only the owner or a manager can manage the plan." }, { status: 403 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "Server key missing." }, { status: 500 });
  try {
    return NextResponse.json({ url: await portalUrl(db, current.id, originOf(req), language === "es" ? "es" : "en") });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
