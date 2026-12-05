import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { StripeAccountV2, StripeError, accountState, originOf, stripeLive, stripeReady, stripeV2 } from "@/lib/stripe";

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
    // Accounts v2: panel completo de Stripe; Stripe cobra sus tarifas a la empresa, cubre pérdidas y pide los datos
    const body = (ach: boolean) => ({
      contact_email: org.email || user.email || undefined,
      display_name: current.name,
      identity: { country: "us" },
      dashboard: "full",
      defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
      configuration: { merchant: { capabilities: { card_payments: { requested: true }, ...(ach ? { ach_debit_payments: { requested: true } } : {}) } } },
      metadata: { company_id: current.id, platform: "BrightPro", ...(org.website && /^https?:\/\//.test(org.website) ? { website: org.website } : {}) },
      include: ["configuration.merchant", "requirements"],
    });
    let acct: StripeAccountV2;
    try { acct = await stripeV2<StripeAccountV2>("/v2/core/accounts", { method: "POST", json: body(true) }); }
    catch (e) {
      // Si Stripe no deja pedir el pago con banco de entrada, se crea solo con tarjeta (se activa después en Stripe)
      if ((e as StripeError).status !== 400 || !/capabilit/i.test((e as Error).message)) throw e;
      acct = await stripeV2<StripeAccountV2>("/v2/core/accounts", { method: "POST", json: body(false) });
    }
    const { error } = await db.from("stripe_accounts").insert({ company_id: current.id, account_id: acct.id, connected_by: user.id, live: stripeLive(), ...accountState(acct) });
    if (error) {
      // Otro clic ya la creó: se usa la que quedó guardada
      const again = await db.from("stripe_accounts").select("account_id").eq("company_id", current.id).maybeSingle();
      if (!again.data) throw new StripeError(error.message, 500);
      row = again.data;
    } else row = { account_id: acct.id };
  }
  const onboarding = { refresh_url: `${origin}/api/stripe/connect`, return_url: `${origin}/api/stripe/return` };
  let link: { url: string };
  try {
    link = await stripeV2<{ url: string }>("/v2/core/account_links", { method: "POST", json: { account: row.account_id, use_case: { type: "account_onboarding", account_onboarding: { ...onboarding, configurations: ["merchant"] } } } });
  } catch (e) {
    if ((e as StripeError).status !== 400) throw e;
    link = await stripeV2<{ url: string }>("/v2/core/account_links", { method: "POST", json: { account: row.account_id, use_case: { type: "account_onboarding", account_onboarding: onboarding } } });
  }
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
