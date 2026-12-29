import type { DocLang } from "@/lib/doc-lang";

// =====================================================================
// Paso M.4a · Árboles (módulo Jardinería): precios, precio sugerido y renglones de la cotización.
// Ninguna pantalla debe sacar la cuenta por su lado. Prueba: node --experimental-strip-types scripts/check-trees.mjs
// =====================================================================
export type TreeWork = "trim" | "remove" | "stump";
export type TreeRisk = "house" | "wires" | "access" | "dead";
export type TreeBy = "tree" | "day" | "job";
export type Wood = "haul" | "firewood" | "leave";
export type TreePermit = "no" | "ask" | "yes";
export const WORKS: TreeWork[] = ["trim", "remove", "stump"];
export const RISKS: TreeRisk[] = ["house", "wires", "access", "dead"];
export const BYS: TreeBy[] = ["tree", "day", "job"];
export const WOODS: Wood[] = ["haul", "firewood", "leave"];
export const PERMITS: TreePermit[] = ["no", "ask", "yes"];
// Hasta cuántos pies llega cada precio (el último es "más de")
export const REMOVE_TO = [30, 60, 80] as const;
export const TRIM_TO = [25, 50] as const;

export type TreePrices = {
  by: TreeBy; remove: number[]; trim: number[]; day: number; half: number;
  stump_in: number; stump_min: number; load: number; risk: Record<TreeRisk, number>;
};
// Son de EJEMPLO: la pantalla lo avisa hasta que la compañía guarda los suyos
export const EXAMPLE_PRICES: TreePrices = {
  by: "tree", remove: [300, 800, 1200, 2000], trim: [200, 450, 800], day: 1500, half: 850,
  stump_in: 5, stump_min: 120, load: 150, risk: { house: 15, wires: 25, access: 20, dead: 15 },
};
const nn = (v: unknown, d: number) => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) && n >= 0 ? n : d; };
export function treePrices(raw: unknown): TreePrices {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<TreePrices>, e = EXAMPLE_PRICES;
  const list = (v: unknown, d: number[]) => d.map((x, i) => nn(Array.isArray(v) ? v[i] : null, x));
  return {
    by: BYS.includes(r.by as TreeBy) ? (r.by as TreeBy) : e.by, remove: list(r.remove, e.remove), trim: list(r.trim, e.trim), day: nn(r.day, e.day), half: nn(r.half, e.half),
    stump_in: nn(r.stump_in, e.stump_in), stump_min: nn(r.stump_min, e.stump_min), load: nn(r.load, e.load),
    risk: Object.fromEntries(RISKS.map((k) => [k, nn(r.risk?.[k], e.risk[k])])) as Record<TreeRisk, number>,
  };
}

export type Tree = {
  id: string; name: string; work: TreeWork; height: number; dbh: number; risks: TreeRisk[]; stump: boolean;
  price: number | null; // vacío = el sugerido
  photo: string | null; orig: string | null; marks: unknown; // orig: la foto sin marcar
};
export type TreeVisitState = "todo" | "open" | "draft" | "sent" | "accepted" | "declined";
export const VISIT_STATES: TreeVisitState[] = ["todo", "open", "draft", "sent", "accepted", "declined"];
export const isTreeState = (s: unknown): s is TreeVisitState => VISIT_STATES.includes(s as TreeVisitState);
export type TreeVisitRow = { id: string; customer: string; street: string | null; city: string | null; visit_at: string; total: number; quote_id: string | null; quote_number: string | null; n: number; wires: number; only_stump: boolean; state: TreeVisitState };
export type TreeLine = { name: string; description: string; quantity: number; rate: number; amount: number };
export type TreeVisit = {
  id: string; customer_id: string | null; address_id: string | null; customer_name: string; visit_at: string; trees: Tree[]; wood: Wood; loads: number; permit: TreePermit;
  days: number; job_price: number | null; note: string | null; prices: Partial<TreePrices>; quote_id: string | null; updated_at: string;
};
export const TREE_VISIT_COLS = "id, customer_id, address_id, customer_name, visit_at, trees, wood, loads, permit, days, job_price, note, prices, quote_id, updated_at";
export const blankTree = (id: string): Tree => ({ id, name: "", work: "trim", height: 20, dbh: 10, risks: [], stump: false, price: null, photo: null, orig: null, marks: null });

const r2 = (n: number) => Math.round(n * 100) / 100;
const step = (h: number, to: readonly number[], prices: number[]) => { const i = to.findIndex((x) => h <= x); return prices[i < 0 ? prices.length - 1 : i]; };
export const stumpPrice = (p: TreePrices, dbh: number) => r2(Math.max(p.stump_min, dbh * p.stump_in));
export const basePrice = (p: TreePrices, t: Tree) => (t.work === "stump" ? stumpPrice(p, t.dbh) : t.work === "remove" ? step(t.height, REMOVE_TO, p.remove) : step(t.height, TRIM_TO, p.trim));
export const riskPct = (p: TreePrices, t: Tree) => (t.work === "stump" ? 0 : t.risks.reduce((a, r) => a + p.risk[r], 0));
// Los riesgos se redondean a $5; sin riesgos queda el precio tal cual lo puso la compañía
export const suggested = (p: TreePrices, t: Tree) => { const b = basePrice(p, t), k = riskPct(p, t); return k ? Math.round((b * (1 + k / 100)) / 5) * 5 : b; };
export const zoneFeet = (t: Tree) => t.height * 2; // zona sin gente: el doble de la altura
export const nearWires = (t: Tree) => t.work !== "stump" && t.risks.includes("wires");

type Calc = { trees: Tree[]; days: number; job_price: number | null; wood: Wood; loads: number };
const daysTotal = (p: TreePrices, days: number) => { const d = Math.max(0, Math.round(days * 2) / 2), full = Math.floor(d); return r2(full * p.day + (d > full ? p.half : 0)); };
// Precio de cada árbol (sin su tocón). Por día: el total de los días se reparte según el precio normal de cada árbol, y suma exacto.
export function treeAmounts(p: TreePrices, v: Calc): number[] {
  if (p.by !== "day") return v.trees.map((t) => t.price ?? suggested(p, t));
  const cut = v.trees.map((t) => t.work !== "stump"), total = daysTotal(p, v.days);
  const w = v.trees.map((t, i) => (cut[i] ? Math.max(suggested(p, t), 1) : 0)), sum = w.reduce((a, b) => a + b, 0), last = cut.lastIndexOf(true);
  let left = total;
  return v.trees.map((t, i) => {
    if (!cut[i]) return t.price ?? stumpPrice(p, t.dbh);
    const x = i === last ? r2(left) : Math.min(left, Math.round((total * w[i]) / sum));
    left -= x;
    return x;
  });
}

// ---------- Lo que lee el cliente, en SU idioma (el de su ficha), no en el de quien cotiza ----------
const TX = {
  en: {
    trim: "Trim", remove: "Remove", stump: "Grind stump", tree: (n: number) => `Tree ${n}`, size: (h: number, d: number) => `${h} ft tall, ${d} in trunk`, inches: (d: number) => `${d} inches`,
    house: "close to the house", wires: "next to power lines", access: "no truck access", dead: "dead or rotten tree",
    haul: "Haul away the wood", loads: (n: number) => (n === 1 ? "1 truckload" : `${n} truckloads`), job: "Tree service",
    firewood: "The wood stays on site, cut into firewood.", leave: "The wood and branches stay on site.",
    yes: "This job needs a city or HOA permit.", ask: "If a city or HOA permit is needed, its cost is confirmed before we start.",
  },
  es: {
    trim: "Podar", remove: "Quitar", stump: "Moler tocón", tree: (n: number) => `Árbol ${n}`, size: (h: number, d: number) => `${h} pies de alto, tronco de ${d} pulgadas`, inches: (d: number) => `${d} pulgadas`,
    house: "cerca de la casa", wires: "junto a cables de luz", access: "sin entrada para camión", dead: "árbol seco o podrido",
    haul: "Llevarnos la madera", loads: (n: number) => (n === 1 ? "1 carga de camión" : `${n} cargas de camión`), job: "Servicio de árboles",
    firewood: "La madera se queda en su propiedad, cortada en leña.", leave: "La madera y las ramas se quedan en su propiedad.",
    yes: "Este trabajo lleva permiso de la ciudad o del HOA.", ask: "Si hace falta permiso de la ciudad o del HOA, su costo se confirma antes de empezar.",
  },
};
export const treeName = (t: Tree, i: number, lang: DocLang) => t.name.trim() || TX[lang].tree(i + 1);
export function quoteLines(p: TreePrices, v: Calc, lang: DocLang): { lines: TreeLine[]; total: number } {
  if (!v.trees.length) return { lines: [], total: 0 };
  const x = TX[lang], amounts = treeAmounts(p, v), lines: TreeLine[] = [];
  const one = (name: string, description: string, rate: number, quantity = 1) => lines.push({ name, description, quantity, rate: r2(rate), amount: r2(rate * quantity) });
  v.trees.forEach((t, i) => {
    const n = treeName(t, i, lang);
    one(`${x[t.work]}: ${n}`, t.work === "stump" ? x.inches(t.dbh) : [x.size(t.height, t.dbh), ...RISKS.filter((r) => t.risks.includes(r)).map((r) => x[r])].join(", "), amounts[i]);
    if (t.work === "remove" && t.stump) one(`${x.stump}: ${n}`, x.inches(t.dbh), stumpPrice(p, t.dbh));
  });
  if (v.wood === "haul" && v.loads > 0) one(x.haul, x.loads(v.loads), p.load, v.loads);
  // Por trabajo completo: un solo renglón con el total; los árboles van en la descripción, sin precio
  if (p.by === "job") {
    const total = r2(v.job_price ?? 0);
    return { lines: lines.length ? [{ name: x.job, description: lines.map((l) => `• ${l.name} (${l.description})`).join("\n"), quantity: 1, rate: total, amount: total }] : [], total: lines.length ? total : 0 };
  }
  return { lines, total: r2(lines.reduce((a, l) => a + l.amount, 0)) };
}
// Notas de la cotización: la nota de la visita, qué pasa con la madera y el permiso
export const quoteNotes = (v: Pick<TreeVisit, "note" | "wood" | "permit">, lang: DocLang) =>
  [v.note?.trim(), v.wood === "haul" ? "" : TX[lang][v.wood], v.permit === "no" ? "" : TX[lang][v.permit]].filter(Boolean).join("\n");

// ---------- Fotos de los árboles para la cotización (PDF y enlace del cliente) ----------
// Solo salen los árboles que siguen en la cotización: si la oficina quitó un renglón, su foto tampoco va
export function quotePhotos(v: Pick<TreeVisit, "trees">, lines: { name: string; description: string | null }[]): { name: string; path: string }[] {
  const text = lines.map((l) => `${l.name}\n${l.description ?? ""}`).join("\n").toLowerCase();
  return v.trees.map((t, i) => ({ names: t.name.trim() ? [t.name.trim()] : [treeName(t, i, "en"), treeName(t, i, "es")], path: t.photo }))
    .filter((x) => x.path && x.names.some((n) => text.includes(n.toLowerCase()))).map((x) => ({ name: x.names.find((n) => text.includes(n.toLowerCase()))!, path: x.path! }));
}
