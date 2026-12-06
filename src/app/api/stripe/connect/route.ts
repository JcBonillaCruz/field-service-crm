import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { StripeError, originOf, stripeReady } from "@/lib/stripe";
import { ensureAccount, onboardingLink } from "@/lib/stripe-connect";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso 10.1 · Conectar Stripe (solo el dueño).
//   POST → crea la cuenta conectada (si no existe) y devuelve el enlace del registro hospedado por Stripe
//   GET  → Stripe manda aquí cuando el enlace venció (refresh_url): se crea uno nuevo y se redirige
// =====================================================================
async function onboardingUrl(req: Request) {
  if (!stripeReady()) throw new StripeError("Online payments aren't set up on this server yet.", 501);
  const { user, current } = await getSession();
  if (!current) throw new StripeError("No company selected.", 400);
  if (current.role !== "owner") throw new StripeError("Only the owner can connect Stripe.", 403);
  const db = admin();
  if (!db) throw new StripeError("Server key missing.", 500);
  const origin = originOf(req);

  const accountId = await ensureAccount(db, current.id, { by: user.id, fallbackEmail: user.email });
  return onboardingLink(accountId, `${origin}/api/stripe/connect`, `${origin}/api/stripe/return`);
}

export async function POST(req: Request) {
  try { return NextResponse.json({ url: await onboardingUrl(req) }); }
  catch (e) {
    const err = e as StripeError;
    return NextResponse.json({ error: err.message || "Stripe error" }, { status: err.status && err.status >= 400 ? err.status : 500 });
  }
}

export async function GET(req: Request) {
  try { return NextResponse.redirect(await onboardingUrl(req)); }
  catch { return NextResponse.redirect(new URL("/dashboard/settings/payments?error=1", originOf(req))); }
}
