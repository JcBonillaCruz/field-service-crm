import { NextResponse } from "next/server";
import { admin } from "@/lib/push";
import { originOf, stripeReady } from "@/lib/stripe";
import { ensureAccount, inviteByToken, inviteOk, onboardingLink } from "@/lib/stripe-connect";

export const dynamic = "force-dynamic";

// Paso 10.6 · Enlace de registro que manda el super admin. No pide sesión: el enlace es el permiso
// (secreto, vence en 14 días y se puede anular). Lleva al registro de Stripe; si el enlace de Stripe
// vence a medias, Stripe regresa aquí (refresh_url) y se pide uno nuevo.
export async function GET(req: Request, { params }: { params: { token: string } }) {
  const origin = originOf(req);
  const page = `${origin}/connect/${encodeURIComponent(params.token)}`;
  const db = admin();
  if (!stripeReady() || !db) return NextResponse.redirect(`${page}?error=1`);
  const inv = await inviteByToken(db, params.token);
  if (!inviteOk(inv)) return NextResponse.redirect(page);
  try {
    const accountId = await ensureAccount(db, inv.company_id);
    const url = await onboardingLink(accountId, `${origin}/api/stripe/invite/${inv.token}`, `${page}?back=1`);
    const now = new Date().toISOString();
    await db.from("stripe_invites").update({ opened_at: inv.opened_at ?? now, last_opened_at: now, open_count: inv.open_count + 1 }).eq("token", inv.token);
    return NextResponse.redirect(url);
  } catch {
    return NextResponse.redirect(`${page}?error=1`);
  }
}
