import type { AccessKey, Tr } from "@/lib/seo";
import { fmtDate, shiftDay, shiftMonth } from "@/lib/seo";
import { CHANNELS, Channel, Daily, LocalScan } from "@/lib/seo-data";
import { Lang, accessHow, inLang } from "@/lib/seo-portal";
import { Row, SAME, byDay, localOf, sameSpot } from "@/lib/seo-local";
import { StrategyData, groupsOf, stepTitle, strategyOf } from "@/lib/seo-strategy";
import { CATS, Cat } from "@/lib/seo-speed";
import { goalText, keepText, pdfText, phrase, topicOf } from "@/lib/seo-pdf-text";

// =====================================================================
// Paso M.5e · Lo que dice el reporte en PDF (sin red ni dibujo): junta los datos que ya existen y decide qué sale.
//  - El mes en curso = los últimos 28 días con datos, contra los 28 de antes. Un mes terminado = ese mes, contra los mismos días de antes.
//  - El mapa solo compara escaneos del mismo punto y la misma cuadrícula. Lo que no tiene datos no sale.
//  - Nunca las horas trabajadas: ni siquiera llegan aquí.
// =====================================================================
export const PARTS = ["rings", "map", "google", "rivals", "chance", "speed", "did", "plan", "need"] as const;
export type Part = (typeof PARTS)[number];
export type PdfOpts = { off?: Part[]; note?: Partial<Record<Lang, string>>; lang?: Lang; word?: string; tpl?: string; c1?: string; c2?: string };
type Did = { title: string; tr: Tr; qty: number; d?: string };
export type Points = [number, number, number][];
export type RepData = StrategyData & { rep: {
  client: string; active: boolean; daily: Daily; who: { person: string; language: string | null; email: string | null; phone: string | null };
  ch: Record<string, { ch: Partial<Record<Channel, number>> | null; to: string | null }>;
  speed: { url: string; at: string; dev: "m" | "d"; cats: Partial<Record<Cat, number>> } | null;
  did: Did[]; doing: Did[]; need: { approve: number; access: AccessKey[]; photos: number; quiz: boolean };
  saved: Record<string, { opts: PdfOpts; sent_at: string | null; by: string | null }>; style: { tpl: string | null; c1: string | null; c2: string | null } | null;
} };

export const monthsOf = (today: string) => [0, -1, -2].map((n) => shiftMonth(today, n));
// Los primeros días del mes casi siempre se quiere el reporte del mes que acaba de terminar
export const firstMonth = (today: string) => (Number(today.slice(8, 10)) <= 10 ? shiftMonth(today, -1) : shiftMonth(today, 0));

const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export type Win = { from: string; to: string; n: number };
// Qué días cuentan de una fuente. null = no hay datos de ese mes
function windowOf(src: { from: string; to: string } | undefined, month: string, today: string): Win | null {
  if (!src) return null;
  if (month.slice(0, 7) === today.slice(0, 7)) { const from = shiftDay(src.to, -27); return from >= src.from && gap(src.to, today) <= 14 ? { from, to: src.to, n: 28 } : null; }
  const end = shiftDay(shiftMonth(month, 1), -1), to = end <= src.to ? end : src.to; // Google tarda 2 o 3 días en dar los últimos
  return month >= src.from && gap(to, end) <= 4 ? { from: month, to, n: gap(month, to) + 1 } : null;
}
const cut = <T,>(src: { from: string }, l: T[], from: string, n: number): T[] => { const i = gap(src.from, from); return i < 0 ? [] : l.slice(i, i + n); };
const total = (l: number[]) => l.reduce((a, x) => a + x, 0);
function pairOf(src: { from: string }, l: number[], w: Win): { now: number; was: number | null } { const b = cut(src, l, shiftDay(w.from, -w.n), w.n); return { now: total(cut(src, l, w.from, w.n)), was: b.length === w.n ? total(b) : null }; }

// Los datos como estaban al terminar un mes: ni escaneos ni semanas de después
export function asOf(d: RepData, end: string): RepData {
  if (end >= d.today) return d;
  const w = d.words, drop = w ? Math.min(w.w[0]?.i.length ?? 0, Math.max(0, Math.ceil((gap(end, w.to) - 3) / 7))) : 0, t = <T,>(l: T[]) => (drop ? l.slice(0, -drop) : l);
  return { ...d, scans: d.scans.filter((s) => s.d <= end), words: w && drop ? { ...w, to: shiftDay(w.to, -7 * drop), w: w.w.map((x) => ({ k: x.k, c: t(x.c), i: t(x.i), p: t(x.p) })) } : w };
}

export type MapPick = { k: string; now: LocalScan; was: LocalScan | null; lead: boolean };
export type Ring = { k: "clicks" | "views" | "visits" | "map"; now: string; was: string | null; fill: number; back: number | null; word?: string };
export type Model = {
  lang: Lang; client: string; period: string; title: string; note: string; auto: string; days: number;
  rings: Ring[]; map: MapPick | null; words: string[];
  google: { w: Win; from: string; to: string; views: number[]; clicks: number[] } | null; came: { label: string; n: number; list: { k: Channel; n: number }[] } | null;
  rivals: { k: string; me: number; them: number; name: string; first: boolean; tie: boolean }[]; scanDay: string;
  chance: { name: string; n: number; a: number | null; b: number | null; todo: string }[];
  speed: { dev: string; day: string; cats: { k: Cat; n: number }[] } | null;
  did: string[]; didMore: number; doing: string[]; doingMore: number;
  plan: { line: string; stages: { a: number; b: number; when: string; steps: string[]; more: number; goal: string }[] } | null; keep: string[]; need: string[];
  sources: string[]; has: Record<Part, boolean>;
};
const byName = (l: Did[], lang: Lang, max: number, x: (n: number) => string) => {
  const m = new Map<string, number>(); for (const t of l) { const k = inLang(t, lang); m.set(k, (m.get(k) ?? 0) + 1); }
  const all = Array.from(m, ([k, n]) => (n > 1 ? `${k} · ${x(n)}` : k)); return { list: all.slice(0, max), more: Math.max(0, all.length - max) };
};

export function modelOf(full: RepData, month: string, opts: PdfOpts, lang: Lang): Model {
  const L = pdfText(lang), es = lang === "es", tag = es ? "es-US" : "en-US", num = (n: number) => n.toLocaleString("en-US"), r = full.rep;
  const long = (x: string) => fmtDate(x, tag, { day: "numeric", month: "long" }), short = (x: string) => fmtDate(x, tag, { day: "numeric", month: "short" }).replace(".", "");
  const span2 = (x: string, y: string) => { const p = short(x), q = short(y); return x.slice(0, 7) === y.slice(0, 7) ? (es ? `${Number(x.slice(8, 10))} ${L.to} ${q}` : `${p} ${L.to} ${Number(y.slice(8, 10))}`) : `${p} ${L.to} ${q}`; };
  const cur = month.slice(0, 7) === full.today.slice(0, 7), end = cur ? full.today : shiftDay(shiftMonth(month, 1), -1), start = cur ? shiftDay(full.today, -28) : month;
  const d = asOf(full, end), l = localOf(d), g = r.daily.gsc, a = r.daily.ga4, gw = full.gsc ? windowOf(g, month, full.today) : null, aw = full.st.ga4 ? windowOf(a, month, full.today) : null;

  // ---------- Mapa: la palabra que más subió, o la que va más arriba. «Antes» = su primer escaneo del periodo; si no hay, el último de antes ----------
  const usable = l.rows.filter((x) => x.m !== null && x.scan && x.act !== "skip" && x.svc !== "brand" && gap(x.scan.d, end) <= 45);
  const picks = usable.map((x) => { const same = byDay(l.scans.get(x.k)!.filter((s) => sameSpot(s, x.scan!) && s.d < x.scan!.d)), first = same.find((s) => s.d >= start) ?? same[same.length - 1] ?? null; return { k: x.k, now: x.scan!, was: first, lead: x.act === "defend" }; });
  const jump = (p: MapPick) => (p.was ? p.was.atrp - p.now.atrp : -99);
  const best = [...picks].sort((x, y) => jump(y) - jump(x))[0], map: MapPick | null = picks.find((p) => p.k === opts.word) ?? (best && jump(best) >= SAME ? best : [...picks].sort((x, y) => x.now.atrp - y.now.atrp)[0]) ?? null;

  // ---------- Los 4 anillos ----------
  const rings: Ring[] = [], put = (k: Ring["k"], p: { now: number; was: number | null }) => { const top = Math.max(p.now, p.was ?? 0); if (top) rings.push({ k, now: num(p.now), was: p.was === null ? null : num(p.was), fill: p.now / top, back: p.was === null ? null : p.was / top }); };
  const clicks = g && gw ? pairOf(g, g.c, gw) : null, views = g && gw ? pairOf(g, g.i, gw) : null, visits = a && aw ? pairOf(a, a.s, aw) : null;
  if (clicks && views && (views.now || views.was)) { put("clicks", clicks); put("views", views); }
  if (visits) put("visits", visits);
  const spot = (n: number) => Math.max(0, Math.min(1, (21 - n) / 20));
  if (map) rings.push({ k: "map", now: String(map.now.atrp), was: map.was ? String(map.was.atrp) : null, fill: spot(map.now.atrp), back: map.was ? spot(map.was.atrp) : null, word: map.k });

  // ---------- Título y mensaje ----------
  const up = (p: { now: number; was: number | null } | null) => (p && p.was !== null ? Math.sign(p.now - p.was) : 0), rise = map ? jump(map) : -99;
  const score = up(clicks) + up(views) + up(visits) + (map?.was ? (rise >= SAME ? 1 : rise <= -SAME ? -1 : 0) : 0), span = map?.was ? gap(map.was.d, map.now.d) : 0, inDays = span === 7 ? L.msg.week : span <= 31 ? L.msg.days(span) : L.msg.since(long(map!.was!.d));
  const auto = map?.was && Math.round(rise) >= 1 ? L.msg[map.lead ? "upLead" : "up"](map.k, Math.round(rise), inDays) : clicks && clicks.was && clicks.now > clicks.was ? L.msg.clicks(num(clicks.now), num(clicks.was)) : L.msg.plain;

  // ---------- De dónde llegaron: los mismos 28 días si Analytics ya los mandó; si no, el mes ----------
  const c28 = cur ? full.st.recent.ga4?.ch : undefined, cm = r.ch[month], ch = c28 ?? cm?.ch ?? null;
  const came = (() => { if (!ch || !full.st.ga4) return null; const list = CHANNELS.map((k) => ({ k, n: ch[k] ?? 0 })).filter((x) => x.n > 0).sort((x, y) => Number(x.k === "other") - Number(y.k === "other") || y.n - x.n), n = total(list.map((x) => x.n)); if (!n) return null;
    const to = c28 ? full.st.recent.ga4!.to : cm!.to ?? end, from = c28 ? shiftDay(to, -27) : month; return { label: `Analytics · ${span2(from, to)}`, n, list }; })();

  // ---------- Quién te gana ----------
  const duel = usable.filter((x): x is Row & { m: number; r: NonNullable<Row["r"]> } => Boolean(x.r)).slice(0, 6);
  const rivals = duel.map((x) => ({ k: x.k, me: x.m, them: x.r.r, name: x.r.n, first: x.m < x.r.r, tie: x.m === x.r.r }));

  // ---------- Oportunidades: ya las buscan y todavía no traen clics ----------
  const chance = groupsOf(l.rows).filter((x) => x.i >= 10 && !x.c).sort((x, y) => y.i - x.i).slice(0, 3).map((x) => { const p = x.rows.filter((q) => q.g !== null && q.i > 0).map((q) => Math.round(q.g!));
    return { name: topicOf(x.page, lang), n: x.i, a: p.length ? Math.min(...p) : null, b: p.length ? Math.max(...p) : null, todo: !x.url ? L.opNew : x.page.k === "city" ? L.opCity(x.page.x) : L.opFix }; });

  const sp = r.speed, cats = sp ? CATS.filter((k) => typeof sp.cats[k] === "number").map((k) => ({ k, n: sp.cats[k]! })) : [];
  const did = byName(r.did.filter((x) => x.d!.slice(0, 7) === month.slice(0, 7)), lang, 7, L.x), doing = byName(r.doing, lang, 7, L.x);

  // ---------- Estrategia: siempre la de hoy, porque habla de lo que sigue ----------
  const nowL = end >= full.today ? l : localOf(full), s = nowL.rows.length ? strategyOf(full, nowL) : null;
  const plan = s ? { line: [s.first && phrase("first", s.first, lang), s.then && phrase(s.first ? "then" : "only", s.then, lang)].filter(Boolean).join(" "),
    stages: s.stages.map((x) => ({ a: x.a, b: x.b, when: span2(x.from, x.to), steps: x.steps.slice(0, 2).map((q) => stepTitle(q, es)), more: x.steps.length > 2 ? x.steps.length : 0, goal: x.own ?? goalText(x.goal, lang) })) } : null;
  const keep = s ? s.keep.slice(0, 3).map((x) => keepText(x, lang)) : [];
  const n = r.need, how = accessHow(lang, ""), open = (k: string) => !s?.stages.some((x) => x.steps.some((q) => q.key === k && q.task?.status === "done"));
  const need = [...(n.approve ? [L.need.approve(n.approve)] : []), ...n.access.filter((k) => how[k]).map((k) => L.need.access(how[k].name)), ...(n.quiz ? [L.need.quiz] : []), ...(n.photos || (s && open("photos")) ? [L.need.photos(n.photos)] : []), ...(s && open("reviews") ? [L.need.reviews] : [])].slice(0, 4);

  const has: Model["has"] = { rings: rings.length > 0, map: Boolean(map), google: Boolean((gw && views?.now) || came), rivals: rivals.length > 0, chance: chance.length > 0, speed: cats.length > 0, did: did.list.length + doing.list.length > 0, plan: Boolean(plan), need: need.length > 0 };
  return {
    lang, client: full.nap.name ?? "", period: fmtDate(month, tag, { month: "long", year: "numeric" }).replace(" de ", " "), title: score > 0 ? L.up : L.flat, auto, note: (opts.note?.[lang] ?? "").trim() || auto, days: gw?.n ?? aw?.n ?? 28,
    rings, map, words: picks.map((p) => p.k), google: g && gw && views?.now ? { w: gw, from: short(gw.from), to: short(gw.to), views: cut(g, g.i, gw.from, gw.n), clicks: cut(g, g.c, gw.from, gw.n) } : null, came,
    rivals, scanDay: duel.length ? long(duel.map((x) => x.scan!.d).sort().slice(-1)[0]) : "", chance,
    speed: sp && cats.length ? { dev: sp.dev, day: long(sp.at), cats } : null,
    did: did.list, didMore: did.more, doing: doing.list, doingMore: doing.more, plan, keep, need,
    sources: [full.gsc && "Google Search Console", full.st.ga4 && "Google Analytics", cats.length && "PageSpeed", l.scans.size && "Local Falcon"].filter((x): x is string => Boolean(x)), has,
  };
}
export const mapDay = (s: LocalScan, lang: Lang) => fmtDate(s.d, lang === "es" ? "es-US" : "en-US", { day: "numeric", month: "long" });
export const rankOf = (n: number) => (n < 1 || n > 20 ? 3 : n <= 3 ? 0 : n <= 10 ? 1 : 2);
export const topPct = (p: Points) => (p.length ? Math.round((p.filter((x) => rankOf(x[2]) === 0).length / p.length) * 100) : 0);
