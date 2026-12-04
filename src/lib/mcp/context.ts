import type { SupabaseClient } from "@supabase/supabase-js";
import type { Role } from "@/lib/types";

// =====================================================================
// Paso 8 · Conector MCP: lo que cada herramienta recibe.
// El cliente de Supabase va CON EL TOKEN DEL USUARIO, así que las mismas reglas (RLS) de la app
// deciden qué puede ver: el técnico no ve dinero, cada quien solo su compañía, etc.
// =====================================================================
export type McpCompany = { id: string; name: string; industry: string | null; role: Role; blocked: boolean;
  aiOff: boolean; // Paso 8b: el dueño apagó el conector (o no deja a los técnicos)
  allowSend: boolean; };
export type McpCtx = {
  supabase: SupabaseClient;
  user: { id: string; email: string; name: string };
  companies: McpCompany[];
  origin: string; // https://app.brightproapp.com o https://beta.brightproapp.com
  clientId: string | null; // la app de IA que entró (claim client_id del token)
};

export class ToolError extends Error {}

export const MONEY_ROLES: Role[] = ["owner", "manager", "office"];
export const isOffice = (r: Role) => MONEY_ROLES.includes(r);

// La compañía que pide la herramienta: por nombre (o parte) o id. Sin nada: la primera (la misma que abre la app).
export function pickCompany(ctx: McpCtx, wanted?: unknown): McpCompany {
  if (!ctx.companies.length) throw new ToolError("This BrightPro account doesn't belong to any company yet.");
  const w = typeof wanted === "string" ? wanted.trim().toLowerCase() : "";
  if (!w) {
    const open = ctx.companies.find((c) => !c.blocked && !c.aiOff);
    if (!open) throw new ToolError(ctx.companies.some((c) => !c.aiOff)
      ? "This BrightPro account's access is paused (trial ended or plan expired). Renew it in the BrightPro app to use the AI connector again."
      : "The AI connector is turned off for your companies. The owner can turn it on in BrightPro → Settings → AI assistant.");
    return open;
  }
  const hit = ctx.companies.find((c) => c.id === w) ?? ctx.companies.find((c) => c.name.toLowerCase() === w)
    ?? ctx.companies.find((c) => c.name.toLowerCase().includes(w));
  if (!hit) throw new ToolError(`No company called "${wanted}". Your companies: ${ctx.companies.map((c) => c.name).join(", ")}.`);
  if (hit.aiOff) throw new ToolError(`The AI connector is turned off for your role in ${hit.name}. The owner can change it in BrightPro → Settings → AI assistant.`);
  if (hit.blocked) throw new ToolError(`${hit.name}'s BrightPro access is paused (trial ended or plan expired). Renew it in the BrightPro app to use the AI connector again.`);
  return hit;
}

export function needOffice(c: McpCompany) {
  if (!isOffice(c.role)) throw new ToolError("Your role in this company can't see money (invoices, quotes, payments, expenses). Ask the owner or the office.");
}

// ---------- Fechas en la hora del negocio (Texas por defecto) ----------
export const TZ = process.env.MCP_TIME_ZONE || "America/Chicago";
const parts = (d: Date, tz: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
    .formatToParts(d).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
  return p as Record<"year" | "month" | "day" | "hour" | "minute" | "second", number>;
};
const pad = (n: number) => String(n).padStart(2, "0");
export const todayISO = (tz = TZ) => { const p = parts(new Date(), tz); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; };
export const addDaysISO = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetweenISO = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
// Medianoche (hora del negocio) de ese día, en UTC
export function startOfDayUTC(iso: string, tz = TZ): string {
  const guess = Date.parse(`${iso}T00:00:00Z`);
  const p = parts(new Date(guess), tz);
  const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return new Date(guess - (asUTC - guess)).toISOString();
}
export const localTime = (v: string | null | undefined, tz = TZ) => v
  ? new Date(v).toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : null;

export const isISODate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

// Periodo con nombre → [desde, hasta] (fechas, ambas incluidas)
export function periodRange(period: unknown, from?: unknown, to?: unknown): { from: string; to: string; label: string } {
  const t = todayISO();
  const [y, m] = t.split("-").map(Number);
  const monthStart = `${y}-${pad(m)}-01`;
  const lastOf = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  if (isISODate(from) || isISODate(to)) return { from: isISODate(from) ? from : "2000-01-01", to: isISODate(to) ? to : t, label: "custom" };
  switch (period) {
    case "today": return { from: t, to: t, label: "today" };
    case "yesterday": return { from: addDaysISO(t, -1), to: addDaysISO(t, -1), label: "yesterday" };
    case "this_week": { const dow = new Date(`${t}T12:00:00Z`).getUTCDay(); const s = addDaysISO(t, -((dow + 6) % 7)); return { from: s, to: addDaysISO(s, 6), label: "this week (Mon–Sun)" }; }
    case "last_week": { const dow = new Date(`${t}T12:00:00Z`).getUTCDay(); const s = addDaysISO(t, -((dow + 6) % 7) - 7); return { from: s, to: addDaysISO(s, 6), label: "last week" }; }
    case "last_month": { const pm = m === 1 ? 12 : m - 1; const py = m === 1 ? y - 1 : y; return { from: `${py}-${pad(pm)}-01`, to: lastOf(py, pm), label: "last month" }; }
    case "this_quarter": { const q = Math.floor((m - 1) / 3) * 3 + 1; return { from: `${y}-${pad(q)}-01`, to: lastOf(y, q + 2), label: "this quarter" }; }
    case "this_year": return { from: `${y}-01-01`, to: `${y}-12-31`, label: "this year" };
    case "last_year": return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, label: "last year" };
    case "last_30_days": return { from: addDaysISO(t, -29), to: t, label: "last 30 days" };
    default: return { from: monthStart, to: lastOf(y, m), label: "this month" };
  }
}

export const r2 = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;
export const usd = (v: unknown) => `$${r2(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// Texto de búsqueda seguro para .or()/.ilike() de PostgREST
export const like = (v: string) => `%${v.replace(/[%_,()\\*"]/g, " ").trim()}%`;
// Igual, entre comillas, para usar dentro de .or() (así los puntos y espacios no rompen el filtro)
export const qlike = (v: string) => `"${like(v)}"`;
