// Comprueba src/lib/pool-chem.ts contra valores publicados. Correr: node --experimental-strip-types scripts/check-pool-chem.mjs
import { acidOz, sodaAshOz, lsi, carbonateAlk, fcMinimum, poolDoses, PER_10K, ACID_PPM_PER_OZ } from "../src/lib/pool-chem.ts";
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
process.exit(bad ? 1 : 0);
