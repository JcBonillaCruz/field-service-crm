import type { SRSection } from "@/lib/service-report-pdf";
import type { DocLang } from "@/lib/doc-lang";
import { fcMinimum, readingState, type ReadingKey } from "@/lib/pool-chem";
import { poolRanges, poolSettings, type PoolSettings, type Water } from "@/lib/pools";
import type { TreeJobPage } from "@/lib/tree-jobs";

// Paso M.3h · Lo del oficio en el reporte del cliente: alberca (lecturas, lo que se echó, tareas) y árboles (qué se hizo). Sin precios ni costos.
export type ReportPool = { name: string | null; water: Water; settings: Partial<PoolSettings> | null; readings: Record<string, number>; done_at: string;
  doses: { key: string; name: string; unit: string; amount: number }[]; tasks: { id: string; label: string | null; on: boolean }[] };
export type ReportTrade = { pools: ReportPool[]; trees: TreeJobPage | null };

const TX = {
  en: {
    water: "Your pool water", reading: "Reading", found: "We found", ideal: "Ideal", status: "Result", ok: "Good", low: "Low", high: "High", fixed: "treated today",
    added: "What we added", product: "Product", amount: "Amount", tasks: "What we did", trees: "Trees", tree: (n: number) => `Tree ${n}`, size: "Height", work: "Work", ft: (n: number) => `${n} ft`,
    rd: { fc: "Chlorine", ph: "pH", ta: "Alkalinity", cya: "Stabilizer (CYA)", ch: "Calcium", salt: "Salt" } as Record<string, string>,
    ds: { chlorine: "Liquid chlorine", acid: "Muriatic acid", soda_ash: "Soda ash", bicarb: "Baking soda", cya: "Stabilizer", calcium: "Calcium chloride", salt: "Pool salt" } as Record<string, string>,
    un: { fl_oz: "fl oz", oz: "oz", lb: "lb", tab: "tabs" } as Record<string, string>,
    tk: { brush: "Brushed the walls", vacuum: "Vacuumed", baskets: "Emptied the baskets", pump: "Checked the pump and pressure", filter: "Cleaned the filter", cell: "Cleaned the salt cell" } as Record<string, string>,
    wk: { trim: "Trimmed", remove: "Removed", stump: "Stump ground" } as Record<string, string>, stump: "stump ground",
  },
  es: {
    water: "El agua de su alberca", reading: "Lectura", found: "Encontramos", ideal: "Lo ideal", status: "Resultado", ok: "Bien", low: "Bajo", high: "Alto", fixed: "lo tratamos hoy",
    added: "Lo que echamos", product: "Producto", amount: "Cantidad", tasks: "Lo que hicimos", trees: "Árboles", tree: (n: number) => `Árbol ${n}`, size: "Altura", work: "Trabajo", ft: (n: number) => `${n} pies`,
    rd: { fc: "Cloro", ph: "pH", ta: "Alcalinidad", cya: "Estabilizador (CYA)", ch: "Calcio", salt: "Sal" } as Record<string, string>,
    ds: { chlorine: "Cloro líquido", acid: "Ácido muriático", soda_ash: "Carbonato de sodio", bicarb: "Bicarbonato", cya: "Estabilizador", calcium: "Cloruro de calcio", salt: "Sal para alberca" } as Record<string, string>,
    un: { fl_oz: "oz líq.", oz: "oz", lb: "lb", tab: "pastillas" } as Record<string, string>,
    tk: { brush: "Cepillamos las paredes", vacuum: "Aspiramos", baskets: "Vaciamos las canastas", pump: "Revisamos la bomba y la presión", filter: "Limpiamos el filtro", cell: "Limpiamos la celda de sal" } as Record<string, string>,
    wk: { trim: "Podado", remove: "Quitado", stump: "Tocón molido" } as Record<string, string>, stump: "tocón molido",
  },
};
// Con qué se corrige cada lectura (para decir "lo tratamos hoy" solo cuando de verdad se echó)
const CURE: Record<string, [string | null, string | null]> = { fc: ["chlorine", null], ph: ["soda_ash", "acid"], ta: ["bicarb", "acid"], cya: ["cya", null], ch: ["calcium", null], salt: ["salt", null] };

// Las tareas de fábrica se guardan con el nombre que veía el técnico: al cliente le salen en SU idioma. Si la compañía les puso otro nombre, se respeta.
const TASK_NAMES: Record<string, string[]> = {"brush": ["Cepillar paredes", "Brush the walls"], "vacuum": ["Aspirar", "Vacuum"], "baskets": ["Vaciar canastas", "Empty the baskets"], "pump": ["Revisar bomba y presión", "Check pump and pressure"], "filter": ["Limpiar filtro", "Clean the filter"], "cell": ["Limpiar celda de sal", "Clean the salt cell"]};
export const taskText = (k: { id: string; label: string | null }, lang: DocLang) => {
  const own = k.label?.trim() ?? "";
  return !own || TASK_NAMES[k.id]?.includes(own) ? TX[lang].tk[k.id] ?? own : own;
};

export const hasTrade = (x: ReportTrade | undefined) => Boolean(x && (x.pools.length || x.trees?.trees.some((t) => t.done_at)));

export function tradeSections(x: ReportTrade | undefined, lang: DocLang): SRSection[] {
  if (!x) return [];
  const t = TX[lang], loc = lang === "es" ? "es-US" : "en-US", out: SRSection[] = [];
  const n = (v: number) => v.toLocaleString(loc, { maximumFractionDigits: 2 });
  for (const p of x.pools) {
    const title = (s: string) => (x.pools.length > 1 && p.name ? `${s} · ${p.name}` : s), ranges = poolRanges(poolSettings(p.settings)), r = p.readings, cya = Number(r.cya ?? 40);
    const rows = (["fc", "ph", "ta", "cya", "ch", ...(p.water === "salt" ? ["salt"] : [])] as ReadingKey[]).filter((k) => r[k] != null && Number.isFinite(Number(r[k]))).map((k) => {
      const v = Number(r[k]), rg = ranges as unknown as Record<string, { min: number; max: number }>, s = readingState(k, v, { cya, kind: p.water }, ranges);
      const [lo, hi] = k === "fc" ? [fcMinimum(cya, p.water), ranges.fcMax] : [rg[k].min, rg[k].max], cure = s < 0 ? CURE[k]?.[0] : s > 0 ? CURE[k]?.[1] : null;
      return { cells: [t.rd[k], n(v), `${n(lo)} - ${n(hi)}`, s === 0 ? t.ok : `${s < 0 ? t.low : t.high}${cure && p.doses.some((d) => d.key === cure && d.amount > 0) ? `, ${t.fixed}` : ""}`] };
    });
    if (rows.length) out.push({ kind: "table", title: title(t.water), columns: [{ label: t.reading, width: 2 }, { label: t.found, width: 1.1 }, { label: t.ideal, width: 1.3 }, { label: t.status, width: 2 }], rows });
    const added = p.doses.filter((d) => d.amount > 0);
    if (added.length) out.push({ kind: "table", title: title(t.added), columns: [{ label: t.product, width: 3 }, { label: t.amount, width: 1.4, align: "right" }], rows: added.map((d) => ({ cells: [t.ds[d.key] ?? d.name, `${n(d.amount)} ${t.un[d.unit] ?? d.unit}`] })) });
    const tasks = p.tasks.filter((k) => k.on).map((k) => taskText(k, lang)).filter(Boolean);
    if (tasks.length) out.push({ kind: "text", title: title(t.tasks), text: tasks.join(", ") + "." });
  }
  const trees = x.trees?.trees.filter((k) => k.done_at) ?? [];
  if (trees.length) out.push({ kind: "table", title: t.trees, columns: [{ label: t.trees, width: 2.4 }, { label: t.work, width: 2 }, { label: t.size, width: 0.9, align: "right" }],
    rows: trees.map((k) => ({ cells: [k.name || t.tree(k.n), t.wk[k.work] + (k.work === "remove" && k.stump ? `, ${t.stump}` : ""), k.work === "stump" ? "-" : t.ft(k.height)] })) });
  return out;
}
