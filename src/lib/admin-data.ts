import { Billing, PlanId, accessOf } from "@/lib/billing";

export type AdminCompany = {
  id: string; name: string; phone: string | null; email: string | null; created_at: string;
  owner_email: string | null; owner_name: string | null; plan: PlanId | null; access_until: string | null;
  suspended: boolean | null; founder: boolean | null; notes: string | null;
  members: number; customers: number; jobs: number; invoices: number;
  last_login: string | null; last_activity: string | null; paid_total: number | null;
  industry: string | null; is_demo: boolean | null; owner_id: string; owner_language: string | null;
};

export function accessOfRow(c: AdminCompany) {
  const b: Billing | null = c.plan ? { company_id: c.id, plan: c.plan, access_until: c.access_until ?? new Date(0).toISOString(), suspended: Boolean(c.suspended), suspended_reason: null, founder: Boolean(c.founder), notes: c.notes } : null;
  return accessOf(b);
}

export function ago(iso: string | null, locale: string) {
  if (!iso) return "—";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (d < 1) { const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3600000); return h < 1 ? rtf.format(0, "hour") : rtf.format(-h, "hour"); }
  return d < 60 ? rtf.format(-d, "day") : rtf.format(-Math.floor(d / 30), "month");
}

export const live = (a: { state: string }) => a.state === "trial" || a.state === "beta" || a.state === "active";
export const lastSeen = (c: AdminCompany) => [c.last_activity, c.last_login].filter(Boolean).sort().pop() ?? null;
export const idleDays = (c: AdminCompany) => { const s = lastSeen(c); return s ? Math.floor((Date.now() - new Date(s).getTime()) / 86400000) : 999; };

// Industria → módulo e icono.
// Paso M.0: cada oficio tiene su módulo (plomería, electricidad, pool, jardinería). El orden importa:
//  · "Pool construction" va a Construcción (etapas y pagos por etapa) → se revisa antes que Pool.
//  · "Pool cleaning & maintenance" es Pool, no Limpieza → Pool se revisa antes que Limpieza.
//  · "Pool repair" lleva "air" adentro → HVAC se revisa al final y por palabra completa.
// HVAC, Limpieza, Restauración y Construcción reciben exactamente las mismas ramas que antes.
export function moduleOf(industry: string | null) {
  const i = (industry || "").toLowerCase();
  if (/construct|remodel|paint|cabinet|roof|floor|contractor|handyman/.test(i)) return "construction";
  if (/\bpool|alberca|piscina/.test(i)) return "pool";
  if (/clean|limpi|janitor|maid|wash/.test(i)) return "cleaning";
  if (/restor|water damage|flood|mold|fire|smoke/.test(i)) return "restoration";
  if (/plumb|plomer/.test(i)) return "plumbing";
  if (/electric/.test(i)) return "electrical";
  if (/landscap|lawn|tree|irrigat|jardin/.test(i)) return "landscaping";
  if (/hvac|\bair\b|heat|cool/.test(i)) return "hvac";
  return "general";
}
// Paso M.0: módulos que trabajan como HVAC (visita de servicio con formularios del técnico) pero con lo suyo
export const SERVICE_TRADES = new Set(["hvac", "plumbing", "electrical", "general"]);
// Los oficios nuevos (y Limpieza) nunca ven el Tune-Up de HVAC. HVAC, Construcción, Restauración y "general" quedan como estaban.
export const NEW_TRADES = new Set(["plumbing", "electrical", "pool", "landscaping"]);
export const usesTuneUp = (mod: string) => !NEW_TRADES.has(mod) && mod !== "cleaning";
// Paso C.0m: Suscripciones (cobro fijo que se repite) solo para marketing / SEO / diseño web.
// HVAC, limpieza y construcción usan planes de mantenimiento / limpiezas recurrentes (se cobra cada visita).
export function subsOn(industry: string | null) {
  return /market|seo|web|agency|advertis/i.test(industry || "");
}
export const MODULE_ICON: Record<string, string> = { hvac: "wind", cleaning: "sparkles", restoration: "droplets", construction: "building", plumbing: "wrench", electrical: "zap", pool: "waves", landscaping: "leaf", general: "wrench" };
export const ALL_MODULES = ["hvac", "plumbing", "electrical", "cleaning", "construction", "restoration", "landscaping", "pool", "general"] as const;

// Ejemplo de licencia según el oficio (como se escriben en Texas): aire TACLA… (TDLR), electricidad TECL… (TDLR), plomería M-… (TSBPE)
export function licenseExample(module: string) {
  return module === "electrical" ? "TECL 00000" : module === "plumbing" ? "M-00000" : module === "hvac" ? "TACLA00000C" : "00000";
}
