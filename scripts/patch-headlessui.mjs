// Paso 10.5d · Regla del sistema: TODO desplegable abre hacia ABAJO.
// Headless UI (anchor="bottom…") voltea la lista hacia arriba cuando no cabe abajo. Aquí se le quita esa vuelta
// (flip sin posiciones de respaldo) solo cuando se pidió "bottom"; la lista se ajusta al espacio de abajo
// y, en el celular, el campo sube solo (src/lib/dropdown-down.ts) para que quepa.
// Corre en postinstall y antes del build; si ya está aplicado no hace nada.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const dir = "node_modules/@headlessui/react/dist/";
const files = ["internal/floating.js", "headlessui.prod.cjs", "headlessui.dev.cjs"];
const re = /(\b[\w$]+) ?!== ?"selection" ?&& ?([\w$.]+)\(\{ ?padding(?::([\w$]+))? ?\}\)/g;
let done = 0;
for (const f of files) {
  const p = dir + f;
  if (!existsSync(p)) continue;
  const s = readFileSync(p, "utf8");
  if (s.includes(`==="bottom"?[]:void 0`)) { done++; continue; }
  const out = s.replace(re, (_m, side, flip, pad) => `${side}!=="selection"&&${flip}({padding:${pad ?? "padding"},fallbackPlacements:${side}==="bottom"?[]:void 0})`);
  if (out !== s) { writeFileSync(p, out); done++; }
}
console.log(`[patch-headlessui] dropdowns always open downward (${done} file${done === 1 ? "" : "s"})`);
