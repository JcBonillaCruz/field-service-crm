// Comprueba src/lib/pool-chem.ts contra valores publicados. Correr: node --experimental-strip-types scripts/check-pool-chem.mjs
import { acidOz, sodaAshOz, lsi, carbonateAlk, fcMinimum, poolDoses, PER_10K, ACID_PPM_PER_OZ, DOSE_KEYS, brightproFormula, formulaDose, formulaWarnings, applyDoses, visitPlan, mergeFormulas } from "../src/lib/pool-chem.ts";
let bad = 0;
const near = (name, got, want, tol) => { const ok = Math.abs(got - want) <= tol; if (!ok) bad++; console.log(ok ? "ok " : "MAL", name, "→", +got.toFixed(2), "publicado", want); };
const is = (name, ok) => { if (!ok) bad++; console.log(ok ? "ok " : "MAL", name); };
// Wojtowicz, tablas 3A/4A (onzas de ácido 31.45 %, 10,000 gal, bajar a 7.2)
for (const [ph, ta, cya, w] of [[8.2, 120, 50, 41.6], [8.2, 120, 100, 48.5], [8.2, 120, 150, 55.5], [8.2, 170, 100, 62.1], [7.8, 100, 50, 28.5]]) near(`acido ${ph}->7.2 TA${ta} CYA${cya}`, acidOz(ph, 7.2, ta, cya), w, w * 0.04);
// Wojtowicz, carbonato de sodio a 7.8 (TA 100, CYA 50)
for (const [ph, w] of [[7.2, 33.6], [7.4, 17.9], [7.5, 12.1], [7.6, 7.3]]) near(`carbonato ${ph}->7.8`, sodaAshOz(ph, 7.8, 100, 50), w, w * 0.12);
near("un cuarto de acido baja alcalinidad", 32 * ACID_PPM_PER_OZ, 12.5, 0.4);
// Orenda: pH 7.6, 84 °F, calcio 300, TA 90, CYA 60 → +0.02 (app) / 0.00 (a mano)
near("alcalinidad de carbonato", carbonateAlk(90, 60, 7.6), 70, 1);
near("LSI ejemplo Orenda", lsi({ ph: 7.6, ta: 90, cya: 60, ch: 300, tempF: 84, kind: "chlorine" }), 0.02, 0.05);
near("sal 0→3200 en 12,000 gal (Hayward: 320 lb)", 32 * PER_10K.saltLbPer100 * 1.2, 320, 1);
near("cloro minimo con CYA 40", fcMinimum(40, "chlorine"), 3, 0);
// Reglas de seguridad
const base = { gal: 18000, kind: "chlorine", tempF: 84, fc: 1, ph: 7.9, ta: 90, cya: 40, ch: 280 };
const r = poolDoses(base); console.log(JSON.stringify(r));
is("avisa no juntar cloro y acido", r.flags.includes("acid_and_chlorine"));
let over = 0, worse = 0, n = 0;
for (let ph = 6.8; ph <= 8.6; ph += 0.1) for (const ta of [40, 60, 80, 100, 140, 200]) for (const cya of [0, 20, 40, 60, 100]) for (const fc of [0, 1, 3, 6]) for (const kind of ["chlorine", "salt"]) {
  const x = poolDoses({ ...base, ph, ta, cya, fc, kind, salt: 2500, ch: 150 }); n++;
  for (const d of x.doses) { if (!Number.isFinite(d.amount) || d.amount < 0) worse++; if (d.key === "acid" && d.amount > 16 * 1.8 + 0.01) over++; if (d.key === "chlorine" && d.to > 4) over++; }
}
is(`${n} aguas distintas: ninguna pasa el tope de acido ni 4 ppm de cloro`, over === 0); is("ninguna dosis negativa o invalida", worse === 0);
// Fórmulas de cada compañía (Paso M.3a)
let dif = 0;
for (let ph = 6.8; ph <= 8.6; ph += 0.1) for (const v of [20, 60, 100, 300]) {
  const w = { ...base, ph, ta: 90, cya: v / 3, ch: v, fc: v / 60, kind: "salt", salt: v * 10 }, d = poolDoses(w).doses;
  for (const k of DOSE_KEYS.filter((x) => x !== "bicarb")) if (Math.abs((d.find((x) => x.key === k)?.amount ?? 0) - formulaDose(brightproFormula(k), w).amount) > 0.01) dif++;
}
is("las formulas de BrightPro dan lo mismo que la calculadora", dif === 0);
const mine = { ...brightproFormula("acid"), method: "fixed", data: { amount: 12, change: 0.2, per: 10000 } };
const m1 = formulaDose(mine, base); is("fija: 12 oz bajan 0.2 → 43 oz, tope 28", m1.raw === 43 && m1.amount === 28 && m1.capped);
const tab = { ...brightproFormula("acid"), method: "table", data: { table: [[7.8, 9], [8, 15], [8.2, 20], [8.4, 25]] } };
is("tabla: pH 7.9 → 12 oz por 10,000", formulaDose(tab, { ...base, gal: 10000 }).amount === 12);
is("tabla: arriba del ultimo renglon se queda en 25 y manda el tope", formulaDose(tab, { ...base, gal: 10000, ph: 9 }).raw === 25);
is("en rango no pide nada", formulaDose(mine, { ...base, ph: 7.5 }).amount === 0);
is("acido rebajado a la mitad: el doble", Math.abs(formulaDose({ ...brightproFormula("acid"), strength: 15.725 }, base).amount - 2 * formulaDose(brightproFormula("acid"), base).amount) <= 1);
is("propia por visita: 3 oz en 10,000", formulaDose({ ...mine, key: "custom", data: { amount: 3, per: 10000 }, max_day: null }, { ...base, gal: 20000 }).amount === 6);
is("avisa arriba de la etiqueta", formulaWarnings({ ...mine, max_day: 20 }).includes("over_label") && !formulaWarnings({ ...mine, max_day: 16 }).length);
// La visita (Paso M.3b)
let v1 = 0, v2 = 0, v3 = 0;
for (let ph = 6.8; ph <= 8.6; ph += 0.1) for (const ta of [40, 60, 90, 140]) for (const cya of [10, 40, 80]) for (const fc of [0, 1, 3, 6]) {
  const w = { ...base, ph, ta, cya, fc, ch: 150, kind: "salt", salt: 2500 }, ref = poolDoses(w), plan = visitPlan(w, { cya: true, ch: true, salt: true }, (await import("../src/lib/pool-chem.ts")).POOL_RANGES, mergeFormulas([], false));
  for (const d of ref.doses) if (Math.abs((plan.find((x) => x.f.key === d.key)?.amount ?? 0) - d.amount) > (d.unit === "lb" ? 0.51 : 1.01)) v1++;
  const a = applyDoses(w, plan.map((x) => ({ key: x.f.key, amount: x.amount, strength: x.f.strength })));
  if (Math.abs(a.ph - ref.after.ph) > 0.12 || Math.abs(a.fc - ref.after.fc) > 0.15) v2++;
  if (visitPlan(w, { cya: false, ch: false, salt: false }, (await import("../src/lib/pool-chem.ts")).POOL_RANGES, mergeFormulas([], false)).some((x) => ["cya", "calcium", "salt"].includes(x.f.key))) v3++;
}
is("visita: mismas dosis que la calculadora", v1 === 0); is("visita: el agua queda donde se espera", v2 === 0); is("visita: no repite CYA, calcio ni sal si no se midieron hoy", v3 === 0);
console.log("carbonato 7.2->7.4:", sodaAshOz(7.2, 7.4, 90, 40).toFixed(1), "acido 7.8->7.6:", acidOz(7.8, 7.6, 90, 40).toFixed(1));
process.exit(bad ? 1 : 0);
