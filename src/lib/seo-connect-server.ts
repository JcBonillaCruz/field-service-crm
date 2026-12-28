import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { shiftDay, shiftMonth } from "@/lib/seo";
import { Channel, Daily, Ga4Month, GscMonth, GscWords, ScanRow, LfWord, Pair, Pick3, Recent, SRCS, Src, SrcErr, hostOf, wordKey } from "@/lib/seo-data";

// =====================================================================
// Paso M.5c · Solo servidor: hablar con Google y con Local Falcon con la cuenta de cada empresa.
//  - Google: permiso de SOLO LECTURA (Search Console y Analytics). Se guarda el permiso de renovación, cifrado; nunca la contraseña.
//  - Local Falcon: SOLO se leen los escaneos que ya existen. Aquí no hay nada que corra un escaneo ni gaste créditos.
//  - Las claves se cifran con una llave que vive en Vercel, no en la base: quien vea la base no las puede usar.
// =====================================================================
export const GOOGLE_ID = process.env.GOOGLE_SEO_CLIENT_ID || "", GOOGLE_SECRET = process.env.GOOGLE_SEO_CLIENT_SECRET || "";
export const googleReady = () => Boolean(GOOGLE_ID && GOOGLE_SECRET);
export const SCOPES = { gsc: "https://www.googleapis.com/auth/webmasters.readonly", ga4: "https://www.googleapis.com/auth/analytics.readonly" } as const;
export const googleRedirect = (host: string) => `${/^localhost(:|$)/.test(host) ? "http" : "https"}://${host}/api/seo/google/callback`;

// ---------- Cifrado (AES-256-GCM, amarrado a la empresa y la herramienta) ----------
// "k" = llave propia CONNECTIONS_KEY; "s" = sacada de la llave del servidor, si todavía no se pone una propia
const keyOf = (v: string) => {
  const s = v === "k" ? process.env.CONNECTIONS_KEY : process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) throw new Error("NO_KEY");
  return Buffer.from(hkdfSync("sha256", s, "brightpro", "seo-connections", 32));
};
export function seal(text: string, tag: string): string {
  const v = process.env.CONNECTIONS_KEY ? "k" : "s", iv = randomBytes(12), c = createCipheriv("aes-256-gcm", keyOf(v), iv);
  c.setAAD(Buffer.from(tag));
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return `${v}.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${body.toString("base64url")}`;
}
export function unseal(x: string, tag: string): string {
  const [v, iv, at, body] = x.split("."), d = createDecipheriv("aes-256-gcm", keyOf(v), Buffer.from(iv, "base64url"));
  d.setAAD(Buffer.from(tag)); d.setAuthTag(Buffer.from(at, "base64url"));
  return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
}

// ---------- Llamadas ----------
export class ToolError extends Error { constructor(public code: SrcErr, detail = "") { super(`${code}${detail ? ` ${detail}` : ""}`); } }
async function ask<T>(url: string, init: RequestInit, ms = 20000): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(ms) }); } catch { throw new ToolError("FAILED", "red"); }
  const text = await r.text();
  if (r.ok) { try { return JSON.parse(text) as T; } catch { throw new ToolError("FAILED", "respuesta"); } }
  if (r.status === 429) throw new ToolError("LIMIT");
  if (/SERVICE_DISABLED|accessNotConfigured|has not been used in project/i.test(text)) throw new ToolError("API_OFF");
  if (r.status === 401) throw new ToolError("RECONNECT");
  if (r.status === 403 || r.status === 404) throw new ToolError("NO_ACCESS", String(r.status));
  throw new ToolError("FAILED", String(r.status));
}
// Varias a la vez, sin pasarse del límite de cada servicio
async function pool<A, B>(list: A[], n: number, fn: (a: A) => Promise<B>): Promise<B[]> {
  const out: B[] = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const j = i++; out[j] = await fn(list[j]); } }));
  return out;
}
const codeOf = (e: unknown): SrcErr => (e instanceof ToolError ? e.code : "FAILED");

// ---------- Google ----------
const TOKEN = "https://oauth2.googleapis.com/token";
export async function googleExchange(code: string, redirect: string) {
  const j = await ask<{ access_token: string; refresh_token?: string; scope: string; id_token?: string }>(TOKEN, { method: "POST", body: new URLSearchParams({ code, client_id: GOOGLE_ID, client_secret: GOOGLE_SECRET, redirect_uri: redirect, grant_type: "authorization_code" }) });
  let email = "";
  try { email = JSON.parse(Buffer.from((j.id_token ?? "").split(".")[1], "base64url").toString()).email ?? ""; } catch { /* sin correo */ }
  const has = new Set(j.scope.split(" "));
  return { access: j.access_token, refresh: j.refresh_token ?? "", email, parts: { gsc: has.has(SCOPES.gsc), ga4: has.has(SCOPES.ga4) } };
}
async function googleAccess(refresh: string): Promise<string> {
  let r: Response;
  try { r = await fetch(TOKEN, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(15000), body: new URLSearchParams({ refresh_token: refresh, client_id: GOOGLE_ID, client_secret: GOOGLE_SECRET, grant_type: "refresh_token" }) }); } catch { throw new ToolError("FAILED", "red"); }
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (j.access_token) return j.access_token;
  throw new ToolError(j.error === "invalid_grant" ? "RECONNECT" : "FAILED", j.error);
}
export const googleRevoke = (token: string) => fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token }), signal: AbortSignal.timeout(8000) }).catch(() => null);
const bearer = (t: string) => ({ Authorization: `Bearer ${t}`, "Content-Type": "application/json" });

async function gscSites(t: string): Promise<Pick3[]> {
  const j = await ask<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>("https://www.googleapis.com/webmasters/v3/sites", { headers: bearer(t) });
  return (j.siteEntry ?? []).filter((s) => s.permissionLevel !== "siteUnverifiedUser").map((s) => ({ id: s.siteUrl, name: s.siteUrl.replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/\/$/, ""), sub: s.siteUrl.startsWith("sc-domain:") ? "domain" : new URL(s.siteUrl).protocol.replace(":", "") }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
async function ga4Properties(t: string): Promise<Pick3[]> {
  const out: Pick3[] = []; let page = "";
  for (let i = 0; i < 5; i++) {
    const j = await ask<{ accountSummaries?: { displayName: string; propertySummaries?: { property: string; displayName: string }[] }[]; nextPageToken?: string }>(`https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`, { headers: bearer(t) });
    for (const a of j.accountSummaries ?? []) for (const p of a.propertySummaries ?? []) out.push({ id: p.property, name: p.displayName, sub: a.displayName });
    page = j.nextPageToken ?? ""; if (!page) break;
  }
  // La página web de cada propiedad, para saber sola de qué cliente es
  await pool(out.slice(0, 150), 8, async (p) => {
    const j = await ask<{ dataStreams?: { webStreamData?: { defaultUri?: string } }[] }>(`https://analyticsadmin.googleapis.com/v1beta/${p.id}/dataStreams?pageSize=20`, { headers: bearer(t) }, 10000).catch(() => null);
    const u = j?.dataStreams?.find((s) => s.webStreamData?.defaultUri)?.webStreamData?.defaultUri; if (u) p.url = u;
  });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
export async function googleLists(access: string, parts: { gsc: boolean; ga4: boolean }) {
  const none = async (): Promise<Pick3[]> => [];
  const [gsc, ga4] = await Promise.allSettled([parts.gsc ? gscSites(access) : none(), parts.ga4 ? ga4Properties(access) : none()]);
  const bad = [gsc, ga4].find((x) => x.status === "rejected") as PromiseRejectedResult | undefined;
  return { gsc: gsc.status === "fulfilled" ? gsc.value : null, ga4: ga4.status === "fulfilled" ? ga4.value : null, err: bad ? codeOf(bad.reason) : null };
}

// Volver a leer las cuentas: si una lista falla se queda la que ya estaba
export async function googleListsAgain(refresh: string, parts: { gsc?: boolean; ga4?: boolean }, old: Partial<Record<Src, Pick3[]>>) {
  const l = await googleLists(await googleAccess(refresh), { gsc: Boolean(parts.gsc), ga4: Boolean(parts.ga4) });
  if (l.err && !l.gsc && !l.ga4) throw new ToolError(l.err);
  return { gsc: l.gsc ?? old.gsc ?? [], ga4: l.ga4 ?? old.ga4 ?? [] };
}

const r1 = (n: number) => Math.round(n * 10) / 10;
type Rows = { rows?: { keys: string[]; clicks: number; impressions: number; position: number }[] };
const gscAsk = (t: string, site: string, body: Record<string, unknown>) => ask<Rows>(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { method: "POST", headers: bearer(t), body: JSON.stringify(body) });
type Got = { metrics: { month: string; src: Src; data: unknown }[]; recent: Recent; daily?: Daily; words?: GscWords; scans?: ScanRow[] };
const span = (from: string, to: string) => { const l: string[] = []; for (let d = from; d <= to && l.length < 400; d = shiftDay(d, 1)) l.push(d); return l; };
// Dos ventanas de 28 días que terminan el último día con datos
const windows = (to: string) => ({ a: shiftDay(to, -27), b: shiftDay(to, -55), c: shiftDay(to, -28) });

async function pullGsc(t: string, site: string, today: string, have: string[]): Promise<Got> {
  const cur = `${today.slice(0, 7)}-01`, from = shiftMonth(cur, -5);
  const days = (await gscAsk(t, site, { startDate: from, endDate: today, dimensions: ["date"], rowLimit: 1000 })).rows ?? [];
  if (!days.length) return { metrics: [], recent: {} };
  const months = Array.from(new Set(days.map((d) => `${d.keys[0].slice(0, 7)}-01`))).sort();
  // Los meses cerrados no cambian: solo se piden los que faltan, el actual y, los primeros días, el anterior
  const need = months.filter((m) => m === cur || !have.includes(m) || (Number(today.slice(8)) <= 6 && m === shiftMonth(cur, -1)));
  const metrics = await pool(need, 3, async (m) => {
    const l = days.filter((d) => d.keys[0].startsWith(m.slice(0, 7))), to = l.reduce((a, d) => (d.keys[0] > a ? d.keys[0] : a), m), end = shiftDay(shiftMonth(m, 1), -1), range = { startDate: m, endDate: end < today ? end : today };
    const [q, p] = await Promise.all([gscAsk(t, site, { ...range, dimensions: ["query"], rowLimit: 100 }), gscAsk(t, site, { ...range, dimensions: ["page"], rowLimit: 50 })]);
    const clicks = l.reduce((a, d) => a + d.clicks, 0), views = l.reduce((a, d) => a + d.impressions, 0);
    const data: GscMonth = { clicks, views, pos: views ? r1(l.reduce((a, d) => a + d.position * d.impressions, 0) / views) : null, to,
      queries: (q.rows ?? []).map((x) => ({ k: x.keys[0].slice(0, 200), c: x.clicks, i: x.impressions, p: r1(x.position) })), pages: (p.rows ?? []).map((x) => ({ u: x.keys[0].slice(0, 500), c: x.clicks, i: x.impressions, p: r1(x.position) })) };
    return { month: m, src: "gsc" as const, data };
  });
  const to = days.reduce((a, d) => (d.keys[0] > a ? d.keys[0] : a), from), w = windows(to);
  const add = (k: "clicks" | "impressions"): Pair => [days.reduce((s, d) => s + (d.keys[0] >= w.a ? d[k] : 0), 0), days.reduce((s, d) => s + (d.keys[0] >= w.b && d.keys[0] <= w.c ? d[k] : 0), 0)];
  const first = days.reduce((a, d) => (d.keys[0] < a ? d.keys[0] : a), to), at = new Map(days.map((d) => [d.keys[0], d])), line = span(first, to).map((d) => at.get(d));
  // Cada palabra por semana, 13 semanas hacia atrás desde el último día con datos (las gráficas chicas de SEO local)
  const W = 13, w0 = shiftDay(to, -W * 7 + 1), rows = (await gscAsk(t, site, { startDate: w0, endDate: to, dimensions: ["date", "query"], rowLimit: 25000 })).rows ?? [];
  const by = new Map<string, { c: number[]; i: number[]; s: number[] }>(), slot = new Map(span(w0, to).map((d, n) => [d, Math.floor(n / 7)]));
  for (const r of rows) {
    const n = slot.get(r.keys[0]); if (n === undefined) continue;
    const k = wordKey(r.keys[1]).slice(0, 200); let x = by.get(k); if (!x) { x = { c: Array(W).fill(0), i: Array(W).fill(0), s: Array(W).fill(0) }; by.set(k, x); }
    x.c[n] += r.clicks; x.i[n] += r.impressions; x.s[n] += r.position * r.impressions;
  }
  const tot = (l: number[]) => l.reduce((a, x) => a + x, 0);
  const words: GscWords = { from: w0, to, w: Array.from(by, ([k, x]) => ({ k, c: x.c, i: x.i, p: x.s.map((s, n) => (x.i[n] ? r1(s / x.i[n]) : null)) })).filter((x) => tot(x.i) > 1).sort((a, b) => tot(b.c) - tot(a.c) || tot(b.i) - tot(a.i)).slice(0, 200) };
  return { metrics, words, recent: { gsc: { to, clicks: add("clicks"), views: add("impressions") } },
    daily: { gsc: { from: first, to, c: line.map((x) => x?.clicks ?? 0), i: line.map((x) => x?.impressions ?? 0), p: line.map((x) => (x?.impressions ? Math.round(x.position * 100) / 100 : null)) } } };
}

type Report = { rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[] };
const channelOf = (group: string, campaign: string): Channel => {
  // Las visitas de la ficha solo se distinguen si su enlace lleva UTM
  if (/(^|[^a-z])(gbp|gmb|google[ _+-]?(my[ _+-]?)?business|business[ _+-]?profile|ficha)([^a-z]|$)/i.test(campaign)) return "gbp";
  if (/^(Paid|Display|Cross-network)/.test(group)) return "ads";
  if (/^Organic Search$/.test(group)) return "organic";
  if (/^Direct$/.test(group)) return "direct";
  if (/Social|Video/.test(group)) return "social";
  return /^Referral$/.test(group) ? "referral" : "other";
};
async function pullGa4(t: string, prop: string, today: string): Promise<Got> {
  const cur = `${today.slice(0, 7)}-01`, from = shiftMonth(cur, -5), yest = shiftDay(today, -1);
  const run = (dims: string[], metrics: string | string[], ranges = [{ startDate: from, endDate: today }]) => ask<Report>(`https://analyticsdata.googleapis.com/v1beta/${prop}:runReport`, { method: "POST", headers: bearer(t), body: JSON.stringify({ dateRanges: ranges, dimensions: dims.map((name) => ({ name })), metrics: [metrics].flat().map((name) => ({ name })), limit: 50000 }) });
  const four = ["sessions", "activeUsers", "newUsers", "userEngagementDuration"], back: Record<string, string> = { "7": shiftDay(yest, -6), "28": shiftDay(yest, -27), "91": shiftDay(yest, -90), all: from };
  const [v, tot, e, c] = await Promise.all([run(["date"], four), run([], four, Object.entries(back).map(([name, startDate]) => ({ name: `r_${name}`, startDate, endDate: yest }))), run(["date", "eventName"], "keyEvents"), run(["date", "sessionDefaultChannelGroup", "sessionCampaignName"], "sessions")]);
  const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, val = (r: NonNullable<Report["rows"]>[number]) => Number(r.metricValues[0].value) || 0;
  const by = new Map<string, Ga4Month>(), of = (d: string) => { const m = `${d.slice(0, 7)}-01`; let x = by.get(m); if (!x) { x = { visits: 0, to: d, ev: {}, ch: {} }; by.set(m, x); } if (d > x.to) x.to = d; return x; };
  const daily = (): { daily?: Daily } => {
    const at = new Map((v.rows ?? []).map((r) => [iso(r.dimensionValues[0].value), r.metricValues.map((x) => Math.round(Number(x.value) || 0))])), first = Array.from(at.keys()).sort()[0];
    if (!first || first > yest) return {};
    const line = span(first, yest), col = (i: number) => line.map((d) => at.get(d)?.[i] ?? 0);
    const sums = Object.fromEntries((tot.rows ?? []).map((r) => [r.dimensionValues[0]?.value.replace("r_", ""), r.metricValues.map((x) => Math.round(Number(x.value) || 0))]));
    return { daily: { ga4: { from: first, to: yest, s: col(0), u: col(1), n: col(2), e: col(3), tot: sums } } };
  };
  // Hoy todavía no termina: para comparar 28 días contra 28 se llega hasta ayer
  const w = windows(yest), visits: Pair = [0, 0], ev: Record<string, Pair> = {}, slot = (d: string): 0 | 1 | null => (d >= w.a && d <= yest ? 0 : d >= w.b && d <= w.c ? 1 : null);
  for (const r of v.rows ?? []) { const d = iso(r.dimensionValues[0].value), n = val(r), i = slot(d); of(d).visits += n; if (i !== null) visits[i] += n; }
  for (const r of e.rows ?? []) { const d = iso(r.dimensionValues[0].value), k = r.dimensionValues[1].value.slice(0, 80), n = val(r), i = slot(d); if (!n) continue; const m = of(d); m.ev[k] = (m.ev[k] ?? 0) + n; ev[k] ??= [0, 0]; if (i !== null) ev[k][i] += n; }
  const ch: Partial<Record<Channel, number>> = {}; // los mismos 28 días, para el reporte en PDF
  for (const r of c.rows ?? []) { const d = iso(r.dimensionValues[0].value), m = by.get(`${d.slice(0, 7)}-01`), n = val(r); if (!m || !n) continue; const k = channelOf(r.dimensionValues[1].value, r.dimensionValues[2].value); m.ch[k] = (m.ch[k] ?? 0) + n; if (slot(d) === 0) ch[k] = (ch[k] ?? 0) + n; }
  return { metrics: Array.from(by, ([month, data]) => ({ month, src: "ga4" as const, data })), recent: by.size ? { ga4: { to: yest, visits, ev, ch } } : {}, ...daily() };
}

// ---------- Local Falcon (solo lectura) ----------
const LF = "https://api.localfalcon.com";
async function lfAsk<T>(key: string, path: string, form: Record<string, string> = {}): Promise<T> {
  const body = new FormData(); for (const [k, v] of Object.entries(form)) body.append(k, v);
  const j = await ask<{ success?: boolean; code?: number; message?: string; data?: T } & T>(`${LF}${path}`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body }, 30000);
  // A veces contesta 200 con el error adentro
  if (j && typeof j === "object" && j.success === false) throw new ToolError(j.code === 401 || j.code === 403 ? "RECONNECT" : j.code === 429 ? "LIMIT" : "FAILED", String(j.code ?? ""));
  return (j && typeof j === "object" && "data" in j ? j.data : j) as T;
}
type LfLoc = { place_id?: string; name?: string; address?: string; phone?: string; display_url?: string; url?: string };
export async function lfLocations(key: string): Promise<Pick3[]> {
  const out: Pick3[] = []; let next = "";
  for (let i = 0; i < 20; i++) {
    const j = await lfAsk<{ locations?: LfLoc[]; next_token?: string | false }>(key, "/v1/locations/", { limit: "100", ...(next ? { next_token: next } : {}) });
    for (const l of j?.locations ?? []) if (l.place_id && l.name) out.push({ id: l.place_id, name: l.name, sub: l.address || undefined, url: l.display_url || l.url || undefined, phone: l.phone || undefined });
    next = j?.next_token ? String(j.next_token) : ""; if (!next) break;
  }
  return Array.from(new Map(out.map((x) => [x.id, x])).values()).sort((a, b) => a.name.localeCompare(b.name));
}
type LfScan = { lat?: string | number; lng?: string | number; report_key?: string; date?: string; timestamp?: string | number; looker_date?: string; keyword?: string; atrp?: string | number; solv?: string | number; grid_size?: string | number; radius?: string | number; measurement?: string };
const lfDay = (s: LfScan): string | null => {
  // La fecha del reporte ya viene en la hora de la cuenta: "12/17/2026 7:40 PM". La marca de tiempo es UTC y en la noche daría el día siguiente.
  const u = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s.date ?? "")); if (u) return `${u[3]}-${u[1].padStart(2, "0")}-${u[2].padStart(2, "0")}`;
  const t = Number(s.timestamp); if (t > 1e9) return new Date(t > 1e12 ? t : t * 1000).toISOString().slice(0, 10);
  const l = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(String(s.looker_date ?? "")); if (l) return `${l[1]}-${l[2]}-${l[3]}`;
  const d = Date.parse(String(s.date ?? "")); return Number.isNaN(d) ? null : new Date(d).toISOString().slice(0, 10);
};
// El detalle de un escaneo ya hecho: en qué lugar sale en cada punto, y los 10 que mejor salen
type LfPlace = { place_id?: string; name?: string; atrp?: string | number; solv?: string | number };
type LfPoint = { lat?: string | number; lng?: string | number; found?: boolean | string; rank?: string | number | false };
export async function lfDetail(key: string, report: string, mine: string): Promise<Pick<ScanRow, "points" | "rivals">> {
  const j = await lfAsk<{ places?: Record<string, LfPlace> | LfPlace[]; data_points?: LfPoint[] }>(key, `/v1/reports/${encodeURIComponent(report)}?fieldmask=${encodeURIComponent("places.*.place_id,places.*.name,places.*.atrp,places.*.solv,data_points.*.lat,data_points.*.lng,data_points.*.found,data_points.*.rank")}`);
  const points = Object.values(j?.data_points ?? {}).flatMap((p): [number, number, number][] => { const a = Number(p?.lat), b = Number(p?.lng), n = Number(p?.rank); return Number.isFinite(a) && Number.isFinite(b) && (a || b) ? [[Math.round(a * 1e5) / 1e5, Math.round(b * 1e5) / 1e5, n > 0 && n <= 20 ? Math.round(n) : 0]] : []; });
  const rivals = Object.entries(j?.places ?? {}).map(([k, p]) => ({ id: p?.place_id ?? k, n: (p?.name ?? "").slice(0, 120), r: r1(Number(p?.atrp)), s: r1(Number(p?.solv) || 0) })).filter((p) => p.id !== mine && p.n && p.r > 0).sort((a, b) => a.r - b.r).slice(0, 10);
  return { points: points.length ? points : undefined, rivals };
}
export { pool };
async function pullLf(key: string, place: string, today: string, started: string, known: Record<string, LfWord["best"]>): Promise<Got> {
  const six = shiftMonth(`${today.slice(0, 7)}-01`, -5), begin = shiftDay(started, -60), floor = shiftDay(today, -400), from = floor;
  const raw: LfScan[] = []; let next = "";
  for (let i = 0; i < 10; i++) {
    const j = await lfAsk<{ reports?: LfScan[]; next_token?: string | false }>(key, "/v1/reports/", { place_id: place, platform: "google", start_date: from, end_date: today, limit: "100", fieldmask: [...["report_key", "date", "timestamp", "looker_date", "keyword", "atrp", "solv", "grid_size", "radius", "measurement", "lat", "lng"].map((f) => `reports.*.${f}`), "next_token"].join(","), ...(next ? { next_token: next } : {}) });
    raw.push(...(j?.reports ?? [])); next = j?.next_token ? String(j.next_token) : ""; if (!next) break;
  }
  const cut = (s: LfScan) => ({ size: Number(s.grid_size) || null, radius: Number(s.radius) || null, unit: s.measurement ?? null, lat: Number(s.lat) || null, lng: Number(s.lng) || null });
  // Solo se comparan escaneos hechos desde el mismo lugar (a unos 500 metros), con el mismo tamaño
  const spot = (n: unknown) => (Math.round((Number(n) || 0) * 200) / 200).toFixed(3);
  const scans = raw.flatMap((s): (LfWord & ReturnType<typeof cut>)[] => { const d = lfDay(s), atrp = Number(s.atrp); return d && s.keyword && s.report_key && atrp > 0 ? [{ k: wordKey(s.keyword), key: s.report_key, atrp: r1(atrp), solv: s.solv == null ? null : r1(Number(s.solv) || 0), d, grid: `${Number(s.grid_size) || ""}·${Number(s.radius) || ""}${s.measurement ?? ""}·${spot(s.lat)},${spot(s.lng)}`, ...cut(s) }] : []; }).sort((a, b) => a.d.localeCompare(b.d));
  if (!scans.length) return { metrics: [], recent: {} };
  const by = new Map<string, Map<string, LfWord>>(), last = new Map<string, LfWord>();
  for (const s of scans) { const m = `${s.d.slice(0, 7)}-01`; last.set(s.k, s); if (s.d < six && s.d < begin) continue; if (!by.has(m)) by.set(m, new Map()); by.get(m)!.set(s.k, s); } // el más nuevo gana
  for (const s of scans) if (s.key in known) s.best = known[s.key];
  // El detalle se lee una sola vez por escaneo: primero el último de cada palabra, después los viejos, de 20 en 20
  const more = new Map<string, Pick<ScanRow, "points" | "rivals">>(), top = new Set(Array.from(last.values(), (s) => s.key));
  await pool(scans.filter((s) => !(s.key in known)).sort((a, b) => Number(top.has(b.key)) - Number(top.has(a.key)) || b.d.localeCompare(a.d)).slice(0, 20), 4, async (s) => { const x = await lfDetail(key, s.key, place).catch(() => null); if (!x) return; more.set(s.key, x); const b = x.rivals?.[0]; s.best = b ? { n: b.n, r: b.r } : null; });
  // Cómo empezó contra cómo va: las mismas palabras, con la misma cuadrícula. Lo demás no se puede comparar.
  const now = Array.from(last.values()).filter((s) => s.d >= six || s.d >= begin), pairs = now.flatMap((n) => { const f = scans.find((s) => s.k === n.k && s.grid === n.grid && s.d >= begin); return f && f.key !== n.key ? [[f, n] as const] : []; });
  const avg = (l: LfWord[]) => r1(l.reduce((a, x) => a + x.atrp, 0) / l.length), use = pairs.length ? pairs.map((p) => p[1]) : now;
  if (!now.length) return { metrics: [], recent: {}, scans: rowsOf() };
  function rowsOf(): ScanRow[] { return scans.map((s) => ({ key: s.key, k: s.k, d: s.d, atrp: s.atrp, solv: s.solv, size: s.size, radius: s.radius, unit: s.unit, lat: s.lat, lng: s.lng, ...more.get(s.key) })); }
  return { metrics: Array.from(by, ([month, w]) => ({ month, src: "lf" as const, data: { words: Array.from(w.values(), ({ k, key: id, atrp, solv, d, grid, best }) => ({ k, key: id, atrp, solv, d, grid, best })) } })), scans: rowsOf(),
    recent: { lf: { now: avg(use), n: use.length, d: use.reduce((a, x) => (x.d > a ? x.d : a), ""), first: pairs.length ? avg(pairs.map((p) => p[0])) : null, first_d: pairs.length ? pairs.reduce((a, p) => (p[0].d < a ? p[0].d : a), today) : null } } };
}

// ---------- Traer los datos de los clientes que tocan ----------
type Claim = { client_id: string; company_id: string; gsc: string | null; ga4: string | null; lf: string | null; today: string; started: string; have: string[]; best: Record<string, LfWord["best"]> };
type Conn = { tool: "google" | "localfalcon"; secret: string; status: string };
export async function syncSeo(db: SupabaseClient, o: { company?: string; client?: string; force?: boolean; limit?: number; until?: number }): Promise<{ done: number; errs: number }> {
  const until = o.until ?? Date.now() + 40000, out = { done: 0, errs: 0 };
  const keys = new Map<string, Promise<{ google: string | ToolError | null; lf: string | ToolError | null }>>(); // una sola vez por empresa
  const keysOf = (id: string) => {
    if (!keys.has(id)) keys.set(id, (async () => {
      const { data } = await db.from("seo_connections").select("tool, secret, status").eq("company_id", id), l = (data ?? []) as Conn[];
      const open = (tool: Conn["tool"]) => { const c = l.find((x) => x.tool === tool); if (!c) return null; if (c.status !== "ok") return new ToolError("RECONNECT"); try { return unseal(c.secret, `${id}:${tool}`); } catch { return new ToolError("RECONNECT"); } };
      const g = open("google"); let google: string | ToolError | null = g;
      if (typeof g === "string") google = await googleAccess(g).catch((e) => (e instanceof ToolError ? e : new ToolError("FAILED")));
      return { google, lf: open("localfalcon") };
    })());
    return keys.get(id)!;
  };
  while (Date.now() < until && out.done < (o.limit ?? 200)) {
    const { data, error } = await db.rpc("seo_sync_claim", { p_company: o.company ?? null, p_client: o.client ?? null, p_force: Boolean(o.force), p_limit: 3 });
    if (error) throw new Error(error.message);
    const list = (data ?? []) as Claim[];
    if (!list.length) break;
    await Promise.all(list.map(async (c) => {
      const k = await keysOf(c.company_id), errs: Partial<Record<Src, SrcErr>> = {}, got: Got & { daily: Daily } = { metrics: [], recent: {}, daily: {} };
      const pull: Record<Src, (key: string) => Promise<Got>> = { gsc: (t) => pullGsc(t, c.gsc!, c.today, c.have), ga4: (t) => pullGa4(t, c.ga4!, c.today), lf: (t) => pullLf(t, c.lf!, c.today, c.started, c.best) };
      await Promise.all(SRCS.map(async (s) => {
        const key = s === "lf" ? k.lf : k.google;
        if (!c[s] || !key) return;
        try { if (typeof key !== "string") throw key; const g = await pull[s](key); got.metrics.push(...g.metrics); Object.assign(got.recent, g.recent); Object.assign(got.daily, g.daily); if (g.words) got.words = g.words; if (g.scans) got.scans = g.scans; }
        catch (e) { errs[s] = codeOf(e); console.error(`seo-sync ${s}:`, e instanceof Error ? e.message : e); }
      }));
      // El permiso ya no sirve: la pantalla pide volver a conectar
      const dead = [errs.gsc === "RECONNECT" || errs.ga4 === "RECONNECT" ? "google" : "", errs.lf === "RECONNECT" ? "localfalcon" : ""].filter(Boolean);
      if (dead.length) await db.from("seo_connections").update({ status: "error" }).eq("company_id", c.company_id).in("tool", dead);
      const r = await db.rpc("seo_sync_save", { p_client: c.client_id, p: { src: { gsc: c.gsc, ga4: c.ga4, lf: c.lf }, ...got, errs } });
      if (r.error) console.error("seo_sync_save:", r.error.message);
      out.done++; if (r.error || Object.keys(errs).length) out.errs++;
    }));
    if (o.client) break;
  }
  return out;
}

// ---------- Encontrar solo qué cuenta es de cada cliente (por su página web; en Local Falcon también por teléfono o nombre) ----------
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "").slice(-10);
export function matchOne(src: Src, list: Pick3[], c: { name: string; web?: string | null; phone?: string | null }): string | null {
  const h = hostOf(c.web), one = (l: Pick3[]) => (l.length === 1 ? l[0].id : null);
  if (src === "gsc") { const l = h ? list.filter((x) => hostOf(x.id) === h) : []; return (l.find((x) => x.id.startsWith("sc-domain:")) ?? l.find((x) => x.id.startsWith("https://")) ?? l[0])?.id ?? null; }
  const web = h ? one(list.filter((x) => hostOf(x.url) === h)) : null;
  if (web || src === "ga4") return web;
  const p = digits(c.phone), tel = p.length === 10 ? one(list.filter((x) => digits(x.phone) === p)) : null;
  return tel ?? (fold(c.name).length > 3 ? one(list.filter((x) => fold(x.name) === fold(c.name))) : null);
}
// Solo llena lo que está vacío: lo que alguien escogió a mano no se toca
export async function autoMatch(db: SupabaseClient, company: string, lists: Partial<Record<Src, Pick3[] | null>>): Promise<number> {
  const [c, s] = await Promise.all([
    db.from("seo_clients").select("id, nap, customers ( display_name, phone )").eq("company_id", company).neq("status", "ended").limit(3000),
    db.from("seo_sources").select("client_id, gsc, ga4, lf").eq("company_id", company).limit(3000),
  ]);
  const have = new Map((s.data ?? []).map((x) => [x.client_id as string, x as Record<string, string | null>]));
  let n = 0;
  await pool((c.data ?? []) as unknown as { id: string; nap: Record<string, string>; customers: { display_name: string | null; phone: string | null } | null }[], 5, async (x) => {
    const row: Record<string, unknown> = {};
    for (const src of SRCS) if (lists[src]?.length && !have.get(x.id)?.[src]) { const id = matchOne(src, lists[src]!, { name: x.nap?.name || x.customers?.display_name || "", web: x.nap?.web, phone: x.nap?.phone || x.customers?.phone }); if (id) row[src] = id; }
    if (!Object.keys(row).length) return;
    n += Object.keys(row).length;
    await db.from("seo_sources").upsert({ client_id: x.id, company_id: company, ...row, tried_at: null, synced_at: null }, { onConflict: "client_id" });
  });
  return n;
}
