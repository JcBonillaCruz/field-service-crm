// =====================================================================
// Paso M.3 · Química de la alberca: rangos, balance (LSI) y cuánto echar.
// Fuentes y comprobaciones en el proyecto: claude/plan-m.3-pool.md
//  · Cloro y estabilizador: CDC (mínimo 2 ppm si hay CYA), regla del 7.5 % del CYA (5 % con sal), etiqueta EPA (no nadar arriba de 4 ppm).
//  · Ácido y carbonato: equilibrio carbonato + cianurato (Wojtowicz, J. Swimming Pool & Spa Industry). NO es una regla de "x onzas por 0.1".
//  · Tope de ácido: etiqueta HASA, 1 cuarto por 20,000 galones cada 24 horas.
// Todo es por cada 10,000 galones y se multiplica por los galones de la alberca. Archivo sin dependencias: sirve en el servidor y en el celular.
// =====================================================================
export type PoolKind = "chlorine" | "salt";
export type PoolWater = {
  gal: number; kind: PoolKind; tempF: number;
  fc: number; tc?: number | null; ph: number; ta: number; cya: number; ch: number; salt?: number | null;
};
export type Range = { min: number; max: number };
export type PoolRanges = { ph: Range; ta: Range; cya: Range; ch: Range; salt: Range & { ideal: number }; fcMax: number; lsi: number };
export const POOL_RANGES: PoolRanges = {
  ph: { min: 7.2, max: 7.8 }, ta: { min: 80, max: 120 }, cya: { min: 30, max: 50 }, ch: { min: 200, max: 400 },
  salt: { min: 2700, max: 3400, ideal: 3200 }, // Hayward. Pentair: 3000–4500, ideal 3400. Manda el manual del clorador.
  fcMax: 4, lsi: 0.3,
};
export const POOL_TARGET = { ph: 7.5, ta: 90, cya: 40, ch: 250 };

const round = (x: number, d = 0) => { const k = 10 ** d; return Math.round(x * k) / k; };
const near = 1e-6;

// ---------- Cloro libre: depende del estabilizador ----------
export function fcMinimum(cya: number, kind: PoolKind): number {
  if (cya <= 0) return 1;
  return Math.max(2, round(cya * (kind === "salt" ? 0.05 : 0.075), 1));
}
// Se deja arriba del mínimo, sin pasar de 4 ppm (etiqueta EPA)
export const fcTarget = (cya: number, kind: PoolKind, max = POOL_RANGES.fcMax) => Math.min(max, Math.max(3, fcMinimum(cya, kind) + 1));

// ---------- Equilibrio carbonato + cianurato ----------
const K1 = 10 ** -6.27, K2 = 10 ** -10.1, KC = 10 ** -6.8, KH = 10 ** -7.5;
const ALK = 50000;                                   // eq/L → ppm como CaCO3
const LITERS = 37854.1;                              // 10,000 galones
const HCL_EQ_PER_OZ = 0.29947;                       // 31.45 % (20° Bé)
const SODA_G_PER_MOL = 105.99, G_PER_OZ = 28.3495;
export const ACID_PPM_PER_OZ = (HCL_EQ_PER_OZ / LITERS) * ALK; // 0.396 ppm de alcalinidad por onza (12.7 por cuarto)

const cyanurateFraction = (ph: number) => KC / (10 ** -ph + KC);
// Parte de la alcalinidad que es del CYA y no cuenta para el balance (≈ 1/3 del CYA)
export const carbonateAlk = (ta: number, cya: number, ph: number) => ta - (cya / 129070) * cyanurateFraction(ph) * ALK;

function alkalinity(ph: number, ct: number, cy: number, cl: number) {
  const h = 10 ** -ph, d = h * h + K1 * h + K1 * K2;
  return (ct * (K1 * h + 2 * K1 * K2)) / d + cy * cyanurateFraction(ph) + (cl * KH) / (h + KH) + 1e-14 / h - h;
}
function state(ph: number, ta: number, cya: number, fc: number) {
  const cy = cya / 129070, cl = fc / 70900, a = ta / ALK, h = 10 ** -ph, d = h * h + K1 * h + K1 * K2;
  return { cy, cl, a, ct: Math.max(0, ((a - alkalinity(ph, 0, cy, cl)) * d) / (K1 * h + 2 * K1 * K2)) };
}
// Onzas líquidas de ácido 31.45 % por 10,000 galones
export function acidOz(ph: number, target: number, ta: number, cya: number, fc = 3): number {
  if (ph <= target) return 0;
  const s = state(ph, ta, cya, fc);
  return Math.max(0, ((s.a - alkalinity(target, s.ct, s.cy, s.cl)) * ALK) / ACID_PPM_PER_OZ);
}
// Onzas de carbonato de sodio (soda ash) por 10,000 galones
export function sodaAshOz(ph: number, target: number, ta: number, cya: number, fc = 3): number {
  if (ph >= target) return 0;
  const s = state(ph, ta, cya, fc);
  let lo = 0, hi = 0.01;
  for (let i = 0; i < 60; i++) { const x = (lo + hi) / 2; if (alkalinity(target, s.ct + x, s.cy, s.cl) > s.a + 2 * x) lo = x; else hi = x; }
  return (lo * LITERS * SODA_G_PER_MOL) / G_PER_OZ;
}

// ---------- Balance del agua (Langelier) ----------
export function lsi(w: Pick<PoolWater, "ph" | "ta" | "cya" | "ch" | "tempF" | "kind" | "salt">): number | null {
  const alk = carbonateAlk(w.ta, w.cya, w.ph);
  if (alk <= 0 || w.ch <= 0) return null;
  const tds = w.kind === "salt" ? (w.salt || POOL_RANGES.salt.ideal) + 500 : 1000;
  const a = (Math.log10(tds) - 1) / 10, b = -13.12 * Math.log10(((w.tempF - 32) * 5) / 9 + 273.15) + 34.55;
  return round(w.ph - (9.3 + a + b - (Math.log10(w.ch) - 0.4) - Math.log10(alk)), 2);
}
export type Balance = "corrosive" | "ok" | "scaling";
export const balanceOf = (x: number, limit = POOL_RANGES.lsi): Balance => (x < -limit - near ? "corrosive" : x > limit + near ? "scaling" : "ok");

// ---------- Qué echar ----------
export type DoseKey = "chlorine" | "acid" | "soda_ash" | "bicarb" | "cya" | "calcium" | "salt";
export type Dose = { key: DoseKey; amount: number; unit: "fl_oz" | "oz" | "lb"; from: number; to: number; partial?: boolean };
export type PoolFlag = "acid_and_chlorine" | "acid_partial" | "no_swim_chlorine" | "cya_high" | "ph_very_high" | "combined_chlorine" | "drain_salt";
// Lo que sube 1 ppm (o 10 ppm) en 10,000 galones
export const PER_10K = { chlorineOzPerPpm: 10.7, bicarbLbPer10: 1.5, cyaOzPer10: 13, calcium77LbPer10: 1.25, saltLbPer100: 8.34 };
export const ACID_MAX_OZ_24H = 16;

export function poolDoses(w: PoolWater, r: PoolRanges = POOL_RANGES): { doses: Dose[]; flags: PoolFlag[]; after: PoolWater; lsiBefore: number | null; lsiAfter: number | null } {
  const g = w.gal / 10000, doses: Dose[] = [], flags: PoolFlag[] = [], after: PoolWater = { ...w };
  const down = (x: number, step = 1) => Math.floor(x / step + near) * step; // siempre hacia abajo: mejor poco y volver a medir
  const add = (d: Dose) => { if (d.amount > 0) doses.push(d); };

  const min = fcMinimum(w.cya, w.kind);
  if (w.fc < min - near) {
    const to = fcTarget(w.cya, w.kind, r.fcMax);
    if (to > w.fc) { add({ key: "chlorine", amount: down((to - w.fc) * PER_10K.chlorineOzPerPpm * g), unit: "fl_oz", from: w.fc, to }); after.fc = to; }
  }
  if (w.ph > 7.6 + near) {
    const need = acidOz(w.ph, POOL_TARGET.ph, w.ta, w.cya, w.fc), oz = Math.min(need, ACID_MAX_OZ_24H), partial = need > ACID_MAX_OZ_24H + near;
    let to = POOL_TARGET.ph;
    if (partial) { let lo = POOL_TARGET.ph, hi = w.ph; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (acidOz(w.ph, m, w.ta, w.cya, w.fc) > oz) lo = m; else hi = m; } to = round(hi, 1); flags.push("acid_partial"); }
    add({ key: "acid", amount: down(oz * g), unit: "fl_oz", from: w.ph, to, partial });
    after.ph = to; after.ta = w.ta - oz * ACID_PPM_PER_OZ;
  } else if (w.ph < r.ph.min - near) {
    const oz = sodaAshOz(w.ph, POOL_TARGET.ph, w.ta, w.cya, w.fc);
    add({ key: "soda_ash", amount: down(oz * g), unit: "oz", from: w.ph, to: POOL_TARGET.ph });
    after.ph = POOL_TARGET.ph; after.ta = w.ta + (oz / 16) * 11.3;
  }
  if (after.ta < r.ta.min - near && w.ta < r.ta.min) {
    const to = Math.max(POOL_TARGET.ta, r.ta.min);
    add({ key: "bicarb", amount: down(((to - after.ta) / 10) * PER_10K.bicarbLbPer10 * g, 0.5), unit: "lb", from: w.ta, to }); after.ta = to;
  }
  if (w.cya < r.cya.min - near) { const to = Math.max(POOL_TARGET.cya, r.cya.min); add({ key: "cya", amount: down(((to - w.cya) / 10) * PER_10K.cyaOzPer10 * g), unit: "oz", from: w.cya, to }); after.cya = to; }
  if (w.ch < r.ch.min - near) { const to = Math.max(POOL_TARGET.ch, r.ch.min); add({ key: "calcium", amount: down(((to - w.ch) / 10) * PER_10K.calcium77LbPer10 * g, 0.5), unit: "lb", from: w.ch, to }); after.ch = to; }
  if (w.kind === "salt" && w.salt != null) {
    if (w.salt < r.salt.min) { add({ key: "salt", amount: down(((r.salt.ideal - w.salt) / 100) * PER_10K.saltLbPer100 * g), unit: "lb", from: w.salt, to: r.salt.ideal }); after.salt = r.salt.ideal; }
    else if (w.salt > r.salt.max) flags.push("drain_salt");
  }
  const has = (k: DoseKey) => doses.some((d) => d.key === k);
  if (has("chlorine") && has("acid")) flags.push("acid_and_chlorine");
  if (w.fc > r.fcMax + near) flags.push("no_swim_chlorine");
  if (w.cya > r.cya.max + near) flags.push("cya_high"); // solo baja cambiando agua
  if (w.ph >= 8.2 - near) flags.push("ph_very_high");
  if (w.tc != null && w.tc - w.fc > 0.4 + near) flags.push("combined_chlorine");
  return { doses, flags, after, lsiBefore: lsi(w), lsiAfter: lsi(after) };
}

// ---------- Galones por medidas (pies) ----------
export const poolGallons = (shape: "rect" | "oval" | "free", len: number, width: number, shallow: number, deep: number) =>
  Math.round((len * width * ((shallow + deep) / 2) * (shape === "rect" ? 7.48 : 5.9)) / 100) * 100;

// =====================================================================
// Paso M.3a · Fórmulas de cada compañía. Las de BrightPro son el punto de partida; la base solo guarda las que cambió la compañía.
// Lo que queda vacío (cuándo, en cuánto, máximo) se toma de los rangos de la compañía y de la etiqueta.
// =====================================================================
export type FormulaKey = DoseKey | "custom";
export type FormulaUnit = "fl_oz" | "oz" | "lb" | "tab";
export type FormulaMethod = "fixed" | "table" | "brightpro";
export type PoolFormula = {
  id: string | null; key: FormulaKey; name: string | null; product: string | null; strength: number | null; unit: FormulaUnit; method: FormulaMethod;
  data: { amount?: number; change?: number; per?: number; table?: [number, number][] };
  when_at: number | null; target: number | null; max_day: number | null; updated_by_name?: string | null; updated_at?: string | null;
};
export const DOSE_KEYS: DoseKey[] = ["chlorine", "acid", "soda_ash", "bicarb", "cya", "calcium", "salt"];
// Cantidad por 10,000 galones con la concentración de referencia. En ácido y carbonato es solo el ejemplo para empezar una fórmula fija.
export const BP_FORMULA: Record<DoseKey, { unit: FormulaUnit; strength: number | null; amount: number; change: number; computed?: boolean }> = {
  chlorine: { unit: "fl_oz", strength: 12.5, amount: PER_10K.chlorineOzPerPpm, change: 1 },
  acid: { unit: "fl_oz", strength: 31.45, amount: 6, change: 0.2, computed: true },
  soda_ash: { unit: "oz", strength: null, amount: 12, change: 0.2, computed: true },
  bicarb: { unit: "lb", strength: null, amount: PER_10K.bicarbLbPer10, change: 10 },
  cya: { unit: "oz", strength: null, amount: PER_10K.cyaOzPer10, change: 10 },
  calcium: { unit: "lb", strength: 77, amount: PER_10K.calcium77LbPer10, change: 10 },
  salt: { unit: "lb", strength: null, amount: PER_10K.saltLbPer100, change: 100 },
};
export const hasTable = (k: FormulaKey) => k === "acid" || k === "soda_ash";
export const TABLE_PH: Record<"acid" | "soda_ash", number[]> = { acid: [7.8, 8, 8.2, 8.4], soda_ash: [7.2, 7, 6.8, 6.6] };
// Para empezar una tabla: lo que da el cálculo de BrightPro con alcalinidad 90 y CYA 40
export const startTable = (k: "acid" | "soda_ash"): [number, number][] =>
  TABLE_PH[k].map((ph) => [ph, Math.floor(k === "acid" ? acidOz(ph, POOL_TARGET.ph, 90, 40) : sodaAshOz(ph, POOL_TARGET.ph, 90, 40))]);
export const lowers = (k: FormulaKey) => k === "acid";
export const brightproFormula = (key: DoseKey): PoolFormula => ({
  id: null, key, name: null, product: null, strength: BP_FORMULA[key].strength, unit: BP_FORMULA[key].unit, method: "brightpro", data: {}, when_at: null, target: null, max_day: null,
});
// Las de BrightPro con las de la compañía encima, y al final las inventadas
export function mergeFormulas(own: PoolFormula[], useOwn: boolean): PoolFormula[] {
  if (!useOwn) return DOSE_KEYS.map(brightproFormula);
  return [...DOSE_KEYS.map((k) => own.find((f) => f.key === k) ?? brightproFormula(k)), ...own.filter((f) => f.key === "custom")];
}
// Más o menos concentrado que el de referencia: hace falta menos o más
const byStrength = (key: DoseKey, strength: number | null) => { const ref = BP_FORMULA[key].strength; return ref && strength ? ref / strength : 1; };
export const brightproPer10k = (key: DoseKey, strength: number | null) => BP_FORMULA[key].amount * byStrength(key, strength);
// Máximo de la etiqueta por 10,000 galones en 24 horas (solo el ácido lo trae)
export const labelMax = (key: FormulaKey, strength: number | null) => (key === "acid" ? ACID_MAX_OZ_24H * byStrength("acid", strength) : null);

export const readingOf = (key: DoseKey, w: PoolWater): number =>
  key === "chlorine" ? w.fc : key === "acid" || key === "soda_ash" ? w.ph : key === "bicarb" ? w.ta : key === "cya" ? w.cya : key === "calcium" ? w.ch : w.salt ?? 0;
export function autoLimits(key: DoseKey, w: Pick<PoolWater, "cya" | "kind">, r: PoolRanges = POOL_RANGES): { when: number; target: number } {
  switch (key) {
    case "chlorine": return { when: fcMinimum(w.cya, w.kind), target: fcTarget(w.cya, w.kind, r.fcMax) };
    case "acid": return { when: 7.6, target: POOL_TARGET.ph };
    case "soda_ash": return { when: r.ph.min, target: POOL_TARGET.ph };
    case "bicarb": return { when: r.ta.min, target: Math.max(POOL_TARGET.ta, r.ta.min) };
    case "cya": return { when: r.cya.min, target: Math.max(POOL_TARGET.cya, r.cya.min) };
    case "calcium": return { when: r.ch.min, target: Math.max(POOL_TARGET.ch, r.ch.min) };
    case "salt": return { when: r.salt.min, target: r.salt.ideal };
  }
}
export type FormulaResult = { amount: number; raw: number; max: number | null; capped: boolean; needed: boolean };
export function formulaDose(f: PoolFormula, w: PoolWater, r: PoolRanges = POOL_RANGES): FormulaResult {
  const g = w.gal / 10000, key = f.key;
  const maxPer = f.max_day ?? labelMax(key, f.strength), max = maxPer == null ? null : maxPer * g;
  let raw = 0, needed = true;
  if (key === "custom") raw = ((f.data.amount ?? 0) * w.gal) / (f.data.per || 10000);
  else {
    const v = readingOf(key, w), auto = autoLimits(key, w, r), when = f.when_at ?? auto.when, target = f.target ?? auto.target;
    needed = lowers(key) ? v > when + near && v > target + near : v < when - near && v < target - near;
    if (needed) {
      const gap = Math.abs(v - target);
      if (f.method === "fixed") raw = f.data.change ? ((f.data.amount ?? 0) / f.data.change) * gap * (w.gal / (f.data.per || 10000)) : 0;
      else if (f.method === "table") {
        // De la meta (0 onzas) a cada renglón, en línea recta; más allá del último se queda el último
        const pts = (f.data.table ?? []).map(([ph, oz]) => [Math.abs(ph - target), oz, lowers(key) ? ph > target : ph < target] as const).filter((p) => p[2]).sort((a, b) => a[0] - b[0]);
        let x0 = 0, y0 = 0; raw = -1;
        for (const [x1, y1] of pts) { if (gap <= x1 + near) { raw = x1 > x0 ? y0 + ((y1 - y0) * (gap - x0)) / (x1 - x0) : y1; break; } x0 = x1; y0 = y1; }
        raw = (raw < 0 ? y0 : raw) * g;
      } else {
        const k = byStrength(key, f.strength);
        raw = (key === "acid" ? acidOz(v, target, w.ta, w.cya, w.fc) : key === "soda_ash" ? sodaAshOz(v, target, w.ta, w.cya, w.fc) : (gap / BP_FORMULA[key].change) * BP_FORMULA[key].amount) * k * g;
      }
    }
  }
  raw = Number.isFinite(raw) ? Math.max(0, raw) : 0;
  const step = f.unit === "lb" && key !== "salt" ? 0.5 : 1, down = (x: number) => Math.floor(x / step + near) * step;
  const capped = max != null && raw > max + near;
  return { amount: down(capped ? max! : raw), raw: down(raw), max: max == null ? null : down(max), capped, needed };
}
// Lo que hay que confirmar antes de guardar
export type FormulaWarn = "over_label" | "over_swim" | "ph_target";
export function formulaWarnings(f: PoolFormula): FormulaWarn[] {
  const out: FormulaWarn[] = [], top = labelMax(f.key, f.strength);
  if (top != null && f.max_day != null && f.max_day > top + 0.01) out.push("over_label");
  if (f.key === "chlorine" && f.target != null && f.target > POOL_RANGES.fcMax + near) out.push("over_swim");
  if (hasTable(f.key) && f.target != null && (f.target < POOL_RANGES.ph.min - near || f.target > POOL_RANGES.ph.max + near)) out.push("ph_target");
  return out;
}

// =====================================================================
// Paso M.3b · La visita: qué echar con las lecturas de hoy y cómo queda el agua con lo que de verdad se echó
// =====================================================================
export type Taken = { key: FormulaKey; amount: number; strength: number | null };
export function applyDoses(w: PoolWater, list: Taken[]): PoolWater {
  const g = w.gal / 10000, out = { ...w };
  if (g <= 0) return out;
  const amt = (k: DoseKey) => list.filter((d) => d.key === k).reduce((s, d) => s + d.amount / byStrength(k, d.strength), 0) / g; // por 10,000 galones, en la concentración de referencia
  const lin = (k: DoseKey) => (amt(k) / BP_FORMULA[k].amount) * BP_FORMULA[k].change;
  out.fc = w.fc + lin("chlorine");
  const acid = amt("acid"), soda = amt("soda_ash");
  if (acid > 0) { let lo = 5, hi = w.ph; for (let i = 0; i < 45; i++) { const m = (lo + hi) / 2; if (acidOz(w.ph, m, w.ta, w.cya, w.fc) > acid) lo = m; else hi = m; } out.ph = hi; out.ta = Math.max(0, w.ta - acid * ACID_PPM_PER_OZ); }
  else if (soda > 0) { let lo = w.ph, hi = 9.5; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (sodaAshOz(w.ph, m, w.ta, w.cya, w.fc) > soda) hi = m; else lo = m; } out.ph = lo; out.ta = w.ta + (soda / 16) * 11.3; }
  out.ta += lin("bicarb"); out.cya = w.cya + lin("cya"); out.ch = w.ch + lin("calcium");
  if (w.salt != null) out.salt = w.salt + lin("salt");
  return out;
}
export type Suggestion = { f: PoolFormula; amount: number; max: number | null; capped: boolean };
// measured: lo que se midió HOY. CYA, calcio y sal de otro mes sirven para la cuenta, pero nunca para volver a echar lo mismo.
export function visitPlan(w: PoolWater, measured: { cya: boolean; ch: boolean; salt: boolean }, r: PoolRanges, formulas: PoolFormula[]): Suggestion[] {
  const out: Suggestion[] = [];
  let ta = w.ta;
  for (const f of formulas) {
    if ((f.key === "cya" && !measured.cya) || (f.key === "calcium" && !measured.ch) || (f.key === "salt" && (!measured.salt || w.kind !== "salt"))) continue;
    if (f.key === "bicarb" && w.ta >= (f.when_at ?? r.ta.min) - near) continue;
    const d = formulaDose(f, f.key === "bicarb" ? { ...w, ta } : w, r);
    if (d.amount <= 0) continue;
    out.push({ f, amount: d.amount, max: d.max, capped: d.capped });
    if (f.key === "acid" || f.key === "soda_ash") ta = applyDoses(w, [{ key: f.key, amount: d.amount, strength: f.strength }]).ta;
  }
  return out;
}
export type ReadingKey = "fc" | "ph" | "ta" | "tempF" | "cya" | "ch" | "salt";
// -1 bajo, 1 alto, 0 bien. El cloro depende del CYA.
export function readingState(k: ReadingKey, v: number, ctx: { cya: number; kind: PoolKind }, r: PoolRanges = POOL_RANGES): -1 | 0 | 1 {
  if (k === "tempF") return 0;
  const [lo, hi] = k === "fc" ? [fcMinimum(ctx.cya, ctx.kind), r.fcMax] : [r[k].min, r[k].max];
  return v < lo - near ? -1 : v > hi + near ? 1 : 0;
}
export const visitFlags = (w: PoolWater, r: PoolRanges, taken: Taken[]): PoolFlag[] => {
  const has = (k: DoseKey) => taken.some((d) => d.key === k && d.amount > 0), f: PoolFlag[] = [];
  if (has("chlorine") && has("acid")) f.push("acid_and_chlorine");
  if (w.fc > r.fcMax + near) f.push("no_swim_chlorine");
  if (w.cya > r.cya.max + near) f.push("cya_high");
  if (w.ph >= 8.2 - near) f.push("ph_very_high");
  if (w.kind === "salt" && w.salt != null && w.salt > r.salt.max) f.push("drain_salt");
  return f;
};
