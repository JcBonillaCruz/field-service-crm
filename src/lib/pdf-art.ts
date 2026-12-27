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
// Cuarto de círculo pegado a una esquina de la hoja
const quarter = (x: number, y: number, r: number, sx: 1 | -1, sy: 1 | -1) => {
  const k = r * 0.5523;
  return `M ${n(x)} ${n(y)} L ${n(x + sx * r)} ${n(y)} C ${n(x + sx * r)} ${n(y + sy * k)} ${n(x + sx * k)} ${n(y + sy * r)} ${n(x)} ${n(y + sy * r)} Z`;
};
// Destello de cuatro puntas
const star = (x: number, y: number, r: number) => { const q = r * 0.16; return `M ${n(x)} ${n(y - r)} Q ${n(x + q)} ${n(y - q)} ${n(x + r)} ${n(y)} Q ${n(x + q)} ${n(y + q)} ${n(x)} ${n(y + r)} Q ${n(x - q)} ${n(y + q)} ${n(x - r)} ${n(y)} Q ${n(x - q)} ${n(y - q)} ${n(x)} ${n(y - r)} Z`; };
// Hoja: nace en (x, y) y apunta al ángulo a (grados)
const at = (x: number, y: number, a: number) => { const r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return (u: number, v: number) => `${n(x + u * c - v * s)} ${n(y + u * s + v * c)}`; };
const leaf = (x: number, y: number, a: number, l: number, w: number) => { const p = at(x, y, a); return `M ${p(0, 0)} C ${p(l * 0.25, -w)} ${p(l * 0.7, -w)} ${p(l, 0)} C ${p(l * 0.7, w)} ${p(l * 0.25, w)} ${p(0, 0)} Z`; };
const vein = (x: number, y: number, a: number, l: number) => { const p = at(x, y, a); return `M ${p(0, 0)} L ${p(l * 0.86, 0)}`; };
const drop = (x: number, y: number, r: number) => `M ${n(x)} ${n(y - r * 1.7)} C ${n(x + r * 0.35)} ${n(y - r * 0.95)} ${n(x + r)} ${n(y - r * 0.45)} ${n(x + r)} ${n(y + r * 0.1)} C ${n(x + r)} ${n(y + r * 1.25)} ${n(x - r)} ${n(y + r * 1.25)} ${n(x - r)} ${n(y + r * 0.1)} C ${n(x - r)} ${n(y - r * 0.45)} ${n(x - r * 0.35)} ${n(y - r * 0.95)} ${n(x)} ${n(y - r * 1.7)} Z`;
const house = (x: number, base: number, w: number, h: number, roof: number) => poly(x, base, x, base - h, x - 5, base - h, x + w / 2, base - h - roof, x + w + 5, base - h, x + w, base - h, x + w, base);

// ---------- Mosaico: cuadros que se van deshaciendo hacia la izquierda ----------
const MOSAIC: Shape[] = [];
[[1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 0, 0, 1], [1, 1, 1, 1, 0, 1, 1, 0, 1, 0, 0, 0, 1], [1, 1, 1, 0, 1, 0, 0, 1], [1, 0, 1, 1, 0, 0]].forEach((row, r) => row.forEach((on, k) => {
  if (on) MOSAIC.push({ d: poly(612 - (k + 1) * 16, r * 16, 612 - k * 16, r * 16, 612 - k * 16, (r + 1) * 16, 612 - (k + 1) * 16, (r + 1) * 16), t: [0, 0.35, -0.2, 0.6, 0.15][(r * 3 + k * 2) % 5] });
}));
// ---------- Pisos: duelas con distinto tono ----------
const PLANKS: Shape[] = [];
for (let r = 0; r < 6; r++) for (let x = -60 - ((r * 47) % 90), k = 0; x < 612; k++) {
  const w = 96 + ((r * 31 + k * 53) % 70), a = Math.max(0, x), b = Math.min(612, x + w);
  if (b > a) PLANKS.push({ d: poly(a, r * 18, b, r * 18, b, (r + 1) * 18 - 0.8, a, (r + 1) * 18 - 0.8), t: [0, -0.1, 0.09, -0.05, 0.05, -0.15][(r * 5 + k * 3) % 6] });
  x += w + 0.8;
}
// ---------- Obra: casas y edificios [x, ancho, alto, techo (0 = plano)] ----------
const HOMES = [[8, 46, 18, 20], [68, 30, 34, 0], [108, 58, 15, 24], [180, 26, 44, 0], [212, 50, 20, 20], [276, 38, 30, 16], [326, 24, 50, 0], [360, 60, 16, 24], [434, 34, 36, 0], [478, 54, 18, 22], [546, 26, 42, 0], [580, 36, 24, 0]];
const NODES = [[352, 22], [404, 78], [452, 14], [300, 84], [236, 16]];

export const ARTS = {
  tide: { mode: "band", h: 126,
    top: [{ d: "M 0 0 H 612 V 100 C 500 146 390 72 270 104 C 160 132 80 118 0 98 Z", t: 0.68 }, { d: "M 0 0 H 612 V 88 C 505 130 395 62 275 92 C 165 118 85 106 0 84 Z", t: 0.36 }, { d: "M 0 0 H 612 V 76 C 510 112 400 52 280 80 C 170 104 90 92 0 72 Z" }],
    bottom: [{ d: "M 0 6 C 150 -6 300 22 460 6 C 520 0 580 2 612 8 V 24 H 0 Z", t: 0.6 }, { d: "M 0 14 C 150 4 300 28 460 14 C 520 9 580 10 612 15 V 24 H 0 Z" }] },
  vector: { mode: "corner", h: 100, drop: 46,
    top: [{ d: poly(262, 0, 612, 96, 612, 74, 338, 0), t: 0.72 }, { d: poly(338, 0, 612, 74, 612, 0) }, { d: poly(470, 0, 612, 38, 612, 0), t: -0.28 }, { d: poly(0, 0, 118, 0, 0, 20), t: 0.45 }],
    bottom: [{ d: poly(0, 24, 0, 4, 210, 24) }, { d: poly(612, 24, 612, 14, 470, 24), t: 0.55 }] },
  arches: { mode: "corner", h: 104, drop: 64,
    top: [{ d: quarter(612, 0, 102, -1, 1), t: 0.8 }, { d: quarter(612, 0, 80, -1, 1), t: 0.52 }, { d: quarter(612, 0, 57, -1, 1) }, { d: quarter(612, 0, 32, -1, 1), t: 0.85 }, { d: circle(478, 22, 5), t: 0.3 }, { d: circle(458, 40, 3), t: 0.6 }],
    bottom: [{ d: quarter(0, 24, 24, 1, -1) }, { d: quarter(0, 24, 13, 1, -1), t: 0.7 }] },
  prism: { mode: "band", h: 108,
    top: [{ d: poly(0, 0, 612, 0, 612, 84, 0, 106) }, { d: poly(612, 0, 612, 84, 498, 88, 560, 0), t: -0.3 }, { d: poly(560, 0, 498, 88, 402, 91.5, 452, 0), t: 0.16 }, { d: poly(452, 0, 402, 91.5, 330, 94, 372, 0), t: -0.14 }, { d: poly(372, 0, 330, 94, 296, 95.3, 318, 0), t: 0.08 }, { d: poly(0, 0, 60, 0, 0, 72), t: -0.2 }],
    bottom: [{ d: poly(0, 24, 0, 14, 612, 6, 612, 24) }, { d: poly(612, 24, 612, 6, 540, 7, 500, 24), t: -0.3 }] },
  mosaic: { mode: "corner", h: 64, drop: 34, top: MOSAIC, bottom: [0, 1, 2, 3, 5, 6, 9].map((k, i) => ({ d: poly(k * 12, 12, k * 12 + 12, 12, k * 12 + 12, 24, k * 12, 24), t: [0, 0.4, -0.2, 0.6][i % 4] })) },
  horizon: { mode: "band", h: 122,
    top: [{ d: "M 0 0 H 612 V 82 Q 306 142 0 82 Z", t: 0.55 }, { d: "M 0 0 H 612 V 70 Q 306 130 0 70 Z" }, { d: "M 0 0 H 612 V 14 Q 420 78 0 34 Z", t: 0.14 }],
    bottom: [{ d: "M 0 24 Q 306 -8 612 24 Z" }] },
  gala: { mode: "corner", h: 52, drop: 14, frame: true,
    top: [{ d: "M 14 52 V 14 H 52", w: 2.4 }, { d: "M 598 52 V 14 H 560", w: 2.4 }, { d: poly(306, 13, 313, 20, 306, 27, 299, 20) }, { d: "M 214 20 H 290 M 322 20 H 398", w: 0.9 }],
    bottom: [] },
  skyline: { mode: "band", h: 104,
    top: [{ d: poly(0, 0, 612, 0, 612, 96, 0, 96) },
      ...HOMES.map(([x, w, h, r]) => ({ d: r ? house(x, 96, w, h, r) : poly(x, 96, x, 96 - h, x + w, 96 - h, x + w, 96), t: -0.3 })),
      ...HOMES.flatMap(([x, w, h]) => Array.from({ length: Math.floor(h / 14) }, (_, k) => k).flatMap((k) => Array.from({ length: Math.floor((w - 6) / 11) }, (_, c) => ({ d: poly(x + 6 + c * 11, 93 - h + 5 + k * 12, x + 11 + c * 11, 93 - h + 5 + k * 12, x + 11 + c * 11, 93 - h + 11 + k * 12, x + 6 + c * 11, 93 - h + 11 + k * 12), c: (c * 3 + k * 5 + x) % 4 ? "#ffffff" : "#ffc37d", o: (c * 3 + k * 5 + x) % 4 ? 0.16 : 0.75 })))),
      { d: poly(0, 96, 612, 96, 612, 101, 0, 101), t: 0.5 }],
    bottom: [{ d: poly(0, 16, 612, 16, 612, 24, 0, 24) }] },
  garden: { mode: "corner", h: 110, drop: 64,
    top: [[612, -4, 172, 118, 17, 0.55], [616, 0, 150, 112, 19, 0], [620, 6, 126, 96, 16, 0.3], [560, -6, 158, 86, 13, 0.72], [622, 30, 112, 74, 12, -0.25]].flatMap(([x, y, a, l, w, t]) => [{ d: leaf(x, y, a, l, w), t }, { d: vein(x, y, a, l), t: Math.min(1, t + 0.45), w: 0.9 }]),
    bottom: [[-6, 26, -14, 74, 9, 0.5], [-4, 28, -28, 52, 9, 0]].map(([x, y, a, l, w, t]) => ({ d: leaf(x, y, a, l, w), t })) },
  water: { mode: "band", h: 122,
    top: [{ d: "M 0 0 H 612 V 96 C 560 114 520 78 460 96 C 400 114 360 78 300 96 C 240 114 200 78 140 96 C 80 114 40 82 0 96 Z", t: 0.6 }, { d: "M 0 0 H 612 V 82 C 560 100 520 66 460 82 C 400 100 360 66 300 82 C 240 100 200 66 140 82 C 80 100 40 68 0 82 Z" },
      { d: drop(326, 34, 13), t: 0.3, o: 0.75 }, { d: drop(362, 60, 8), t: 0.45, o: 0.7 }, { d: drop(296, 64, 6), t: 0.45, o: 0.6 }, { d: circle(24, 18, 5), t: 0.35, o: 0.6 }, { d: circle(598, 88, 3), t: 0.5, o: 0.7 }],
    bottom: [{ d: "M 0 12 C 60 2 100 20 160 12 C 220 2 260 20 320 12 C 380 2 420 20 480 12 C 540 2 580 18 612 12 V 24 H 0 Z" }] },
  voltage: { mode: "band", h: 100,
    top: [{ d: poly(0, 0, 612, 0, 612, 92, 0, 92) },
      { d: "M 236 16 H 300 L 322 38 H 352 M 352 22 V 38 M 300 84 H 372 L 392 78 H 404 M 452 14 H 420 L 396 38 H 366 M 236 16 V 0 M 452 14 V 0 M 300 84 V 92 M 404 78 H 440 L 452 92", c: "#facc15", w: 1.1, o: 0.45 },
      ...NODES.map(([x, y]) => ({ d: circle(x, y, 3), c: "#facc15", o: 0.7 })),
      { d: poly(0, 92, 612, 92, 612, 96, 0, 96), c: "#facc15" }],
    bottom: [{ d: poly(0, 14, 612, 14, 612, 24, 0, 24) }, { d: poly(0, 11, 612, 11, 612, 14, 0, 14), c: "#facc15" }] },
  sparkle: { mode: "band", h: 116,
    top: [{ d: "M 0 0 H 612 V 78 Q 440 126 250 92 Q 110 68 0 96 Z", t: 0.62 }, { d: "M 0 0 H 612 V 66 Q 440 112 250 80 Q 110 56 0 84 Z" },
      { d: star(318, 30, 17), c: "#ffffff", o: 0.9 }, { d: star(350, 56, 9), c: "#ffffff", o: 0.75 }, { d: star(288, 58, 7), c: "#ffffff", o: 0.6 }, { d: circle(262, 26, 7), c: "#ffffff", o: 0.16 }, { d: circle(376, 22, 11), c: "#ffffff", o: 0.13 }, { d: circle(20, 70, 10), c: "#ffffff", o: 0.13 }],
    bottom: [{ d: "M 0 14 Q 300 -4 612 16 V 24 H 0 Z" }, { d: star(588, 8, 7), t: 0.5 }] },
  hardwood: { mode: "band", h: 114, top: [{ d: poly(0, 0, 612, 0, 612, 108, 0, 108), t: -0.4 }, ...PLANKS, { d: poly(0, 108, 612, 108, 612, 112, 0, 112), t: 0.55 }],
    bottom: [{ d: poly(0, 12, 200, 12, 200, 24, 0, 24), t: -0.1 }, { d: poly(201, 12, 420, 12, 420, 24, 201, 24) }, { d: poly(421, 12, 612, 12, 612, 24, 421, 24), t: -0.18 }] },
  climate: { mode: "band", h: 104,
    top: [{ d: poly(0, 0, 612, 0, 612, 96, 0, 96) }, { d: poly(372, 0, 612, 0, 612, 96, 318, 96), c: "#e8622c" }, { d: poly(350, 0, 372, 0, 318, 96, 296, 96), t: 0.62 },
      { d: "M 262 22 V 74 M 239.5 35 L 284.5 61 M 284.5 35 L 239.5 61 M 256 27 L 262 33 L 268 27 M 256 69 L 262 63 L 268 69", c: "#ffffff", w: 2, o: 0.24 }],
    bottom: [{ d: poly(0, 14, 372, 14, 362, 24, 0, 24) }, { d: poly(376, 14, 612, 14, 612, 24, 366, 24), c: "#e8622c" }] },
} satisfies Record<string, Art>;
export type ArtId = keyof typeof ARTS;
export const artOf = (id: ArtId): Art => ARTS[id];

// Color final de un trazo según el color de la compañía
export function artColor(s: Shape, accent: string): string {
  if (s.c) return s.c;
  const m = /^#?([0-9a-f]{6})$/i.exec(accent.trim());
  const v = parseInt(m ? m[1] : "1a2744", 16), t = s.t ?? 0;
  const f = (x: number) => Math.round(t >= 0 ? x + (255 - x) * t : x * (1 + t)).toString(16).padStart(2, "0");
  return `#${f((v >> 16) & 255)}${f((v >> 8) & 255)}${f(v & 255)}`;
}
