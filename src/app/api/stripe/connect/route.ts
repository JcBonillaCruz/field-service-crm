import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { StripeAccount, StripeError, accountState, originOf, stripe, stripeLive, stripeReady } from "@/lib/stripe";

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

  let { data: row } = await db.from("stripe_accounts").select("account_id").eq("company_id", current.id).maybeSingle();
  if (!row) {
    const { data: prefs } = await db.from("sales_prefs").select("org_info").eq("company_id", current.id).maybeSingle();
    const org = (prefs?.org_info ?? {}) as { email?: string; website?: string };
    const acct = await stripe<StripeAccount>("/v1/accounts", {
      method: "POST",
      params: {
        country: "US",
        email: org.email || user.email || undefined,
        business_profile: { name: current.name, url: org.website && /^https?:\/\//.test(org.website) ? org.website : undefined },
        // Cada empresa: panel completo de Stripe, paga sus propias tarifas, Stripe pide los datos y cubre pérdidas
        controller: { fees: { payer: "account" }, losses: { payments: "stripe" }, requirement_collection: "stripe", stripe_dashboard: { type: "full" } },
        metadata: { company_id: current.id, platform: "BrightPro" },
      },
    });
    const { error } = await db.from("stripe_accounts").insert({ company_id: current.id, account_id: acct.id, connected_by: user.id, live: stripeLive(), ...accountState(acct) });
    if (error) {
      // Otro clic ya la creó: se usa la que quedó guardada
      const again = await db.from("stripe_accounts").select("account_id").eq("company_id", current.id).maybeSingle();
      if (!again.data) throw new StripeError(error.message, 500);
      row = again.data;
    } else row = { account_id: acct.id };
  }
  const link = await stripe<{ url: string }>("/v1/account_links", {
    method: "POST",
    params: { account: row.account_id, type: "account_onboarding", refresh_url: `${origin}/api/stripe/connect`, return_url: `${origin}/api/stripe/return` },
  });
  return link.url;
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
