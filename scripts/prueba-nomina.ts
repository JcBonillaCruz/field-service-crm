// Prueba de la cuenta de nómina contra números hechos a mano.  npx esbuild scripts/prueba-nomina.ts --bundle --platform=node | node
import { dueFor, partOf, Due } from "../src/lib/payroll-net";
let bad = 0;
const eq = (name: string, got: unknown, want: unknown) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(ok ? "OK " : "MAL", name, ok ? "" : `salió ${JSON.stringify(got)} · a mano ${JSON.stringify(want)}`); };
const pct = (name: string, amount: number) => ({ name, kind: "percent" as const, amount }), fix = (name: string, amount: number) => ({ name, kind: "fixed" as const, amount });
const short = (d: Due) => [d.gross, d.withheld, d.damages, d.net];
const asPaid = (d: Due) => ({ gross: d.gross, amount: d.net, damages: d.damages, deductions: d.items, damage_lines: d.damageLines });
const ana = [pct("Seguro Social", 6.2), pct("Medicare", 1.45), fix("Retención federal", 223.5), fix("Seguro médico", 100)];
const base = { deductions: ana, charges: [], paid: [] };
const a = dueFor({ calculated: 1000, ...base });
eq("1,000 − 400 = 600", short(a), [1000, 400, 0, 600]);
eq("cada descuento", a.items.map((i) => i.amount), [62, 14.5, 223.5, 100]);
eq("pagado completo: nada pendiente", short(dueFor({ calculated: 1000, ...base, paid: [asPaid(a)] })), [0, 0, 0, 0]);
eq("cambiar el % después no abre deuda", short(dueFor({ calculated: 1000, charges: [], deductions: [pct("Seguro Social", 20)], paid: [asPaid(a)] })), [0, 0, 0, 0]);
const p1 = partOf(a, 300), p2 = dueFor({ calculated: 1000, ...base, paid: [asPaid(p1)] });
eq("parcial $300 de $600", short(p1), [500, 200, 0, 300]);
eq("lo que falta", short(p2), [500, 200, 0, 300]);
const q1 = partOf(a, 100.01), q2 = dueFor({ calculated: 1000, ...base, paid: [asPaid(q1)] });
eq("parcial disparejo: las dos partes suman igual", [q1.gross + q2.gross, +(q1.withheld + q2.withheld).toFixed(2), +(q1.net + q2.net).toFixed(2)], [1000, 400, 600]);
eq("con daño de $40", short(dueFor({ calculated: 1368, deductions: [pct("SS", 6.2), pct("Medicare", 1.45), fix("Federal", 95)], charges: [{ name: "Aspiradora", amount: 40 }], paid: [] })), [1368, 199.66, 40, 1128.34]);
eq("descuentos más grandes que el bruto", short(dueFor({ calculated: 100, ...base })), [100, 100, 0, 0]);
eq("subcontratista", short(dueFor({ calculated: 1200, deductions: [], charges: [], paid: [] })), [1200, 0, 0, 1200]);
eq("pago viejo (sin bruto guardado)", short(dueFor({ calculated: 1000, ...base, paid: [{ amount: 1000, gross: null }] })), [0, 0, 0, 0]);
let worst = 0;
for (let k = 0; k < 20000; k++) {
  const g = Math.round(Math.random() * 500000) / 100 + 1, d = dueFor({ calculated: g, deductions: [pct("SS", 6.2), pct("Medicare", 1.45), fix("F", Math.round(Math.random() * 9000) / 100)], charges: [{ name: "x", amount: 12.34 }], paid: [] });
  const x = partOf(d, Math.round(d.net * Math.random() * 100) / 100), y = dueFor({ calculated: g, deductions: [pct("SS", 6.2), pct("Medicare", 1.45), fix("F", d.items.find((i) => i.name === "F")?.rate ?? 0)], charges: [{ name: "x", amount: 12.34 }], paid: x.gross > 0 ? [asPaid(x)] : [] });
  for (const z of [d, x, y]) worst = Math.max(worst, Math.abs(z.gross - z.withheld - z.damages - z.net));
  worst = Math.max(worst, Math.abs(x.gross + y.gross - g), Math.abs(x.net + y.net - d.net));
}
eq("20,000 casos al azar cuadran (peor diferencia ≤ 2 centavos)", worst <= 0.021, true); console.log("   peor:", worst.toFixed(4));
console.log(bad ? `${bad} MAL` : "TODO BIEN"); process.exit(bad ? 1 : 0);
