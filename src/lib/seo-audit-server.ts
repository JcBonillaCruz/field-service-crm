import { createHmac, timingSafeEqual } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { syncSeo } from "@/lib/seo-connect-server";
import { hostOf } from "@/lib/seo-data";
import { AuditErr, AuditResult, LinkCheck, MAX_PAGES, PageRead, SiteMap, Speed, Step, Unit, bare, diffOf, goodOf, isPage, keyOf, kindOf, sameIds, unitsOf } from "@/lib/seo-audit";
import { Get, get as realGet, readPage, readRobots, readSitemap } from "@/lib/seo-audit-read";

// =====================================================================
// Paso M.5d4 · Solo servidor: el escaneo, en partes de menos de un minuto que se retoman donde se quedaron.
//  datos de Google → robots y mapa del sitio → páginas y velocidad a la vez → comparar.
//  Lee como mucho 60 páginas, de 3 en 3, y no gasta nada de paga.
// =====================================================================
// La velocidad solo existe cuando el servidor tiene su llave de PageSpeed (nada a medias en la pantalla)
export const speedReady = () => Boolean(process.env.PAGESPEED_API_KEY);
const sign = (id: string) => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY || "").update(`seo-audit:${id}`).digest("hex");
export const passFor = sign;
export const passOk = (id: string, x: string | null) => { const a = Buffer.from(sign(id)), b = Buffer.from(x ?? ""); return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) && a.length === b.length && timingSafeEqual(a, b); };

type QItem = [key: string, url: string];
type State = { data?: number; map?: { origin: string; site: SiteMap; robots: string; q: QItem[]; known: string[]; post: string[]; stop?: boolean }; links?: LinkCheck; speed?: Speed[]; tries?: Record<string, number>; checked?: boolean };
type Claim = { id: string; client: string; company: string; runs: number; step: Step; state: State; nap: Record<string, string | null>; today: string; started: string; read: string[]; seen: { u: string; i: number }[] };
export type Deps = { get: Get; psi: (url: string, dev: "m" | "d", ms: number) => Promise<Omit<Speed, "k" | "dev"> | null>; sync: typeof syncSeo; speed: () => boolean };

// Medición de laboratorio de Google (la de usuarios reales la van a quitar de esta API)
async function psi(url: string, dev: "m" | "d", ms: number): Promise<Omit<Speed, "k" | "dev"> | null> {
  const q = new URLSearchParams({ url, strategy: dev === "m" ? "mobile" : "desktop", category: "performance", key: process.env.PAGESPEED_API_KEY ?? "" }), stop = AbortSignal.timeout(ms);
  const ask = (fields?: string) => fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}${fields ? `&fields=${encodeURIComponent(fields)}` : ""}`, { cache: "no-store", signal: stop });
  // Google rechaza (400) el filtro que nombra audits con guion: se piden todos. Si tampoco acepta este, se pide la respuesta completa.
  let r = await ask("lighthouseResult(categories/performance/score,audits)");
  if (r.status === 400) r = await ask();
  if (!r.ok) { console.error("pagespeed:", r.status, (await r.text().catch(() => "")).replace(/key=[\w-]+/g, "key=…").slice(0, 200)); return null; }
  type A = { numericValue?: number; details?: { items?: { url?: string; totalBytes?: number }[] } };
  const j = (await r.json()) as { lighthouseResult?: { categories?: { performance?: { score?: number | null } }; audits?: Record<string, A> } }, l = j.lighthouseResult, s = l?.categories?.performance?.score, n = (k: string) => { const x = l?.audits?.[k]?.numericValue; return typeof x === "number" ? x : null; };
  if (typeof s !== "number") return null;
  const cls = n("cumulative-layout-shift"), lcp = n("largest-contentful-paint"), tbt = n("total-blocking-time");
  return { s: Math.round(s * 100), lcp: lcp === null ? null : Math.round(lcp), cls: cls === null ? null : Math.round(cls * 100) / 100, tbt: tbt === null ? null : Math.round(tbt),
    big: (l?.audits?.["total-byte-weight"]?.details?.items ?? []).filter((x) => x.url && /\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(x.url) && (x.totalBytes ?? 0) >= 500_000).slice(0, 5).map((x): [string, number] => [x.url!.split("?")[0].slice(0, 300), Math.round(x.totalBytes! / 1024)]) };
}
const REAL: Deps = { get: realGet, psi, sync: syncSeo, speed: speedReady };

class Halt extends Error { constructor(public code: AuditErr) { super(code); } }
class Stopped extends Error {}
// Guardados en fila: si uno falla se entera quien espera al final, sin tirar el servidor mientras tanto
const calm = <T,>(p: Promise<T>) => { p.catch(() => undefined); return p; };
// true = todavía falta: hay que llamar otra vez
export async function workAudit(db: SupabaseClient, id: string, deps: Partial<Deps> = {}, budget = 50000): Promise<boolean> {
  const D = { ...REAL, ...deps }, until = Date.now() + budget, left = () => until - Date.now();
  const claim = async () => { const { data, error } = await db.rpc("seo_audit_claim", { p_id: id }); if (error) throw new Error(error.message); return data as Claim | null; };
  let c = await claim(); if (!c) return false;
  const save = async (p: { step?: Step; state?: State; pages?: { k: string; data: PageRead }[]; free?: boolean }) => { const { data, error } = await db.rpc("seo_audit_step", { p_id: id, p }); if (error) throw new Error(error.message); if (data === false) throw new Stopped(); };
  const finish = async (p: Record<string, unknown>) => { const { error } = await db.rpc("seo_audit_end", { p_id: id, p }); if (error) throw new Error(error.message); };
  const fail = async (err: AuditErr) => { await finish({ err, es: "No se pudo terminar el escaneo", en: "The scan couldn't finish", body_es: hostOf(c?.nap.web), body_en: hostOf(c?.nap.web) }); return false; };
  try {
    if (c.runs > 25) throw new Halt("TOO_LONG");
    // 1. Los datos de Google. Se marca antes de empezar: si algo se traba, la siguiente parte sigue sin ellos.
    if (!c.state.data) {
      await save({ step: { data: "on" }, state: { data: 1 } });
      await D.sync(db, { company: c.company, client: c.client, force: true, until: Date.now() + 30000 }).catch((e) => console.error("seo audit sync:", e instanceof Error ? e.message : e));
      await save({ step: { data: "ok" }, free: true });
      if (left() < 25000) return true;
      const again = await claim(); if (!again) return false; c = again; // con las páginas que Google acaba de mandar
    }
    const st = c.state;
    // 2. Entrada, robots y mapa del sitio
    if (!st.map) { await save({ step: { map: "on" } }); const m = await enter(c, D, Math.min(until, Date.now() + 40000)); st.map = m.map; await save({ step: { map: "ok", web: { n: 1, of: total(m.map) } }, state: { map: m.map }, pages: [{ k: "/", data: m.home }] }); c.read.push("/"); }
    // 3. Páginas y velocidad a la vez
    const done = await Promise.all([calm(web(db, c, st, D, save, until)), calm(speed(c, st, D, save, until))]);
    if (done.includes(false)) { await save({ free: true }); return true; }
    if (left() < 8000) { await save({ free: true }); return true; }
    // 4. Comparar y guardar
    await save({ step: { end: "on" } });
    await finish(await wrap(db, c, st));
    return false;
  } catch (e) {
    if (e instanceof Stopped) return false;
    if (e instanceof Halt) return fail(e.code);
    console.error("seo audit:", e instanceof Error ? e.message : e);
    // Una falla pasajera se vuelve a intentar; si se repite, se dice
    if (c.runs >= 6 && !c.state.map) return fail("FAILED");
    await db.rpc("seo_audit_step", { p_id: id, p: { free: true } });
    return true;
  }
}
const total = (m: NonNullable<State["map"]>) => Math.min(MAX_PAGES, m.q.length);

async function enter(c: Claim, D: Deps, until: number): Promise<{ map: NonNullable<State["map"]>; home: PageRead }> {
  const host = hostOf(c.nap.web); if (!host) throw new Halt("NO_WEB");
  // Primero con https; si no contesta, sin él. Con y sin www.
  let r: Awaited<ReturnType<Get>> | null = null;
  for (const u of [`https://${host}/`, `https://www.${host}/`, `http://${host}/`]) { r = await D.get(u, { ms: 12000, host }).catch(() => null); if (r && r.st < 500) break; }
  if (!r) throw new Halt("DOWN");
  if (bare(new URL(r.url).hostname) !== host) throw new Halt("OTHER_SITE");
  if ([401, 403, 406, 429, 503].includes(r.st)) throw new Halt("BLOCKED");
  if (r.st !== 200 || !/html/.test(r.type || "html")) throw new Halt("DOWN");
  if (/<title>\s*(just a moment|attention required|one moment, please)/i.test(r.body.slice(0, 4000))) throw new Halt("BLOCKED");
  const at = new URL(r.url), origin = at.origin, home = readPage(r.body, r.url, 200, r.robots);
  const rb = await D.get(`${origin}/robots.txt`, { ms: 8000, max: 500_000, host }).catch(() => null), txt = rb?.st === 200 && !/^\s*</.test(rb.body) ? rb.body.slice(0, 40000) : "", robots = readRobots(txt);
  const sm = await readSitemap(D.get, origin, robots.maps, until), q = new Map<string, string>([["/", r.url]]), abs = (u: string) => { try { return new URL(u, origin).href.split(/[?#]/)[0]; } catch { return ""; } };
  // Primero las que Google ya muestra, después el mapa del sitio (servicios y ciudades antes que el blog), después lo que enlaza la portada
  const maps = [...sm.urls].sort((a, b) => Number(a.post) - Number(b.post) || Number(kindOf(keyOf(a.u)) === "other") - Number(kindOf(keyOf(b.u)) === "other"));
  for (const u of [...c.seen.slice(0, 30).map((x) => x.u), ...maps.map((x) => x.u), ...home.links.map((l) => abs(encodeURI(l[0])))]) { const k = keyOf(u); if (u && isPage(k) && !q.has(k) && q.size < 1500 && bare(hostOf(u)) === host && !robots.blocked(k)) q.set(k, abs(u) || u); }
  const all = Array.from(q); // de las que no se van a leer solo importa cuántas son
  return { home, map: { origin, robots: txt, q: all.slice(0, MAX_PAGES), known: all.slice(MAX_PAGES).map(([k]) => k), post: sm.urls.filter((x) => x.post).map((x) => keyOf(x.u)).slice(0, 600), site: { host, https: at.protocol === "https:", robotsAll: robots.all, sm: { ok: sm.ok, unsure: !sm.other && (sm.unsure || (!sm.ok && !rb)), ...(sm.other ? { other: sm.other } : {}), keys: Array.from(new Set(sm.urls.map((x) => keyOf(x.u)))).slice(0, 1500) } } } };
}

async function web(db: SupabaseClient, c: Claim, st: State, D: Deps, save: (p: { step?: Step; state?: State; pages?: { k: string; data: PageRead }[] }) => Promise<void>, until: number): Promise<boolean> {
  const m = st.map!, host = m.site.host, read = new Set(c.read), posts = new Set(m.post), robots = readRobots(m.robots), queued = new Set(m.q.map(([k]) => k)), known = new Set(m.known), left = () => until - Date.now();
  let hold: { k: string; data: PageRead }[] = [], now = "", grew = false, bad = 0, busy: Promise<void> = Promise.resolve();
  const flush = (force = false) => { if (hold.length < 4 && !force) return busy; const pages = hold; hold = []; const map = grew ? { ...m, known: Array.from(known).slice(0, 1500) } : undefined; grew = false; busy = calm(busy.then(() => save({ pages, step: { web: { n: Math.min(read.size, total(m)), of: total(m), now } }, ...(map ? { state: { map } } : {}) }))); return busy; };
  const add = (k: string, url: string) => { if (queued.has(k) || known.has(k) || !isPage(k) || robots.blocked(k)) return; grew = true; if (m.q.length < MAX_PAGES) { queued.add(k); m.q.push([k, url]); } else known.add(k); };
  let i = 0; const taken = new Set(read);
  const next = (): QItem | null => { while (i < m.q.length) { const x = m.q[i++]; if (!taken.has(x[0])) { taken.add(x[0]); return x; } } return null; };
  const blank = (u: string, s: number, to?: string): PageRead => ({ u, st: s, to, t: "", d: "", h1: [], w: 0, faq: 0, canon: null, noindex: false, post: false, js: false, lang: "", links: [], bad: [], imgs: 0, noalt: [], badalt: [], tel: [], ld: [], typos: [] });
  const one = async ([k, url]: QItem) => {
    now = k; let p: PageRead;
    try {
      const r = await D.get(url, { ms: Math.min(12000, Math.max(3000, left() - 1500)), host }), to = keyOf(r.url), away = bare(new URL(r.url).hostname) !== host;
      if (away || (r.hops > 0 && to !== k)) { p = blank(url, 301, away ? r.url.slice(0, 300) : to); if (!away && r.st === 200) add(to, r.url); }
      else if (r.st === 200 && /html/.test(r.type)) { p = readPage(r.body, r.url, 200, r.robots); if (posts.has(k)) p.post = true; for (const l of p.links) add(l[0], `${m.origin}${encodeURI(l[0])}`); }
      else p = blank(url, r.st === 200 ? 415 : r.st);
      bad = [403, 429, 503].includes(r.st) ? bad + 1 : 0;
    } catch { p = blank(url, 0); bad++; } // no contestó: se queda como no leída
    read.add(k); hold.push({ k, data: p }); await flush();
  };
  if (!m.stop) {
    await Promise.all([0, 1, 2].map(async () => { for (;;) { if (left() < 9000 || bad >= 8) return; const x = next(); if (!x) return; await one(x); } }));
    if (bad >= 8) { m.stop = true; grew = true; } // la web dejó de contestar: no se insiste
    await flush(true);
    if (!m.stop && m.q.some(([k]) => !read.has(k))) return false;
  }
  // Los enlaces hacia páginas que no se leyeron: ¿abren?
  if (!st.checked) {
    const data = await readAll(db, c.id), pages = new Map(data), seen = st.links ?? {}, todo: string[] = [];
    if (!m.stop) for (const [, p] of data) for (const [k] of p.links) if (!pages.has(k) && !(k in seen) && !todo.includes(k) && !robots.blocked(k)) todo.push(k);
    const l = todo.slice(0, Math.max(0, 80 - Object.keys(seen).length)); let j = 0;
    await Promise.all([0, 1, 2].map(async () => { while (j < l.length && left() > 8000) { const k = l[j++], r = await D.get(`${m.origin}${encodeURI(k)}`, { ms: 7000, head: true, host }).catch(() => null); seen[k] = !r ? { s: 0 } : r.hops > 0 && bare(new URL(r.url).hostname) === host && keyOf(r.url) !== k ? { s: r.st, to: keyOf(r.url) } : { s: r.st }; } }));
    st.links = seen; const all = j >= l.length; st.checked = all; await save({ state: { links: seen, checked: all } });
    return all;
  }
  return true;
}
async function readAll(db: SupabaseClient, id: string): Promise<[string, PageRead][]> {
  const { data, error } = await db.from("seo_audit_pages").select("k, data").eq("audit_id", id).order("k").limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((x) => [x.k as string, x.data as PageRead]);
}

async function speed(c: Claim, st: State, D: Deps, save: (p: { step?: Step; state?: State }) => Promise<void>, until: number): Promise<boolean> {
  if (!D.speed()) return true;
  const m = st.map!, got = st.speed ?? [], tries = st.tries ?? {}, inQ = new Set(m.q.map(([k]) => k)), abs = new Map(m.q);
  // La portada en celular y computadora, y las 4 páginas que más salen en Google (o las de servicio y ciudad)
  const top = Array.from(new Set([...c.seen.map((x) => keyOf(x.u)), ...m.q.map(([k]) => k).filter((k) => ["svc", "city"].includes(kindOf(k)))])).filter((k) => k !== "/" && inQ.has(k)).slice(0, 4);
  const jobs: [string, "m" | "d"][] = [["/", "m"], ["/", "d"], ...top.map((k): [string, "m"] => [k, "m"])], pages = new Set(jobs.map((j) => j[0])).size;
  const name = (k: string, d: string) => `${d}:${k}`, todo = jobs.filter(([k, d]) => !got.some((g) => g.k === k && g.dev === d) && (tries[name(k, d)] ?? 0) < 2);
  const n = () => Array.from(new Set(jobs.map((j) => j[0]))).filter((k) => jobs.filter((j) => j[0] === k).every(([, d]) => got.some((g) => g.k === k && g.dev === d) || (tries[name(k, d)] ?? 0) >= 2)).length;
  if (!todo.length) return true;
  let i = 0, busy: Promise<void> = calm(save({ step: { speed: { n: n(), of: pages } } }));
  await Promise.all([0, 1, 2].map(async () => {
    while (i < todo.length && until - Date.now() > 26000) {
      const [k, dev] = todo[i++], ms = until + 3000 - Date.now(), x = await D.psi(abs.get(k) ?? `${m.origin}${encodeURI(k)}`, dev, ms).catch(() => null);
      if (x) got.push({ k, dev, ...x }); else tries[name(k, dev)] = (tries[name(k, dev)] ?? 0) + 1;
      busy = calm(busy.then(() => save({ step: { speed: { n: n(), of: pages } }, state: { speed: got, tries } })));
    }
  }));
  await busy; st.speed = got; st.tries = tries;
  return jobs.every(([k, d]) => got.some((g) => g.k === k && g.dev === d) || (tries[name(k, d)] ?? 0) >= 2);
}

async function wrap(db: SupabaseClient, c: Claim, st: State): Promise<Record<string, unknown>> {
  const m = st.map!, all = await readAll(db, c.id), pages = new Map(all), sp = st.speed ?? [], links = st.links ?? {}, units = unitsOf(pages, m.site, links, sp, c.nap, new Set(c.seen.map((x) => keyOf(x.u)))), ok = all.filter(([, p]) => p.st === 200);
  const { data: old } = await db.from("seo_audits").select("started_at, result").eq("client_id", c.client).eq("status", "done").order("started_at", { ascending: false }).limit(1).maybeSingle(), before = old?.result as AuditResult | undefined;
  // "Se volvió a leer" = abrió, o ya no existe, o ahora manda a otra. Un error pasajero no cuenta.
  const read = (k: string) => { const s = pages.get(k)?.st; return s === 200 || s === 301 || s === 404 || s === 410; };
  const diff = before && before.host === m.site.host ? diffOf({ at: old!.started_at as string, units: before.units as Unit[] }, units, read, m.site, sp) : null;
  const result: AuditResult = { host: m.site.host, read: ok.length, known: Math.max(ok.length, m.q.filter(([k]) => { const p = pages.get(k); return !p || ![301, 404, 410, 415].includes(p.st); }).length + m.known.length), units, speed: sp, good: goodOf(pages, m.site, links, sp, units, c.nap), diff,
    ...(m.site.sm.unsure ? { noMap: true } : {}), gone: all.filter(([, p]) => [301, 404, 410].includes(p.st)).map(([k, p]): [string, number, string?] => (p.to ? [k, p.st, p.to] : [k, p.st])),
    pages: ok.map(([k, p]) => ({ k, u: p.u, w: p.w, h1: p.h1.length, faq: p.faq, t: p.t, ...(p.post ? { post: true } : {}) })) };
  const n = units.length, body = (es: boolean) => (diff && (diff.fixed.length || diff.fresh.length) ? (es ? `${diff.fixed.length} arregladas, ${diff.fresh.length} nuevas` : `${diff.fixed.length} fixed, ${diff.fresh.length} new`) : es ? `${ok.length} páginas leídas` : `${ok.length} pages read`), name = c.nap.name || m.site.host;
  return { result, same: diff ? sameIds(units, diff.same) : [], es: n ? `Escaneo listo: ${name}` : `Escaneo listo, sin fallas: ${name}`, en: n ? `Scan ready: ${name}` : `Scan ready, no issues: ${name}`, body_es: body(true), body_en: body(false) };
}
