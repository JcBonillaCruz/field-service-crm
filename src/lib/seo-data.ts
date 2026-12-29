import type { SeoKind } from "@/lib/seo";

// =====================================================================
// Paso M.5c · Datos del cliente: tipos y cuentas (sin red ni base). Los usan el servidor, la pestaña Datos y el enlace del cliente.
// Quién puede ver qué vive en la base: sql/paso-m.5c-conexiones-datos.sql
// =====================================================================
export const SRCS = ["gsc", "ga4", "lf"] as const;
export type Src = (typeof SRCS)[number];
export type SrcErr = "NO_ACCESS" | "RECONNECT" | "API_OFF" | "LIMIT" | "FAILED";
export type Pick3 = { id: string; name: string; sub?: string; url?: string; phone?: string };
export type Tool = { account: string | null; parts: { gsc?: boolean; ga4?: boolean }; status: "ok" | "error"; by: string | null; at: string };
export type ConnectClient = { id: string; name: string; web: string | null; gsc: string | null; ga4: string | null; lf: string | null; errs: Partial<Record<Src, SrcErr>>; synced_at: string | null };
export type ConnectData = { today: string; boss: boolean; tools: { google?: Tool; localfalcon?: Tool }; list: Partial<Record<Src, Pick3[]>>; clients: ConnectClient[] };

export type GscMonth = { clicks: number; views: number; pos: number | null; to: string; queries: { k: string; c: number; i: number; p: number }[]; pages: { u: string; c: number; i: number; p: number }[] };
export const CHANNELS = ["organic", "gbp", "direct", "ads", "social", "referral", "other"] as const;
export type Channel = (typeof CHANNELS)[number];
export type Ga4Month = { visits: number; to: string; ev: Record<string, number>; ch: Partial<Record<Channel, number>> };
export type LfWord = { k: string; key: string; atrp: number; solv: number | null; d: string; grid: string; best?: { n: string; r: number } | null };
export type LfMonth = { words: LfWord[] };
export type FileWord = { k: string; vol?: number; pos?: number; d: string };
export type Pair = [now: number, before: number];
export type Recent = {
  gsc?: { to: string; clicks: Pair; views: Pair };
  ga4?: { to: string; visits: Pair; ev: Record<string, Pair>; ch?: Partial<Record<Channel, number>> }; // ch = de dónde llegaron en esos 28 días (Paso M.5e)
  lf?: { now: number; d: string; n: number; first: number | null; first_d: string | null }; // first = las mismas palabras y cuadrícula, la primera vez
};
// Día por día desde "from" hasta "to": c clics, i veces que salió, p posición · s visitas, u usuarios, n nuevos, e segundos de interacción.
// Los usuarios de un rango no son la suma de los días: por eso Analytics manda el total de cada rango en "tot".
export const RANGES = ["7", "28", "91", "all"] as const;
export type Range = (typeof RANGES)[number];
export type Daily = {
  gsc?: { from: string; to: string; c: number[]; i: number[]; p: (number | null)[] };
  ga4?: { from: string; to: string; s: number[]; u: number[]; n: number[]; e: number[]; tot: Partial<Record<Range, [s: number, u: number, n: number, e: number]>> };
};
// ---------- SEO local (Paso M.5d) ----------
export type GscWords = { from: string; to: string; w: { k: string; c: number[]; i: number[]; p: (number | null)[] }[] }; // por semana, la última termina en "to"
export type Rival = { id: string; n: string; r: number; s: number };
export type ScanRow = { key: string; k: string; d: string; atrp: number; solv: number | null; size: number | null; radius: number | null; unit: string | null; lat: number | null; lng: number | null; points?: [number, number, number][]; rivals?: Rival[] };
// Lo que da la base para la pestaña SEO local. o = lugar de los 10 mejores en ese escaneo, por id; sus nombres van una sola vez en "names"
export type LocalScan = Omit<ScanRow, "points" | "rivals"> & { o?: Record<string, number> };
export type LocalData = { today: string; nap: { name?: string | null; address?: string | null; areas?: string | null }; gsc: string | null; lf: string | null; synced_at: string | null; words: GscWords | null; scans: LocalScan[]; names: Record<string, string>; pages: string[] };
export type SeoData = {
  today: string; month: string; months: string[]; series: { m: string; n: number }[];
  data: { gsc?: GscMonth & { month: string }; ga4?: Ga4Month & { month: string }; lf?: LfMonth & { month: string }; file?: { name: string; words: FileWord[]; month: string } };
  src: Record<Src, string | null> & { ga4_events: string[] | null; show_biz: boolean; recent: Recent; errs: Partial<Record<Src, SrcErr>>; synced_at: string | null };
  daily?: Daily;
  tools: { google?: Pick<Tool, "status" | "parts">; localfalcon?: Pick<Tool, "status" | "parts"> };
};

export const wordKey = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
export const hostOf = (s: string | null | undefined): string => {
  const x = (s ?? "").trim().replace(/^sc-domain:/i, "");
  if (!x) return "";
  try { return new URL(/^https?:\/\//i.test(x) ? x : `https://${x}`).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
};
const sum = (o: Record<string, number>, only: string[] | null) => Object.entries(o).reduce((a, [k, n]) => a + (!only || only.includes(k) ? n : 0), 0);
// Llamadas y formularios: los eventos clave de Analytics (todos, o los que escogió la agencia). null = no hay ninguno configurado
export const contactsOf = (ev: Record<string, number>, only: string[] | null) => (Object.keys(ev).length || only ? sum(ev, only) : null);
export const mapAvg = (w: LfWord[]) => (w.length ? Math.round((w.reduce((a, x) => a + x.atrp, 0) / w.length) * 10) / 10 : null);

// ---------- Sus palabras, con todo junto ----------
export type Word = { k: string; vol: number | null; views: number | null; google: number | null; map: number | null; best: { n: string; r: number } | null };
export function wordsOf(d: SeoData["data"]): Word[] {
  const m = new Map<string, Word>();
  const get = (raw: string) => { const k = wordKey(raw); let w = m.get(k); if (!w) { w = { k, vol: null, views: null, google: null, map: null, best: null }; m.set(k, w); } return w; };
  // Primero las que se siguen a propósito (mapa y archivo), después las que más salen en Google
  for (const x of d.lf?.words ?? []) { const w = get(x.k); w.map = x.atrp; w.best = x.best ?? null; }
  for (const x of d.file?.words ?? []) { const w = get(x.k); if (x.vol != null) w.vol = x.vol; if (x.pos != null) w.google = x.pos; }
  const picked = new Set(m.keys());
  for (const x of d.gsc?.queries ?? []) { const w = get(x.k); w.google = x.p; w.views = x.i; }
  return Array.from(m.values()).sort((a, b) => Number(picked.has(b.k)) - Number(picked.has(a.k)) || (b.vol ?? 0) - (a.vol ?? 0) || (b.views ?? 0) - (a.views ?? 0));
}

// ---------- Qué conviene hacer: reglas fijas que cruzan los datos ----------
export type Idea = { key: "page2" | "title" | "map" | "rival"; x: string; a: number; b: number; n?: string; kind: SeoKind; url?: string };
export function ideasOf(d: SeoData["data"], words: Word[]): Idea[] {
  const out: Idea[] = [];
  // Está en la página 2 de Google y la gente la busca
  words.filter((w) => w.google != null && w.google > 10 && w.google <= 20 && (w.views ?? 0) >= 30).sort((a, b) => b.views! - a.views!).slice(0, 3)
    .forEach((w) => out.push({ key: "page2", x: w.k, a: w.views!, b: w.google!, kind: "web" }));
  // La página sale arriba y casi nadie entra: título
  (d.gsc?.pages ?? []).filter((p) => p.i >= 200 && p.p <= 12 && p.c / p.i < 0.01).sort((a, b) => b.i - a.i).slice(0, 2)
    .forEach((p) => out.push({ key: "title", x: pathOf(p.u), a: p.i, b: p.c, kind: "web", url: p.u }));
  // Bien en Google, mal en el mapa
  words.filter((w) => w.google != null && w.google <= 10 && w.map != null && w.map > 10).sort((a, b) => b.map! - a.map!).slice(0, 2)
    .forEach((w) => out.push({ key: "map", x: w.k, a: w.google!, b: w.map!, kind: "gbp" }));
  // Un competidor le gana por 3 lugares o más en el mapa
  words.filter((w) => w.map != null && w.best && w.map - w.best.r >= 3 && !out.some((o) => o.key === "map" && o.x === w.k)).sort((a, b) => b.map! - b.best!.r - (a.map! - a.best!.r)).slice(0, 2)
    .forEach((w) => out.push({ key: "rival", x: w.k, a: w.map!, b: w.best!.r, n: w.best!.n, kind: "gbp" }));
  return out;
}
export const pathOf = (u: string) => { try { const x = new URL(u); return x.pathname === "/" ? x.hostname : decodeURI(x.pathname); } catch { return u; } };

// ---------- «Cómo va tu negocio»: lo que ve el cliente. Solo lo que tiene dato; se compara solo si antes también había. ----------
export type BizItem = { k: "map" | "contacts" | "clicks" | "visits"; now: number; was: number | null };
export type Biz = { items: BizItem[]; to: string | null };
export function bizOf(r: Recent | null | undefined, events: string[] | null): Biz | null {
  if (!r) return null;
  const items: BizItem[] = [], add = (k: BizItem["k"], p?: Pair) => { if (p && (p[0] > 0 || p[1] > 0)) items.push({ k, now: p[0], was: p[1] > 0 ? p[1] : null }); };
  if (r.lf) items.push({ k: "map", now: r.lf.now, was: r.lf.first });
  if (r.ga4) { const by = (i: 0 | 1) => contactsOf(Object.fromEntries(Object.entries(r.ga4!.ev).map(([k, p]) => [k, p[i]])), events) ?? 0; add("contacts", [by(0), by(1)]); }
  add("clicks", r.gsc?.clicks);
  add("visits", r.ga4?.visits);
  return items.length ? { items, to: r.gsc?.to ?? r.ga4?.to ?? null } : null;
}

// ---------- Archivo de otra herramienta: qué columna es cuál ----------
export type Col = "k" | "vol" | "pos" | "d";
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const NAMES: Record<Col, RegExp[]> = {
  k: [/^(keyword|keywords|palabra clave|palabras clave|palabra|query|consulta|search term|termino|frase)$/, /keyword|palabra|query|consulta|top queries/],
  vol: [/^(volume|volumen|search volume|sv|busquedas|busquedas al mes)$/, /volum|busqueda|searches/],
  pos: [/^(position|posicion|rank|ranking|current position|posicion actual|average position)$/, /^(current|avg|average|google) (position|rank)|posicion|position|rank/],
  d: [/^(date|fecha|updated|last updated|actualizado)$/, /date|fecha|updated/],
};
export function guessCols(head: string[]): Record<Col, number> {
  const h = head.map(plain), out = { k: -1, vol: -1, pos: -1, d: -1 } as Record<Col, number>, used = new Set<number>();
  for (const pass of [0, 1]) for (const c of ["k", "vol", "pos", "d"] as Col[]) {
    if (out[c] >= 0) continue;
    const i = h.findIndex((x, j) => !used.has(j) && NAMES[c][pass].test(x) && !(pass && c === "pos" && /previous|anterior|change|cambio|difficult/.test(x)));
    if (i >= 0) { out[c] = i; used.add(i); }
  }
  return out;
}
// La fila de títulos puede no ser la primera: Semrush y otras ponen el nombre del reporte arriba
export function headRow(rows: string[][]): number { const i = rows.slice(0, 15).findIndex((r) => r.filter((x) => x.trim()).length > 1 && guessCols(r).k >= 0); return Math.max(0, i); }
const num = (s: string | undefined, whole = false): number | undefined => {
  let x = (s ?? "").replace(/[^\d.,-]/g, "");
  if (whole && /^\d{1,3}([.,]\d{3})+$/.test(x)) x = x.replace(/[.,]/g, ""); // búsquedas: "2.400" son dos mil cuatrocientas
  if (!x || x === "-") return undefined;
  // 1,234.5 · 1.234,5 · 1,234 · 9,2
  const c = x.lastIndexOf(","), p = x.lastIndexOf(".");
  if (c > p) x = p >= 0 || !/,\d{3}$/.test(x) ? x.replace(/\./g, "").replace(",", ".") : x.replace(/,/g, "");
  else x = x.replace(/,/g, "");
  const n = Number(x); return Number.isFinite(n) ? n : undefined;
};
// "2026-12-05", "12/5/2026", "25/12/2026" o el número de día de Excel
export function toDay(s: string | undefined, dayFirst = false): string | undefined {
  const x = (s ?? "").trim(); if (!x) return undefined;
  const mk = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : undefined; };
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(x); if (m) return mk(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/.exec(x);
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3], a = +m[1], b = +m[2]; return dayFirst || a > 12 ? mk(y, b, a) : mk(y, a, b); }
  if (/^\d{5}(\.\d+)?$/.test(x)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+x) * 864e5).toISOString().slice(0, 10);
  const t = Date.parse(x); return Number.isNaN(t) ? undefined : new Date(t).toISOString().slice(0, 10);
}
export function fileRows(rows: string[][], cols: Record<Col, number>, today: string): { rows: FileWord[]; skipped: number } {
  const at = (r: string[], c: Col) => (cols[c] >= 0 ? r[cols[c]] : undefined);
  // Si algún renglón solo tiene sentido como día/mes, todo el archivo es día/mes
  const dayFirst = cols.d >= 0 && rows.some((r) => /^(1[3-9]|2\d|3[01])[-/.]\d{1,2}[-/.]\d{2,4}/.test((r[cols.d] ?? "").trim()));
  const out: FileWord[] = []; let skipped = 0;
  for (const r of rows) {
    const k = wordKey(at(r, "k") ?? ""), d = toDay(at(r, "d"), dayFirst) ?? today;
    if (!k || k.length > 200 || d > today) { skipped++; continue; }
    out.push({ k, vol: num(at(r, "vol"), true), pos: num(at(r, "pos")), d });
  }
  return { rows: out, skipped };
}
