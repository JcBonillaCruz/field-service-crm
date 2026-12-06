import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { StripeAccountV2, StripeError, accountState, stripeLive, stripeV2 } from "@/lib/stripe";

// =====================================================================
// Paso 10.6 · Lo común para conectar Stripe: lo usa el dueño (Ajustes → Pagos en línea)
// y el super admin cuando le ayuda (enlace de registro por texto/WhatsApp o abierto juntos).
// BrightPro solo crea la cuenta conectada y pide a Stripe el enlace de su registro;
// SSN, fecha de nacimiento y banco se escriben en la página de Stripe y nunca pasan por aquí.
// =====================================================================

// Crea la cuenta conectada de la empresa si aún no tiene una. Devuelve el id de la cuenta (acct_…).
export async function ensureAccount(db: SupabaseClient, companyId: string, o: { by?: string | null; fallbackEmail?: string | null } = {}) {
  const { data: row } = await db.from("stripe_accounts").select("account_id").eq("company_id", companyId).maybeSingle();
  if (row) return row.account_id as string;

  const [{ data: co }, { data: prefs }] = await Promise.all([
    db.from("companies").select("name, owner_id").eq("id", companyId).maybeSingle(),
    db.from("sales_prefs").select("org_info").eq("company_id", companyId).maybeSingle(),
  ]);
  if (!co) throw new StripeError("Company not found.", 404);
  const org = (prefs?.org_info ?? {}) as { email?: string; website?: string };
  let email = org.email || o.fallbackEmail || null;
  if (!email && co.owner_id) email = (await db.auth.admin.getUserById(co.owner_id as string).catch(() => null))?.data.user?.email ?? null;

  // Accounts v2: panel completo de Stripe; Stripe cobra sus tarifas a la empresa, cubre pérdidas y pide los datos
  const body = (ach: boolean) => ({
    contact_email: email || undefined,
    display_name: co.name as string,
    identity: { country: "us" },
    dashboard: "full",
    defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
    configuration: { merchant: { capabilities: { card_payments: { requested: true }, ...(ach ? { ach_debit_payments: { requested: true } } : {}) } } },
    metadata: { company_id: companyId, platform: "BrightPro", ...(org.website && /^https?:\/\//.test(org.website) ? { website: org.website } : {}) },
    include: ["configuration.merchant", "requirements"],
  });
  let acct: StripeAccountV2;
  try { acct = await stripeV2<StripeAccountV2>("/v2/core/accounts", { method: "POST", json: body(true) }); }
  catch (e) {
    // Si Stripe no deja pedir el pago con banco de entrada, se crea solo con tarjeta (se activa después en Stripe)
    if ((e as StripeError).status !== 400 || !/capabilit/i.test((e as Error).message)) throw e;
    acct = await stripeV2<StripeAccountV2>("/v2/core/accounts", { method: "POST", json: body(false) });
  }
  const { error } = await db.from("stripe_accounts").insert({ company_id: companyId, account_id: acct.id, connected_by: o.by ?? null, live: stripeLive(), ...accountState(acct) });
  if (error) {
    // Otro clic ya la creó: se usa la que quedó guardada
    const again = await db.from("stripe_accounts").select("account_id").eq("company_id", companyId).maybeSingle();
    if (!again.data) throw new StripeError(error.message, 500);
    return again.data.account_id as string;
  }
  return acct.id;
}

// Enlace del registro hospedado por Stripe (vence en minutos y sirve una sola vez: se pide uno nuevo cada vez)
export async function onboardingLink(accountId: string, refreshUrl: string, returnUrl: string) {
  const onboarding = { refresh_url: refreshUrl, return_url: returnUrl };
  try {
    return (await stripeV2<{ url: string }>("/v2/core/account_links", { method: "POST", json: { account: accountId, use_case: { type: "account_onboarding", account_onboarding: { ...onboarding, configurations: ["merchant"] } } } })).url;
  } catch (e) {
    if ((e as StripeError).status !== 400) throw e;
    return (await stripeV2<{ url: string }>("/v2/core/account_links", { method: "POST", json: { account: accountId, use_case: { type: "account_onboarding", account_onboarding: onboarding } } })).url;
  }
}

// ---------- Enlaces de registro del super admin ----------
export type StripeInvite = { token: string; company_id: string; lang: "es" | "en"; created_by: string | null; created_at: string; expires_at: string; revoked_at: string | null; opened_at: string | null; last_opened_at: string | null; open_count: number };
export const INVITE_DAYS = 14;
export const newInviteToken = () => crypto.randomBytes(24).toString("base64url");
export const inviteOk = (i: StripeInvite | null | undefined): i is StripeInvite => Boolean(i && !i.revoked_at && new Date(i.expires_at).getTime() > Date.now());

export async function inviteByToken(db: SupabaseClient, token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const { data } = await db.from("stripe_invites").select("*").eq("token", token).maybeSingle();
  return (data as StripeInvite | null) ?? null;
}

// Mensaje listo para texto/WhatsApp/correo, en el idioma del dueño
export function inviteMessage(lang: "es" | "en", o: { name: string; url: string; until: string }) {
  return lang === "es"
    ? `Hola, ${o.name}. Este es tu enlace seguro para activar los pagos con tarjeta en BrightPro: ${o.url}\n\nTú escribes tus datos directo en la página de Stripe (BrightPro no los ve). Ten a la mano tu SSN o ITIN, los datos de tu banco y tu celular. Toma unos 10 minutos. El enlace sirve hasta el ${o.until}.`
    : `Hi ${o.name}, here is your secure link to turn on card payments in BrightPro: ${o.url}\n\nYou type your details directly on Stripe's page (BrightPro never sees them). Have your SSN or ITIN, your bank details and your phone handy. It takes about 10 minutes. The link works until ${o.until}.`;
}
