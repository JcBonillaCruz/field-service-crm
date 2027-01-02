import { NextResponse } from "next/server";
import { requestLocale } from "@/i18n/locale";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { originOf, stripeReady } from "@/lib/stripe";
import { isPaidPlan, startCheckout } from "@/lib/bp-billing";

export const dynamic = "force-dynamic";

// Paso 10.4 · "Pagar con tarjeta" del plan de BrightPro (dueño o gerente) → formulario dentro de BrightPro (o la URL de Stripe si no se puede)
export async function POST(req: Request) {
  if (!stripeReady()) return NextResponse.json({ error: "Card payments aren't available yet." }, { status: 501 });
  const { user, current } = await getSession();
  if (!current) return NextResponse.json({ error: "No company selected." }, { status: 400 });
  if (current.role !== "owner" && current.role !== "manager") return NextResponse.json({ error: "Only the owner or a manager can pay the plan." }, { status: 403 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "Server key missing." }, { status: 500 });
  const body = (await req.json().catch(() => ({}))) as { plan?: unknown; extraUsers?: unknown; embedded?: unknown };
  if (!isPaidPlan(body.plan)) return NextResponse.json({ error: "Pick a plan." }, { status: 400 });
  try {
    const pay = await startCheckout(db, { embedded: body.embedded === true, companyId: current.id, companyName: current.name, email: user.email, plan: body.plan, origin: originOf(req), lang: requestLocale() === "es" ? "es" : "en", extraUsers: body.extraUsers == null ? undefined : Number(body.extraUsers) || 0 });
    return NextResponse.json(pay);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
