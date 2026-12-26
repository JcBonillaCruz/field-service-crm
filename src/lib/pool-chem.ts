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
