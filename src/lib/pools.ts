import { FormulaKey, FormulaUnit, POOL_RANGES, PoolFormula, PoolRanges, Range, ReadingKey } from "@/lib/pool-chem";
import type { Equipment } from "@/lib/job-forms";

// =====================================================================
// Paso M.3a · Albercas: tipos y cosas chicas que usan la ficha, la configuración y las fórmulas
// =====================================================================
export type Water = "chlorine" | "salt";
export type Billing = "included" | "extra";
export type Shape = "rect" | "oval" | "free";
export const SHAPES: Shape[] = ["rect", "oval", "free"];
export const SURFACES = ["plaster", "pebble", "vinyl", "fiberglass", "tile"] as const;
export const PHOTO_SLOTS = ["pool", "equipment", "gate"] as const;
export type PhotoSlot = (typeof PHOTO_SLOTS)[number];
export const EQUIP_ROWS = ["pool_pump", "pool_filter", "pool_heater", "pool_chlorinator"] as const;
export type PoolRow = { id: string; name: string | null; customer: string; gallons: number; water: Water; street: string | null; city: string | null };
export type Dims = { len?: number; width?: number; shallow?: number; deep?: number };
export type Pool = {
  id: string; company_id: string; customer_id: string; address_id: string | null; name: string | null; gallons: number; shape: Shape | null; dims: Dims | null;
  water: Water; surface: string | null; chem_billing: Billing | null; gate_code: string | null; gate_note: string | null; dog: string | null; note: string | null;
  photos: Partial<Record<PhotoSlot, string>>; visits?: PoolVisitRow[]; tasks_last?: Record<string, string>; customer: string; site: { street: string; unit: string | null; city: string; state: string | null; zip: string | null } | null; equipment: Equipment[];
};
export type FormulaMode = "mine" | "brightpro" | "none";
export type PoolTask = { id: string; label: string | null; months: number }; // months 0 = cada visita
export type PoolSettings = { chem_billing: Billing; ranges: Partial<PoolRanges>; old_years: number; old_alert: boolean; formula_mode: FormulaMode | null; tasks: PoolTask[] | null; photo_required: boolean; labor_cost: number | null; email_client: boolean };
// Paso M.3d · Costo por alberca (dueño y gerente): químicos + tiempo contra lo que paga el cliente
export type PoolCost = { since: string; visits: number; chem: number; minutes: number; labor: number | null; rate: number | null; cost: number; revenue: number | null; has_plan: boolean; per_visit: boolean };
export const DEFAULT_POOL_SETTINGS: PoolSettings = { chem_billing: "included", ranges: {}, old_years: 10, old_alert: true, formula_mode: null, tasks: null, photo_required: true, labor_cost: null, email_client: true };
export const poolSettings = (s: Partial<PoolSettings> | null | undefined): PoolSettings => ({ ...DEFAULT_POOL_SETTINGS, ...(s ?? {}) });

export const RANGE_KEYS = ["ph", "ta", "cya", "ch", "salt"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];
const okRange = (r: Range | undefined, d: Range): Range => (r && Number.isFinite(r.min) && Number.isFinite(r.max) && r.min < r.max ? { min: r.min, max: r.max } : d);
// Los rangos de BrightPro con lo que cambió la compañía encima
export function poolRanges(s: PoolSettings): PoolRanges {
  const r = s.ranges ?? {}, salt = okRange(r.salt, POOL_RANGES.salt);
  const ideal = POOL_RANGES.salt.ideal > salt.min && POOL_RANGES.salt.ideal < salt.max ? POOL_RANGES.salt.ideal : Math.round((salt.min + salt.max) / 2);
  return { ph: okRange(r.ph, POOL_RANGES.ph), ta: okRange(r.ta, POOL_RANGES.ta), cya: okRange(r.cya, POOL_RANGES.cya), ch: okRange(r.ch, POOL_RANGES.ch),
    salt: { ...salt, ideal }, fcMax: r.fcMax && r.fcMax > 0 ? r.fcMax : POOL_RANGES.fcMax, lsi: POOL_RANGES.lsi };
}
// Año del equipo: el de fábrica, o el de instalación si no se sabe
export const equipYear = (e: Pick<Equipment, "mfg_year" | "install_date">) => e.mfg_year ?? (e.install_date ? Number(e.install_date.slice(0, 4)) : null);
export const equipAge = (e: Pick<Equipment, "mfg_year" | "install_date">, now = new Date()) => { const y = equipYear(e); return y ? now.getFullYear() - y : null; };
export const siteLine = (s: Pool["site"]) => (s ? [[s.street, s.unit].filter(Boolean).join(" "), s.city, [s.state, s.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "");
export const formulaPath = (f: Pick<PoolFormula, "id" | "key">) => `/dashboard/jobs/pools/formulas/${f.key === ("custom" as FormulaKey) ? f.id : f.key}`;
export const numOf = (s: string) => { const n = Number(s.replace(/,/g, "").trim()); return s.trim() !== "" && Number.isFinite(n) ? n : null; };
// Solo números y un punto
export const onlyNum = (s: string) => s.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
export const isUuid = (s: string) => /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s);

// ---------- Paso M.3b · Tareas de la visita ----------
export const DEFAULT_TASKS: PoolTask[] = [{ id: "brush", label: null, months: 0 }, { id: "vacuum", label: null, months: 0 }, { id: "baskets", label: null, months: 0 }, { id: "pump", label: null, months: 0 }, { id: "filter", label: null, months: 3 }, { id: "cell", label: null, months: 3 }];
export const tasksOf = (s: PoolSettings, water: Water) => (s.tasks ?? DEFAULT_TASKS).filter((t) => t.id !== "cell" || water === "salt");
export const isBaseTask = (id: string) => DEFAULT_TASKS.some((t) => t.id === id);
export const nextDue = (last: string | null | undefined, months: number) => { if (!last) return null; const d = new Date(last); d.setMonth(d.getMonth() + months); return d; };
// Toca si nunca se ha hecho o si le faltan 3 días o menos (la visita de la semana casi nunca cae el mismo día)
export const isDue = (last: string | null | undefined, months: number, now = new Date()) => { const d = nextDue(last, months); return !d || d.getTime() <= now.getTime() + 3 * 864e5; };
export type Readings = Partial<Record<ReadingKey, number>>;
export type DoneDose = { key: string; fid?: string | null; name: string; strength?: number | null; unit: FormulaUnit; suggested?: number | null; amount: number; qty?: number; short?: number; item_unit?: string | null };
export type PoolVisitRow = { id: string; job_id: string; done_at: string; by_name: string | null; readings: Readings; lsi_before: number | null; doses: DoneDose[]; tasks: { id: string; label: string; on: boolean }[]; note: string | null; photo: string | null };
export type ChemProduct = { key: string; item_id: string; name: string; unit: string | null; per_unit: number; stock: number | null };
// Cuántas onzas (o libras) trae una unidad del inventario, si su medida es conocida
export function guessPerUnit(itemUnit: string | null, dose: FormulaUnit): number | null {
  const u = (itemUnit ?? "").toLowerCase().trim().replace(/\.$/, "");
  if (dose === "fl_oz") return /^(gal|gals|gallon|gallons|gal[oó]n|galones)$/.test(u) ? 128 : /^(qt|quart|quarts|cuarto|cuartos)$/.test(u) ? 32 : /^(fl oz|oz|floz|oz l[ií]q)$/.test(u) ? 1 : null;
  if (dose === "tab") return /^(tab|tabs|tablet|tablets|pastilla|pastillas|pcs|pc|each|ea|unit|unidad)$/.test(u) ? 1 : null;
  const lb = /^(lb|lbs|pound|pounds|libra|libras)$/.test(u) ? 1 : /^(kg|kgs|kilo|kilos)$/.test(u) ? 2.205 : /^(oz|ounce|ounces|onza|onzas)$/.test(u) ? 1 / 16 : null;
  return lb == null ? null : Math.round((dose === "lb" ? lb : lb * 16) * 1000) / 1000;
}
