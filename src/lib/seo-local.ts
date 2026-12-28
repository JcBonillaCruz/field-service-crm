import { GscWords, LocalData, LocalScan, wordKey } from "@/lib/seo-data";

// =====================================================================
// Paso M.5d · SEO local: las cuentas (sin red ni base).
//  - Solo se comparan escaneos hechos desde el mismo punto, con el mismo tamaño y las mismas millas. Lo demás da cambios falsos.
//  - "Ahora" de una palabra = el último escaneo del punto donde más se ha medido, si no se quedó viejo.
//  - Qué hacer: reglas fijas. No inventa datos: cada razón sale de un número que está en la pantalla.
// =====================================================================
export const rad = (x: number) => (x * Math.PI) / 180;
export const miles = (a: [number, number], b: [number, number]) => { const s = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2; return 7917.5 * Math.asin(Math.min(1, Math.sqrt(s))); };
export const sameSpot = (a: LocalScan, b: LocalScan) => a.size === b.size && a.radius === b.radius && (a.unit ?? "") === (b.unit ?? "")
  && (a.lat == null || b.lat == null || a.lng == null || b.lng == null ? a.lat == b.lat && a.lng == b.lng : miles([a.lat, a.lng], [b.lat, b.lng]) < 0.35);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), one = (n: number) => Math.round(n * 10) / 10;
// Un escaneo por día (el último de ese día), del más viejo al más nuevo
export const byDay = (l: LocalScan[]) => { const m = new Map<string, LocalScan>(); for (const s of l) m.set(s.d, s); return Array.from(m.values()).sort((a, b) => a.d.localeCompare(b.d)); };
export function mainScan(l: LocalScan[]): LocalScan | null {
  if (!l.length) return null;
  const last = l[l.length - 1]; let best = last, most = 0;
  const seen: LocalScan[] = [];
  for (let i = l.length - 1; i >= 0; i--) { const s = l[i]; if (days(s.d, last.d) > 14) break; if (seen.some((x) => sameSpot(x, s))) continue; seen.push(s); const n = l.filter((x) => sameSpot(x, s)).length; if (n > most) { most = n; best = s; } }
  return best;
}

// ---------- Ciudad y servicio, sacados de la palabra ----------
// Centro de cada ciudad de Dallas-Fort Worth, para saber a cuántas millas queda
const CITY: Record<string, [number, number]> = { "carrollton": [32.976, -96.89], "farmers branch": [32.926, -96.896], "addison": [32.962, -96.829], "coppell": [32.955, -97.015], "lewisville": [33.046, -96.994], "the colony": [33.09, -96.886], "little elm": [33.163, -96.938], "frisco": [33.151, -96.824], "plano": [33.02, -96.699], "allen": [33.103, -96.671], "mckinney": [33.198, -96.64], "prosper": [33.236, -96.801], "celina": [33.325, -96.785], "richardson": [32.948, -96.73], "garland": [32.913, -96.639], "rowlett": [32.903, -96.564], "rockwall": [32.931, -96.46], "sachse": [32.976, -96.595], "wylie": [33.015, -96.539], "murphy": [33.015, -96.613], "mesquite": [32.767, -96.599], "balch springs": [32.729, -96.623], "dallas": [32.777, -96.797], "irving": [32.814, -96.949], "las colinas": [32.88, -96.94], "grand prairie": [32.746, -96.998], "arlington": [32.736, -97.108], "mansfield": [32.563, -97.142], "duncanville": [32.652, -96.908], "desoto": [32.59, -96.857], "cedar hill": [32.588, -96.956], "lancaster": [32.592, -96.756], "fort worth": [32.755, -97.331], "euless": [32.837, -97.082], "bedford": [32.844, -97.143], "hurst": [32.823, -97.171], "north richland hills": [32.834, -97.229], "richland hills": [32.816, -97.228], "haltom city": [32.8, -97.269], "keller": [32.935, -97.229], "colleyville": [32.881, -97.155], "grapevine": [32.934, -97.078], "southlake": [32.941, -97.134], "trophy club": [33.0, -97.183], "westlake": [32.991, -97.195], "roanoke": [33.004, -97.226], "flower mound": [33.015, -97.097], "highland village": [33.092, -97.047], "corinth": [33.154, -97.065], "denton": [33.215, -97.133], "argyle": [33.121, -97.183], "aubrey": [33.304, -96.986], "highland park": [32.833, -96.792], "university park": [32.85, -96.8], "castle hills": [33.03, -96.9] };
const NAMES = Object.keys(CITY).sort((a, b) => b.length - a.length), BIG = new Set(["dallas", "fort worth"]);
const has = (k: string, x: string) => new RegExp(`(^|[^a-z])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(k);
const FAR = 12;
export const cityIn = (s: string, extra: string[] = []) => { const p = plain(s); return NAMES.find((x) => has(p, x)) ?? extra.find((x) => has(p, x)) ?? null; };
export const cityName = (c: string) => c.replace(/(^|\s)\S/g, (x) => x.toUpperCase());
export const plain = (s: string) => wordKey(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const areasOf = (s?: string | null) => plain(s ?? "").split(/[,;\n·|]+/).map((x) => x.replace(/\b(tx|texas)\b\.?/g, "").trim()).filter((x) => x.length > 2 && x.length < 40);

const RULES = [
  ["move", /\bmov(e|ing)\b|mudanza/], ["water", /water (damage|removal|extraction|mitigation)|flood|agua|inunda/], ["fire", /\bfire\b|smoke|incendio|humo/], ["mold", /mold|moho/], ["restore", /restoration|restauraci/], ["out", /hoard|clean ?outs?\b|junk/],
  ["office", /janitor|office|commercial|oficina|comercial/], ["apartment", /apartment|apartamento/], ["kitchen", /kitchen|cocina/], ["deep", /deep|profunda/], ["carpet", /carpet|rug|alfombra/], ["window", /window|ventana/],
  ["duct", /duct|dryer vent/], ["heat", /heat|furnace|calefac/], ["ac", /\bac\b|a\/c|air con|cooling|hvac|aire acond/], ["plumb", /plumb|drain|water heater|plomer/], ["electric", /electric/], ["tree", /tree|stump|arbol/], ["lawn", /lawn|landscap|jardin|cesped/], ["pool", /pool|alberca|piscina/], ["roof", /roof|techo/],
  ["home", /house|home|maid|residential|casa/], ["clean", /clean|limpi/],
] as const;
export type Service = (typeof RULES)[number][0] | "brand" | "other";
export const GENERIC = new Set<Service>(["clean", "home", "other", "brand"]);
export const serviceOf = (k: string): Service => RULES.find(([, r]) => r.test(k))?.[0] ?? "other";
const lev = (a: string, b: string) => { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + Number(a[i - 1] !== b[j - 1])); p = q; } return p[b.length]; };
// La buscan por su nombre, aunque lo escriban mal: "jenn's cleaning", "jenny clean"
const brandTest = (name?: string | null) => {
  const own = plain(name ?? "").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((x) => x.length > 3 && serviceOf(x) === "other" && !CITY[x] && !/^(texas|dallas|service|services|company|pro|best|recovery|solutions|group)$/.test(x))[0];
  if (!own) return () => false;
  return (k: string) => k.replace(/['’]s\b/g, "").split(/[^a-z0-9]+/).some((x) => x === own || (x.length > 2 && x.slice(0, 3) === own.slice(0, 3) && serviceOf(x) === "other" && lev(x, own) <= 2));
};

// La dirección de una página en palabras, sin el condado: "/service-areas/dallas-county/carrollton-tx/" → "service areas carrollton tx"
export const slugOf = (u: string) => { let p = u; try { p = new URL(u).pathname; } catch { /* así viene */ } return plain(p.replace(/[-_/]+/g, " ")).replace(/\b\S+ county\b/g, " "); };

// ---------- Una fila por palabra ----------
export type Act = "defend" | "push" | "improve" | "create" | "watch" | "later" | "skip";
export type Why = { key: string; v?: Record<string, string | number> };
export type Row = {
  k: string; city: string | null; svc: Service;
  m: number | null; md: string | null; old: string | null; diff: number | null; line: number[]; scan: LocalScan | null; // mapa
  r: { id: string; n: string; r: number } | null;
  g: number | null; i: number; c: number; gl: (number | null)[]; il: number[]; cl: number[]; // Google, 28 días y 13 semanas
  act: Act; why: Why; url: string | null;
};
export type Local = { rows: Row[]; words: string[]; scans: Map<string, LocalScan[]>; last: string | null };
export const rivalOf = (s: LocalScan | null, names: Record<string, string>) => { const l = Object.entries(s?.o ?? {}).sort((a, b) => a[1] - b[1])[0]; return l && names[l[0]] ? { id: l[0], n: names[l[0]], r: l[1] } : null; };
const last4 = (l: number[]) => l.slice(-4).reduce((a, x) => a + x, 0);
export const SAME = 0.5; // menos de medio lugar no es un cambio

export function localOf(d: LocalData): Local {
  const scans = new Map<string, LocalScan[]>();
  for (const s of d.scans) { const l = scans.get(s.k); if (l) l.push(s); else scans.set(s.k, [s]); }
  const last = d.scans.length ? d.scans[d.scans.length - 1].d : null, isBrand = brandTest(d.nap.name), areas = areasOf(d.nap.areas);
  const g = new Map((d.words?.w ?? ([] as GscWords["w"])).map((w) => [w.k, w])), home = mainOf(scans, last), rows: Row[] = [];
  const slugs = d.pages.map((u) => ({ u, p: slugOf(u) })).filter((x) => x.p);
  for (const k of Array.from(new Set([...Array.from(scans.keys()), ...Array.from(g.keys())]))) {
    const l = scans.get(k) ?? [], w = g.get(k), top = mainScan(l), fresh = Boolean(top && last && days(top.d, last) <= 30), i = w ? last4(w.i) : 0, c = w ? last4(w.c) : 0;
    if (!fresh && !i) continue; // ni se mide ahora ni la buscaron: sus escaneos viejos siguen en el mapa
    const same = top && fresh ? byDay(l.filter((s) => sameSpot(s, top) && s.d <= top.d)) : [], was = same.length > 1 ? same[same.length - 2] : null;
    let a = 0, b = 0; if (w) w.p.slice(-4).forEach((p, x) => { const n = w.i.slice(-4)[x]; if (p !== null && n) { a += p * n; b += n; } });
    const p = plain(k), city = NAMES.find((x) => has(p, x)) ?? areas.find((x) => has(p, x)) ?? null;
    const base = { k, city, svc: isBrand(p) ? ("brand" as const) : serviceOf(p), m: top && fresh ? top.atrp : null, md: top && fresh ? top.d : null, old: top && !fresh ? top.d : null, diff: top && fresh && was ? one(was.atrp - top.atrp) : null, line: same.slice(-12).map((s) => s.atrp), scan: top && fresh ? top : null,
      r: fresh ? rivalOf(top, d.names) : null, g: b ? one(a / b) : null, i, c, gl: w?.p ?? [], il: w?.i ?? [], cl: w?.c ?? [] };
    // Su página: la del servicio si es uno concreto; si no, la de la ciudad
    const page = (!GENERIC.has(base.svc) ? slugs.find((s) => serviceOf(s.p) === base.svc) : city ? slugs.find((s) => has(s.p, city)) : undefined)?.u ?? null;
    const far = city && CITY[city] && home && !BIG.has(city) && !areas.includes(city) ? Math.round(miles(home, CITY[city])) : 0;
    rows.push({ ...base, url: page, ...actOf(base, page, far) });
  }
  rows.sort((x, y) => Number(x.m === null) - Number(y.m === null) || (x.m ?? 0) - (y.m ?? 0) || y.i - x.i || x.k.localeCompare(y.k));
  const inRows = rows.filter((r) => r.m !== null).map((r) => r.k);
  return { rows, scans, last, words: [...inRows, ...Array.from(scans.keys()).filter((k) => !inRows.includes(k)).sort((a, b) => scans.get(b)!.slice(-1)[0].d.localeCompare(scans.get(a)!.slice(-1)[0].d))] };
}
// Dónde está el negocio: el centro de sus escaneos del último mes
function mainOf(scans: Map<string, LocalScan[]>, last: string | null): [number, number] | null {
  const l = Array.from(scans.values()).flat().filter((s) => s.lat != null && s.lng != null && last && days(s.d, last) <= 60);
  return l.length ? [l.reduce((a, s) => a + s.lat!, 0) / l.length, l.reduce((a, s) => a + s.lng!, 0) / l.length] : null;
}
function actOf(x: Pick<Row, "m" | "r" | "g" | "i" | "c" | "diff" | "svc" | "city">, page: string | null, far: number): { act: Act; why: Why } {
  const { m, r, g, i, c } = x, is = (act: Act, key: string, v?: Why["v"]) => ({ act, why: { key, v } });
  if (x.svc === "brand") return is("watch", "brand");
  if (far > FAR && !(m !== null && m <= 10)) return is("skip", "far", { n: far });
  if (m !== null) {
    if (m <= 3) return is("defend", "top");
    if (r && m <= r.r) return is("defend", m === r.r ? "tie" : "ahead", { n: one(r.r - m) });
    if (x.diff !== null && x.diff >= 1) return is("push", "rising", { n: r?.n ?? "", r: r ? 1 : 0 });
    if (m <= 10) return is("push", "close", { n: r ? one(m - r.r) : m });
    if (g !== null && g <= 10) return is("push", "googleOk");
    if (m >= 19) return is("watch", "farMap");
    return r ? is("improve", "rival", { n: r.n, a: r.r }) : is("improve", "noRival");
  }
  if (g === null) return is("later", "few", { n: i });
  if (g <= 3) return is("defend", "g3");
  if (g <= 10) return c === 0 && i >= 20 ? is("improve", "p1no", { n: i }) : is("push", "p1");
  if (g <= 20) return i >= 30 ? is("improve", "p2", { n: i }) : is("watch", "p2few");
  if (i >= 40) return page ? is("improve", c ? "low" : "noClick", { n: i }) : is("create", "noPage", { n: i });
  return is("later", "few", { n: i });
}

// ---------- Las cuatro tarjetas ----------
export type Band = "a" | "b" | "c" | "d" | "none";
export const bandOf = (n: number | null): Band => (n === null ? "none" : n <= 3 ? "a" : n <= 10 ? "b" : n <= 20 ? "c" : "d");
export function cardsOf(d: LocalData, l: Local) {
  const map = l.rows.filter((r) => r.m !== null), cmp = map.filter((r) => r.diff !== null), n = (f: (r: Row) => boolean, x: Row[]) => x.filter(f).length;
  const bands = (["a", "b", "c", "d"] as Band[]).map((b) => n((r) => bandOf(r.m) === b, map));
  const moves = [n((r) => r.diff! >= SAME, cmp), n((r) => r.diff! <= -SAME, cmp), n((r) => Math.abs(r.diff!) < SAME, cmp)];
  const star = map.filter((r) => r.r).sort((a, b) => a.m! - a.r!.r - (b.m! - b.r!.r))[0] ?? null;
  const same = star ? byDay(l.scans.get(star.k)!.filter((s) => sameSpot(s, star.scan!) && s.d <= star.scan!.d)).slice(-8) : [];
  const duel = star ? { row: star, me: same.map((s) => s.atrp), them: same.map((s) => s.o?.[star.r!.id] ?? null) } : null;
  const by = new Map<Service, { i: number; c: number; line: number[] }>();
  for (const r of l.rows) { if (r.svc === "brand" || !r.il.length || r.act === "skip") continue; const o = by.get(r.svc) ?? { i: 0, c: 0, line: r.il.map(() => 0) }; o.i += r.i; o.c += r.c; r.il.forEach((x, k) => { o.line[k] = (o.line[k] ?? 0) + x; }); by.set(r.svc, o); }
  const chance = Array.from(by, ([svc, o]) => ({ svc, ...o })).filter((o) => !o.c && o.i >= 20 && o.svc !== "other").sort((a, b) => b.i - a.i)[0] ?? null;
  const all = d.words?.w.length ? { i: l.rows.reduce((a, r) => a + r.i, 0), c: l.rows.reduce((a, r) => a + r.c, 0), line: (d.words.w[0].i ?? []).map((_, k) => d.words!.w.reduce((a, w) => a + (w.i[k] ?? 0), 0)) } : null;
  return { total: map.length, bands, compared: cmp.length, moves, duel, chance, all };
}
