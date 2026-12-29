// =====================================================================
// Paso P.2 · Dibujos (SVG) de los diseños premium nuevos.
// Un mismo dibujo sirve para la pantalla (DocPaper) y para el PDF real (sales-pdf y service-report-pdf):
// son trazos sobre una hoja de 612 puntos de ancho, con la "y" hacia abajo.
//   t → aclara (0 a 1) u oscurece (0 a -1) el color de la compañía · c → color fijo · o → transparencia
//   w → grosor de línea (si lo lleva, se dibuja el contorno y no el relleno)
// mode "band": el nombre y el título van en blanco encima del dibujo · "corner": el dibujo se asoma y la hoja queda blanca
// =====================================================================
export type Shape = { d: string; t?: number; c?: string; o?: number; w?: number };
export type Art = { mode: "band" | "corner"; h: number; drop?: number; top: Shape[]; bottom?: Shape[]; frame?: boolean };
export const ART_W = 612;
export const ART_FOOT = 24; // alto del dibujo de abajo

const n = (v: number) => Math.round(v * 100) / 100;
const poly = (...p: number[]) => p.reduce((s, v, i) => s + (i % 2 ? ` ${n(v)}` : `${i ? " L " : "M "}${n(v)}`), "") + " Z";
const circle = (x: number, y: number, r: number) => {
  const k = r * 0.5523;
  return `M ${n(x)} ${n(y - r)} C ${n(x + k)} ${n(y - r)} ${n(x + r)} ${n(y - k)} ${n(x + r)} ${n(y)} C ${n(x + r)} ${n(y + k)} ${n(x + k)} ${n(y + r)} ${n(x)} ${n(y + r)} C ${n(x - k)} ${n(y + r)} ${n(x - r)} ${n(y + k)} ${n(x - r)} ${n(y)} C ${n(x - r)} ${n(y - k)} ${n(x - k)} ${n(y - r)} ${n(x)} ${n(y - r)} Z`;
};
// ---------- Mosaico: cuadros que se van deshaciendo hacia la izquierda ----------
const MOSAIC: Shape[] = [];
[[1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 0, 0, 1], [1, 1, 1, 1, 0, 1, 1, 0, 1, 0, 0, 0, 1], [1, 1, 1, 0, 1, 0, 0, 1], [1, 0, 1, 1, 0, 0]].forEach((row, r) => row.forEach((on, k) => {
  if (on) MOSAIC.push({ d: poly(612 - (k + 1) * 16, r * 16, 612 - k * 16, r * 16, 612 - k * 16, (r + 1) * 16, 612 - (k + 1) * 16, (r + 1) * 16), t: [0, 0.35, -0.2, 0.6, 0.15][(r * 3 + k * 2) % 5] });
}));
const NODES = [[352, 22], [404, 78], [452, 14], [300, 84], [236, 16]];

// ---------- Trama: puntos que se achican al alejarse de la esquina ----------
const HALFTONE: Shape[] = [];
for (let r = 0; r < 9; r++) for (let k = 0; k < 24; k++) {
  const x = 606 - k * 11 - (r % 2) * 5.5, y = 6 + r * 9.5, far = Math.hypot((612 - x) / 250, y / 92);
  if (far < 1) HALFTONE.push({ d: circle(x, y, 4.3 * (1 - far) + 0.35), t: far < 0.45 ? 0 : 0.25 });
}
// ---------- Panal: hexágonos pegados a la esquina, unos llenos y otros solo en línea ----------
const hexa = (x: number, y: number, r: number) => poly(...Array.from({ length: 6 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 3), y + r * Math.sin((i * Math.PI) / 3)]).flat());
const HEX: Shape[] = [];
[[0, 0, 0], [0, 1, -0.25], [1, 0, 0.35], [0, 2, 0.55], [1, 1, 0], [2, 0, -0.2], [2, 1, 9], [3, 0, 0.6], [1, 2, 9], [3, 1, 9], [4, 0, 9], [0, 3, 9], [5, 0, 9]].forEach(([c, r, t]) => {
  const x = 606 - c * 26, y = 2 + r * 30 + (c % 2) * 15;
  HEX.push(t === 9 ? { d: hexa(x, y, 15), t: 0.45, w: 1 } : { d: hexa(x, y, 15.5), t });
});
// ---------- Curvas de nivel: la misma onda repetida, cada línea un poco más cerrada ----------
const LEVELS: Shape[] = Array.from({ length: 11 }, (_, i) => {
  const y = 4 + i * 9, a = 26 - i * 1.6;
  return { d: `M 0 ${n(y + 8)} C 90 ${n(y - a)} 170 ${n(y + a)} 262 ${n(y)} S 420 ${n(y - a * 1.2)} 500 ${n(y + 4)} S 590 ${n(y + a)} 612 ${n(y - 4)}`, c: "#5eead4", w: 0.8, o: 0.12 + (i % 4 === 0 ? 0.2 : 0) };
});
// ---------- Plano: cuadrícula de dibujo técnico ----------
const GRID: Shape[] = [...Array.from({ length: 50 }, (_, i) => ({ d: `M ${i * 12.5} 0 V 96`, c: "#ffffff", w: i % 5 ? 0.35 : 0.8, o: i % 5 ? 0.13 : 0.22 })), ...Array.from({ length: 8 }, (_, i) => ({ d: `M 0 ${i * 12.5} H 612`, c: "#ffffff", w: i % 5 ? 0.35 : 0.8, o: i % 5 ? 0.13 : 0.22 }))];

export const ARTS = {
  mosaic: { mode: "corner", h: 64, drop: 34, top: MOSAIC, bottom: [0, 1, 2, 3, 5, 6, 9].map((k, i) => ({ d: poly(k * 12, 12, k * 12 + 12, 12, k * 12 + 12, 24, k * 12, 24), t: [0, 0.4, -0.2, 0.6][i % 4] })) },
  voltage: { mode: "band", h: 100,
    top: [{ d: poly(0, 0, 612, 0, 612, 92, 0, 92) },
      { d: "M 236 16 H 300 L 322 38 H 352 M 352 22 V 38 M 300 84 H 372 L 392 78 H 404 M 452 14 H 420 L 396 38 H 366 M 236 16 V 0 M 452 14 V 0 M 300 84 V 92 M 404 78 H 440 L 452 92", c: "#facc15", w: 1.1, o: 0.45 },
      ...NODES.map(([x, y]) => ({ d: circle(x, y, 3), c: "#facc15", o: 0.7 })),
      { d: poly(0, 92, 612, 92, 612, 96, 0, 96), c: "#facc15" }],
    bottom: [{ d: poly(0, 14, 612, 14, 612, 24, 0, 24) }, { d: poly(0, 11, 612, 11, 612, 14, 0, 14), c: "#facc15" }] },
  climate: { mode: "band", h: 104,
    top: [{ d: poly(0, 0, 612, 0, 612, 96, 0, 96) }, { d: poly(372, 0, 612, 0, 612, 96, 318, 96), c: "#e8622c" }, { d: poly(350, 0, 372, 0, 318, 96, 296, 96), t: 0.62 },
      { d: "M 270 22 V 74 M 247.5 35 L 292.5 61 M 292.5 35 L 247.5 61 M 264 27 L 270 33 L 276 27 M 264 69 L 270 63 L 276 69", c: "#ffffff", w: 2, o: 0.24 }],
    bottom: [{ d: poly(0, 14, 372, 14, 362, 24, 0, 24) }, { d: poly(376, 14, 612, 14, 612, 24, 366, 24), c: "#e8622c" }] },
  // Paso P.4: cinco nuevos, de la misma familia de Mosaic, Voltage y Climate (geométricos y limpios)
  halftone: { mode: "corner", h: 92, drop: 46, top: HALFTONE, bottom: Array.from({ length: 16 }, (_, k) => ({ d: circle(8 + k * 11, 14, 3.4 * (1 - k / 16) + 0.3), t: k < 6 ? 0 : 0.3 })) },
  blueprint: { mode: "band", h: 104,
    top: [{ d: poly(0, 0, 612, 0, 612, 96, 0, 96) }, ...GRID,
      { d: circle(318, 48, 30), c: "#ffffff", w: 1, o: 0.5 }, { d: circle(318, 48, 19), c: "#ffffff", w: 0.7, o: 0.4 }, { d: "M 278 48 H 358 M 318 8 V 88", c: "#ffffff", w: 0.6, o: 0.5 }, { d: "M 288 90 H 348 M 288 87 V 93 M 348 87 V 93", c: "#ffffff", w: 0.7, o: 0.55 }],
    bottom: [{ d: poly(0, 15, 612, 15, 612, 24, 0, 24) }, ...Array.from({ length: 49 }, (_, i) => ({ d: `M ${(i + 1) * 12.5} ${i % 5 === 4 ? 9 : 12} V 15`, w: 0.6, t: 0.3 }))] },
  velocity: { mode: "band", h: 104,
    top: [{ d: poly(0, 0, 612, 0, 612, 96, 0, 96) }, ...[0, 1, 2, 3, 4].map((k) => ({ d: poly(318 + k * 17, 0, 318 + k * 17 + 11 - k * 1.7, 0, 264 + k * 17 + 11 - k * 1.7, 96, 264 + k * 17, 96), c: "#22d3ee", o: 0.95 - k * 0.19 }))],
    bottom: [{ d: poly(0, 15, 420, 15, 415, 24, 0, 24) }, ...[0, 1, 2, 3].map((k) => ({ d: poly(428 + k * 14, 15, 437 + k * 14, 15, 432 + k * 14, 24, 423 + k * 14, 24), c: "#22d3ee", o: 0.95 - k * 0.2 }))] },
  contour: { mode: "band", h: 104, top: [{ d: poly(0, 0, 612, 0, 612, 96, 0, 96) }, ...LEVELS, { d: poly(0, 96, 612, 96, 612, 99, 0, 99), c: "#2dd4bf" }],
    bottom: [{ d: poly(0, 14, 612, 14, 612, 24, 0, 24) }, { d: poly(0, 11.5, 612, 11.5, 612, 14, 0, 14), c: "#2dd4bf" }] },
  hex: { mode: "corner", h: 104, drop: 52, top: HEX, bottom: [[8, 20, 0], [34, 20, 9], [21, 28, 0.4]].map(([x, y, t]) => (t === 9 ? { d: hexa(x, y, 9), t: 0.45, w: 0.9 } : { d: hexa(x, y, 9), t })) },
} satisfies Record<string, Art>;
export type ArtId = keyof typeof ARTS;
export const artOf = (id: ArtId): Art => ARTS[id];

// Segundo color con el que viene el dibujo (null = solo usa el color de la compañía)
export const artDetail = (id: ArtId): string | null => artOf(id).top.find((s) => s.c && s.c !== "#ffffff")?.c ?? null;

// Color final de un trazo según el color de la compañía
// (detail = segundo color escogido por la compañía; los trazos blancos se quedan blancos)
export function artColor(s: Shape, accent: string, detail?: string | null): string {
  if (s.c) return detail && s.c !== "#ffffff" ? detail : s.c;
  const m = /^#?([0-9a-f]{6})$/i.exec(accent.trim());
  const v = parseInt(m ? m[1] : "1a2744", 16), t = s.t ?? 0;
  const f = (x: number) => Math.round(t >= 0 ? x + (255 - x) * t : x * (1 + t)).toString(16).padStart(2, "0");
  return `#${f((v >> 16) & 255)}${f((v >> 8) & 255)}${f(v & 255)}`;
}
