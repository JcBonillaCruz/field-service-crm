import QRCode from "qrcode";
// @ts-expect-error módulo interno sin tipos (tablas de corrección de errores)
import ECCode from "qrcode/lib/core/error-correction-code";
// @ts-expect-error módulo interno sin tipos
import QRUtils from "qrcode/lib/core/utils";

/* =====================================================================
   Diseños de código QR: cuerpo (módulos), marco del ojo, centro del ojo
   y marcos con texto. Todo se arma como SVG puro (vector).
   ===================================================================== */

// ---------- Ayudantes de formas ----------
const f = (v: number) => +v.toFixed(3);
const circle = (cx: number, cy: number, r: number) => `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)}Z`;
// Círculo dibujado al revés (sirve para hacer huecos/anillos con relleno normal)
const circleR = (cx: number, cy: number, r: number) => `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 1 ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 1 ${f(cx - r)} ${f(cy)}Z`;
// Rectángulo al revés (hueco)
const rectR = (x: number, y: number, w: number, h: number) => `M${f(x)} ${f(y)}V${f(y + h)}H${f(x + w)}V${f(y)}Z`;
const rect = (x: number, y: number, w: number, h: number) => `M${f(x)} ${f(y)}H${f(x + w)}V${f(y + h)}H${f(x)}Z`;
// Rectángulo con radio distinto en cada esquina [arriba-izq, arriba-der, abajo-der, abajo-izq]
function rr4(x: number, y: number, w: number, h: number, tl: number, tr: number, br: number, bl: number) {
  const m = Math.min(w, h) / 2; tl = Math.min(tl, m); tr = Math.min(tr, m); br = Math.min(br, m); bl = Math.min(bl, m);
  return `M${f(x + tl)} ${f(y)}H${f(x + w - tr)}Q${f(x + w)} ${f(y)} ${f(x + w)} ${f(y + tr)}V${f(y + h - br)}Q${f(x + w)} ${f(y + h)} ${f(x + w - br)} ${f(y + h)}H${f(x + bl)}Q${f(x)} ${f(y + h)} ${f(x)} ${f(y + h - bl)}V${f(y + tl)}Q${f(x)} ${f(y)} ${f(x + tl)} ${f(y)}Z`;
}
const rr = (x: number, y: number, w: number, h: number, r: number) => rr4(x, y, w, h, r, r, r, r);
// Esquinas con curva más suave (tipo iPhone) usando curvas cúbicas
function squircle(x: number, y: number, s: number, k = 0.42) {
  const r = s * k, c = r * 0.1;
  return `M${f(x + r)} ${f(y)}H${f(x + s - r)}C${f(x + s - c)} ${f(y)} ${f(x + s)} ${f(y + c)} ${f(x + s)} ${f(y + r)}V${f(y + s - r)}C${f(x + s)} ${f(y + s - c)} ${f(x + s - c)} ${f(y + s)} ${f(x + s - r)} ${f(y + s)}H${f(x + r)}C${f(x + c)} ${f(y + s)} ${f(x)} ${f(y + s - c)} ${f(x)} ${f(y + s - r)}V${f(y + r)}C${f(x)} ${f(y + c)} ${f(x + c)} ${f(y)} ${f(x + r)} ${f(y)}Z`;
}
function poly(cx: number, cy: number, n: number, r: number, rot = -Math.PI / 2) {
  let d = "";
  for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n + rot; d += `${i ? "L" : "M"}${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`; }
  return d + "Z";
}
function star(cx: number, cy: number, R: number, r: number, n: number, rot = -Math.PI / 2) {
  let d = "";
  for (let i = 0; i < n * 2; i++) { const a = (Math.PI / n) * i + rot; const k = i % 2 ? r : R; d += `${i ? "L" : "M"}${f(cx + k * Math.cos(a))} ${f(cy + k * Math.sin(a))}`; }
  return d + "Z";
}
// Destello de 4 puntas con lados curvos
const sparkle = (cx: number, cy: number, R: number, k = 0.18) =>
  `M${f(cx)} ${f(cy - R)}Q${f(cx + R * k)} ${f(cy - R * k)} ${f(cx + R)} ${f(cy)}Q${f(cx + R * k)} ${f(cy + R * k)} ${f(cx)} ${f(cy + R)}Q${f(cx - R * k)} ${f(cy + R * k)} ${f(cx - R)} ${f(cy)}Q${f(cx - R * k)} ${f(cy - R * k)} ${f(cx)} ${f(cy - R)}Z`;
const chamfer = (x: number, y: number, s: number, c: number) =>
  `M${f(x + c)} ${f(y)}H${f(x + s - c)}L${f(x + s)} ${f(y + c)}V${f(y + s - c)}L${f(x + s - c)} ${f(y + s)}H${f(x + c)}L${f(x)} ${f(y + s - c)}V${f(y + c)}Z`;
const plusShape = (x: number, y: number, s: number, t: number) => {
  const a = x + (s - t) / 2, b = a + t, c = y + (s - t) / 2, d = c + t;
  return `M${f(a)} ${f(y)}H${f(b)}V${f(c)}H${f(x + s)}V${f(d)}H${f(b)}V${f(y + s)}H${f(a)}V${f(d)}H${f(x)}V${f(c)}H${f(a)}Z`;
};
const roundPlus = (x: number, y: number, s: number, t: number) => rr(x + (s - t) / 2, y, t, s, t / 2) + rr(x, y + (s - t) / 2, s, t, t / 2);
const xShape = (x: number, y: number, s: number, t: number) => {
  const k = t / Math.SQRT2, m = s / 2;
  return `M${f(x + k)} ${f(y)}L${f(x + m)} ${f(y + m - k)}L${f(x + s - k)} ${f(y)}L${f(x + s)} ${f(y + k)}L${f(x + m + k)} ${f(y + m)}L${f(x + s)} ${f(y + s - k)}L${f(x + s - k)} ${f(y + s)}L${f(x + m)} ${f(y + m + k)}L${f(x + k)} ${f(y + s)}L${f(x)} ${f(y + s - k)}L${f(x + m - k)} ${f(y + m)}L${f(x)} ${f(y + k)}Z`;
};
const heart = (x: number, y: number, s: number) => {
  const X = (v: number) => f(x + v * s), Y = (v: number) => f(y + v * s);
  return `M${X(0.5)} ${Y(0.92)}C${X(0.14)} ${Y(0.66)} ${X(0)} ${Y(0.46)} ${X(0)} ${Y(0.3)}C${X(0)} ${Y(0.12)} ${X(0.14)} ${Y(0.02)} ${X(0.28)} ${Y(0.02)}C${X(0.38)} ${Y(0.02)} ${X(0.46)} ${Y(0.08)} ${X(0.5)} ${Y(0.17)}C${X(0.54)} ${Y(0.08)} ${X(0.62)} ${Y(0.02)} ${X(0.72)} ${Y(0.02)}C${X(0.86)} ${Y(0.02)} ${X(1)} ${Y(0.12)} ${X(1)} ${Y(0.3)}C${X(1)} ${Y(0.46)} ${X(0.86)} ${Y(0.66)} ${X(0.5)} ${Y(0.92)}Z`;
};
const roundDiamond = (cx: number, cy: number, R: number, k = 0.22) => {
  const a = R * k;
  return `M${f(cx - a)} ${f(cy - R + a)}Q${f(cx)} ${f(cy - R)} ${f(cx + a)} ${f(cy - R + a)}L${f(cx + R - a)} ${f(cy - a)}Q${f(cx + R)} ${f(cy)} ${f(cx + R - a)} ${f(cy + a)}L${f(cx + a)} ${f(cy + R - a)}Q${f(cx)} ${f(cy + R)} ${f(cx - a)} ${f(cy + R - a)}L${f(cx - R + a)} ${f(cy + a)}Q${f(cx - R)} ${f(cy)} ${f(cx - R + a)} ${f(cy - a)}Z`;
};
const shield = (x: number, y: number, w: number, h: number) =>
  `M${f(x)} ${f(y)}H${f(x + w)}V${f(y + h * 0.55)}Q${f(x + w)} ${f(y + h)} ${f(x + w / 2)} ${f(y + h)}Q${f(x)} ${f(y + h)} ${f(x)} ${f(y + h * 0.55)}Z`;
const dotsGrid = (x: number, y: number, s: number, n: number, k = 0.42) => {
  let d = ""; const step = s / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d += circle(x + step * (j + 0.5), y + step * (i + 0.5), step * k);
  return d;
};

// Mueve y escala un trazo (solo comandos absolutos) para dibujar todo el código en un solo <path>
function placePath(d: string, ox: number, oy: number, k: number) {
  const tok = d.match(/[MLHVQCAZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
  let out = "", cmd = "", i = 0;
  const num = () => Number(tok[i++]);
  const X = (v: number) => +(v * k + ox).toFixed(2), Y = (v: number) => +(v * k + oy).toFixed(2);
  while (i < tok.length) {
    if (/[A-Z]/i.test(tok[i])) { cmd = tok[i++].toUpperCase(); out += cmd; if (cmd === "Z") continue; }
    if (cmd === "H") out += `${X(num())} `;
    else if (cmd === "V") out += `${Y(num())} `;
    else if (cmd === "A") { const rx = num() * k, ry = num() * k, rot = num(), la = num(), sw = num(); out += `${+rx.toFixed(2)} ${+ry.toFixed(2)} ${rot} ${la} ${sw} ${X(num())} ${Y(num())} `; }
    else if (cmd === "Q") out += `${X(num())} ${Y(num())} ${X(num())} ${Y(num())} `;
    else if (cmd === "C") out += `${X(num())} ${Y(num())} ${X(num())} ${Y(num())} ${X(num())} ${Y(num())} `;
    else out += `${X(num())} ${Y(num())} `; // M, L
  }
  return out;
}

/* =====================================================================
   Paso QR.7 · ESCANEO SEGURO A DISTANCIA
   Cada forma se probó con lectores reales (zxing, el de Android) simulando una cámara
   lejos, borrosa, con poca luz y con compresión. Solo quedan las formas que se leen desde
   la misma distancia que el cuadro clásico. Las que fallaban (estrellas y rombos en el ojo,
   pastillas, líneas, puntos chicos…) se quitaron; los diseños viejos que las usaban se
   dibujan con la forma segura más parecida (ALIAS).
   ===================================================================== */
const ALIAS: Record<"body" | "frame" | "inner", Record<string, string>> = {
  body: { smooth: "smooth-soft", hlines: "smooth-soft", "hlines-thin": "smooth-soft", vlines: "smooth-soft", "vlines-thin": "smooth-soft", hpill: "smooth-soft", vpill: "smooth-soft",
    dot: "circle", "dot-sm": "circle", flower: "circle", mosaic: "rounded-sm", "square-sm": "rounded-sm", diamond: "rounded", "diamond-round": "rounded", "diamond-sm": "rounded", kite: "rounded" },
  frame: { circle: "rounded-lg", pillow: "rounded-lg", "thick-round": "rounded", "squircle-bold": "squircle", chamfer: "rounded-xs", "one-cut": "one-corner", hexagon: "rounded-xs", octagon: "rounded-xs", drop: "leaf-l", "drop-in": "leaf-r" },
  inner: { "circle-sm": "circle", "rounded-sm": "rounded", "square-sm": "square", "pill-v": "rounded", "diamond-round": "rounded-lg", "diamond-sm": "rounded-lg", diamond: "rounded-lg" },
};
const pick = <T,>(map: Record<string, T>, kind: keyof typeof ALIAS, key: string, def: string): T => map[key] ?? map[ALIAS[kind][key] ?? def] ?? map[def];

/* ===================== CUERPO (cada módulo en un cuadrito 0–1) ===================== */
export type Nb = { t: boolean; r: boolean; b: boolean; l: boolean };
export type BodyShape = { label: string; d?: string; fn?: (n: Nb) => string };
// Estilos "conectados": redondean solo las esquinas que no tocan a un vecino
const joined = (r: number, only?: "classy" | "classy2") => (n: Nb) => {
  const tl = !n.t && !n.l && only !== "classy2" ? r : 0, tr = !n.t && !n.r && only !== "classy" ? r : 0;
  const br = !n.b && !n.r && only !== "classy2" ? r : 0, bl = !n.b && !n.l && only !== "classy" ? r : 0;
  return rr4(0, 0, 1.01, 1.01, tl, tr, br, bl);
};
const vline = (w: number) => (n: Nb) => { const x = (1 - w) / 2, r = w / 2; return rr4(x, 0, w, 1.01, n.t ? 0 : r, n.t ? 0 : r, n.b ? 0 : r, n.b ? 0 : r); };
const hline = (h: number) => (n: Nb) => { const y = (1 - h) / 2, r = h / 2; return rr4(0, y, 1.01, h, n.l ? 0 : r, n.r ? 0 : r, n.r ? 0 : r, n.l ? 0 : r); };

export const BODY: Record<string, BodyShape> = {
  square: { label: "Square", d: rect(0, 0, 1.02, 1.02) },
  "smooth-soft": { label: "Soft liquid", fn: joined(0.3) },
  classy: { label: "Classy", fn: joined(0.5, "classy") },
  "classy-2": { label: "Classy 2", fn: joined(0.5, "classy2") },
  rounded: { label: "Rounded", d: rr(0.05, 0.05, 0.9, 0.9, 0.3) },
  "rounded-sm": { label: "Slightly rounded", d: rr(0.04, 0.04, 0.92, 0.92, 0.16) },
  squircle: { label: "Squircle", d: squircle(0.06, 0.06, 0.88) },
  circle: { label: "Circle", d: circle(0.5, 0.5, 0.5) },
  hexagon: { label: "Hexagon", d: poly(0.5, 0.5, 6, 0.54, 0) },
  "hexagon-v": { label: "Hexagon 2", d: poly(0.5, 0.5, 6, 0.54) },
  octagon: { label: "Octagon", d: poly(0.5, 0.5, 8, 0.54, Math.PI / 8) },
  chamfer: { label: "Cut corners", d: chamfer(0.03, 0.03, 0.94, 0.26) },
  leaf: { label: "Leaf", d: rr4(0, 0, 1, 1, 0.5, 0, 0.5, 0) },
  "leaf-2": { label: "Leaf 2", d: rr4(0, 0, 1, 1, 0, 0.5, 0, 0.5) },
  drop: { label: "Drop", d: rr4(0.04, 0.04, 0.92, 0.92, 0.46, 0.46, 0, 0.46) },
  shield: { label: "Shield", d: shield(0.06, 0.04, 0.88, 0.92) },
  // Paso QR.1: 6 diseños nuevos
  pebble: { label: "Pebble", d: rr4(0.04, 0.04, 0.92, 0.92, 0.46, 0.14, 0.46, 0.14) },
};

// Patrón de muestra para dibujar la vista previa de cada cuerpo
export const BODY_SAMPLE = ["10110", "11010", "01111", "10101", "11001"];
export function bodyPreviewPath(key: string) {
  const sh = BODY[key] ?? BODY.square, g = BODY_SAMPLE;
  const on = (r: number, c: number) => g[r]?.[c] === "1";
  let d = "";
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
    if (!on(r, c)) continue;
    const base = sh.fn ? sh.fn({ t: on(r - 1, c), r: on(r, c + 1), b: on(r + 1, c), l: on(r, c - 1) }) : sh.d!;
    d += placePath(base, c, r, 1);
  }
  return d;
}

/* ===================== MARCO DEL OJO (7×7 con hueco, evenodd) ===================== */
const ring = (outer: string, inner: string) => outer + inner;
const dotsRing = () => { let d = ""; for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) if (i === 0 || j === 0 || i === 6 || j === 6) d += circle(j + 0.5, i + 0.5, 0.46); return d; };
const dotsCircle = () => { let d = ""; for (let i = 0; i < 18; i++) { const a = (2 * Math.PI * i) / 18; d += circle(3.5 + 3 * Math.cos(a), 3.5 + 3 * Math.sin(a), 0.5); } return d; };
const dashes = () => {
  let d = "";
  for (const [x, y, w, h] of [[0, 0, 2.2, 1], [2.6, 0, 1.8, 1], [4.8, 0, 2.2, 1], [0, 6, 2.2, 1], [2.6, 6, 1.8, 1], [4.8, 6, 2.2, 1], [0, 1.4, 1, 1.6], [0, 4, 1, 1.6], [6, 1.4, 1, 1.6], [6, 4, 1, 1.6]] as const) d += rect(x, y, w, h);
  return d;
};
const brackets = (rad: number) => {
  const L = 2.7, t = 1;
  const pts = (d: string, rot: number) => {
    // rota alrededor del centro del ojo: (x,y) -> rotado
    const a = (rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
    return d.replace(/(-?\d*\.?\d+) (-?\d*\.?\d+)/g, (_, X, Y) => { const x = +X - 3.5, y = +Y - 3.5; return `${f(x * cs - y * sn + 3.5)} ${f(x * sn + y * cs + 3.5)}`; });
  };
  const base = rad ? `M0 ${L}L0 ${rad}Q0 0 ${rad} 0L${L} 0L${L} ${t}L${t + 0.4} ${t}Q${t} ${t} ${t} ${t + 0.4}L${t} ${L}Z` : `M0 0L${L} 0L${L} ${t}L${t} ${t}L${t} ${L}L0 ${L}Z`;
  return [0, 90, 180, 270].map((r) => pts(base, r)).join("");
};

export const EYE_FRAME: Record<string, { label: string; d: string }> = {
  square: { label: "Square", d: ring(rect(0, 0, 7, 7), rect(1, 1, 5, 5)) },
  "rounded-xs": { label: "Soft square", d: ring(rr(0, 0, 7, 7, 0.9), rr(1, 1, 5, 5, 0.4)) },
  rounded: { label: "Rounded", d: ring(rr(0, 0, 7, 7, 2), rr(1, 1, 5, 5, 1.3)) },
  "rounded-lg": { label: "Extra round", d: ring(rr(0, 0, 7, 7, 2.9), rr(1, 1, 5, 5, 2)) },
  squircle: { label: "Squircle", d: ring(squircle(0, 0, 7, 0.46), squircle(1, 1, 5, 0.4)) },
  thick: { label: "Bold square", d: ring(rect(0, 0, 7, 7), rect(1.3, 1.3, 4.4, 4.4)) },
  "leaf-l": { label: "Leaf", d: ring(rr4(0, 0, 7, 7, 3, 0, 3, 0), rr4(1, 1, 5, 5, 2.1, 0, 2.1, 0)) },
  "leaf-r": { label: "Leaf 2", d: ring(rr4(0, 0, 7, 7, 0, 3, 0, 3), rr4(1, 1, 5, 5, 0, 2.1, 0, 2.1)) },
  "one-corner": { label: "One round corner", d: ring(rr4(0, 0, 7, 7, 3, 0, 0, 0), rr4(1, 1, 5, 5, 2.1, 0, 0, 0)) },
  shield: { label: "Shield", d: ring(shield(0, 0, 7, 7), shield(1, 1, 5, 5)) },
  "sq-round-in": { label: "Square + round", d: ring(rect(0, 0, 7, 7), rr(1, 1, 5, 5, 1.8)) },
  // Paso QR.1: 10 diseños nuevos
  tiles: { label: "Tile ring", d: (() => { let d = ""; for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) if (i === 0 || j === 0 || i === 6 || j === 6) d += rr(j + 0.06, i + 0.06, 0.88, 0.88, 0.22); return d; })() },
};

/* ===================== CENTRO DEL OJO (3×3) ===================== */
export const EYE_INNER: Record<string, { label: string; d: string; fit?: number }> = {
  square: { label: "Square", d: rect(0, 0, 3, 3) },
  "rounded-xs": { label: "Soft square", d: rr(0, 0, 3, 3, 0.4) },
  rounded: { label: "Rounded", d: rr(0, 0, 3, 3, 0.85) },
  "rounded-lg": { label: "Extra round", d: rr(0, 0, 3, 3, 1.2) },
  squircle: { label: "Squircle", d: squircle(0, 0, 3, 0.46) },
  circle: { label: "Circle", d: circle(1.5, 1.5, 1.5) },
  "leaf-l": { label: "Leaf", d: rr4(0, 0, 3, 3, 1.4, 0, 1.4, 0) },
  "leaf-r": { label: "Leaf 2", d: rr4(0, 0, 3, 3, 0, 1.4, 0, 1.4) },
  drop: { label: "Drop", d: rr4(0, 0, 3, 3, 1.45, 1.45, 0, 1.45) },
  "drop-in": { label: "Drop 2", d: rr4(0, 0, 3, 3, 1.45, 1.45, 1.45, 0) },
  "one-corner": { label: "One round corner", d: rr4(0, 0, 3, 3, 1.4, 0, 0, 0) },
  chamfer: { label: "Cut corners", d: chamfer(0, 0, 3, 0.8) },
  octagon: { label: "Octagon", d: poly(1.5, 1.5, 8, 1.62, Math.PI / 8) },
  hexagon: { label: "Hexagon", d: poly(1.5, 1.5, 6, 1.62, 0) },
  shield: { label: "Shield", d: shield(0.1, 0, 2.8, 3) },
  // Paso QR.1: 10 diseños nuevos (todos centrados en el cuadro 3×3, así se ven derechos en los tres ojos)
  pentagon: { label: "Pentagon", d: poly(1.5, 1.6, 5, 1.62) },
  // Paso QR.7c: la estrella de Texas en los ojos se probó y NO se lee en ningún tamaño → no se agrega.
};

/* ===================== MARCOS CON TEXTO ===================== */
export const FRAMES: Record<string, { label: string }> = {
  none: { label: "No frame" },
  // Paso QR.7: marcos sin texto (el marco va FUERA de la zona blanca, nunca pegado al código)
  stars: { label: "Stars frame" },
  star1: { label: "One star frame" },
  texas: { label: "Texas star frame" },
  "texas-solo": { label: "Lone star frame" },
  line: { label: "Plain frame" },
  bottom: { label: "Banner below" },
  top: { label: "Banner above" },
  thick: { label: "Bold frame" },
  outline: { label: "Outline + text" },
  pill: { label: "Pill label" },
  cta: { label: "Button" },
  bubble: { label: "Bubble above" },
  "bubble-below": { label: "Bubble below" },
  "tab-bottom": { label: "Tab below" },
  "tab-top": { label: "Tab above" },
  ribbon: { label: "Ribbon" },
  sticker: { label: "Sticker" },
  badge: { label: "Round badge" },
  pin: { label: "Map pin" },
  phone: { label: "Phone" },
  browser: { label: "Browser" },
  clipboard: { label: "Clipboard" },
  polaroid: { label: "Polaroid" },
  stamp: { label: "Stamp" },
  double: { label: "Double line" },
  corners: { label: "Corner accents" },
  brackets: { label: "Scan corners" },
  ticket: { label: "Dashed ticket" },
  header: { label: "Title on top" },
  side: { label: "Side label" },
  arrow: { label: "Arrows" },
  underline: { label: "Underlined" },
  minimal: { label: "Text only" },
  // Paso QR.1: 15 marcos nuevos más creativos
  "arrow-right": { label: "Big title + arrow" },
  "arrow-left": { label: "Arrow on the left" },
  "arrow-down": { label: "Title + down arrow" },
  "cta-top": { label: "Button above" },
  gift: { label: "Gift box" },
  bag: { label: "Shopping bag" },
  house: { label: "House" },
  van: { label: "Service van" },
  envelope: { label: "Envelope" },
  tag: { label: "Price tag" },
  chat: { label: "Chat bubble" },
  seal: { label: "Star seal" },
  "round-text": { label: "Round text" },
  awning: { label: "Storefront" },
  "id-card": { label: "ID badge" },
};

export type QrOptions = {
  text: string; ec: "L" | "M" | "Q" | "H"; margin: number;
  body: string; eyeFrame: string; eyeInner: string;
  fg: string; bg: string; eyeFrameColor: string; eyeInnerColor: string; transparent: boolean;
  gradient: "none" | "linear" | "radial"; fg2: string; gradientAngle: number;
  logo: string | null; logoSize: number; logoPad: number; logoRadius: number; logoBg: boolean;
  frame: string; frameText: string; frameColor: string; frameTextColor: string; radius: number;
  // Paso QR.1 (opcionales para que los diseños viejos sigan funcionando)
  eyeRot?: number; // giro del centro del ojo (los tres a la vez), en grados
  eyeRotEach?: [number, number, number]; // ajuste fino de cada ojo: arriba-izq, arriba-der, abajo-izq
  eyeFollow?: boolean; // el centro gira junto con el marco de cada esquina (como antes)
  logoStyle?: "none" | "card" | "plate" | "border" | "shadow" | "glow"; // contenedor del logo ("card" = tarjeta blanca con borde y sombra suaves)
  logoFill?: "white" | "none"; // Paso QR.2: fondo blanco detrás del logo o transparente
  logoBorder?: string; // color del borde del contenedor
  logoRound?: number; // esquinas redondeadas de la imagen del logo (0–1)
  starColor?: string; // Paso QR.7: color de las estrellas del marco (aquí sí van los colores claros de la marca)
  ringColor?: string; // Paso QR.7h: color solo del círculo del "Marco estrella de Texas" (vacío = color del marco)
};
// Marcos que no llevan texto
export const FRAMES_NO_TEXT = new Set(["none", "stars", "star1", "line", "texas", "texas-solo"]);
export const FRAMES_WITH_STARS = new Set(["stars", "star1", "texas", "texas-solo"]);

// Estilo del contenedor del logo (los diseños viejos solo tenían "placa blanca sí/no")
export const logoStyleOf = (o: Pick<QrOptions, "logoStyle" | "logoBg">) => o.logoStyle ?? (o.logoBg ? "plate" : "none");

const xml = (s: string) => s.replace(/[<>&"]/g, (m) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[m]!));

// ¿El punto (px,py) cae dentro del rectángulo redondeado?
function inRound(px: number, py: number, x: number, y: number, w: number, h: number, r: number) {
  if (px < x || px > x + w || py < y || py > y + h) return false;
  const dx = Math.max(x + r - px, 0, px - (x + w - r)), dy = Math.max(y + r - py, 0, py - (y + h - r));
  return dx * dx + dy * dy <= r * r;
}

// =====================================================================
// GARANTÍA DE ESCANEO con logo.
// El logo tapa módulos del código. Cada pedazo de información (codeword) pertenece a un
// "bloque" y cada bloque solo aguanta cierta cantidad de daño. Aquí calculamos EXACTAMENTE
// cuántos codewords tapa el logo en cada bloque y, si alguno se pasa del límite seguro,
// achicamos primero el espacio blanco y luego el logo hasta que el código sí se pueda leer.
// =====================================================================
type QrLike = { modules: { size: number; get: (r: number, c: number) => number; isReserved?: (r: number, c: number) => boolean | number }; version: number; errorCorrectionLevel: unknown };
function codewordBlocks(qr: QrLike) {
  const n = qr.modules.size, mods = qr.modules;
  const total: number = QRUtils.getSymbolTotalCodewords(qr.version);
  const ecTotal: number = ECCode.getTotalCodewordsCount(qr.version, qr.errorCorrectionLevel);
  const nb: number = ECCode.getBlocksCount(qr.version, qr.errorCorrectionLevel);
  const ecPer = ecTotal / nb, dataTotal = total - ecTotal;
  const g2 = dataTotal % nb, d1 = Math.floor(dataTotal / nb);
  const dataLen = (b: number) => (b < nb - g2 ? d1 : d1 + 1);
  // codeword -> bloque (orden intercalado del estándar)
  const blockOf: number[] = [];
  for (let i = 0; i <= d1; i++) for (let b = 0; b < nb; b++) if (i < dataLen(b)) blockOf.push(b);
  for (let i = 0; i < ecPer; i++) for (let b = 0; b < nb; b++) blockOf.push(b);
  // módulo -> codeword (mismo recorrido en zigzag con el que se dibuja el código)
  const cwAt = new Int32Array(n * n).fill(-1);
  let bit = 0, row = n - 1, inc = -1;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (;;) {
      for (let c = 0; c < 2; c++) {
        if (!mods.isReserved?.(row, col - c)) { const k = bit >> 3; if (k < total) cwAt[row * n + col - c] = k; bit++; }
      }
      row += inc;
      if (row < 0 || row >= n) { row -= inc; inc = -inc; break; }
    }
  }
  return { n, nb, ecPer, blockOf, cwAt };
}
// ¿El área tapada deja el código legible? (margen de seguridad: 75% de lo que cada bloque puede corregir)
function logoIsSafe(map: ReturnType<typeof codewordBlocks>, covered: (r: number, c: number) => boolean) {
  const hit = new Set<number>();
  for (let r = 0; r < map.n; r++) for (let c = 0; c < map.n; c++) { const k = map.cwAt[r * map.n + c]; if (k >= 0 && covered(r, c)) hit.add(k); }
  const per = new Array(map.nb).fill(0);
  hit.forEach((k) => { per[map.blockOf[k]]++; });
  const limit = Math.floor((map.ecPer / 2) * 0.75);
  return Math.max(...per) <= limit;
}
// Medidas finales del logo (en módulos) ya ajustadas para que el código siempre escanee
export function fitLogo(qr: QrLike, size: number, pad: number, radius: number) {
  const n = qr.modules.size;
  let map: ReturnType<typeof codewordBlocks> | null = null;
  try { map = codewordBlocks(qr); } catch { map = null; }
  let lm = Math.max(3, Math.round(n * size)), p = pad;
  const asked = { lm, p };
  for (let guard = 0; guard < 120; guard++) {
    const lo = (n - lm) / 2, bx = lo - p, bs = lm + p * 2, pr = (bs * Math.min(1, Math.max(0, radius))) / 2, g = 0.2;
    const covered = (r: number, c: number) => inRound(c + 0.5, r + 0.5, bx - g, bx - g, bs + 2 * g, bs + 2 * g, pr + g);
    if (!map || logoIsSafe(map, covered) || (p === 0 && lm <= 3)) return { lm, pad: p, lo, bx, bs, pr, covered, reduced: lm !== asked.lm || p !== asked.p };
    if (p > 0) p = Math.max(0, p - 0.5); else lm -= 1;
  }
  const lo = (n - lm) / 2;
  return { lm, pad: p, lo, bx: lo - p, bs: lm + 2 * p, pr: 0, covered: () => false, reduced: true };
}
// =====================================================================
// Paso QR.7 · Motor de escaneo seguro (se aplica SIEMPRE, sin avisos al usuario)
// =====================================================================
// Zona blanca mínima alrededor del código: 4 cuadritos (lo que pide el estándar)
export const MIN_MARGIN = 4;
// Nivel de corrección automático: menos cuadritos = cuadritos más grandes = se lee de más lejos.
//   Sin logo: M (15%, aguanta polvo y rayones). Con logo: Q (25%) y el logo se ajusta solo para que quepa.
//   (Antes con logo era H: el código salía más denso y se leía de más cerca.)
export const autoEc = (o: Pick<QrOptions, "logo">): "M" | "Q" => (o.logo ? "Q" : "M");
// Enlaces web más cortos para el código: "https://misitio.com" → "HTTPS://MISITIO.COM".
// La parte "https://dominio" no distingue mayúsculas, y en mayúsculas el código usa el modo
// alfanumérico (más compacto) → menos cuadritos. La ruta (después del dominio) no se toca,
// salvo el enlace corto de BrightPro (/q/código), que también acepta mayúsculas (/Q/CÓDIGO).
export function compactText(text: string) {
  const m = /^(https?):\/\/([a-z0-9.-]+(?::\d+)?)(\/.*)?$/i.exec(text.trim());
  if (!m) return text;
  let path = m[3] ?? "";
  if (path === "/") path = "";
  if (/^\/q\/[a-z0-9]+$/i.test(path)) path = path.toUpperCase();
  return `${m[1].toUpperCase()}://${m[2].toUpperCase()}${path}`;
}
// Contraste (como lo mide la cámara al pasar la foto a blanco y negro)
const rgbOf = (hex: string) => { const h = (hex || "#000000").replace("#", ""); const n = parseInt((h.length === 3 ? h.split("").map((c) => c + c).join("") : h).padEnd(6, "0").slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lumOf = (rgb: number[]) => { const c = rgb.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contrastOf = (a: string, b: string) => { const x = lumOf(rgbOf(a)), y = lumOf(rgbOf(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const toHex = (rgb: number[]) => "#" + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
// Oscurece un color (mismo tono) solo lo necesario para que la cámara lo vea oscuro
function darkEnough(hex: string, bg: string, min: number) {
  if (contrastOf(hex, bg) >= min) return hex;
  const rgb = rgbOf(hex);
  for (let k = 0.95; k > 0; k -= 0.05) { const c = toHex(rgb.map((v) => v * k)); if (contrastOf(c, bg) >= min) return c; }
  return "#000000";
}
export const MIN_CONTRAST = 3.2;
// Colores que de verdad se dibujan en el código. Los colores claros (como el amarillo) van en el
// logo o en las estrellas del marco; en los ojos se usa el color oscuro del código.
export function scanColors(o: Pick<QrOptions, "fg" | "fg2" | "bg" | "transparent" | "eyeFrameColor" | "eyeInnerColor">) {
  const base = o.transparent ? "#ffffff" : contrastOf(o.bg, "#000000") >= contrastOf(o.bg, "#ffffff") ? o.bg : "#ffffff"; // fondo siempre claro
  const fg = darkEnough(o.fg, base, MIN_CONTRAST), fg2 = darkEnough(o.fg2, base, MIN_CONTRAST);
  const eyeFrame = contrastOf(o.eyeFrameColor, base) >= MIN_CONTRAST ? o.eyeFrameColor : fg;
  const eyeInner = contrastOf(o.eyeInnerColor, base) >= MIN_CONTRAST ? o.eyeInnerColor : eyeFrame;
  return { bg: base, fg, fg2, eyeFrame, eyeInner };
}

// Para la pantalla: avisar si el logo se achicó para que el código funcione
export function logoWasReduced(o: QrOptions) {
  if (!o.logo) return false;
  try {
    const qr = QRCode.create(compactText(o.text || " "), { errorCorrectionLevel: autoEc(o) }) as unknown as QrLike;
    return fitLogo(qr, o.logoSize, o.logoPad, o.logoRadius).reduced;
  } catch { return false; }
}

// Arma el SVG completo (cuerpo, ojos, colores, logo y marco)
// "out": tamaño real en pixeles del lado más largo (descargas). Sin "out", el tamaño de diseño.
export function buildQrSvg(o: QrOptions, out?: number) {
  // Paso QR.7: nivel automático, enlace compacto, zona blanca mínima y colores que la cámara sí ve
  const qr = QRCode.create(compactText(o.text || " "), { errorCorrectionLevel: autoEc(o) });
  const n = qr.modules.size, m = Math.max(MIN_MARGIN, Math.round(o.margin || 0)), U = 10, S = (n + 2 * m) * U;
  const sc = scanColors(o);
  o = { ...o, fg: sc.fg, fg2: sc.fg2, eyeFrameColor: sc.eyeFrame, eyeInnerColor: sc.eyeInner, bg: o.transparent ? o.bg : sc.bg };
  const isEye = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);

  // ----- Logo: caja del logo + placa blanca (redondeada por fuera), ajustada para que SIEMPRE escanee -----
  const fit = o.logo ? fitLogo(qr as unknown as QrLike, o.logoSize, o.logoPad, o.logoRadius) : null;
  const lm = fit ? fit.lm : 0, lo = fit ? fit.lo : n / 2, pad = fit ? fit.pad : 0;
  const bx = fit ? fit.bx : 0, bs = fit ? fit.bs : 0, pr = fit ? fit.pr : 0;
  const inLogo = (r: number, c: number) => Boolean(fit && fit.covered(r, c));

  const on = (r: number, c: number) => r >= 0 && c >= 0 && r < n && c < n && qr.modules.get(r, c) === 1 && !isEye(r, c) && !inLogo(r, c);
  const shape = pick(BODY, "body", o.body, "rounded");
  let body = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!on(r, c)) continue;
    const d = shape.fn ? shape.fn({ t: on(r - 1, c), r: on(r, c + 1), b: on(r + 1, c), l: on(r, c - 1) }) : shape.d!;
    body += placePath(d, (c + m) * U, (r + m) * U, U);
  }

  const ef = pick(EYE_FRAME, "frame", o.eyeFrame, "rounded"), ei = pick(EYE_INNER, "inner", o.eyeInner, "rounded");
  // Paso QR.1: el marco gira según la esquina (se ve espejeado y bonito), pero el CENTRO queda derecho
  // en los tres ojos (antes la estrella salía chueca a la derecha y abajo) y se gira con el control.
  const each = o.eyeRotEach ?? [0, 0, 0];
  // Paso QR.6: cada transformación se calcula como UNA matriz (así el PDF vectorial la dibuja igual que el navegador)
  type M = [number, number, number, number, number, number];
  const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const T = (x: number, y: number): M => [1, 0, 0, 1, x, y];
  const Sc = (k: number): M => [k, 0, 0, k, 0, 0];
  const Rot = (deg: number, cx: number, cy: number): M => { const r = (deg * Math.PI) / 180, c = Math.cos(r), sn = Math.sin(r); return mul(mul(T(cx, cy), [c, sn, -sn, c, 0, 0]), T(-cx, -cy)); };
  const mStr = (m: M) => `matrix(${m.map((v) => +v.toFixed(5)).join(" ")})`;
  const eye = (r0: number, c0: number, rot: number, i: number) => {
    const x = (c0 + m) * U, y = (r0 + m) * U;
    const mf = mul(mul(T(x, y), Rot(rot, 3.5 * U, 3.5 * U)), Sc(U));
    const ang = (o.eyeFollow ? rot : 0) + (o.eyeRot ?? 0) + (each[i] ?? 0);
    const k = (ei as { fit?: number }).fit ?? 1; // cada centro se agranda lo necesario para que escanee
    const mi = [T(x, y), Sc(U), Rot(ang, 3.5, 3.5), T(3.5, 3.5), Sc(k), T(-1.5, -1.5)].reduce((a, b) => mul(a, b));
    return `<path transform="${mStr(mf)}" d="${ef.d}" fill="${o.eyeFrameColor}" fill-rule="evenodd"/>`
      + `<path transform="${mStr(mi)}" d="${ei.d}" fill="${o.eyeInnerColor}"/>`;
  };
  const eyes = eye(0, 0, 0, 0) + eye(0, n - 7, 90, 1) + eye(n - 7, 0, -90, 2);
  const paint = o.gradient === "none" ? o.fg : "url(#qg)";
  const grad = o.gradient === "none" ? "" : o.gradient === "radial"
    ? `<radialGradient id="qg" gradientUnits="userSpaceOnUse" cx="${S / 2}" cy="${S / 2}" r="${S * 0.62}"><stop offset="0" stop-color="${o.fg}"/><stop offset="1" stop-color="${o.fg2}"/></radialGradient>`
    : `<linearGradient id="qg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${S}" y2="0" gradientTransform="rotate(${o.gradientAngle} ${S / 2} ${S / 2})"><stop offset="0" stop-color="${o.fg}"/><stop offset="1" stop-color="${o.fg2}"/></linearGradient>`;

  let logo = "", defs = grad;
  if (o.logo) {
    const px = (bx + m) * U, ps = bs * U, prr = pr * U, style = logoStyleOf(o);
    const fill = o.logoFill === "none" ? "none" : "#FFFFFF";
    const plate = (extra = "") => `<rect x="${f(px)}" y="${f(px)}" width="${f(ps)}" height="${f(ps)}" rx="${f(prr)}" ry="${f(prr)}" fill="${fill}" ${extra}/>`;
    // Tarjeta (como las tarjetas de BrightPro): blanca, borde gris muy suave y sombra ligera
    if (style === "card") {
      if (fill !== "none") {
        defs += `<filter id="qlk" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="${f(U * 0.18)}" stdDeviation="${f(U * 0.45)}" flood-color="#0b1f3a" flood-opacity=".09"/></filter>`;
        logo += plate(`filter="url(#qlk)"`);
      }
      logo += plate(`stroke="${o.logoBorder || "#e3e8ee"}" stroke-width="${f(U * 0.22)}"`);
    }
    // Contenedor del logo POR FUERA del logo (esquinas redondeadas de afuera), como la caja blanca del "SCAN ME"
    if (style === "plate") logo += plate();
    if (style === "border") logo += plate(`stroke="${o.logoBorder || "#d5dde6"}" stroke-width="${f(U * 0.35)}"`);
    if (style === "shadow") {
      defs += `<filter id="qls" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="${f(U * 0.25)}" stdDeviation="${f(U * 0.55)}" flood-color="#0b1f3a" flood-opacity=".22"/></filter>`;
      logo += plate(`filter="url(#qls)"`);
    }
    if (style === "glow") {
      defs += `<filter id="qlg" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="${f(U * 0.7)}"/></filter>`;
      logo += `<rect x="${f(px)}" y="${f(px)}" width="${f(ps)}" height="${f(ps)}" rx="${f(prr)}" fill="#FFFFFF" filter="url(#qlg)" opacity=".95"/>` + plate();
    }
    // El logo va completo (sin recortarlo); si la placa está muy redonda, se achica un poco para no tocar las curvas
    const inset = pad < 1.5 && style !== "none" ? lm * U * o.logoRadius * 0.16 : 0;
    const lx = (lo + m) * U + inset, ls = lm * U - inset * 2;
    const lr = Math.max(0, Math.min(1, o.logoRound ?? 0)) * ls / 2;
    if (lr > 0) defs += `<clipPath id="qlc"><rect x="${f(lx)}" y="${f(lx)}" width="${f(ls)}" height="${f(ls)}" rx="${f(lr)}"/></clipPath>`;
    logo += `<image href="${o.logo}" xlink:href="${o.logo}" x="${f(lx)}" y="${f(lx)}" width="${f(ls)}" height="${f(ls)}" preserveAspectRatio="xMidYMid ${lr > 0 ? "slice" : "meet"}"${lr > 0 ? ` clip-path="url(#qlc)"` : ""}/>`;
  }
  // Paso QR.7: capas con nombre (Illustrator las muestra así) para que nadie borre el código sin querer
  const code = `${defs ? `<defs>${defs}</defs>` : ""}<g id="QR-codigo-NO-EDITAR"><path d="${body}" fill="${paint}"/>${eyes}</g>${logo ? `<g id="Logo">${logo}</g>` : ""}`;
  const fr = frameSvg(o, S, U);
  const k = out ? out / Math.max(fr.W, fr.H) : 1;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" viewBox="0 0 ${f(fr.W)} ${f(fr.H)}" width="${Math.round(fr.W * k)}" height="${Math.round(fr.H * k)}">${fr.defs ?? ""}<g id="Fondo-y-marco">${fr.back}</g><g transform="translate(${f(fr.x)} ${f(fr.y)})">${code}</g>${fr.front ? `<g id="Marco-frente">${fr.front}</g>` : ""}</svg>`;
}

/* ---------- Marcos ---------- */
const m0 = (o: QrOptions) => Math.max(MIN_MARGIN, Math.round(o.margin || 0));
type FrameOut = { W: number; H: number; x: number; y: number; back: string; front?: string; defs?: string };
function frameSvg(o: QrOptions, S: number, U: number): FrameOut {
  const fc = o.frameColor, tc = o.frameTextColor, raw = (o.frameText || "").toUpperCase(), txt = xml(raw);
  const bgFill = o.transparent ? "none" : o.bg;
  const solid = o.transparent ? "#ffffff" : o.bg; // donde el código va sobre color, siempre fondo sólido
  const P = U * 2.5, len = Math.max(1, raw.length);
  const font = `font-family="Helvetica, Arial, sans-serif" font-weight="700" letter-spacing="${U * 0.2}"`;
  const fit = (maxW: number, big = 3.4) => Math.max(U * 1.5, Math.min(U * big, (maxW / len - U * 0.2) / 0.62));
  const textW = (fs: number) => len * (fs * 0.62 + U * 0.2);
  const T = (x: number, cy: number, fill: string, maxW: number, big = 3.4) => {
    if (!raw) return "";
    const fs = fit(maxW, big);
    return `<text x="${f(x)}" y="${f(cy + fs * 0.36)}" text-anchor="middle" font-size="${f(fs)}" ${font} fill="${fill}">${txt}</text>`;
  };
  const rrS = (x: number, y: number, w: number, h: number, r: number, fill: string, extra = "") => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(r)}" fill="${fill}" ${extra}/>`;
  const B = S + P * 2; // caja del código con su aire
  const k = o.frame;

  // Paso QR.7: "Marco con estrellas" y "Solo marco" — línea sólida redondeada, sin texto, fuera de la zona blanca.
  // Las estrellas (colores claros de la marca, ej. amarillo) van sobre el marco, arriba y abajo, nunca en el código.
  // Paso QR.7c: "texas" = la línea del marco llega a un círculo con la estrella de Texas adentro (arriba y abajo).
  // Probado con lector real: con el código a la misma distancia que "Marco con una estrella" se lee igual de lejos.
  if (k === "texas" || k === "texas-solo") {
    // QR.7g (Juan): círculo con estrella de Texas un poco más grande que en QR.7f (radio 3.0U); "texas-solo" = la misma estrella sin círculo,
    // un poco más chica que la del círculo de antes. La línea del marco se corta alrededor de la figura.
    // Aro del círculo: 70% del grosor de la línea. La estrella toca el aro por dentro (va debajo del aro).
    const solo = k === "texas-solo", sw = U * 1.15, r = U * 3.4, mm = m0(o) * U, gap = mm + sw / 2, Bt = S - mm * 2 + gap * 2;
    const rw = sw * 0.7, Ro = solo ? U * 2.7 : U * 3.0, Rs = solo ? Ro : Ro - rw; // radio exterior y radio de la estrella
    const t = Ro + U * 0.3, cut = solo ? Rs * 0.951 + U * 1.1 : Ro - sw * 0.35; // estrella sola: espacio blanco a los lados (la línea no la toca)
    const W = Bt + t * 2, H = Bt + t * 2, x0 = t, y0 = t, x1 = W - t, y1 = H - t, cx = W / 2;
    const line = `fill="none" stroke="${fc}" stroke-width="${f(sw)}" stroke-linecap="round" stroke-linejoin="round"`;
    const outline = `<path d="M${f(cx + cut)} ${f(y0)}H${f(x1 - r)}Q${f(x1)} ${f(y0)} ${f(x1)} ${f(y0 + r)}V${f(y1 - r)}Q${f(x1)} ${f(y1)} ${f(x1 - r)} ${f(y1)}H${f(cx + cut)}M${f(cx - cut)} ${f(y1)}H${f(x0 + r)}Q${f(x0)} ${f(y1)} ${f(x0)} ${f(y1 - r)}V${f(y0 + r)}Q${f(x0)} ${f(y0)} ${f(x0 + r)} ${f(y0)}H${f(cx - cut)}" ${line}/>`;
    const sc = o.starColor || "#f5c52b";
    const badge = (y: number) => solo
      ? `<path d="${star(cx, y + Rs * 0.1, Rs, Rs * 0.4, 5)}" fill="${sc}"/>`
      : `<circle cx="${f(cx)}" cy="${f(y)}" r="${f(Ro)}" fill="${solid}"/>`
        + `<path d="${star(cx, y, Rs + U * 0.06, (Rs + U * 0.06) * 0.4, 5)}" fill="${sc}"/>`
        + `<circle cx="${f(cx)}" cy="${f(y)}" r="${f(Ro - rw / 2)}" fill="none" stroke="${o.ringColor || fc}" stroke-width="${f(rw)}"/>`;
    const off = t + gap - mm;
    return { W, H, x: off, y: off, back: rrS(x0, y0, x1 - x0, y1 - y0, r, bgFill) + outline + `<g id="Estrellas">${badge(y0)}${badge(y1)}</g>` };
  }

  // Paso QR.7b: "star1" = una sola estrella arriba y abajo, con el marco JUSTO afuera de la zona blanca
  // (la distancia código–marco es el "Margen", mínimo 4 cuadritos, lo que pide el estándar).
  if (k === "stars" || k === "star1" || k === "line") {
    // "stars" y "line" se quedan EXACTAMENTE como estaban (probados en la van); solo "star1" va pegado a la zona blanca
    const withStars = k !== "line", tight = k === "star1", sw = U * 1.15, t = withStars ? U * 1.9 : sw / 2, Bt = tight ? S + sw : B, W = Bt + t * 2, H = Bt + t * 2, r = U * 3.4;
    const x0 = t, y0 = t, x1 = W - t, y1 = H - t, cx = W / 2, g = k === "stars" ? U * 5.4 : k === "star1" ? U * 2.7 : 0;
    const line = `stroke="${fc}" stroke-width="${f(sw)}" stroke-linecap="round" stroke-linejoin="round"`, stroke = `fill="none" ${line}`;
    const card = rrS(x0, y0, x1 - x0, y1 - y0, r, bgFill);
    const outline = g
      ? `<path d="M${f(cx + g)} ${f(y0)}H${f(x1 - r)}Q${f(x1)} ${f(y0)} ${f(x1)} ${f(y0 + r)}V${f(y1 - r)}Q${f(x1)} ${f(y1)} ${f(x1 - r)} ${f(y1)}H${f(cx + g)}M${f(cx - g)} ${f(y1)}H${f(x0 + r)}Q${f(x0)} ${f(y1)} ${f(x0)} ${f(y1 - r)}V${f(y0 + r)}Q${f(x0)} ${f(y0)} ${f(x0 + r)} ${f(y0)}H${f(cx - g)}" ${stroke}/>`
      : rrS(x0, y0, x1 - x0, y1 - y0, r, "none", line);
    let stars = "";
    if (withStars) {
      const sc = o.starColor || "#f5c52b";
      const one = (x: number, y: number, R: number) => `<path d="${star(x, y + R * 0.08, R, R * 0.5, 5)}" fill="${sc}" stroke="${sc}" stroke-width="${f(R * 0.14)}" stroke-linejoin="round"/>`;
      for (const y of [y0, y1]) stars += k === "star1" ? one(cx, y, U * 1.8) : one(cx - U * 3.3, y, U * 1.25) + one(cx, y, U * 1.8) + one(cx + U * 3.3, y, U * 1.25);
    }
    const off = tight ? t + sw / 2 : t + P;
    return { W, H, x: off, y: off, back: card + outline + (stars ? `<g id="Estrellas">${stars}</g>` : "") };
  }

  if (k === "bottom" || k === "top") {
    const bh = U * 8, W = B, H = B + bh, sw = U * 1.2, e = sw / 2;
    const band = k === "top"
      ? `M${e} ${bh}V${U * 3.6}Q${e} ${e} ${U * 3.6} ${e}H${W - U * 3.6}Q${W - e} ${e} ${W - e} ${U * 3.6}V${bh}Z`
      : `M${e} ${H - bh}H${W - e}V${H - U * 3.6}Q${W - e} ${H - e} ${W - U * 3.6} ${H - e}H${U * 3.6}Q${e} ${H - e} ${e} ${H - U * 3.6}Z`;
    return { W, H, x: P, y: k === "top" ? bh + P : P,
      back: rrS(e, e, W - sw, H - sw, U * 3, bgFill, `stroke="${fc}" stroke-width="${sw}"`) + `<path d="${band}" fill="${fc}"/>` + T(W / 2, k === "top" ? bh / 2 + U * 0.3 : H - bh / 2 - U * 0.3, tc, W - U * 5) };
  }
  if (k === "thick") {
    const t = U * 2, bh = U * 8.5, W = S + t * 2, H = S + t + bh;
    return { W, H, x: t, y: t, back: rrS(0, 0, W, H, U * 3.5, fc) + rrS(t, t, S, S, U * 1.6, solid) + T(W / 2, S + t + bh / 2, tc, W - U * 5) };
  }
  if (k === "outline") {
    const th = U * 7.5, W = B, H = B + th, sw = U * 1.2;
    return { W, H, x: P, y: P, back: rrS(0, 0, W, H, U * 3, bgFill) + rrS(sw / 2, sw / 2, W - sw, B - sw, U * 3, bgFill, `stroke="${fc}" stroke-width="${sw}"`) + T(W / 2, B + th / 2, fc, W - U * 3) };
  }
  if (k === "pill") {
    const ph = U * 7.5, W = B, H = B + ph + U * 2, fs = fit(W - U * 12), pw = Math.min(W - U * 4, textW(fs) + U * 8);
    return { W, H, x: P, y: P, back: rrS(0, 0, W, H, U * 3, bgFill) + rrS((W - pw) / 2, B, pw, ph, ph / 2, fc) + T(W / 2, B + ph / 2, tc, W - U * 12) };
  }
  if (k === "cta") {
    const ph = U * 8.5, W = B, H = B + ph + U * 1.5, px = P * 0.6, pw = W - px * 2, py = B - U * 0.5, cr = ph * 0.34, ccx = px + pw - ph / 2;
    const arrow = `<path d="M${f(ccx - cr * 0.45)} ${f(py + ph / 2)}H${f(ccx + cr * 0.4)}M${f(ccx + cr * 0.02)} ${f(py + ph / 2 - cr * 0.4)}L${f(ccx + cr * 0.45)} ${f(py + ph / 2)}L${f(ccx + cr * 0.02)} ${f(py + ph / 2 + cr * 0.4)}" fill="none" stroke="${fc}" stroke-width="${U * 0.55}" stroke-linecap="round" stroke-linejoin="round"/>`;
    return { W, H, x: P, y: P, back: rrS(0, 0, W, H, U * 3, bgFill) + rrS(px, py, pw, ph, ph / 2, fc) + `<circle cx="${f(ccx)}" cy="${f(py + ph / 2)}" r="${f(cr)}" fill="${tc}"/>` + arrow + T(px + (pw - ph) / 2 + U, py + ph / 2, tc, pw - ph - U * 4) };
  }
  if (k === "bubble") {
    const bh = U * 8, tail = U * 3, W = B, H = bh + tail + B;
    return { W, H, x: P, y: bh + tail + P,
      back: rrS(0, 0, W, bh, U * 3, fc) + `<path d="M${W / 2 - tail} ${bh - 1}L${W / 2} ${bh + tail}L${W / 2 + tail} ${bh - 1}Z" fill="${fc}"/>` + T(W / 2, bh / 2, tc, W - U * 4) + rrS(0, bh + tail, W, B, U * 3, bgFill) };
  }
  if (k === "bubble-below") {
    const bh = U * 8, tail = U * 3, W = B, H = B + tail + bh;
    return { W, H, x: P, y: P,
      back: rrS(0, 0, W, B, U * 3, bgFill) + `<path d="M${W / 2 - tail} ${B + tail + 1}L${W / 2} ${B}L${W / 2 + tail} ${B + tail + 1}Z" fill="${fc}"/>` + rrS(0, B + tail, W, bh, U * 3, fc) + T(W / 2, B + tail + bh / 2, tc, W - U * 4) };
  }
  if (k === "tab-bottom" || k === "tab-top") {
    const th = U * 8, W = B, H = B + th, sw = U * 1, tw = W * 0.72, tx = (W - tw) / 2, top = k === "tab-top";
    const cardY = top ? th : 0, r = U * 3;
    const tab = top
      ? `M${f(tx)} ${f(th + sw)}V${f(r)}Q${f(tx)} 0 ${f(tx + r)} 0H${f(tx + tw - r)}Q${f(tx + tw)} 0 ${f(tx + tw)} ${f(r)}V${f(th + sw)}Z`
      : `M${f(tx)} ${f(B - sw)}V${f(H - r)}Q${f(tx)} ${f(H)} ${f(tx + r)} ${f(H)}H${f(tx + tw - r)}Q${f(tx + tw)} ${f(H)} ${f(tx + tw)} ${f(H - r)}V${f(B - sw)}Z`;
    return { W, H, x: P, y: cardY + P, back: rrS(sw / 2, cardY + sw / 2, W - sw, B - sw, U * 3, bgFill, `stroke="${fc}" stroke-width="${sw}"`) + `<path d="${tab}" fill="${fc}"/>` + T(W / 2, top ? th / 2 : B + th / 2 - sw / 2, tc, tw - U * 3) };
  }
  if (k === "ribbon") {
    const ext = U * 2.5, bh = U * 8, W = B + ext * 2, by = B - U * 1.5, H = by + bh + U * 2.2, fold = U * 2.2;
    const band = `M0 ${f(by)}H${f(W)}L${f(W - U * 1.6)} ${f(by + bh / 2)}L${f(W)} ${f(by + bh)}H0L${f(U * 1.6)} ${f(by + bh / 2)}Z`;
    const folds = `<path d="M${ext} ${f(by + bh)}V${f(by + bh + fold)}L0 ${f(by + bh)}ZM${f(W - ext)} ${f(by + bh)}V${f(by + bh + fold)}L${f(W)} ${f(by + bh)}Z" fill="${fc}"/><path d="M${ext} ${f(by + bh)}V${f(by + bh + fold)}L0 ${f(by + bh)}ZM${f(W - ext)} ${f(by + bh)}V${f(by + bh + fold)}L${f(W)} ${f(by + bh)}Z" fill="#000" opacity=".3"/>`;
    return { W, H, x: ext + P, y: P, back: rrS(ext, 0, B, by + bh * 0.6, U * 3, bgFill, `stroke="${fc}" stroke-width="${U * 0.8}"`) + folds + `<path d="${band}" fill="${fc}"/>` + T(W / 2, by + bh / 2, tc, W - U * 7) };
  }
  if (k === "sticker") {
    const in1 = U * 1.4, gap = U * 1.5, W = S + (in1 + gap) * 2, oh = S + (in1 + gap) * 2 + U * 2.5, ph = U * 7, pw = W * 0.78, H = oh + ph / 2 + U * 0.6;
    return { W, H, x: in1 + gap, y: in1 + gap,
      back: rrS(0, 0, W, oh, U * 4.5, fc) + rrS(in1, in1, W - in1 * 2, oh - in1 * 2, U * 3.2, solid),
      front: rrS((W - pw) / 2, oh - ph / 2, pw, ph, ph / 2, fc, `stroke="${solid}" stroke-width="${U * 0.8}"`) + T(W / 2, oh, tc, pw - U * 4) };
  }
  if (k === "badge") {
    const c = S + U * 2, R = Math.sqrt((c / 2) ** 2 + (c / 2 + U * 3.5) ** 2) + U * 1.5, W = R * 2, H = R * 2;
    const top = R - c / 2 - U * 3.5, ty = top + c + U * 4.6, chord = 2 * Math.sqrt(Math.max(0, R * R - (ty - R + U * 1.5) ** 2));
    return { W, H, x: R - S / 2, y: top + U, back: `<circle cx="${f(R)}" cy="${f(R)}" r="${f(R)}" fill="${fc}"/>` + rrS(R - c / 2, top, c, c, U * 3, solid) + T(R, ty, tc, chord - U * 6, 4.6) };
  }
  if (k === "pin") {
    const c = S + U * 2, R = c * 0.74, cx = R + U * 1.5, cy = R + U * 1.5, d = R * 1.55, W = cx * 2;
    const a = Math.acos(R / d), lx = cx - R * Math.sin(a), ly = cy + R * Math.cos(a), rx = cx + R * Math.sin(a);
    const pinPath = `M${f(cx)} ${f(cy + d)}L${f(lx)} ${f(ly)}A${f(R)} ${f(R)} 0 1 1 ${f(rx)} ${f(ly)}Z`;
    const H = cy + d + U * 10.5;
    return { W, H, x: cx - S / 2, y: cy - S / 2, back: `<path d="${pinPath}" fill="${fc}"/>` + rrS(cx - c / 2, cy - c / 2, c, c, U * 3, solid) + `<ellipse cx="${f(cx)}" cy="${f(cy + d + U * 0.6)}" rx="${f(U * 3)}" ry="${f(U * 0.8)}" fill="${fc}" opacity=".25"/>` + T(cx, cy + d + U * 5.6, fc, W - U * 3, 5.2) };
  }
  if (k === "phone") {
    const b = U * 1.6, top = U * 5.5, tH = U * 8, W = B + b * 2, H = b + top + S + tH + U * 3.5 + b;
    return { W, H, x: b + P, y: b + top,
      back: rrS(0, 0, W, H, U * 6, fc) + rrS(b, b, W - b * 2, H - b * 2, U * 4.4, solid) + rrS(W * 0.34, b - 1, W * 0.32, U * 2.4, U * 1.2, fc)
        + T(W / 2, b + top + S + tH / 2, fc, W - U * 7) + rrS(W * 0.35, H - b - U * 2.4, W * 0.3, U * 0.8, U * 0.4, fc, `opacity=".35"`) };
  }
  if (k === "browser") {
    const bar = U * 5.5, th = U * 8, W = B, H = bar + B + th - P * 0.6, sw = U * 0.7;
    const dots = [0, 1, 2].map((i) => `<circle cx="${f(U * 3 + i * U * 2.4)}" cy="${f(bar / 2)}" r="${f(U * 0.8)}" fill="${tc}" opacity="${1 - i * 0.25}"/>`).join("");
    return { W, H, x: P, y: bar + P * 0.6,
      back: rrS(sw / 2, sw / 2, W - sw, H - sw, U * 3, bgFill, `stroke="${fc}" stroke-width="${sw}"`) + `<path d="M0 ${f(bar)}V${f(U * 3)}Q0 0 ${f(U * 3)} 0H${f(W - U * 3)}Q${f(W)} 0 ${f(W)} ${f(U * 3)}V${f(bar)}Z" fill="${fc}"/>` + dots
        + rrS(U * 10.5, bar * 0.25, W - U * 13, bar * 0.5, bar * 0.25, tc, `opacity=".25"`) + T(W / 2, bar + P * 0.6 + S + th / 2, fc, W - U * 4) };
  }
  if (k === "clipboard") {
    const s = U * 1.8, top = U * 6, th = U * 8.5, W = B + s * 2, H = top + B + th + s - P;
    const cw = W * 0.38, cx = (W - cw) / 2;
    return { W, H, x: s + P, y: top + P * 0.7,
      back: rrS(0, U * 2, W, H - U * 2, U * 3.5, fc) + rrS(s, top - U * 0.5, W - s * 2, H - top - s + U * 0.5, U * 2, solid)
        + rrS(cx, 0, cw, U * 5, U * 1.6, solid, `stroke="${fc}" stroke-width="${U * 0.9}"`) + `<circle cx="${f(W / 2)}" cy="${f(U * 1.7)}" r="${f(U * 0.7)}" fill="${fc}"/>`
        + T(W / 2, top + P * 0.7 + S + th / 2 - U * 0.5, fc, W - U * 7) };
  }
  if (k === "polaroid") {
    const s = U * 2, bot = U * 10, W = S + s * 2, H = S + s + bot;
    return { W, H, x: s, y: s, back: rrS(U * 0.25, U * 0.25, W - U * 0.5, H - U * 0.5, U * 1.2, solid, `stroke="${fc}" stroke-opacity=".22" stroke-width="${U * 0.5}"`) + T(W / 2, S + s + bot / 2, fc, W - U * 5) };
  }
  if (k === "stamp") {
    const rs = U * 1.1, inner = U * 2.6, gap = U * 1.2, th = U * 7.5, W = S + (inner + gap) * 2, H = S + (inner + gap) * 2 + th;
    let bumps = "";
    const edge = (x1: number, y1: number, x2: number, y2: number) => {
      const L = Math.hypot(x2 - x1, y2 - y1), cnt = Math.max(2, Math.round(L / (rs * 2)));
      for (let i = 0; i <= cnt; i++) bumps += circle(x1 + ((x2 - x1) * i) / cnt, y1 + ((y2 - y1) * i) / cnt, rs);
    };
    edge(rs, rs, W - rs, rs); edge(W - rs, rs, W - rs, H - rs); edge(W - rs, H - rs, rs, H - rs); edge(rs, H - rs, rs, rs);
    return { W, H, x: inner + gap, y: inner + gap,
      back: `<path d="${bumps}${rect(rs, rs, W - rs * 2, H - rs * 2)}" fill="${fc}"/>` + rrS(inner, inner, W - inner * 2, H - inner * 2, U, solid) + T(W / 2, H - inner - th / 2 - U * 0.3, fc, W - inner * 2 - U * 3) };
  }
  if (k === "double") {
    const o1 = U * 0.6, i1 = U * 1.8, pad = U * 1.4, th = U * 7.5, W = S + (i1 + pad) * 2, inH = S + pad * 2, H = i1 + inH + th + o1;
    return { W, H, x: i1 + pad, y: i1 + pad,
      back: rrS(o1 / 2, o1 / 2, W - o1, H - o1, U * 3.5, bgFill, `stroke="${fc}" stroke-width="${o1}"`) + rrS(i1, i1, W - i1 * 2, inH, U * 2.2, "none", `stroke="${fc}" stroke-width="${o1}"`) + T(W / 2, i1 + inH + th / 2, fc, W - U * 6) };
  }
  if (k === "corners") {
    const th = U * 7.5, W = B, H = B + th, t = U * 1.4, L = U * 9, e = U * 0.9;
    const ls = `<path d="M${f(e)} ${f(e + L)}V${f(e)}H${f(e + L)}M${f(W - e - L)} ${f(B - e)}H${f(W - e)}V${f(B - e - L)}" fill="none" stroke="${fc}" stroke-width="${t}" stroke-linecap="round" stroke-linejoin="round"/>`;
    return { W, H, x: P, y: P, back: rrS(0, 0, W, H, U * 3, bgFill) + ls + T(W / 2, B + th / 2, fc, W - U * 3) };
  }
  if (k === "brackets") {
    const th = U * 7, L = U * 6, W = B, H = B + th, sw = U * 1.1, e = sw / 2;
    return { W, H, x: P, y: P, back: rrS(0, 0, W, H, U * 2, bgFill) + `<g fill="none" stroke="${fc}" stroke-width="${sw}" stroke-linecap="round">`
      + `<path d="M${e} ${L}V${e}H${L}"/><path d="M${W - L} ${e}H${W - e}V${L}"/><path d="M${e} ${B - L}V${B - e}H${L}"/><path d="M${W - L} ${B - e}H${W - e}V${B - L}"/></g>` + T(W / 2, B + th / 2 - U * 0.5, fc, W - U * 3) };
  }
  if (k === "ticket") {
    const th = U * 7, W = B, H = B + th;
    return { W, H, x: P, y: P, back: rrS(U * 0.6, U * 0.6, W - U * 1.2, H - U * 1.2, U * 2, bgFill, `stroke="${fc}" stroke-width="${U * 0.8}" stroke-dasharray="${U * 2} ${U * 1.2}"`)
      + `<line x1="${U * 2}" x2="${W - U * 2}" y1="${B - U * 0.5}" y2="${B - U * 0.5}" stroke="${fc}" stroke-width="${U * 0.4}" stroke-dasharray="${U} ${U}"/>` + T(W / 2, B + th / 2 - U * 0.6, fc, W - U * 4) };
  }
  if (k === "header") {
    const hh = U * 10, W = B, H = hh + B - P * 0.4, sw = U * 0.8;
    return { W, H, x: P, y: hh + P * 0.6, back: rrS(sw / 2, sw / 2, W - sw, H - sw, U * 3, bgFill, `stroke="${fc}" stroke-width="${sw}"`) + T(W / 2, hh / 2 + U * 0.6, fc, W - U * 4)
      + `<line x1="${f(W * 0.3)}" x2="${f(W * 0.7)}" y1="${f(hh + U * 0.2)}" y2="${f(hh + U * 0.2)}" stroke="${fc}" stroke-opacity=".3" stroke-width="${U * 0.5}" stroke-linecap="round"/>` };
  }
  if (k === "side") {
    const band = U * 8.5, W = band + B, H = B, sw = U * 0.8;
    const fs = fit(H - U * 5);
    return { W, H, x: band + P, y: P, back: rrS(sw / 2, sw / 2, W - sw, H - sw, U * 3, bgFill, `stroke="${fc}" stroke-width="${sw}"`)
      + `<path d="M0 ${f(U * 3)}Q0 0 ${f(U * 3)} 0H${f(band)}V${f(H)}H${f(U * 3)}Q0 ${f(H)} 0 ${f(H - U * 3)}Z" fill="${fc}"/>`
      + (raw ? `<text transform="translate(${f(band / 2 + fs * 0.36)} ${f(H / 2)}) rotate(-90)" x="0" y="0" text-anchor="middle" font-size="${f(fs)}" ${font} fill="${tc}">${txt}</text>` : "") };
  }
  if (k === "arrow") {
    const th = U * 8, W = B, H = B + th, fs = fit(W - U * 16), half = textW(fs) / 2 + U * 3, cy = B + th / 2 - U * 0.4;
    const chev = (x: number) => `<path d="M${f(x - U * 1.5)} ${f(cy + U * 1)}L${f(x)} ${f(cy - U * 0.8)}L${f(x + U * 1.5)} ${f(cy + U * 1)}" fill="none" stroke="${fc}" stroke-width="${U * 0.8}" stroke-linecap="round" stroke-linejoin="round"/>`;
    return { W, H, x: P, y: P, back: rrS(0, 0, W, H, U * 3, bgFill) + chev(W / 2 - half) + chev(W / 2 + half) + T(W / 2, cy, fc, W - U * 16) };
  }
  if (k === "underline") {
    const th = U * 10, W = B, H = B + th - U, fs = fit(W - U * 4), lw = Math.min(W - U * 6, textW(fs) * 0.7);
    return { W, H, x: P, y: P, back: rrS(0, 0, W, H, U * 3, bgFill) + T(W / 2, B + U * 2, fc, W - U * 4) + rrS((W - lw) / 2, B + U * 2 + fs * 0.75, lw, U * 0.9, U * 0.45, fc) };
  }
  if (k === "minimal") {
    const th = U * 7, W = S, H = S + th;
    return { W, H, x: 0, y: 0, back: rrS(0, 0, W, H, (S * o.radius) / 2, bgFill) + T(W / 2, S + th / 2 - U * 1.2, fc, W - U * 3) };
  }
  // ======== Paso QR.1: marcos nuevos ========
  const shadowDef = `<filter id="qfs" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="${f(U * 0.6)}" stdDeviation="${f(U * 1.1)}" flood-color="#0b1f3a" flood-opacity=".18"/></filter>`;
  if (k === "arrow-right" || k === "arrow-left") {
    const right = k === "arrow-right", side = U * 13, th = U * 12, W = B + side, H = th + B, bx = right ? 0 : side;
    const mx = (x: number) => (right ? x : W - x);
    const sx = mx(B - U * 0.5), sy = th * 0.5, c1x = mx(W - U * 0.8), c1y = sy + U * 1.5, c2x = mx(W - U * 0.8), c2y = th + B * 0.5, ex = mx(B + U * 1.6), ey = th + B * 0.6;
    const a = Math.atan2(ey - c2y, ex - c2x), hl = U * 3.2;
    const head = `M${f(ex - hl * Math.cos(a - 0.55))} ${f(ey - hl * Math.sin(a - 0.55))}L${f(ex)} ${f(ey)}L${f(ex - hl * Math.cos(a + 0.55))} ${f(ey - hl * Math.sin(a + 0.55))}`;
    const curve = (dx: number, dy: number) => `M${f(sx + dx)} ${f(sy + dy)}C${f(c1x + dx)} ${f(c1y + dy)} ${f(c2x + dx)} ${f(c2y + dy)} ${f(ex + dx)} ${f(ey + dy)}`;
    const arrow = `<g fill="none" stroke="${fc}" stroke-linecap="round" stroke-linejoin="round"><path d="${curve(0, 0)}" stroke-width="${f(U * 1.4)}"/><path d="${curve(U * 0.6, -U * 0.5)}" stroke-width="${f(U * 0.35)}" opacity=".7"/><path d="${curve(-U * 0.5, U * 0.6)}" stroke-width="${f(U * 0.3)}" opacity=".55"/><path d="${head}" stroke-width="${f(U * 1.4)}"/></g>`;
    return { W, H, x: bx + P, y: th + P, defs: `<defs>${shadowDef}</defs>`,
      back: rrS(0, 0, W, H, U * 2, bgFill) + T(bx + B / 2, th / 2, fc, B - U * 2, 6.5) + rrS(bx + U * 0.6, th + U * 0.6, B - U * 1.2, B - U * 1.2, U * 3, solid, `filter="url(#qfs)"`) + arrow };
  }
  if (k === "arrow-down") {
    const th = U * 15, W = B, H = th + B;
    const sx = W / 2 + U * 7, sy = th * 0.66, ex = W / 2 - U * 0.5, ey = th - U * 0.4;
    const arrow = `<g fill="none" stroke="${fc}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${f(U * 1.1)}"><path d="M${f(sx)} ${f(sy)}C${f(W / 2 + U * 1)} ${f(sy - U * 1)} ${f(ex)} ${f(sy + U * 0.5)} ${f(ex)} ${f(ey)}"/><path d="M${f(ex - U * 2)} ${f(ey - U * 2.4)}L${f(ex)} ${f(ey)}L${f(ex + U * 2.2)} ${f(ey - U * 2.2)}"/></g>`;
    return { W, H, x: P, y: th + P, defs: `<defs>${shadowDef}</defs>`,
      back: rrS(0, 0, W, H, U * 2, bgFill) + T(W / 2, th * 0.34, fc, W - U * 4, 5.5) + arrow + rrS(U * 0.6, th + U * 0.6, B - U * 1.2, B - U * 1.2, U * 3, solid, `filter="url(#qfs)"`) };
  }
  if (k === "cta-top") {
    const ph = U * 8, gap = U * 5, W = B, H = ph + gap + B, sw = U * 0.8;
    return { W, H, x: P, y: ph + gap + P,
      back: rrS(U * 3, 0, W - U * 6, ph, ph / 2, fc) + T(W / 2, ph / 2, tc, W - U * 11)
        + `<path d="M${f(W / 2 - U * 2)} ${f(ph + U * 1.2)}L${f(W / 2)} ${f(ph + U * 3.4)}L${f(W / 2 + U * 2)} ${f(ph + U * 1.2)}" fill="none" stroke="${fc}" stroke-width="${f(U * 0.9)}" stroke-linecap="round" stroke-linejoin="round"/>`
        + rrS(sw / 2, ph + gap + sw / 2, W - sw, B - sw, U * 3, bgFill, `stroke="${fc}" stroke-width="${sw}"`) };
  }
  if (k === "gift") {
    const bowH = U * 6.5, lidH = U * 8.5, side = U * 2.2, W = B + side * 2, bodyY = bowH + lidH, H = bodyY + B + side;
    const kx = W / 2, ky = bowH - U * 0.3;
    const bow = `<g fill="none" stroke="${fc}" stroke-width="${f(U * 1.1)}"><ellipse cx="${f(kx - U * 3.4)}" cy="${f(ky - U * 2)}" rx="${f(U * 3.4)}" ry="${f(U * 1.9)}" transform="rotate(-22 ${f(kx - U * 3.4)} ${f(ky - U * 2)})"/><ellipse cx="${f(kx + U * 3.4)}" cy="${f(ky - U * 2)}" rx="${f(U * 3.4)}" ry="${f(U * 1.9)}" transform="rotate(22 ${f(kx + U * 3.4)} ${f(ky - U * 2)})"/></g><circle cx="${f(kx)}" cy="${f(ky - U * 0.9)}" r="${f(U * 1.5)}" fill="${fc}"/>`;
    return { W, H, x: side + P, y: bodyY + P,
      back: bow + rrS(side * 0.5, bodyY - U * 0.5, W - side, B + side + U * 0.5, U * 2.4, fc) + rrS(side, bodyY, B, B, U * 2, solid)
        + rrS(0, bowH, W, lidH, U * 1.6, fc) + `<rect x="${f(0)}" y="${f(bowH + lidH - U * 0.9)}" width="${f(W)}" height="${f(U * 0.9)}" fill="#000" opacity=".12"/>`
        + T(W / 2, bowH + lidH / 2, tc, W - U * 6) };
  }
  if (k === "bag") {
    const hH = U * 8, s = U * 2, tb = U * 8.5, W = B + s * 2, H = hH + s + B + tb;
    const handle = (x1: number, x2: number) => `M${f(x1)} ${f(hH + U * 1.6)}C${f(x1)} ${f(U * 0.4)} ${f(x2)} ${f(U * 0.4)} ${f(x2)} ${f(hH + U * 1.6)}`;
    return { W, H, x: s + P, y: hH + s + P,
      back: `<path d="${handle(W * 0.3, W * 0.7)}" fill="none" stroke="${fc}" stroke-width="${f(U * 1.3)}" stroke-linecap="round"/>`
        + rrS(0, hH, W, H - hH, U * 2.5, fc) + `<circle cx="${f(W * 0.3)}" cy="${f(hH + U * 1.6)}" r="${f(U * 0.7)}" fill="${solid}"/><circle cx="${f(W * 0.7)}" cy="${f(hH + U * 1.6)}" r="${f(U * 0.7)}" fill="${solid}"/>`
        + rrS(s, hH + s + U * 1.4, B, B - U * 1.4, U * 2, solid) + rrS(s, hH + s, B, B, U * 2, solid) + T(W / 2, hH + s + B + tb / 2, tc, W - U * 4) };
  }
  if (k === "house") {
    const roof = U * 13, s = U * 1.6, tb = U * 8, W = B + s * 2 + U * 2, y0 = roof + s * 0.4, H = y0 + B + tb;
    return { W, H, x: U + s + P, y: y0 + P,
      back: rrS(W * 0.7, U * 2.5, U * 3, U * 6, U * 0.5, fc) + `<path d="M${f(U * 0.5)} ${f(roof + U * 0.4)}L${f(W / 2)} ${f(U * 0.6)}L${f(W - U * 0.5)} ${f(roof + U * 0.4)}Z" fill="${fc}" stroke="${fc}" stroke-width="${f(U)}" stroke-linejoin="round"/>`
        + `<circle cx="${f(W / 2)}" cy="${f(roof * 0.6)}" r="${f(U * 1.9)}" fill="${solid}"/>`
        + rrS(U, roof, W - U * 2, H - roof, U * 1.5, fc) + rrS(U + s, y0, B, B, U * 2, solid) + T(W / 2, y0 + B + tb / 2, tc, W - U * 6) };
  }
  if (k === "van") {
    const s = U * 2, cargoW = B + s * 2, bodyH = B + s * 2, cw = U * 17, W = cargoW + cw, wr = U * 4.5, tb = U * 8, H = bodyH + wr + tb, cx0 = cargoW - U;
    const cab = `M${f(cx0)} ${f(bodyH * 0.14)}H${f(cx0 + cw * 0.48)}Q${f(cx0 + cw * 0.62)} ${f(bodyH * 0.14)} ${f(cx0 + cw * 0.72)} ${f(bodyH * 0.24)}L${f(W - U * 1.4)} ${f(bodyH * 0.5)}Q${f(W)} ${f(bodyH * 0.54)} ${f(W)} ${f(bodyH * 0.64)}V${f(bodyH - U * 1.5)}Q${f(W)} ${f(bodyH)} ${f(W - U * 1.5)} ${f(bodyH)}H${f(cx0)}Z`;
    const win = `M${f(cx0 + U * 2.5)} ${f(bodyH * 0.22)}H${f(cx0 + cw * 0.6)}L${f(W - U * 3.2)} ${f(bodyH * 0.47)}H${f(cx0 + U * 2.5)}Z`;
    const wheel = (x: number) => `<circle cx="${f(x)}" cy="${f(bodyH)}" r="${f(wr)}" fill="#1f2937"/><circle cx="${f(x)}" cy="${f(bodyH)}" r="${f(wr * 0.42)}" fill="#e5e7eb"/>`;
    return { W, H, x: s + P, y: s + P,
      back: `<path d="${cab}" fill="${fc}"/><path d="${win}" fill="${solid}" opacity=".9"/>` + rrS(W - U * 2.2, bodyH * 0.68, U * 1.6, U * 1.2, U * 0.4, "#fde68a")
        + rrS(0, 0, cargoW, bodyH, U * 3, fc) + rrS(s, s, B, B, U * 2, solid) + wheel(cargoW * 0.24) + wheel(cargoW * 0.78) + wheel(cx0 + cw * 0.55)
        + T(W / 2, bodyH + wr + tb / 2, fc, W - U * 4) };
  }
  if (k === "envelope") {
    const s = U * 2, pocketH = U * 12, W = B + s * 2, py = B - U * 2, H = py + pocketH;
    return { W, H, x: s + P, y: P,
      back: `<path d="M0 ${f(B * 0.42 + U * 2)}L${f(W / 2)} ${f(B * 0.18)}L${f(W)} ${f(B * 0.42 + U * 2)}Z" fill="${fc}" stroke="${fc}" stroke-width="${f(U * 2)}" stroke-linejoin="round" opacity=".8"/>` + rrS(0, B * 0.42, W, H - B * 0.42, U * 2, fc, `opacity=".8"`) + rrS(s, 0, B, B, U * 2, solid, `stroke="${fc}" stroke-width="${f(U * 0.5)}"`),
      front: rrS(0, py, W, pocketH, U * 2, fc) + `<path d="M${f(U * 0.8)} ${f(py + U * 0.6)}L${f(W / 2)} ${f(py + pocketH * 0.4)}L${f(W - U * 0.8)} ${f(py + U * 0.6)}" fill="none" stroke="${tc}" stroke-opacity=".45" stroke-width="${f(U * 0.5)}" stroke-linejoin="round"/>`
        + T(W / 2, py + pocketH * 0.72, tc, W - U * 8, 2.8) };
  }
  if (k === "tag") {
    const top = U * 9, s = U * 2, tb = U * 8, W = B + s * 2, H = top + B + tb;
    const shape = `M0 ${f(top + U * 2)}Q0 ${f(top)} ${f(U * 1.6)} ${f(top - U * 1.2)}L${f(W / 2 - U * 3)} ${f(U * 1.4)}Q${f(W / 2)} 0 ${f(W / 2 + U * 3)} ${f(U * 1.4)}L${f(W - U * 1.6)} ${f(top - U * 1.2)}Q${f(W)} ${f(top)} ${f(W)} ${f(top + U * 2)}V${f(H - U * 3)}Q${f(W)} ${f(H)} ${f(W - U * 3)} ${f(H)}H${f(U * 3)}Q0 ${f(H)} 0 ${f(H - U * 3)}Z`;
    return { W, H, x: s + P, y: top + P,
      back: `<path d="${shape}" fill="${fc}"/><circle cx="${f(W / 2)}" cy="${f(U * 4.6)}" r="${f(U * 1.6)}" fill="${solid}"/>` + rrS(s, top, B, B, U * 2, solid) + T(W / 2, top + B + tb / 2, tc, W - U * 5) };
  }
  if (k === "chat") {
    const s = U * 2, tb = U * 8, tail = U * 5, W = B + s * 2, bh = s + B + tb, H = bh + tail;
    return { W, H, x: s + P, y: s + P,
      back: rrS(0, 0, W, bh, U * 3.5, fc) + `<path d="M${f(U * 6)} ${f(bh - 1)}L${f(U * 3.5)} ${f(bh + tail)}L${f(U * 14)} ${f(bh - 1)}Z" fill="${fc}" stroke="${fc}" stroke-width="${f(U * 0.6)}" stroke-linejoin="round"/>`
        + rrS(s, s, B, B, U * 2.2, solid) + T(W / 2, s + B + tb / 2, tc, W - U * 5) };
  }
  if (k === "seal") {
    const c = S + U * 2, R = (c / 2) * Math.SQRT2 + U * 4.5, W = R * 2, H = R * 2, by = R - c / 2 - U * 2;
    const ph = U * 7, pw = c * 0.85, py = by + c - U * 1;
    return { W, H, x: R - S / 2, y: by + U,
      back: `<path d="${star(R, R, R, R - U * 2.2, 26)}" fill="${fc}" stroke="${fc}" stroke-width="${f(U * 0.6)}" stroke-linejoin="round"/>` + rrS(R - c / 2, by, c, c, U * 3, solid),
      front: rrS(R - pw / 2, py, pw, ph, ph / 2, solid, `stroke="${fc}" stroke-width="${f(U * 0.6)}"`) + T(R, py + ph / 2, fc, pw - U * 4) };
  }
  if (k === "round-text") {
    const c = S + U * 2, inner = (c / 2) * Math.SQRT2 + U * 0.6, R = inner + U * 8, W = R * 2, H = R * 2, rt = inner + U * 4;
    const fs = Math.max(U * 2, Math.min(U * 4.4, (Math.PI * rt * 0.9) / len / 0.8));
    const arc = `M${f(R - rt)} ${f(R)}A${f(rt)} ${f(rt)} 0 0 1 ${f(R + rt)} ${f(R)}`;
    return { W, H, x: R - S / 2, y: R - S / 2, defs: `<defs><path id="qrt" d="${arc}"/></defs>`,
      back: `<circle cx="${f(R)}" cy="${f(R)}" r="${f(R)}" fill="${fc}"/><circle cx="${f(R)}" cy="${f(R)}" r="${f(inner)}" fill="${solid}"/>`
        + `<circle cx="${f(R - rt)}" cy="${f(R + U * 1.2)}" r="${f(U * 0.9)}" fill="${tc}"/><circle cx="${f(R + rt)}" cy="${f(R + U * 1.2)}" r="${f(U * 0.9)}" fill="${tc}"/>`
        + (raw ? `<text font-size="${f(fs)}" ${font} fill="${tc}" dominant-baseline="central"><textPath href="#qrt" startOffset="50%" text-anchor="middle">${txt}</textPath></text>` : "") };
  }
  if (k === "awning") {
    const aw = U * 9, s = U * 1.8, tb = U * 8, W = B + s * 2 + U * 2, y0 = aw + U * 0.5, H = y0 + B + tb, n = 7, sw = W / n, a = aw * 0.7;
    let stripes = "";
    for (let i = 0; i < n; i++) { const x = i * sw; stripes += `<path d="M${f(x)} 0H${f(x + sw)}V${f(a)}A${f(sw / 2)} ${f(sw / 2)} 0 0 1 ${f(x)} ${f(a)}Z" fill="${i % 2 ? solid : fc}" ${i % 2 ? `stroke="${fc}" stroke-width="${f(U * 0.3)}"` : ""}/>`; }
    return { W, H, x: U + s + P, y: y0 + P,
      back: rrS(U, aw * 0.5, W - U * 2, H - aw * 0.5, U * 2, fc) + rrS(U + s, y0, B, B, U * 2, solid) + stripes + rrS(0, 0, W, U * 1.6, U * 0.8, fc) + T(W / 2, y0 + B + tb / 2, tc, W - U * 6) };
  }
  if (k === "id-card") {
    const s = U * 2, tb = U * 9, top = U * 6, W = B + s * 2, y0 = top + U * 2.4, H = y0 + B + tb;
    return { W, H, x: s + P, y: y0 + P,
      back: rrS(W / 2 - U * 4.5, 0, U * 9, U * 6, U * 1.6, fc, `opacity=".7"`) + rrS(0, U * 3.2, W, H - U * 3.2, U * 3, fc)
        + rrS(W / 2 - U * 4, U * 4.3, U * 8, U * 1.4, U * 0.7, solid) + rrS(s, y0, B, B, U * 2, solid) + T(W / 2, y0 + B + tb / 2, tc, W - U * 5) };
  }
  // Sin marco
  return { W: S, H: S, x: 0, y: 0, back: rrS(0, 0, S, S, (S * o.radius) / 2, bgFill) };
}
