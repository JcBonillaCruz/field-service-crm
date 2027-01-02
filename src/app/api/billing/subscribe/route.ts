import { NextResponse } from "next/server";
import { requestLocale } from "@/i18n/locale";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { StripeError, originOf, stripeLive, stripeReady } from "@/lib/stripe";
import { isPaidPlan, startCheckout, startWithMain } from "@/lib/bp-billing";

export const dynamic = "force-dynamic";

// Paso 10.4 · "Pagar con tarjeta" del plan de BrightPro (dueño o gerente) → formulario dentro de BrightPro (o la URL de Stripe si no se puede)
export async function POST(req: Request) {
  if (!stripeReady()) return NextResponse.json({ error: "Card payments aren't available yet." }, { status: 501 });
  const { user, current: here, companies } = await getSession();
  const body = (await req.json().catch(() => ({}))) as { plan?: unknown; extraUsers?: unknown; embedded?: unknown; companyId?: unknown; mainId?: unknown };
  // Paso N.7: desde la principal el dueño puede pagar otra compañía suya
  const current = typeof body.companyId === "string" && body.companyId !== here?.id ? companies.find((c) => c.id === body.companyId && c.role === "owner") ?? null : here;
  if (!current) return NextResponse.json({ error: "No company selected." }, { status: 400 });
  if (current.role !== "owner" && current.role !== "manager") return NextResponse.json({ error: "Only the owner or a manager can pay the plan." }, { status: 403 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "Server key missing." }, { status: 500 });
  if (!isPaidPlan(body.plan)) return NextResponse.json({ error: "Pick a plan." }, { status: 400 });
  const lang = requestLocale() === "es" ? "es" : "en", extraUsers = body.extraUsers == null ? undefined : Number(body.extraUsers) || 0;
  try {
    if (typeof body.mainId === "string") {
      // La tarjeta guardada es del dueño de la principal: solo él la puede usar
      if (current.role !== "owner" || !companies.some((c) => c.id === body.mainId && c.role === "owner")) return NextResponse.json({ error: "Only the owner can use that card." }, { status: 403 });
      await startWithMain(db, { companyId: current.id, companyName: current.name, plan: body.plan, extraUsers, lang, mainId: body.mainId });
      return NextResponse.json({ ok: true });
    }
    const pay = await startCheckout(db, { embedded: body.embedded === true, companyId: current.id, companyName: current.name, email: user.email, plan: body.plan, origin: originOf(req), lang, extraUsers });
    return NextResponse.json(pay);
  } catch (e) {
    if (e instanceof StripeError && e.status !== 402) {
      console.error("[billing/subscribe]", e.message);
      return NextResponse.json({ error: (lang === "es" ? "No se pudo activar. Intenta otra vez o usa otra tarjeta." : "We couldn't activate it. Try again or use another card.") + (stripeLive() ? "" : ` [beta: ${e.message}]`) }, { status: 400 });
    }
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
