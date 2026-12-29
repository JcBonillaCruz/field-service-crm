// Prueba de la cuenta de árboles: node --experimental-strip-types scripts/check-trees.mjs
import assert from "node:assert/strict";
import { EXAMPLE_PRICES as P, blankTree, quoteLines, quoteNotes, suggested, treeAmounts, treePrices, stumpPrice } from "../src/lib/trees.ts";
const tree = (o) => ({ ...blankTree(Math.random().toString(36)), ...o });
// La visita del diseño aprobado
const design = [tree({ name: "Encino", work: "remove", height: 45, dbh: 24, risks: ["house"], stump: true }), tree({ name: "Nogal", work: "trim", height: 35, dbh: 16, risks: ["wires"] }), tree({ name: "Crepe", work: "trim", height: 15, dbh: 6 })];
const v = { trees: design, days: 1, job_price: null, wood: "haul", loads: 2 };
assert.equal(suggested(P, design[0]), 920); assert.equal(suggested(P, design[1]), 565); assert.equal(suggested(P, design[2]), 200);
const q = quoteLines(P, v, "es");
assert.deepEqual(q.lines.map((l) => l.amount), [920, 120, 565, 200, 300]); assert.equal(q.total, 2105);
// Orillas de altura
for (const [h, a, b] of [[25, 200, 300], [26, 450, 300], [30, 450, 300], [31, 450, 800], [50, 450, 800], [51, 800, 800], [60, 800, 800], [61, 800, 1200], [80, 800, 1200], [81, 800, 2000]]) {
  assert.equal(suggested(P, tree({ work: "trim", height: h })), a, `podar ${h}`); assert.equal(suggested(P, tree({ work: "remove", height: h })), b, `quitar ${h}`);
}
assert.equal(stumpPrice(P, 24), 120); assert.equal(stumpPrice(P, 32), 160);
// Tocón: los riesgos no cuentan. Precio a mano manda, también $0
assert.equal(suggested(P, tree({ work: "stump", dbh: 32, risks: ["wires"] })), 160);
assert.deepEqual(treeAmounts(P, { ...v, trees: [tree({ price: 0 }), tree({ price: 77.5 })] }), [0, 77.5]);
// Un precio propio sin riesgos no se redondea
assert.equal(suggested({ ...P, trim: [203, 450, 800] }, tree({ height: 10 })), 203);
// Por día: siempre suma exacto
let seed = 7; const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
for (let k = 0; k < 5000; k++) {
  const p = { ...P, by: "day", day: rnd(3000), half: rnd(1500) }, days = rnd(9) / 2, trees = Array.from({ length: 1 + rnd(12) }, () => tree({ work: ["trim", "remove", "stump"][rnd(3)], height: rnd(120), dbh: rnd(60) }));
  const a = treeAmounts(p, { ...v, trees, days }), cut = a.filter((_, i) => trees[i].work !== "stump");
  assert.ok(a.every((x) => x >= 0));
  if (cut.length) assert.equal(cut.reduce((x, y) => x + y, 0), Math.floor(days) * p.day + (days % 1 ? p.half : 0));
}
// Por trabajo completo: un renglón, sin precios por árbol
const j = quoteLines({ ...P, by: "job" }, { ...v, job_price: 2500 }, "en");
assert.equal(j.lines.length, 1); assert.equal(j.total, 2500); assert.match(j.lines[0].description, /Haul away the wood \(2 truckloads\)/); assert.doesNotMatch(j.lines[0].description, /\$/);
assert.equal(quoteLines(P, { ...v, trees: [], loads: 0 }, "en").total, 0);
assert.deepEqual(treePrices({ by: "x", remove: [1, "", -3], risk: { house: 0 } }), { ...P, remove: [1, 800, 1200, 2000], risk: { ...P.risk, house: 0 } });
assert.equal(quoteNotes({ note: " Hola ", wood: "haul", permit: "no" }, "es"), "Hola");
assert.equal(quoteNotes({ note: null, wood: "firewood", permit: "yes" }, "en").split("\n").length, 2);
console.log("Árboles: todo bien");
