import { NextResponse } from "next/server";
import { admin } from "@/lib/push";
import { balanceOf, round2, type SalesDoc, type SalesLine } from "@/lib/sales";
import { STRIPE_V2_VERSION, appFeeCents, originOf, publishableKey, stripe, stripeReady } from "@/lib/stripe";
import { customerEmail } from "@/lib/jobs-notify";
import { cardView } from "@/lib/card-price";
import { docCardPct } from "@/lib/stripe-sync";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso 10.2 · "Pagar ahora" desde el enlace público de la factura (/share/[token]). No necesita cuenta.
//   POST { token, amount?, lang?, method? } → crea el Checkout de Stripe EN LA CUENTA DE LA EMPRESA y devuelve la URL
//   Paso 10b: con "precio con tarjeta" activo, method = "card" cobra el precio con tarjeta y "bank" el precio normal (ACH)
//   Paso 10.10: con embedded = true devuelve { clientSecret, publishableKey, account } para el formulario propio
//   dentro de la factura (colores de la compañía, sin marca de Stripe). Si algo falla, devuelve { url } como antes.
// El monto nunca pasa del saldo; si la empresa no permite pago parcial, siempre es el saldo completo.
// =====================================================================
export async function POST(req: Request) {
  if (!stripeReady()) return NextResponse.json({ error: "Online payments aren't available." }, { status: 501 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "Server key missing." }, { status: 500 });
  const body = (await req.json().catch(() => ({}))) as { token?: unknown; amount?: unknown; lang?: unknown; method?: unknown; embedded?: unknown };
  const token = typeof body.token === "string" ? body.token.slice(0, 200) : "";
  if (!token) return NextResponse.json({ error: "Missing link." }, { status: 400 });

  const { data: doc } = await db.from("sales_docs").select("*")
    .eq("share_token", token).maybeSingle();
  if (!doc || doc.kind !== "invoice" || doc.status === "void" || (doc.share_expires_on && doc.share_expires_on < new Date().toISOString().slice(0, 10)))
    return NextResponse.json({ error: "This invoice can't be paid online." }, { status: 404 });
  const balance = balanceOf(doc as { total: number; amount_paid: number; written_off: number });
  if (balance <= 0) return NextResponse.json({ error: "This invoice is already paid." }, { status: 409 });

  const { data: acct } = await db.from("stripe_accounts").select("account_id, charges_enabled, accept_ach, ach_ready, allow_partial, card_pct").eq("company_id", doc.company_id).maybeSingle();
  if (!acct?.charges_enabled) return NextResponse.json({ error: "This business isn't taking online payments right now." }, { status: 409 });

  // Paso 10d: el cliente ve el precio normal (con tarjeta). Con banco se cobra el precio de efectivo (descuento).
  const pct = await docCardPct(db, doc);
  const { data: lines } = pct > 0 ? await db.from("sales_lines").select("*").eq("doc_id", doc.id) : { data: [] };
  const view = cardView(doc as SalesDoc, (lines ?? []) as SalesLine[], pct);
  const method = "card"; // Paso 10f: solo tarjeta en línea (Juan quitó el pago con banco); sin tarjeta = Zelle, cheque o efectivo
  // "amount" (pago parcial) viene en el precio que ve el cliente
  let shown = view.balance;
  if (acct.allow_partial && body.amount !== undefined) {
    const n = round2(Number(body.amount));
    if (!Number.isFinite(n) || n < 1) return NextResponse.json({ error: "Enter an amount of at least $1.00." }, { status: 400 });
    shown = Math.min(n, view.balance);
  }
  const full = shown >= view.balance - 0.004;
  const applied = full ? balance : round2(shown / view.f); // lo que se abona a la factura (precio de efectivo)
  const charge = method === "card" && pct > 0 ? (full ? view.balance : shown) : applied;
  const cents = Math.round(charge * 100);
  const appliedCents = Math.round(applied * 100);
  const fee = appFeeCents(cents);
  const lang = body.lang === "es" ? "es" : "en";
  const origin = originOf(req);
  const { data: company } = await db.from("companies").select("name").eq("id", doc.company_id).maybeSingle();
  const email = doc.customer_id ? await customerEmail(db, doc.customer_id).catch(() => null) : null;
  // Stripe ya no acepta payment_method_types en Checkout: ahora es allowed_payment_method_types
  const methods = ["card"];
  const label = `${lang === "es" ? "Factura" : "Invoice"} ${doc.number}`;
  const meta = { doc_id: doc.id, company_id: doc.company_id, invoice: doc.number, applied_cents: String(appliedCents) };
  try {
    const base = {
        mode: "payment", client_reference_id: doc.id, allowed_payment_method_types: methods, billing_address_collection: "required", // Paso 10.5m: nombre y dirección de quien paga (ayuda contra fraude y contracargos)
        customer_email: email || undefined,
        line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: cents, product_data: { name: label, description: company?.name || undefined } } }],
        payment_intent_data: {
          description: `Invoice ${doc.number} · ${doc.customer_name}`, receipt_email: email || undefined,
          application_fee_amount: fee > 0 ? fee : undefined, metadata: meta,
        },
        metadata: meta,
    };
    const back = `${origin}/share/${token}?paid={CHECKOUT_SESSION_ID}${lang === "es" ? "&lang=es" : ""}`;
    // Paso 10g: solo tarjeta (y Apple/Google Pay). Se apaga Link, que además ofrece "Banco" y Klarna.
    const create = async (params: Record<string, unknown>, version?: string) => {
      try {
        return await stripe<{ id: string; url?: string | null; client_secret?: string | null }>("/v1/checkout/sessions", { method: "POST", account: acct.account_id, version, params: { ...params, wallet_options: { link: { display: "never" } } } });
      } catch (e) {
        if (!/wallet_options/i.test((e as Error).message)) throw e;
        return await stripe<{ id: string; url?: string | null; client_secret?: string | null }>("/v1/checkout/sessions", { method: "POST", account: acct.account_id, version, params });
      }
    };
    const opened = () => db.from("sales_activity").insert({ company_id: doc.company_id, entity: "invoice", entity_id: doc.id, actor_name: "System", message: "Customer opened the online payment page" }).then(() => 0, () => 0);

    // Paso 10.10: formulario propio dentro de la factura
    const pk = body.embedded === true ? publishableKey() : null;
    if (pk) {
      try {
        const host = new URL(origin).hostname;
        const [session] = await Promise.all([
          create({ ...base, ui_mode: "elements", return_url: back }, STRIPE_V2_VERSION),
          ensureWalletDomain(acct.account_id, host), // Apple Pay / Google Pay necesitan el dominio registrado en la cuenta de la empresa
        ]);
        if (session.client_secret) {
          await opened();
          return NextResponse.json({ clientSecret: session.client_secret, publishableKey: pk, account: acct.account_id, email: Boolean(email), version: STRIPE_V2_VERSION });
        }
      } catch (e) {
        console.error("[stripe/checkout] embedded form failed, using Stripe page:", (e as Error).message);
      }
    }

    // Página de Stripe (como antes)
    const session = await create({
      ...base, locale: lang,
      success_url: back,
      cancel_url: `${origin}/share/${token}${lang === "es" ? "?lang=es" : ""}`,
    });
    await opened();
    return NextResponse.json({ url: session.url });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || "Stripe error" }, { status: 502 });
  }
}

// Paso 10.10: registra el dominio (app.brightproapp.com / beta.brightproapp.com) en la cuenta de la empresa
// para que Apple Pay y Google Pay salgan en el formulario. Se hace una vez por dominio; si falla, la tarjeta sigue funcionando.
const walletDone = new Set<string>();
async function ensureWalletDomain(account: string, host: string) {
  const k = `${account}|${host}`;
  if (walletDone.has(k) || !host.endsWith("brightproapp.com")) return; // solo los dominios de BrightPro (no localhost ni vistas previas)
  try {
    const list = await stripe<{ data: { id: string; enabled?: boolean }[] }>("/v1/payment_method_domains", { account, params: { domain_name: host, limit: 1 } });
    if (!list.data?.length) await stripe("/v1/payment_method_domains", { method: "POST", account, params: { domain_name: host } });
    walletDone.add(k);
  } catch (e) {
    console.error("[stripe/checkout] wallet domain:", (e as Error).message);
  }
}
