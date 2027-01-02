import { NextResponse } from "next/server";
import { requestLocale } from "@/i18n/locale";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { StripeError, originOf, stripeLive, stripeReady } from "@/lib/stripe";
import { startAddCard, changePlan, isPaidPlan, removeCard, setDefaultCard, setDetails, setExtraUsers, setRenewal, startFounder } from "@/lib/bp-billing";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso 10.4b · Acciones del apartado Facturación (solo dueño o gerente):
//   change {plan} · extras {users} · renew {on} · add-card · default-card {pm} · remove-card {pm} · founder
// Las que cobran o guardan tarjeta devuelven el formulario { clientSecret… } o, si no se puede, { url }.
// =====================================================================
export async function POST(req: Request) {
  if (!stripeReady()) return NextResponse.json({ error: "Card payments aren't available yet." }, { status: 501 });
  const { user, current: here, companies } = await getSession();
  const b = (await req.json().catch(() => ({}))) as { action?: string; plan?: unknown; users?: unknown; on?: unknown; pm?: unknown; name?: unknown; address?: unknown; embedded?: unknown; companyId?: unknown };
  // Paso N.7: desde la principal el dueño maneja el plan de sus otras compañías
  const current = typeof b.companyId === "string" && b.companyId !== here?.id ? companies.find((c) => c.id === b.companyId && c.role === "owner") ?? null : here;
  if (!current) return NextResponse.json({ error: "No company selected." }, { status: 400 });
  if (current.role !== "owner" && current.role !== "manager") return NextResponse.json({ error: "Only the owner or a manager can manage billing." }, { status: 403 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "Server key missing." }, { status: 500 });
  const lang = requestLocale() === "es" ? "es" : "en"; // el idioma que se ve en la pantalla
  const ctx = { companyId: current.id, companyName: current.name, email: user.email, origin: originOf(req), lang, embedded: b.embedded === true } as const;
  const pm = typeof b.pm === "string" && /^pm_[A-Za-z0-9]+$/.test(b.pm) ? b.pm : "";
  try {
    switch (b.action) {
      case "change": if (!isPaidPlan(b.plan)) throw new Error("Pick a plan."); await changePlan(db, current.id, b.plan, lang); break;
      case "extras": await setExtraUsers(db, current.id, Number(b.users) || 0, lang); break;
      case "renew": await setRenewal(db, current.id, Boolean(b.on)); break;
      case "add-card": return NextResponse.json(await startAddCard(db, ctx));
      case "default-card": if (!pm) throw new Error("Card not found."); await setDefaultCard(db, current.id, pm); break;
      case "remove-card": if (!pm) throw new Error("Card not found."); await removeCard(db, current.id, pm); break;
      case "founder": return NextResponse.json(await startFounder(db, ctx));
      case "details": await setDetails(db, current.id, String(b.name ?? ""), String(b.address ?? "")); break;
      default: return NextResponse.json({ error: "Bad action" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    // Errores técnicos de Stripe: al registro, no a la pantalla (los de tarjeta, 402, sí se muestran)
    if (e instanceof StripeError && e.status !== 402) {
      console.error("[billing/manage]", b.action, e.message);
      const detail = stripeLive() ? "" : ` [beta: ${e.message}]`; // en beta se ve la causa; en producción no
      return NextResponse.json({ error: (lang === "es" ? "No se pudo terminar el cambio. Recarga la página, revisa tu plan y, si sigue igual, intenta otra vez o escríbenos en Ayuda." : "We could not finish the change. Reload the page, check your plan and, if it is still the same, try again or message us in Help.") + detail }, { status: 400 });
    }
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
