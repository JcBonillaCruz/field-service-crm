// =====================================================================
// Paso P.5 · Íconos sólidos (rellenos) de los documentos: cotización, factura y reporte. Cuadro de 24×24.
// Los mismos trazos sirven para la pantalla y para el PDF. Los huecos van en sentido contrario al contorno.
// =====================================================================
export const DOC_ICONS = {
  user: "M 12 12 a 5 5 0 1 0 0 -10 a 5 5 0 0 0 0 10 Z M 12 13.6 C 6.8 13.6 3 16.2 3 20 V 22 H 21 V 20 C 21 16.2 17.2 13.6 12 13.6 Z M 12 15 L 13.4 16.5 L 12.6 17.5 L 13.4 22 H 10.6 L 11.4 17.5 L 10.6 16.5 Z",
  pin: "M 12 22.5 C 12 22.5 4 15.5 4 9.5 a 8 8 0 0 1 16 0 C 20 15.5 12 22.5 12 22.5 Z M 12 12.5 a 3 3 0 1 0 0 -6 a 3 3 0 0 0 0 6 Z",
  phone: "M 6.6 10.8 C 8 13.6 10.4 15.9 13.2 17.4 L 15.4 15.2 C 15.7 14.9 16.1 14.8 16.4 15 C 17.5 15.4 18.7 15.6 20 15.6 C 20.6 15.6 21 16 21 16.6 V 20 C 21 20.6 20.6 21 20 21 C 10.6 21 3 13.4 3 4 C 3 3.4 3.4 3 4 3 H 7.5 C 8.1 3 8.5 3.4 8.5 4 C 8.5 5.3 8.7 6.5 9.1 7.6 C 9.2 7.9 9.1 8.3 8.9 8.6 Z M 13 2.5 A 8.5 8.5 0 0 1 21.5 11 H 19.6 A 6.6 6.6 0 0 0 13 4.4 Z M 13 6.3 A 4.7 4.7 0 0 1 17.7 11 H 15.8 A 2.8 2.8 0 0 0 13 8.2 Z",
  mail: "M 2.5 5 H 21.5 L 12 12.4 Z M 2 6.8 L 12 14.6 L 22 6.8 V 19.5 H 2 Z",
  globe: "M 12 2 C 10 4 8.7 7 8.5 11 H 15.5 C 15.3 7 14 4 12 2 Z M 8.5 13 C 8.7 17 10 20 12 22 C 14 20 15.3 17 15.5 13 Z M 9 2.5 A 10 10 0 0 0 2 11 H 6.7 C 6.8 7.6 7.6 4.7 9 2.5 Z M 2 13 A 10 10 0 0 0 9 21.5 C 7.6 19.3 6.8 16.4 6.7 13 Z M 15 2.5 C 16.4 4.7 17.2 7.6 17.3 11 H 22 A 10 10 0 0 0 15 2.5 Z M 22 13 H 17.3 C 17.2 16.4 16.4 19.3 15 21.5 A 10 10 0 0 0 22 13 Z",
  calendar: "M 7 2 H 9 V 5 H 7 Z M 15 2 H 17 V 5 H 15 Z M 3 4 H 6 V 6 H 10 V 4 H 14 V 6 H 18 V 4 H 21 V 9 H 3 Z M 3 10.4 H 21 V 21.5 H 3 Z M 6.4 12.6 V 15 H 9 V 12.6 Z M 10.7 12.6 V 15 H 13.3 V 12.6 Z M 15 12.6 V 15 H 17.6 V 12.6 Z M 6.4 16.7 V 19.1 H 9 V 16.7 Z M 10.7 16.7 V 19.1 H 13.3 V 16.7 Z",
  note: "M 4.5 2 H 13 V 8.5 H 19.5 V 22 H 4.5 Z M 14.6 2 L 19.5 6.9 H 14.6 Z M 7.8 11.5 V 13.2 H 16.2 V 11.5 Z M 7.8 15.6 V 17.3 H 14 V 15.6 Z",
  shield: "M 12 1.8 L 21 5.3 V 11.4 C 21 17 17.2 20.8 12 22.2 C 6.8 20.8 3 17 3 11.4 V 5.3 Z M 7.4 12.2 L 10.8 15.6 L 17 9 L 15.4 7.5 L 10.8 12.4 L 9 10.6 Z",
  award: "M 12 1.5 a 7.4 7.4 0 0 1 0 14.8 a 7.4 7.4 0 0 1 0 -14.8 Z M 8 9.2 L 11 12.2 L 16.4 6.6 L 15 5.3 L 11 9.4 L 9.4 7.8 Z M 6.8 16.2 L 5.4 23 L 8.8 21.4 L 10.6 23.2 L 11.4 17.8 C 9.7 17.7 8.1 17.1 6.8 16.2 Z M 17.2 16.2 L 18.6 23 L 15.2 21.4 L 13.4 23.2 L 12.6 17.8 C 14.3 17.7 15.9 17.1 17.2 16.2 Z",
  service: "M 12.07 2.72 L 12.22 1.26 L 13.78 1.26 L 13.93 2.72 L 14.80 3.08 L 15.94 2.15 L 17.05 3.26 L 16.12 4.40 L 16.48 5.27 L 17.94 5.42 L 17.94 6.98 L 16.48 7.13 L 16.12 8.00 L 17.05 9.14 L 15.94 10.25 L 14.80 9.32 L 13.93 9.68 L 13.78 11.14 L 12.22 11.14 L 12.07 9.68 L 11.20 9.32 L 10.06 10.25 L 8.95 9.14 L 9.88 8.00 L 9.52 7.13 L 8.06 6.98 L 8.06 5.42 L 9.52 5.27 L 9.88 4.40 L 8.95 3.26 L 10.06 2.15 L 11.20 3.08 Z M 13 7.8 a 1.6 1.6 0 1 0 0 -3.2 a 1.6 1.6 0 0 0 0 3.2 Z M 1.5 13.5 H 5 V 22 H 1.5 Z M 6.2 14.4 C 8.4 13 10.6 13.2 12.4 14.8 H 15.4 C 17.2 14.8 17.2 17.2 15.4 17.2 H 11.6 V 18.3 H 16.2 L 20 15.4 C 21.6 14.3 23.2 16 21.9 17.4 L 17.4 22 H 6.2 Z",
  wallet: "M 4 4 H 18 V 6.6 H 4 Z M 2 8 H 21.5 V 20.5 H 2 Z M 17 16 a 1.8 1.8 0 1 0 0 -3.6 a 1.8 1.8 0 0 0 0 3.6 Z",
  hash: "M 8.4 3 H 10.9 L 8.9 21 H 6.4 Z M 15.4 3 H 17.9 L 15.9 21 H 13.4 Z M 3.5 7.8 H 21 V 10.2 H 3.5 Z M 3 13.8 H 20.5 V 16.2 H 3 Z",
  check: "M 4.5 2.5 H 19.5 A 2 2 0 0 1 21.5 4.5 V 19.5 A 2 2 0 0 1 19.5 21.5 H 4.5 A 2 2 0 0 1 2.5 19.5 V 4.5 A 2 2 0 0 1 4.5 2.5 Z M 6.4 12.4 L 10.4 16.4 L 17.8 8.6 L 16 7 L 10.4 12.9 L 8.1 10.6 Z",
  camera: "M 8.6 3.5 H 15.4 L 17 6 H 22 V 20.5 H 2 V 6 H 7 Z M 12 17.6 a 4.6 4.6 0 1 0 0 -9.2 a 4.6 4.6 0 0 0 0 9.2 Z M 12 10.3 a 2.7 2.7 0 0 1 0 5.4 a 2.7 2.7 0 0 1 0 -5.4 Z",
} as const;
export type DocIcon = keyof typeof DOC_ICONS;

// ---------- Colores ----------
const parts = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lum = (h: string) => { const [r, g, b] = parts(h).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const mixHex = (h: string, k: number, to = 255) => `#${parts(h).map((v) => Math.round(v + (to - v) * k).toString(16).padStart(2, "0")).join("")}`;
export const isHexColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
// Cuadros de color de "Signature": fondo, letra y detalle. Si el color escogido no se leería, se usa la letra normal
export function panelColors(main: string, detail: string, light = false) {
  const dark = contrast(main, "#ffffff") >= 4 ? main : mixHex(main, 0.55, 0); // para letras sobre blanco
  const bg = light ? mixHex(main, 0.9) : main;
  const ink = light ? dark : contrast(main, "#ffffff") >= 3 ? "#ffffff" : "#0b1f3a";
  return { bg, ink, pop: contrast(detail, bg) >= (light ? 2.2 : 2.6) ? detail : ink, main: dark, detail: contrast(detail, "#ffffff") >= 2.4 ? detail : dark };
}
