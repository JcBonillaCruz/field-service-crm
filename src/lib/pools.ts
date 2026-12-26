import { FormulaKey, POOL_RANGES, PoolFormula, PoolRanges, Range } from "@/lib/pool-chem";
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
  photos: Partial<Record<PhotoSlot, string>>; customer: string; site: { street: string; unit: string | null; city: string; state: string | null; zip: string | null } | null; equipment: Equipment[];
};
export type FormulaMode = "mine" | "brightpro" | "none";
export type PoolSettings = { chem_billing: Billing; ranges: Partial<PoolRanges>; old_years: number; old_alert: boolean; formula_mode: FormulaMode | null };
export const DEFAULT_POOL_SETTINGS: PoolSettings = { chem_billing: "included", ranges: {}, old_years: 10, old_alert: true, formula_mode: null };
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
