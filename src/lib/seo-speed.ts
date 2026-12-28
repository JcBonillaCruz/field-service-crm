import type { Speed } from "@/lib/seo-audit";

// =====================================================================
// Paso M.5d5 · PageSpeed en la ficha del cliente. Tipos y cuentas que usan el servidor y la pantalla.
// =====================================================================
export type Dev = "m" | "d";
export const DEVS: Dev[] = ["m", "d"];
export type Tone = "g" | "o" | "r"; // verde 90 a 100, naranja 50 a 89, rojo 0 a 49, igual que Google
export const toneOf = (score: number): Tone => (score >= 90 ? "g" : score >= 50 ? "o" : "r");
export const METRICS = ["fcp", "lcp", "tbt", "cls", "si"] as const;
export type Metric = (typeof METRICS)[number];
export const CATS = ["performance", "accessibility", "best-practices", "seo"] as const;
export type Cat = (typeof CATS)[number];
// Orden y peso de cada medida en el círculo grande
export const GAUGE: [Metric, number][] = [["fcp", 10], ["lcp", 25], ["tbt", 30], ["cls", 25], ["si", 10]];
export type Issue = { id: string; cat: Cat; t: string; d: string; v?: string; s: number | null; at: string[] };
export type SpeedErr = "DOWN" | "SLOW" | "FAILED";
export type SpeedOk = { s: number; cats: Partial<Record<Cat, number>>; met: Partial<Record<Metric, { v: number; s: number }>>; lcp: number | null; list: Issue[]; more: number; shot?: string; es: boolean };
export type SpeedSide = SpeedOk | { err: SpeedErr } | null;
export const okSide = (x: SpeedSide | undefined): SpeedOk | null => (x && "s" in x ? x : null);
export type SpeedOne = { id: string; url: string; at: string; by: string | null; m: SpeedSide; d: SpeedSide; age: number };
export type SpeedData = { web: string | null; active: boolean; one: SpeedOne | null; list: { id: string; url: string; at: string; m: number | null; d: number | null }[]; own: { url: string; at: string; s: number; lcp: number | null }[];
  scan: { at: string; host: string; speed: Speed[] | null; pages: Record<string, string> | null } | null };
export const fmtMetric = (k: Metric, v: number) => (k === "cls" ? String(Math.round(v * 1000) / 1000) : k === "tbt" ? `${Math.round(v / 10) * 10} ms` : `${(v / 1000).toFixed(1)} s`);

const ID: Record<Metric, string> = { fcp: "first-contentful-paint", lcp: "largest-contentful-paint", tbt: "total-blocking-time", cls: "cumulative-layout-shift", si: "speed-index" };
type Node = { selector?: string; snippet?: string; nodeLabel?: string };
type Audit = { title?: string; description?: string; score?: number | null; scoreDisplayMode?: string; numericValue?: number; displayValue?: string; details?: { type?: string; data?: string; items?: Record<string, unknown>[] } };
export type Lighthouse = { categories?: Record<string, { score?: number | null; auditRefs?: { id: string; weight?: number; group?: string }[] }>; audits?: Record<string, Audit> };
// Google escribe sus explicaciones con enlaces y comillas de código: se quedan solo las palabras
const plain = (s: string, n: number) => { const x = s.replace(/\s*\[[^\]]*\]\([^)]*\)\.?/g, (m) => (/(learn|more|información|obtén|consulta|aprende)/i.test(m) ? "" : m.replace(/\[([^\]]*)\]\([^)]*\)/, "$1"))).replace(/`/g, "").replace(/\s+/g, " ").trim(); return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x; };
function places(a: Audit): string[] {
  const out: string[] = [], walk = (items: Record<string, unknown>[] | undefined, deep: number) => {
    for (const i of items ?? []) { if (out.length >= 5) return; const nd = i.node as Node | undefined, u = typeof i.url === "string" ? i.url : ((i.source as { url?: string } | undefined)?.url ?? "");
      const x = /^https?:/.test(u) ? u : nd?.nodeLabel || nd?.snippet || ""; if (x) { const y = plain(x, 160); if (!out.includes(y)) out.push(y); }
      const sub = (i.items ?? (i.subItems as { items?: unknown } | undefined)?.items) as Record<string, unknown>[] | undefined; if (!x && deep < 2 && Array.isArray(sub)) walk(sub, deep + 1); }
  };
  walk(a.details?.items, 0); return out;
}
// De todo lo que manda Google se guarda solo lo que se ve en la pantalla
export function sideOf(l: Lighthouse, es: boolean): SpeedOk | null {
  const pc = (x?: number | null) => (typeof x === "number" ? Math.round(x * 100) : null), au = l.audits ?? {}, s = pc(l.categories?.performance?.score); if (s === null) return null;
  const cats: SpeedOk["cats"] = {}, met: SpeedOk["met"] = {}, list: (Issue & { w: number })[] = [], seen = new Set<string>(Object.values(ID));
  for (const c of CATS) { const v = pc(l.categories?.[c]?.score); if (v !== null) cats[c] = v; }
  for (const k of METRICS) { const a = au[ID[k]]; if (typeof a?.numericValue === "number") met[k] = { v: k === "cls" ? Math.round(a.numericValue * 1000) / 1000 : Math.round(a.numericValue), s: pc(a.score) ?? 0 }; }
  for (const c of CATS) for (const r of l.categories?.[c]?.auditRefs ?? []) {
    const a = au[r.id]; if (!a?.title || seen.has(r.id) || r.group === "hidden" || typeof a.score !== "number" || a.score >= 0.9 || ["notApplicable", "manual", "error"].includes(a.scoreDisplayMode ?? "")) continue;
    seen.add(r.id); const at = places(a); list.push({ id: r.id, cat: c, t: plain(a.title, 160), d: plain(a.description ?? "", 320), ...(a.displayValue ? { v: plain(a.displayValue, 80) } : {}), s: pc(a.score), at, w: (c === "performance" ? 0 : r.weight ?? 0) + (a.score < 0.5 ? 5 : 0) });
  }
  list.sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || b.w - a.w);
  const shot = au["final-screenshot"]?.details?.data;
  return { s, cats, met, lcp: met.lcp?.v ?? null, list: list.slice(0, 20).map(({ w: _w, ...x }) => x), more: Math.max(0, list.length - 20), es, ...(shot && /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(shot) && shot.length < 180_000 ? { shot } : {}) };
}
