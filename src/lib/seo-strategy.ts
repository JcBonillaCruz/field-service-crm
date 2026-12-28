import { SeoKind, SeoStatus, lockUntil, shiftDay } from "@/lib/seo";
import { LocalData, Recent, contactsOf, pathOf } from "@/lib/seo-data";
import { GENERIC, Local, Row, SAME, Service, byDay, cityIn, cityName, sameSpot, serviceOf, slugOf } from "@/lib/seo-local";

// =====================================================================
// Paso M.5d2 · Estrategia del cliente (sin red ni base). Sale de las mismas filas y reglas de SEO local: cada frase lleva un número real.
//  - Una página que Google ya mostró SIEMPRE se mejora; "nueva" solo si no vimos ninguna.
//  - Lo que no tiene dato no sale. Las metas son propuestas; nunca una promesa.
// =====================================================================
type GPage = { u: string; c: number; i: number; p: number };
export type StTask = { id: string; sid: string; title: string; kind: SeoKind; due: string; status: SeoStatus };
export type StrategyData = LocalData & { st: { start: string | null; goals: Record<string, string>; ga4: string | null; events: string[] | null; recent: Recent; cat_on: string | null; no_nap: string[]; months: { m: string; to: string | null; pages: GPage[] }[]; tasks: StTask[] } };

export type Page = { k: "home" | "city" | "svc" | "path"; x: string };
export const pageOf = (u: string): Page => {
  const p = slugOf(u).trim(), s = serviceOf(p), c = cityIn(p);
  return !p ? { k: "home", x: "" } : !GENERIC.has(s) ? { k: "svc", x: s } : c ? { k: "city", x: cityName(c) } : { k: "path", x: pathOf(u) };
};
type Vals = Record<string, string | number>;
export type Item = { key: string; v?: Vals; page?: Page; url?: string }; // page: la pantalla la escribe en su idioma
export type Step = { id: string; kind: SeoKind; key: string; x?: string; page?: Page; url?: string; words?: string[]; due: string; task: StTask | null };
export type Goal = { key: string; v?: Vals };
export type Stage = { from: string; to: string; a: number; b: number; steps: Step[]; goal: Goal; own: string | null };
export type Versus = { rivals: { id: string; n: string }[]; rows: { k: string; me: number; them: (number | null)[] }[] };
export type Strategy = { first: Item | null; then: Item | null; good: Item[]; bad: Item[]; touch: Item[]; keep: Item[]; dont: Item[]; start: string; stages: Stage[]; left: Step[]; vs: Versus | null };

export type Group = { url: string | null; page: Page; rows: Row[]; i: number; c: number; map: Row[]; score: number };
// Las palabras juntas por la página que las trabaja: una página = un trabajo
export function groupsOf(rows: Row[]): Group[] {
  const m = new Map<string, Group>();
  for (const r of rows) {
    if (r.act === "skip" || r.svc === "brand" || (!r.url && r.act !== "create")) continue;
    const id = r.url ?? `new:${GENERIC.has(r.svc) ? r.city ?? r.k : r.svc}`;
    const g = m.get(id) ?? { url: r.url, page: r.url ? pageOf(r.url) : GENERIC.has(r.svc) ? (r.city ? { k: "city" as const, x: cityName(r.city) } : { k: "path" as const, x: r.k }) : { k: "svc" as const, x: r.svc }, rows: [], i: 0, c: 0, map: [], score: 0 };
    g.rows.push(r); g.i += r.i; g.c += r.c; if (r.m !== null && r.act === "improve") g.map.push(r);
    m.set(id, g);
  }
  // Vale la pena si una palabra pide mejorarla o si entre todas ya la buscan
  return Array.from(m.values()).filter((g) => g.i >= 40 || g.rows.some((r) => r.act === "improve" || r.act === "create"))
    .map((g) => ({ ...g, rows: [...g.rows].sort((a, b) => Number(b.m !== null) - Number(a.m !== null) || b.i - a.i), score: g.i + g.map.length * 100 })).sort((a, b) => b.score - a.score);
}
const DAYS: [number, number][] = [[1, 14], [15, 30], [31, 60], [61, 90]];
const better = (m: number) => (m > 18 ? 15 : m > 10 ? 10 : m > 5 ? 5 : 3);
const pathId = (u: string) => { try { return new URL(u).pathname; } catch { return u; } };

export function strategyOf(d: StrategyData, l: Local): Strategy {
  const { st } = d, rows = l.rows, map = rows.filter((r) => r.m !== null), groups = groupsOf(rows), svcs = groups.filter((g) => g.page.k === "svc" && g.url);
  const lead = map.filter((r) => r.act === "defend").sort((a, b) => b.c - a.c || a.m! - b.m!), near = map.filter((r) => r.r && r.act !== "defend" && r.act !== "skip").sort((a, b) => a.m! - a.r!.r - (b.m! - b.r!.r));
  const push = map.filter((r) => r.act === "push" && !r.url), g28 = st.recent.gsc, v28 = st.recent.ga4;
  // Un mes recién empezado dice poco: se usa el anterior
  const mo = st.months[0] && Number((st.months[0].to ?? "").slice(8, 10)) < 10 && st.months[1] ? st.months[1] : st.months[0];
  const top = (mo?.pages ?? []).filter((p) => p.c > 0 && !p.u.includes("?") && pageOf(p.u).k !== "home").sort((a, b) => b.c - a.c)[0];
  const before = (r: Row) => { const s = byDay(l.scans.get(r.k)!.filter((x) => sameSpot(x, r.scan!) && x.d <= r.scan!.d)); return s.length > 1 ? s[s.length - 2] : null; };
  const noContacts = Boolean(st.ga4 && v28 && !contactsOf(Object.fromEntries(Object.entries(v28.ev).map(([k, p]) => [k, p[0]])), null) && !st.events?.length);

  // ---------- Qué está bien ----------
  const good: Item[] = [];
  for (const r of lead.slice(0, 2)) { const w = before(r); good.push(w && r.diff! >= SAME ? { key: r.r ? "leadUp" : "topUp", v: { x: r.k, a: w.atrp, b: r.m!, d1: w.d, d2: r.md!, n: r.r?.r ?? 0 } } : { key: r.r ? "lead" : "top", v: { x: r.k, b: r.m!, n: r.r?.r ?? 0 } }); }
  if (g28 && g28.clicks[0] > g28.clicks[1]) good.push({ key: "clicks", v: { a: g28.clicks[0], b: g28.clicks[1] } });
  if (top) good.push({ key: "page", page: pageOf(top.u), url: top.u, v: { c: top.c, i: top.i, m: mo!.m } });
  if (v28 && v28.visits[1] > 0 && v28.visits[0] > v28.visits[1]) good.push({ key: "visits", v: { a: v28.visits[0], b: v28.visits[1] } });
  for (const r of map.filter((x) => x.act !== "defend" && (x.diff ?? 0) >= 1).slice(0, 1)) { const w = before(r)!; good.push({ key: "rise", v: { x: r.k, a: w.atrp, b: r.m! } }); }

  // ---------- Qué está mal ----------
  const bad: Item[] = [], zero = map.filter((r) => r.scan?.solv === 0);
  if (zero.length) bad.push({ key: "top3", v: { a: zero.length, b: map.length } });
  const gap = [...near].filter((r) => r.m! - r.r!.r >= 3).sort((a, b) => b.m! - b.r!.r - (a.m! - a.r!.r))[0];
  if (gap) bad.push({ key: "rival", v: { x: gap.k, n: gap.r!.n, a: gap.r!.r, b: gap.m! } });
  const city = groups.filter((g) => g.page.k === "city" && g.url)[0], deep = city?.rows.filter((r) => r.g !== null && r.g > 20 && r.i > 0) ?? [];
  if (deep.length > 1) bad.push({ key: "deep", v: { x: city.page.x, n: deep.length, a: Math.round(Math.min(...deep.map((r) => r.g!))), b: Math.round(Math.max(...deep.map((r) => r.g!))) } });
  for (const g of svcs.filter((x) => !x.c && x.i >= 40).slice(0, 1)) bad.push({ key: "noClick", page: g.page, v: { i: g.i } });
  if (noContacts) bad.push({ key: "noContacts" }); else if (!st.ga4) bad.push({ key: "noGa4" });
  const fell = map.filter((r) => (r.diff ?? 0) <= -SAME).sort((a, b) => a.diff! - b.diff!)[0];
  if (fell) bad.push({ key: "fell", v: { x: fell.k, a: before(fell)!.atrp, b: fell.m! } });
  if (g28 && g28.clicks[1] > 0 && g28.clicks[0] < g28.clicks[1]) bad.push({ key: "clicksDown", v: { a: g28.clicks[0], b: g28.clicks[1] } });

  // ---------- Qué sí se toca ----------
  const touch: Item[] = groups.slice(0, 4).map((g) => ({ key: g.url ? (g.map.length ? "pageMap" : g.c ? "pageLow" : "pageZero") : "pageNew", page: g.page, url: g.url ?? undefined, v: { i: g.i, c: g.c, w: g.rows.filter((r) => r.m !== null || r.city).slice(0, 3).map((r) => `«${r.k}»`).join(", ") } }));
  if (push.length) touch.push({ key: "gbp", v: { w: push.slice(0, 3).map((r) => `«${r.k}»`).join(", ") } });
  if (city) touch.push({ key: "links", page: city.page });

  // ---------- Qué no se toca ----------
  const keep: Item[] = [], earns = rows.filter((r) => r.svc !== "brand" && r.act === "defend" && r.c > 0).sort((a, b) => b.c - a.c)[0];
  if (earns && g28 && earns.c <= g28.clicks[0]) keep.push({ key: "text", v: { x: earns.k, a: earns.c, b: g28.clicks[0] } });
  else if (lead[0]) keep.push({ key: "textLead", v: { x: lead[0].k } });
  const lock = lockUntil(st.cat_on);
  if (d.lf) keep.push(lock && lock > d.today ? { key: "catLock", v: { d: lock } } : { key: map.some((r) => (r.diff ?? 0) >= 1) ? "catUp" : "cat" });
  if (d.pages.length) keep.push({ key: "urls" });

  // ---------- Qué no hacer ----------
  const dont: Item[] = [], far = new Map<string, number>();
  for (const r of rows) if (r.act === "skip" && r.city) far.set(r.city, Number(r.why.v?.n ?? 0));
  if (svcs[0]) dont.push({ key: "twice", page: svcs[0].page });
  if (far.size) { const c = Array.from(far).slice(0, 3); dont.push({ key: "far", v: { w: c.map(([x]) => cityName(x)).join(", "), n: Math.min(...c.map(([, n]) => n)) } }); }
  dont.push({ key: "many" }, { key: "name" });

  // ---------- Plan de 90 días ----------
  type Raw = Omit<Step, "due" | "task">;
  const page = (g: Group): Raw => ({ id: `page:${g.url ? pathId(g.url) : `new:${g.page.x}`}`.replace(/\|/g, " ").slice(0, 240), kind: "web", key: g.url ? "improve" : "create", page: g.page, url: g.url ?? undefined, words: g.rows.slice(0, 6).map((r) => r.k) });
  const raw: Raw[][] = [[], [], [], []];
  if (noContacts) raw[0].push({ id: "contacts", kind: "web", key: "contacts" }); else if (!st.ga4) raw[0].push({ id: "ga4", kind: "web", key: "ga4" });
  if (st.no_nap.length) raw[0].push({ id: "nap", kind: "gbp", key: "nap" });
  if (groups[0]) raw[0].push(page(groups[0]));
  if (map.length) raw[0].push({ id: "scan", kind: "map", key: "scan", x: String(map.length), words: map.map((r) => r.k).slice(0, 20) });
  if (groups[1]) raw[1].push(page(groups[1]));
  if (city) raw[1].push({ id: "links", kind: "web", key: "links", page: city.page, url: city.url! });
  raw[1].push({ id: "reviews", kind: "reviews", key: "reviews" });
  if (groups[2]) raw[2].push(page(groups[2]));
  if (push[0]) raw[2].push({ id: `word:${push[0].k}`.slice(0, 240).replace(/\|/g, " "), kind: "web", key: "word", x: push[0].k });
  raw[2].push({ id: "photos", kind: "gbp", key: "photos" }, { id: "cites", kind: "citations", key: "cites" });
  if (groups[3]) raw[3].push(page(groups[3]));
  if (groups[4]) raw[3].push(page(groups[4]));
  raw[3].push({ id: "again", kind: "report", key: "again" });

  const start = st.start ?? d.today, day = (n: number) => shiftDay(start, n - 1), by = new Map(st.tasks.map((t) => [t.sid, t]));
  // Repartidos en la etapa, sin caer en fin de semana ni en el pasado
  const due = (i: number, j: number, n: number) => { const [a, b] = DAYS[i]; let x = day(a + Math.round(((b - a) * (j + 1)) / n)); const w = new Date(`${x}T12:00:00Z`).getUTCDay(); x = shiftDay(x, w === 6 ? -1 : w === 0 ? -2 : 0); return x < d.today ? d.today : x; };
  const all = raw.flatMap((r, i) => r.map((s, j): Step => { const t = by.get(s.id) ?? null; return { ...s, due: t?.due ?? due(i, j, r.length), task: t }; }));
  // Lo que ya se pasó al plan se queda, aunque los datos hayan cambiado
  for (const t of st.tasks) if (!all.some((s) => s.id === t.sid)) all.push({ id: t.sid, kind: t.kind, key: "old", due: t.due, task: t });

  const aim = lead.find((r) => r.m! > 3) ?? near[0], next = push.find((r) => r.k !== aim?.k) ?? near.find((r) => r.k !== aim?.k), ten = map.filter((r) => r.m! <= 10).length, c0 = g28?.clicks[0] ?? 0;
  const word = (r: Row | undefined, k: number): Goal => (r && r.m! > 3 ? { key: "word", v: { x: r.k, n: better(r.m!) } } : c0 ? { key: "clicks", v: { n: Math.ceil(c0 * k) } } : { key: "done" });
  const goals: Goal[] = [noContacts || !st.ga4 ? { key: "contacts" } : { key: "base" }, word(aim, 1.25), word(next, 1.5), map.length ? { key: ten >= map.length ? "stay" : "ten", v: { n: Math.min(map.length, ten + 2) } } : c0 ? { key: "clicks", v: { n: c0 * 2 } } : { key: "done" }];
  const stages = DAYS.map(([a, b], i): Stage => ({ a, b, from: day(a), to: day(b), goal: goals[i], own: st.goals[String(i)] ?? null, steps: all.filter((s) => (i === 3 || s.due <= day(b)) && (i === 0 || s.due > day(DAYS[i - 1][1]))).sort((x, y) => x.due.localeCompare(y.due)) }));

  // ---------- Una frase ----------
  const first: Item | null = lead[0] ? { key: "lead", v: { x: lead[0].k } } : near[0] ? { key: "near", v: { x: near[0].k, n: Math.round((near[0].m! - near[0].r!.r) * 10) / 10 } } : null;
  const g = groups[0], riv = g?.map.filter((r) => r.r).sort((a, b) => b.i - a.i)[0]?.r, then: Item | null = g ? { key: !g.url ? "new" : riv ? "rival" : "views", page: g.page, v: { n: riv?.n ?? "", i: g.i } } : null;

  // ---------- Nosotros contra ellos: los que más veces nos ganan ----------
  const wins = new Map<string, number>();
  for (const r of map) for (const [id, n] of Object.entries(r.scan?.o ?? {})) if (n < r.m! && d.names[id]) wins.set(id, (wins.get(id) ?? 0) + 1 + (20 - n) / 100);
  const rivals = Array.from(wins).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => ({ id, n: d.names[id] }));
  const vs = rivals.length ? { rivals, rows: map.slice(0, 8).map((r) => ({ k: r.k, me: r.m!, them: rivals.map((x) => r.scan?.o?.[x.id] ?? null) })) } : null;
  return { first, then, good: good.slice(0, 4), bad: bad.slice(0, 5), touch, keep, dont, start, stages, left: all.filter((s) => !s.task), vs };
}

// ---------- Nombre de cada tarea, en los dos idiomas: el cliente la lee en el suyo ----------
export const SVC: Partial<Record<Service, [es: string, en: string]>> = { move: ["mudanza", "moving"], water: ["daño por agua", "water damage"], fire: ["incendio", "fire damage"], mold: ["moho", "mold"], restore: ["restauración", "restoration"], out: ["vaciar casas", "clean-outs"], office: ["oficinas", "office"], apartment: ["apartamentos", "apartment"], kitchen: ["cocina", "kitchen"], deep: ["limpieza profunda", "deep cleaning"], carpet: ["alfombras", "carpet"], window: ["ventanas", "window"], duct: ["ductos", "duct"], heat: ["calefacción", "heating"], ac: ["aire acondicionado", "AC"], plumb: ["plomería", "plumbing"], electric: ["electricidad", "electrical"], tree: ["árboles", "tree service"], lawn: ["jardín", "lawn care"], pool: ["albercas", "pool"], roof: ["techos", "roofing"] };
export const pageText = (p: Page, es: boolean) => { const x = p.k === "svc" ? SVC[p.x as Service]?.[es ? 0 : 1] ?? p.x : p.x; return p.k === "home" ? (es ? "página de inicio" : "home page") : p.k === "path" ? (es ? `página ${x}` : `page ${x}`) : es ? `página de ${x}` : `${x} page`; };
export function stepTitle(s: Pick<Step, "key" | "page" | "x" | "task">, es: boolean): string {
  const p = s.page ? pageText(s.page, es) : "", x = s.x ?? "";
  const T: Record<string, [string, string]> = {
    contacts: ["Medir llamadas y formularios en Analytics", "Track calls and forms in Analytics"], ga4: ["Conectar Google Analytics", "Connect Google Analytics"],
    nap: ["Completar los datos exactos del negocio", "Complete the exact business details"], improve: [`Mejorar la ${p}`, `Improve the ${p}`], create: [`Crear la ${p}`, `Create the ${p}`],
    scan: [Number(x) === 1 ? "Escanear la palabra desde el mismo punto" : `Escanear las ${x} palabras desde el mismo punto`, Number(x) === 1 ? "Scan the keyword from the same spot" : `Scan the ${x} keywords from the same spot`],
    links: [`Poner enlaces del inicio y los servicios a la ${p}`, `Add links from the home and service pages to the ${p}`], reviews: ["Pedir una reseña al terminar cada trabajo", "Ask for a review after every job"],
    word: [`Reforzar el contenido de «${x}»`, `Strengthen the content for “${x}”`], photos: ["Fotos reales y una publicación por semana", "Real photos and one post a week"], cites: ["Revisar y corregir citaciones", "Check and fix citations"], again: ["Volver a medir y comparar con el inicio", "Measure again and compare with the start"],
  };
  return (T[s.key]?.[es ? 0 : 1] ?? s.task?.title ?? "").slice(0, 160);
}
