// =====================================================================
// Paso 6.25 · Planes, prueba gratis y acceso de cada empresa.
// La fecha clave es access_until: a esa hora (medianoche de Dallas) se bloquea la cuenta.
// =====================================================================
export type PlanId = "trial" | "beta" | "monthly" | "quarterly" | "semiannual" | "annual" | "courtesy";
export type Billing = { created_at?: string | null; company_id: string; plan: PlanId; access_until: string; suspended: boolean; suspended_reason: string | null; founder: boolean; notes: string | null };
export type Prices = { monthly: number; quarterly: number; semiannual: number; annual: number };
export type PlatformSettings = { trial_days: number; prices: Prices; pay_phone: string; pay_methods: string; maintenance: boolean; maintenance_msg: string | null; summary_emails: string[];
  scan_enabled?: boolean; scan_monthly_cap?: number; scan_company_cap?: number; // Paso 11.4: escáner de recibos
  included_users?: number; extra_user_price?: number; extra_company_price?: number; founder_price?: number | null; founder_limit?: number }; // Paso 10.4b: plan único con extras

export const PAID_PLANS = ["monthly", "quarterly", "semiannual", "annual"] as const;
export const PLAN_MONTHS: Record<(typeof PAID_PLANS)[number], number> = { monthly: 1, quarterly: 3, semiannual: 6, annual: 12 };
export const DEFAULT_PRICES: Prices = { monthly: 39, quarterly: 105, semiannual: 199, annual: 349 };

export type Access = { state: "trial" | "beta" | "active" | "courtesy" | "expired" | "suspended"; daysLeft: number; until: string | null; plan: PlanId; unpaid?: boolean };

// Días que quedan, contando hoy (vence a medianoche: si access_until es mañana 00:00, queda 1 día)
export function accessOf(b: Billing | null, now = Date.now()): Access {
  if (!b) return { state: "active", daysLeft: 999, until: null, plan: "courtesy" }; // sin fila (SQL aún no corrido): no se bloquea a nadie
  if (b.plan === "courtesy") return { state: "courtesy", daysLeft: 9999, until: null, plan: b.plan };
  if (b.suspended) return { state: "suspended", daysLeft: 0, until: b.access_until, plan: b.plan };
  // Compañía extra creada sin pagar (Paso N.8): nace con 30 minutos para poner la tarjeta. No es una prueba: hasta pagar, solo se ve.
  if (b.plan === "trial" && b.created_at && new Date(b.access_until).getTime() - new Date(b.created_at).getTime() <= 35 * 60000) return { state: "expired", daysLeft: 0, until: b.access_until, plan: b.plan, unpaid: true };
  const ms = new Date(b.access_until).getTime() - now;
  const daysLeft = Math.max(0, Math.ceil(ms / 86400000));
  if (ms <= 0) return { state: "expired", daysLeft: 0, until: b.access_until, plan: b.plan };
  return { state: b.plan === "trial" ? "trial" : b.plan === "beta" ? "beta" : "active", daysLeft, until: b.access_until, plan: b.plan };
}

export const blocked = (a: Access) => a.state === "expired" || a.state === "suspended";

// Precio por mes de cada plan (para mostrar el ahorro)
export const perMonth = (p: Prices, plan: (typeof PAID_PLANS)[number]) => p[plan] / PLAN_MONTHS[plan];
export const savingPct = (p: Prices, plan: (typeof PAID_PLANS)[number]) => Math.max(0, Math.round((1 - perMonth(p, plan) / p.monthly) * 100));
export const usd0 = (n: number) => `$${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

// "Fecha en que se bloquea" en hora de Dallas: el último día con acceso es el día anterior a access_until
export function lastDay(until: string, locale = "en-US") {
  return new Date(new Date(until).getTime() - 1000).toLocaleDateString(locale, { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" });
}
export const phoneDigits = (p: string) => p.replace(/\D/g, "").replace(/^(\d{10})$/, "1$1");
