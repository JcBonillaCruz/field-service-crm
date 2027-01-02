import crypto from "crypto";

// =====================================================================
// Paso 10 · Stripe (solo servidor). Llamadas directas a la API REST de Stripe, sin librería extra.
//   STRIPE_SECRET_KEY       → llave secreta de la plataforma BrightPro (sk_test_… en beta)
//   STRIPE_WEBHOOK_SECRET   → firma del webhook (whsec_…)
//   BRIGHTPRO_FEE_PERCENT   → comisión de BrightPro por pago (0 = no se cobra nada)
// Modelo: cuentas conectadas con panel completo de Stripe; cada empresa cobra directo y paga sus tarifas a Stripe.
// =====================================================================
export const stripeReady = () => Boolean(process.env.STRIPE_SECRET_KEY);
export const stripeLive = () => (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live_");

// Comisión de BrightPro en %, entre 0 y 5 (por si alguien escribe algo raro)
export function feePercent() {
  const n = Number(process.env.BRIGHTPRO_FEE_PERCENT ?? "0");
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 5) : 0;
}
export const appFeeCents = (cents: number) => Math.round((cents * feePercent()) / 100);

type Params = Record<string, unknown>;
// Convierte { a: { b: 1 }, list: ["x"] } en a[b]=1&list[0]=x (el formato que pide Stripe)
function encode(obj: Params, prefix = "", out: string[] = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === "object" && x !== null ? encode(x as Params, `${key}[${i}]`, out) : out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(x))}`)));
    else if (typeof v === "object") encode(v as Params, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export class StripeError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
}

export async function stripe<T = Record<string, unknown>>(path: string, o: { method?: "GET" | "POST" | "DELETE"; params?: Params; account?: string; idempotency?: string; version?: string } = {}): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new StripeError("Stripe isn't set up yet.", 501, "not_configured");
  const method = o.method ?? "GET";
  const body = o.params ? encode(o.params).join("&") : "";
  const url = `https://api.stripe.com${path.startsWith("/") ? path : `/${path}`}${method === "GET" && body ? `${path.includes("?") ? "&" : "?"}${body}` : ""}`;
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
  if (method !== "GET") headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (o.account) headers["Stripe-Account"] = o.account;
  if (o.idempotency) headers["Idempotency-Key"] = o.idempotency;
  if (o.version) headers["Stripe-Version"] = o.version; // Paso 10.10: el formulario propio necesita la versión nueva de la API
  const res = await fetch(url, { method, headers, body: method === "GET" ? undefined : body, cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } } & T;
  if (!res.ok) throw new StripeError(json.error?.message || `Stripe error ${res.status}`, res.status, json.error?.code);
  return json as T;
}

// Firma del webhook: encabezado "t=…,v1=…" sobre "t.cuerpo" con HMAC-SHA256 (tolerancia 5 minutos)
export function verifySignature(body: string, header: string | null, secret: string | undefined, toleranceSec = 300) {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > toleranceSec) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${body}`, "utf8").digest("hex");
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

// Origen público de la app (https://beta.brightproapp.com) a partir de la petición
export function originOf(req: Request) {
  const h = req.headers;
  const host = h.get("x-forwarded-host") || h.get("host") || new URL(req.url).host;
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

// ---------------------------------------------------------------------
// API v2 de Stripe (JSON). Stripe ya pide crear las cuentas conectadas con /v2/core/accounts.
// ---------------------------------------------------------------------
export const STRIPE_V2_VERSION = "2026-11-18.endive";
export async function stripeV2<T = Record<string, unknown>>(path: string, o: { method?: "GET" | "POST"; json?: unknown; query?: [string, string][] } = {}): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new StripeError("Stripe isn't set up yet.", 501, "not_configured");
  const method = o.method ?? "GET";
  const qs = o.query?.length ? `?${o.query.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&")}` : "";
  const res = await fetch(`https://api.stripe.com${path}${qs}`, {
    method, cache: "no-store",
    headers: { Authorization: `Bearer ${key}`, "Stripe-Version": STRIPE_V2_VERSION, ...(method === "POST" ? { "Content-Type": "application/json" } : {}) },
    body: method === "POST" ? JSON.stringify(o.json ?? {}) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } } & T;
  if (!res.ok) throw new StripeError(json.error?.message || `Stripe error ${res.status}`, res.status, json.error?.code);
  return json as T;
}

type Cap = { status?: string } | undefined;
export type StripeAccountV2 = {
  id: string;
  configuration?: { merchant?: { capabilities?: { card_payments?: Cap; ach_debit_payments?: Cap; stripe_balance?: { payouts?: Cap } } } | null } | null;
  requirements?: { entries?: { awaiting_action_from?: string; description?: string; minimum_deadline?: { status?: string } }[] | null } | null;
};
// Estado que guardamos de la cuenta conectada
export function accountState(a: StripeAccountV2) {
  const caps = a.configuration?.merchant?.capabilities ?? {};
  const dueList = (a.requirements?.entries ?? []).filter((e) => e.awaiting_action_from === "user" && ["currently_due", "past_due"].includes(e.minimum_deadline?.status ?? ""));
  const due = dueList.length;
  // Paso 10.6: lo que Stripe le pide al dueño (texto de Stripe), para verlo en el panel de admin
  const due_items = Array.from(new Set(dueList.map((e) => (e.description || "").trim()).filter(Boolean))).slice(0, 15);
  const charges = caps.card_payments?.status === "active";
  const status: "pending" | "active" | "restricted" = charges ? "active" : due === 0 ? "restricted" : "pending";
  return {
    status, charges_enabled: charges, payouts_enabled: caps.stripe_balance?.payouts?.status === "active", details_submitted: due === 0,
    ach_ready: caps.ach_debit_payments?.status === "active", due_count: due, due_items, updated_at: new Date().toISOString(),
  };
}
export const ACCOUNT_INCLUDE: [string, string][] = [["include", "configuration.merchant"], ["include", "requirements"]];

// ---------------------------------------------------------------------
// Paso 10.10 · Formulario de pago propio (sin salir de la factura).
// STRIPE_PUBLISHABLE_KEY → llave pública (pk_test_… en beta, pk_live_… en producción). No es secreta.
// Si falta o no corresponde a la llave secreta (live con live, test con test), se usa la página de Stripe como antes.
// ---------------------------------------------------------------------
export function publishableKey() {
  const pk = (process.env.STRIPE_PUBLISHABLE_KEY ?? "").trim();
  if (!pk.startsWith("pk_")) return null;
  return pk.startsWith("pk_live_") === stripeLive() ? pk : null;
}

// Paso 10.10: registra el dominio (app.brightproapp.com / beta.brightproapp.com) en la cuenta de la empresa (sin cuenta = la de BrightPro, para pagar el plan)
// para que Apple Pay y Google Pay salgan en el formulario. Se hace una vez por dominio; si falla, la tarjeta sigue funcionando.
const walletDone = new Set<string>();
export async function ensureWalletDomain(account: string | undefined, host: string) {
  const k = `${account ?? "bp"}|${host}`;
  if (walletDone.has(k) || !host.endsWith("brightproapp.com")) return; // solo los dominios de BrightPro (no localhost ni vistas previas)
  try {
    const list = await stripe<{ data: { id: string; enabled?: boolean }[] }>("/v1/payment_method_domains", { account, params: { domain_name: host, limit: 1 } });
    if (!list.data?.length) await stripe("/v1/payment_method_domains", { method: "POST", account, params: { domain_name: host } });
    walletDone.add(k);
  } catch (e) {
    console.error("[stripe] wallet domain:", (e as Error).message);
  }
}
