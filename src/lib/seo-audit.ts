import type { Channel, Daily, GscMonth, Pair, SrcErr, Tool } from "@/lib/seo-data";
import { contactsOf, wordKey } from "@/lib/seo-data";
import { Row, areasOf, cityIn, cityName, localOf, plain, serviceOf, slugOf } from "@/lib/seo-local";
import { Page, StrategyData, pageOf } from "@/lib/seo-strategy";
import { SeoStatus, shiftDay } from "@/lib/seo";

// =====================================================================
// Paso M.5d4 · Reporte SEO en vivo: tipos y cuentas (sin red ni base).
//  - Una "unidad" = una falla en un lugar. Se comparan unidades entre dos escaneos; la pantalla las junta para que se lean fácil.
//  - Una falla solo cuenta como arreglada si esta vez SÍ se volvió a leer el lugar donde estaba.
//  - Lo que no se pudo leer se dice; nunca se adivina.
// =====================================================================
export const MAX_PAGES = 60;
export type Sev = "u" | "i" | "d"; // urgente, importante, detalle
export type Zone = "nav" | "footer" | "main";
export type LinkRef = [key: string, zone: Zone, text: string];
// Lo que se saca de cada página. "k" (la ruta sin diagonal final) va aparte.
export type PageRead = {
  u: string; st: number; to?: string; // to = a qué ruta la manda
  t: string; d: string; h1: string[]; w: number; faq: number; canon: string | null; away?: string; noindex: boolean; post: boolean; js: boolean; lang: string;
  links: LinkRef[]; bad: [text: string, href: string][]; imgs: number; noalt: string[]; badalt: [alt: string, file: string][]; tel: string[]; ld: string[]; typos: [string, string][];
};
export type Speed = { k: string; dev: "m" | "d"; s: number; lcp: number | null; cls: number | null; tbt: number | null; big: [file: string, kb: number][] };
export type SiteMap = { host: string; https: boolean; robotsAll: boolean; sm: { ok: boolean; unsure?: boolean; other?: string; keys: string[] } }; // unsure = no contestó: no se sabe si hay o no
export type LinkCheck = Record<string, { s: number; to?: string }>;
export type UnitKey = "robots" | "noindex" | "http" | "dead" | "js" | "sm_none" | "sm_host" | "sm_miss" | "broken" | "moved" | "badlink" | "t_none" | "t_dup" | "t_zone" | "thin" | "h1_none" | "h1_many" | "d_none" | "canon" | "phone" | "typo" | "alt_none" | "alt_bad" | "schema" | "slow" | "heavy";
type V = Record<string, string | number | string[] | [string, string][]>;
export type Unit = { k: UnitKey; u: string; sev: Sev; at: string[]; v: V };
export type ReadPage = { k: string; u: string; w: number; h1: number; faq: number; t: string; post?: boolean };
export type Good = { k: "basics" | "strong" | "phone" | "links" | "sitemap" | "fast"; v: Record<string, string | number> };
export type AuditResult = {
  host: string; read: number; known: number; units: Unit[]; pages: ReadPage[]; speed: Speed[]; good: Good[]; gone?: [k: string, st: number, to?: string][]; noMap?: boolean;
  diff: { at: string; fixed: Unit[]; same: string[]; fresh: string[]; unsure: number } | null; back?: string[];
};
export type Step = { data?: "on" | "ok"; map?: "on" | "ok"; web?: { n: number; of: number; now?: string }; speed?: { n: number; of: number }; end?: "on" };
export type Run = { id: string; at: string; step: Step; quiet: number };
export type RepTask = { id: string; sid: string; status: SeoStatus; due: string };
export type AuditErr = "NO_WEB" | "BLOCKED" | "DOWN" | "OTHER_SITE" | "TOO_LONG" | "FAILED";
export type ReportData = StrategyData & { rep: {
  client: string; web: string | null; ga4: string | null; errs: Partial<Record<"gsc" | "ga4" | "lf", SrcErr>>; daily: { gsc?: Daily["gsc"] | null; ga4?: Pick<NonNullable<Daily["ga4"]>, "to" | "tot"> | null }; tools: { google?: Pick<Tool, "status" | "parts"> };
  gscm: { m: string; to: string | null; queries: GscMonth["queries"] | null }[]; ga4m: { m: string; to: string | null; ch: Partial<Record<Channel, number>> | null }[];
  audit: { id: string; at: string; by: string | null; result: AuditResult } | null; run: Run | null; bad: { err: AuditErr; at: string } | null; tasks: RepTask[];
} };

// ---------- Direcciones ----------
// La misma página escrita distinto (con www, con diagonal al final, con ?utm) es una sola: se compara por su ruta
export const keyOf = (u: string): string => { let p = u; try { p = new URL(u).pathname; } catch { /* ya es ruta */ } try { p = decodeURI(p); } catch { /* así viene */ } return p.replace(/\/{2,}/g, "/").replace(/\/+$/, "") || "/"; };
export const bare = (h: string) => h.toLowerCase().replace(/^www\./, "");
const SKIP = /\.(jpe?g|png|gif|webp|avif|svg|ico|pdf|zip|docx?|xlsx?|mp[34]|webm|mov|css|js|json|xml|txt|woff2?|ics|vcf)$|^\/(wp-json|wp-admin|wp-content|wp-includes|wp-login|xmlrpc|cdn-cgi|cart|checkout|my-account)(\/|$|\.)|\/(feed|embed|amp)$|^\/\d{4}\/\d{2}(\/\d{2})?$|\/page\/\d+$|^\/(tag|author|category)\//i;
export const isPage = (k: string) => k.length <= 400 && !SKIP.test(k);

// ---------- Qué es cada página ----------
export type Kind = "home" | "city" | "svc" | "index" | "zones" | "other";
const last = (k: string) => k.split("/").filter(Boolean).pop() ?? "";
export function kindOf(k: string): Kind {
  if (k === "/") return "home";
  const seg = k.split("/").filter(Boolean), l = last(k).toLowerCase();
  if (/^(service-)?(areas?|locations?|cities|zonas|ciudades)(-we-serve|-served|-de-servicio)?$|^(areas?|locations?)-(we-serve|served)$/.test(l)) return "zones";
  if (seg.length === 1 && /(^|-)(services|servicios)$/.test(l) && !cityIn(plain(l.replace(/-/g, " ")))) return "index";
  if (/^(about|nosotros|contact|contacto|blog|faqs?|reviews|testimonials|gallery|privacy|terms|quote|get-a-quote|careers|thank)/.test(seg[0].toLowerCase())) return "other";
  const p = slugOf(k), page = pageOf(k);
  return page.k === "svc" ? "svc" : page.k === "city" ? "city" : serviceOf(p) !== "other" ? "svc" : "other";
}
export const isHowTo = (k: string) => /^\/(blog|news|noticias|articles?|tips|consejos)\//i.test(k) || /(^|\/)(how-to|como-|why-|what-|when-|top-\d|\d+-(tips|ways|signs|reasons))/i.test(k) || (last(k).match(/-/g)?.length ?? 0) >= 9; // un título así de largo es un artículo

type Nap = { name?: string | null; address?: string | null; phone?: string | null; areas?: string | null };
const stateOf = (a: string) => /,?\s([A-Z]{2})\.?\s+\d{5}/.exec(a)?.[1] ?? null;
// La ciudad del negocio: la de su dirección; si no hay, la que más sale en las rutas de sus páginas de ciudad
export function homeCity(nap: Nap, keys: string[]): { city: string | null; st: string } {
  const a = nap.address ?? "", st = stateOf(a), seg = a.split(",").map((x) => x.trim()), i = seg.findIndex((x) => /^[A-Z]{2}\b/.test(x));
  const own = cityIn(a) ?? (i > 0 && !/\d/.test(seg[i - 1]) ? plain(seg[i - 1]) : null) ?? areasOf(nap.areas)[0] ?? keys.filter((k) => kindOf(k) === "city").map((k) => cityIn(slugOf(k))).find(Boolean) ?? null;
  return { city: own ? cityName(own) : null, st: st ?? "TX" };
}
const digits = (s: string) => s.replace(/\D/g, "").slice(-10);
const round10 = (n: number) => (n < 20 ? n : Math.floor(n / 10) * 10);

// ---------- Las fallas ----------
export function unitsOf(pages: Map<string, PageRead>, site: SiteMap, links: LinkCheck, speed: Speed[], nap: Nap, seen: Set<string> = new Set()): Unit[] {
  const out: Unit[] = [], add = (k: UnitKey, u: string, sev: Sev, at: string[], v: V = {}) => out.push({ k, u: u.replace(/\|/g, " ").slice(0, 200), sev, at: at.slice(0, 12), v });
  const all = Array.from(pages), ok = all.filter(([, p]) => p.st === 200), inMap = new Set(site.sm.keys), home = pages.get("/");
  if (site.robotsAll) add("robots", "site", "u", ["/"]);
  if (!site.https) add("http", "site", "u", ["/"]);
  if (site.sm.other) add("sm_host", "site", "u", ["/"], { to: site.sm.other, b: site.host });
  else if (!site.sm.ok && !site.sm.unsure) add("sm_none", "site", "i", ["/"]);
  // Las que están en el mapa del sitio, o que Google muestra, y ya no abren. Un 410 es "la quité a propósito": solo es falla si sigue en el mapa.
  for (const [k, p] of all) if (((p.st === 404 || p.st === 410) && inMap.has(k)) || (p.st === 404 && seen.has(k))) add("dead", k, "i", [k], { s: p.st });
  const { city, st } = homeCity(nap, all.map(([k]) => k)), extra = [...areasOf(nap.areas), ...(city ? [plain(city)] : [])];
  const hasZone = (t: string) => Boolean(cityIn(t, extra)) || new RegExp(`\\b(tx|texas|dfw|metroplex|near me|cerca de|county|condado|${st.toLowerCase()})\\b`).test(plain(t));
  const biz = (nap.name ?? "").trim(), own = new Set(plain(biz).split(/[^a-z0-9]+/));
  // Lo que va después de la raya y es el nombre del negocio no cuenta: «Services | Air Texas» no dice la zona
  const noBrand = (t: string) => t.split(/\s+[|–—·-]\s+/).filter((x, i) => !i || !plain(x).split(/[^a-z0-9]+/).filter(Boolean).every((w) => own.has(w))).join(" | ");

  const titles = new Map<string, string[]>(), miss: string[] = [], noalt: [string, number][] = [], badalt: [string, string][] = [], badAt = new Set<string>(), typo = new Map<string, { a: string; right: string; at: string[] }>();
  for (const [k, p] of ok) {
    if (p.noindex) { if (k === "/" || inMap.has(k) || ["svc", "city", "index", "zones"].includes(kindOf(k))) add("noindex", k, k === "/" ? "u" : "i", [k]); continue; } // a propósito no sale en Google: lo demás no importa
    if (p.away) add("canon", k, "i", [k], { to: p.away }); // su "canonical" es de otro dominio
    const canon = p.canon ? keyOf(p.canon) : k;
    if (canon !== k) { if (inMap.has(k)) add("canon", k, "i", [k], { to: canon }); continue; }
    const kind = isHowTo(k) || p.post ? "other" : kindOf(k), sells = kind === "home" || kind === "svc" || kind === "city";
    if (site.sm.ok && !inMap.has(k) && k !== "/") miss.push(k);
    if (p.js) { add("js", k, "i", [k]); continue; } // sin texto que leer no se puede opinar de lo demás
    if (!p.t) add("t_none", k, "i", [k]);
    else {
      const tk = plain(p.t); titles.set(tk, [...(titles.get(tk) ?? []), k]);
      if ((sells || kind === "index") && !hasZone(noBrand(p.t))) add("t_zone", k, "i", [k], { t: p.t, put: titleFor(p, kind, city, st, biz) });
    }
    if (sells && p.w < 300) add("thin", k, "i", [k], { w: round10(p.w), faq: p.faq, t: p.t, put: p.t && hasZone(noBrand(p.t)) ? "" : titleFor(p, kind, city, st, biz) });
    if (!p.h1.length) add("h1_none", k, "i", [k]); else if (p.h1.length > 1) add("h1_many", k, "d", [k], { n: p.h1.length, l: p.h1.slice(0, 5) });
    if (!p.d && !/(sitemap|accessib|privac|terms|cookie|thank|disclaimer|gracias)/i.test(k)) add("d_none", k, "d", [k]);
    if (p.bad.length) add("badlink", k, "d", [k], { n: p.bad.length, l: p.bad.slice(0, 6) });
    if (p.noalt.length) noalt.push([k, p.noalt.length]);
    for (const [a, f] of p.badalt) if (!badalt.some((x) => x[0] === a)) { badalt.push([a, f]); badAt.add(k); }
    for (const [a, b] of p.typos) { const x = typo.get(a.toLowerCase()); if (x) x.at.push(k); else typo.set(a.toLowerCase(), { a, right: b, at: [k] }); }
  }
  for (const [tk, l] of Array.from(titles)) if (l.length > 1) add("t_dup", tk.slice(0, 80), "i", l, { t: pages.get(l[0])!.t, l: l.slice(0, 12), n: l.length });
  if (miss.length) add("sm_miss", "site", "i", miss, { n: miss.length, l: miss.slice(0, 20) });
  for (const [a, x] of Array.from(typo)) add("typo", a, "d", x.at, { a: x.a, b: x.right, n: x.at.length });
  if (noalt.length) add("alt_none", "site", "d", noalt.map((x) => x[0]), { n: noalt.reduce((a, x) => a + x[1], 0), p: noalt.length });
  if (badalt.length) add("alt_bad", "site", "d", Array.from(badAt), { n: badalt.length, l: badalt.slice(0, 8) });

  // Enlaces que no abren o que mandan a otra dirección: los del menú y del pie se repiten en todas las páginas, son una sola falla
  const what = (k: string) => { const p = pages.get(k); return p ? { s: p.st, to: p.to } : links[k]; };
  for (const z of ["nav", "footer", "main"] as Zone[]) {
    const dead = new Map<string, string>(), old = new Map<string, string>(), dAt = new Set<string>(), oAt = new Set<string>();
    for (const [k, p] of ok) for (const [to, zone] of p.links) {
      if (zone !== z) continue; const r = what(to); if (!r) continue;
      if (r.s === 404 || r.s === 410) { dead.set(to, ""); dAt.add(k); } else if (r.to && r.to !== to) { old.set(to, r.to); oAt.add(k); }
    }
    if (dead.size) add("broken", z, "i", Array.from(dAt), { n: dead.size, l: Array.from(dead.keys()).slice(0, 12) });
    if (old.size) add("moved", z, "d", Array.from(oAt), { n: old.size, l: Array.from(old).slice(0, 12) });
  }
  const tel = new Set(ok.flatMap(([, p]) => p.tel.map(digits))), mine = digits(nap.phone ?? "");
  if (mine.length === 10 && tel.size && !tel.has(mine)) add("phone", "site", "i", ok.filter(([, p]) => p.tel.length).map(([k]) => k), { a: Array.from(tel).slice(0, 3), b: mine });
  if (home?.st === 200 && !home.js && !ok.some(([, p]) => p.ld.some((x) => BUSINESS.test(x)))) add("schema", "site", "d", ["/"]);
  for (const s of speed) if (s.dev === "m" && s.s < 50) add("slow", s.k, "i", [s.k], { s: s.s, lcp: s.lcp ?? 0 });
  const heavy = new Map<string, { kb: number; at: string[] }>();
  for (const s of speed) for (const [f, kb] of s.big) { const x = heavy.get(f); if (x) { if (!x.at.includes(s.k)) x.at.push(s.k); } else heavy.set(f, { kb, at: [s.k] }); }
  for (const [f, x] of Array.from(heavy)) add("heavy", f, x.kb >= 1000 ? "i" : "d", x.at, { f, kb: x.kb });
  return out;
}
// Cualquier tipo de negocio local de schema.org (LocalBusiness y los que salen de ahí)
const BUSINESS = /(LocalBusiness|HVACBusiness|Plumber|Electrician|RoofingContractor|GeneralContractor|HousePainter|HomeAndConstructionBusiness|MovingCompany|Locksmith|ProfessionalService|LandscapingBusiness|CleaningService|HouseCleaning|DryCleaningOrLaundry|Store|Dentist|Attorney|LegalService|AutoRepair|AutomotiveBusiness|Restaurant|HealthAndBeautyBusiness|MedicalBusiness|RealEstateAgent|EmergencyService)$/;
// Título propuesto: lo que ya dice la página + ciudad + nombre. Sin ciudad conocida no se propone ninguno.
function titleFor(p: PageRead, kind: Kind, city: string | null, st: string, biz: string): string {
  if (!city) return "";
  const own = kind === "city" ? cityIn(slugOf(p.u)) : null, c = own ? cityName(own) : city, es = p.lang.startsWith("es");
  const base = (p.t.split(/\s+[|–—·-]\s+/).find((x) => x && plain(x) !== plain(biz)) ?? p.h1[0] ?? "").replace(/\s+/g, " ").trim();
  if (!base || base.length > 60) return "";
  const a = `${base} ${es ? "en" : "in"} ${c}, ${st}`; return biz && a.length + biz.length + 3 <= 65 ? `${a} | ${biz}` : a;
}

export function goodOf(pages: Map<string, PageRead>, site: SiteMap, links: LinkCheck, speed: Speed[], units: Unit[], nap: Nap): Good[] {
  const out: Good[] = [], ok = Array.from(pages).filter(([, p]) => p.st === 200 && !p.noindex), has = (...k: UnitKey[]) => units.some((u) => k.includes(u.k));
  if (ok.length && !has("t_none", "d_none", "h1_none", "h1_many", "js")) out.push({ k: "basics", v: { n: ok.length } });
  const s = ok.filter(([k, p]) => p.w >= 800 && !p.post && kindOf(k) !== "other").sort((a, b) => b[1].w + b[1].faq * 100 - a[1].w - a[1].faq * 100)[0];
  if (s) out.push({ k: "strong", v: { u: s[0], w: Math.floor(s[1].w / 100) * 100, f: s[1].faq } });
  if (digits(nap.phone ?? "").length === 10 && ok.some(([, p]) => p.tel.length) && !has("phone")) out.push({ k: "phone", v: {} });
  if (ok.length > 1 && ok.some(([, p]) => p.links.length) && !has("broken", "badlink")) out.push({ k: "links", v: {} });
  if (site.sm.ok && !has("sm_miss", "dead")) out.push({ k: "sitemap", v: { n: site.sm.keys.length } });
  const h = speed.find((x) => x.k === "/" && x.dev === "m"); if (h && h.s >= 90) out.push({ k: "fast", v: { s: h.s } });
  return out;
}

// ---------- Contra el escaneo anterior ----------
export const uid = (u: Pick<Unit, "k" | "u">) => `${u.k}:${u.u}`;
export function diffOf(prev: { at: string; units: Unit[] } | null, now: Unit[], read: (k: string) => boolean, site: SiteMap, speed: Speed[]): AuditResult["diff"] {
  if (!prev) return null;
  const ids = new Set(now.map(uid)), old = new Set(prev.units.map(uid)), gone = prev.units.filter((u) => !ids.has(uid(u)));
  const sure = (u: Unit) => (u.k === "slow" || u.k === "heavy" ? u.at.every((k) => speed.some((s) => s.k === k && s.dev === "m")) : (u.k === "sm_none" || u.k === "sm_host" || u.k === "sm_miss" || u.k === "canon" || u.k === "dead" ? site.sm.ok : true) && u.at.every(read));
  const fixed = gone.filter(sure);
  return { at: prev.at, fixed, same: now.filter((u) => old.has(uid(u))).map(uid), fresh: now.filter((u) => !old.has(uid(u))).map(uid), unsure: gone.length - fixed.length };
}

// ---------- Cómo se juntan para leerlas ----------
export type Finding = { id: string; k: UnitKey; sev: Sev; units: Unit[] };
const ORDER: UnitKey[] = ["robots", "http", "sm_host", "noindex", "js", "dead", "broken", "t_none", "t_zone", "thin", "sm_none", "sm_miss", "t_dup", "canon", "h1_none", "phone", "slow", "heavy", "typo", "badlink", "moved", "d_none", "h1_many", "schema", "alt_bad", "alt_none"], RANK: Record<Sev, number> = { u: 0, i: 1, d: 2 };
// Hasta 3 iguales salen una por una; más de 3 son un solo renglón
export function findingsOf(units: Unit[]): Finding[] {
  const by = new Map<UnitKey, Unit[]>(); for (const u of units) by.set(u.k, [...(by.get(u.k) ?? []), u]);
  return Array.from(by).flatMap(([k, l]): Finding[] => (l.length <= 3 ? l.map((u) => ({ id: uid(u), k, sev: u.sev, units: [u] })) : [{ id: k, k, sev: l.reduce((a, u) => (RANK[u.sev] < RANK[a] ? u.sev : a), "d" as Sev), units: l }]))
    .sort((a, b) => RANK[a.sev] - RANK[b.sev] || ORDER.indexOf(a.k) - ORDER.indexOf(b.k));
}
// Los nombres de falla que siguen igual, para saber qué tareas hechas regresan: por lugar, y la junta si todas las que traía siguen siendo de antes
export const sameIds = (units: Unit[], same: string[]) => { const s = new Set(same), l = units.filter((u) => s.has(uid(u))); return Array.from(new Set([...l.map(uid), ...l.map((u) => u.k), ...l.filter((u) => u.k === "thin" || u.k === "t_zone").flatMap((u) => [`page:${u.u}`, `page:${u.u}/`])])); };

// ---------- Lo que dice Google ----------
export type GPage = { k: string; u: string; i: number; c: number; p: number };
// Un mes recién empezado dice poco: se usa el anterior
export function monthPair<T extends { m: string; to: string | null }>(l: T[]): [now: T | null, was: T | null] { const i = l[0] && Number((l[0].to ?? "").slice(8, 10)) < 10 && l[1] ? 1 : 0; return [l[i] ?? null, l[i + 1] ?? null]; }
export function gPages(l: { u: string; c: number; i: number; p: number }[]): GPage[] {
  const m = new Map<string, GPage>();
  for (const x of l) { if (/\/wp-content\//.test(x.u)) continue; const k = keyOf(x.u), o = m.get(k); if (!o) m.set(k, { k, u: x.u.split(/[?#]/)[0], i: x.i, c: x.c, p: x.p }); else { o.p = o.i + x.i ? (o.p * o.i + x.p * x.i) / (o.i + x.i) : o.p; o.i += x.i; o.c += x.c; } }
  return Array.from(m.values()).map((x) => ({ ...x, p: Math.round(x.p * 10) / 10 })).sort((a, b) => b.i - a.i || b.c - a.c);
}
export type WordRow = { k: string; p: number; was: number | null; i: number; c: number; todo: { key: string; page?: Page; url?: string; v?: Record<string, string | number> } };
export type First = { id: string; key: "contacts" | "page" | "title" | "finding"; sev: Sev; page?: Page; url?: string; finding?: Finding; words?: string[]; v: Record<string, string | number>; from: ("gsc" | "ga4" | "web" | "speed")[]; put?: string };
export type G28 = { from: string; to: string; c: number[]; i: number[]; p: (number | null)[]; now: { c: number; i: number; ctr: number | null; p: number | null }; was: { c: number; i: number; ctr: number | null; p: number | null } | null };
export type Report = { g28: G28 | null; visits: Pair | null; words: WordRow[]; wm: string | null; wmWas: string | null; pages: GPage[]; pm: string | null; ch: { m: string; ch: Partial<Record<Channel, number>> } | null; findings: Finding[]; first: First[]; asked: Map<string, Asked> };
// Por qué palabras sale una página, y en qué lugares
export type Asked = { i: number; c: number; a: number; b: number; w: string[]; url: string };

const sum = (l: number[]) => l.reduce((a, x) => a + x, 0), r1 = (n: number) => Math.round(n * 10) / 10;
function g28Of(d: NonNullable<Daily["gsc"]>): G28 {
  const cut = (a: number, b?: number) => { const c = d.c.slice(a, b), i = d.i.slice(a, b), p = d.p.slice(a, b), ti = sum(i), tc = sum(c); return { c, i, p, t: { c: tc, i: ti, ctr: ti ? r1((tc / ti) * 100) : null, p: ti ? r1(sum(p.map((x, k) => (x ?? 0) * i[k])) / ti) : null } }; };
  const now = cut(-28); return { from: shiftDay(d.to, 1 - now.c.length), to: d.to, c: now.c, i: now.i, p: now.p, now: now.t, was: d.c.length >= 56 ? cut(-56, -28).t : null };
}
export function reportOf(d: ReportData): Report {
  const { rep, st } = d, rows = localOf(d).rows, by = new Map(rows.map((r) => [r.k, r])), res = rep.audit?.result ?? null, findings = res ? findingsOf(res.units) : [];
  const g28 = rep.daily.gsc?.c?.length ? g28Of(rep.daily.gsc) : null, ga = st.recent.ga4 ?? null;
  const noContacts = Boolean(st.ga4 && ga && ga.visits[0] > 0 && !contactsOf(Object.fromEntries(Object.entries(ga.ev).map(([k, p]) => [k, p[0]])), null) && !st.events?.length);
  // Palabras del mes contra el mes anterior
  const [wn, ww] = monthPair(rep.gscm), old = new Map((ww?.queries ?? []).map((q) => [wordKey(q.k), q.p])), qs = wn?.queries ?? [], total = Math.max(sum(qs.map((x) => x.c)), sum((rep.gscm.length ? st.months.find((m) => m.m === wn?.m)?.pages ?? [] : []).map((p) => p.c))); // Google esconde palabras: el total de clics sale de las páginas
  const words = [...qs].sort((a, b) => b.c - a.c || b.i - a.i).map((q): WordRow => { const k = wordKey(q.k), was = old.get(k) ?? null; return { k, p: q.p, was, i: q.i, c: q.c, todo: todoOf(by.get(k), k, q, was, total) }; })
    .sort((a, b) => Number(b.c > 0 && b.i > 20) - Number(a.c > 0 && a.i > 20) || b.i - a.i);
  const [pn] = monthPair(st.months), pages = gPages(pn?.pages ?? []);
  const [cn] = monthPair(rep.ga4m), ch = cn?.ch && Object.values(cn.ch).some((x) => x > 0) ? { m: cn.m, ch: cn.ch } : null;
  const asked = askedOf(rows);
  return { g28, visits: ga?.visits ?? null, words, wm: wn?.m ?? null, wmWas: ww?.m ?? null, pages, pm: pn?.m ?? null, ch, findings, first: firstOf(asked, pages, findings, res, noContacts ? ga!.visits[0] : 0), asked };
}
function todoOf(r: Row | undefined, k: string, q: { c: number; i: number; p: number }, was: number | null, all: number): WordRow["todo"] {
  const up = was === null ? 0 : Math.round(was - q.p), at = r?.url ? { page: pageOf(r.url), url: r.url } : null;
  if (r?.svc === "brand") return { key: "brand" };
  if (r?.act === "skip") return { key: "far", v: { n: Number(r.why.v?.n ?? 0) } };
  if (q.c > 1 || (q.c === 1 && q.i >= 20)) return { key: "keep", v: { a: q.c, b: Math.max(all, q.c) } };
  if (q.p <= 3) return { key: "top" };
  if (up <= -3 && at) return { key: "down", ...at, v: { n: -up } };
  if (up >= 3 && at) return { key: "up", ...at, v: { n: up } };
  if (at && (q.i >= 20 || q.p <= 20)) return { key: "improve", ...at };
  if (q.i >= 40 && r?.act === "create") return { key: "create" };
  return { key: "few" };
}
const pathId = (u: string) => { try { return new URL(u).pathname; } catch { return u; } }; // igual que en Estrategia: así no nace dos veces la misma tarea
// Lo primero que conviene hacer: 3 cosas, cada una con su número
function askedOf(rows: Row[]): Map<string, Asked> {
  const g = new Map<string, Row[]>(); for (const r of rows) if (r.url && r.svc !== "brand" && r.act !== "skip" && r.g !== null) { const k = keyOf(r.url); g.set(k, [...(g.get(k) ?? []), r]); }
  return new Map(Array.from(g, ([k, x]): [string, Asked] => { const l = x.sort((a, b) => b.i - a.i), pos = l.filter((r) => r.i >= Math.max(3, l[0].i * 0.2)).map((r) => r.g!), p = pos.length ? pos : [l[0].g!]; return [k, { i: sum(l.map((r) => r.i)), c: sum(l.map((r) => r.c)), a: Math.round(Math.min(...p)), b: Math.round(Math.max(...p)), w: l.slice(0, 6).map((r) => r.k), url: l[0].url! }]; }));
}
function firstOf(asked: Map<string, Asked>, pages: GPage[], findings: Finding[], res: AuditResult | null, visits: number): First[] {
  const out: First[] = [], used = new Set<string>(), read = new Map((res?.pages ?? []).map((p) => [p.k, p])), units = res?.units ?? [], unit = (k: UnitKey, u: string) => units.find((x) => x.k === k && x.u === u);
  const push = (x: First, ...keys: string[]) => { if (out.length < 3 && !out.some((o) => o.id === x.id) && !keys.some((k) => used.has(k))) { out.push(x); keys.forEach((k) => used.add(k)); } };
  for (const f of findings.filter((x) => x.sev === "u")) push({ id: f.id, key: "finding", sev: "u", finding: f, v: {}, from: ["web"] }, ...f.units.map((u) => u.u));
  if (visits) push({ id: "contacts", key: "contacts", sev: "u", v: { n: visits }, from: ["ga4"] });
  // Páginas que ya salen y nadie toca: por sus palabras, o porque el título no convence. Pesa más la que está cerca de la primera página.
  const near = (p: number) => (p <= 20 ? 2 : 1), some: { n: number; k: string; x: First }[] = [];
  for (const [k, x] of Array.from(asked)) {
    if (x.i < 40 || x.c || pages.some((p) => p.k === k && p.c > 0)) continue; const thin = unit("thin", k), pg = read.get(k);
    some.push({ n: x.i * near(x.a), k, x: { id: `page:${pathId(x.url)}`, key: "page", sev: "i", page: pageOf(x.url), url: x.url, words: x.w, from: pg ? ["gsc", "web"] : ["gsc"], put: String((thin ?? unit("t_zone", k))?.v.put ?? ""), v: { i: x.i, w: x.w.slice(0, 2).map((w) => `«${w}»`).join(", "), a: x.a, b: x.b, t: thin && pg ? round10(pg.w) : 0 } } });
  }
  for (const p of pages.filter((x) => x.i >= 40 && x.p <= 20 && x.c / x.i < 0.01)) {
    const z = unit("t_zone", p.k), r = read.get(p.k);
    some.push({ n: p.i * near(p.p), k: p.k, x: { id: z ? uid(z) : `title:${p.k}`, key: "title", sev: "i", page: pageOf(p.u), url: p.u, from: r ? ["gsc", "web"] : ["gsc"], put: String(z?.v.put ?? ""), v: { i: p.i, c: p.c, p: p.p, z: z ? 1 : 0, t: r?.t ?? "" } } });
  }
  for (const s of some.sort((a, b) => b.n - a.n)) push(s.x, s.k);
  for (const f of findings.filter((x) => x.sev === "i")) push({ id: f.id, key: "finding", sev: "i", finding: f, v: {}, from: [f.k === "slow" || f.k === "heavy" ? "speed" : "web"] }, ...f.units.map((u) => u.u).filter((u) => u.startsWith("/")));
  return out;
}
