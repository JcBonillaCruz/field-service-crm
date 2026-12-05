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

export async function stripe<T = Record<string, unknown>>(path: string, o: { method?: "GET" | "POST" | "DELETE"; params?: Params; account?: string; idempotency?: string } = {}): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new StripeError("Stripe isn't set up yet.", 501, "not_configured");
  const method = o.method ?? "GET";
  const body = o.params ? encode(o.params).join("&") : "";
  const url = `https://api.stripe.com${path.startsWith("/") ? path : `/${path}`}${method === "GET" && body ? `${path.includes("?") ? "&" : "?"}${body}` : ""}`;
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
  if (method !== "GET") headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (o.account) headers["Stripe-Account"] = o.account;
  if (o.idempotency) headers["Idempotency-Key"] = o.idempotency;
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

export type StripeAccount = {
  id: string; charges_enabled: boolean; payouts_enabled: boolean; details_submitted: boolean;
  capabilities?: Record<string, string>; requirements?: { currently_due?: string[]; past_due?: string[]; disabled_reason?: string | null };
};
// Estado que guardamos de la cuenta conectada
export function accountState(a: StripeAccount) {
  const due = (a.requirements?.currently_due?.length ?? 0) + (a.requirements?.past_due?.length ?? 0);
  const status: "pending" | "active" | "restricted" = a.charges_enabled ? "active" : a.details_submitted ? "restricted" : "pending";
  return {
    status, charges_enabled: Boolean(a.charges_enabled), payouts_enabled: Boolean(a.payouts_enabled), details_submitted: Boolean(a.details_submitted),
    ach_ready: a.capabilities?.us_bank_account_ach_payments === "active", due_count: due, updated_at: new Date().toISOString(),
  };
}
