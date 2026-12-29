import type { PDFFont, PDFImage, PDFPage } from "pdf-lib";
import { ART_FOOT, Shape, artColor, artOf } from "@/lib/pdf-art";
import { TEMPLATE_DEFS, detailOf } from "@/lib/pdf-templates";
import type { Cat } from "@/lib/seo-speed";
import { Model, Part, Points, mapDay, rankOf, topPct } from "@/lib/seo-pdf";
import { pdfText } from "@/lib/seo-pdf-text";
import type { Lang } from "@/lib/seo-portal";

// =====================================================================
// Paso M.5e · El dibujo del reporte: PDF de verdad, hoja carta, letra Poppins, círculos y colores sólidos.
// Las medidas son las del diseño aprobado (hoja de 816 × 1056): por eso aquí todo va en esas unidades, con la "y" hacia abajo.
// Cada parte sabe cuánto mide; si se quita una, lo demás se acomoda solo y no quedan hojas vacías.
// =====================================================================
export type SeoStyle = { tpl: string; main: string; detail: string };
export type SeoBrand = { company: string; logo: string | null; site: string | null; phone: string | null; powered: boolean };
export type Weight = "Regular" | "Medium" | "SemiBold" | "Bold";
export type FontFiles = Record<Weight, ArrayBuffer | Uint8Array>;
export const SEO_TPLS = TEMPLATE_DEFS.filter((t) => t.art);
export const FIRST_TPL = "art-mosaic";
export const seoTpl = (id?: string | null) => SEO_TPLS.find((t) => t.id === id) ?? SEO_TPLS.find((t) => t.id === FIRST_TPL)!;
export const seoBase = (id?: string | null) => { const t = seoTpl(id); return { main: t.accent, detail: detailOf(t.id) ?? "#e8713a" }; };

export const INK = "#1a2744", GRAY = "#55606e", TEXT = "#3c4657", LINE = "#dfe3e8", TRACK = "#eef1f4", BACK = "#9aa6b5", BLUE = "#2f6fe0", PURPLE = "#6d3fc0", GREEN = "#1f9d57", DEEP = "#157f3c", RED = "#c92f2f", MINT = "#dcf2e5";
export const BAND = [DEEP, "#f5c518", "#f08a24", RED];
const rgbOf = (h: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(h.trim()), n = parseInt(m ? m[1] : "1a2744", 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const tint = (h: string, k: number) => `#${rgbOf(h).map((v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, "0")).join("")}`;
// Letra blanca o azul marino, la que mejor se lea encima de un color
export const on = (h: string) => { const [r, g, b] = rgbOf(h).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }), l = 0.2126 * r + 0.7152 * g + 0.0722 * b; return 1.05 / (l + 0.05) >= (l + 0.05) / 0.071 ? "#ffffff" : INK; };

// La esquina Mosaic del diseño aprobado, una distinta por hoja: [fila, columna, tono] · 4 = color de detalle
const MOSAIC = ["02 0,05 1,06 0,07 3,08 0,09 1,11 4,12 1,15 4,16 1,18 4,19 0,23 3,24 0,25 3,26 1,27 3,28 2,29 2", "00 0,01 0,03 1,04 4,05 1,06 4,07 2,08 4,09 1,12 4,13 1,16 3,17 0,18 0,19 0,22 1,23 1,26 4,27 3,28 0,29 0", "00 1,02 0,03 0,04 2,05 1,06 3,07 0,08 0,09 0,12 0,13 3,14 0,15 0,17 2,18 0,19 0,24 2,25 2,28 3,29 0"].map((s) => s.split(",").map((x) => [Number(x[0]), Number(x[1]), Number(x[3])]));

let cache: Promise<FontFiles> | null = null;
export function seoFonts(): Promise<FontFiles> {
  const names: Weight[] = ["Regular", "Medium", "SemiBold", "Bold"];
  cache ??= Promise.all(names.map((n) => fetch(`/fonts/Poppins-${n}.ttf`).then((r) => { if (!r.ok) throw new Error("font"); return r.arrayBuffer(); })))
    .then((l) => Object.fromEntries(names.map((n, i) => [n, l[i]])) as FontFiles).catch((e) => { cache = null; throw e; });
  return cache;
}

export const L0 = 56, R0 = 760, W0 = R0 - L0, END = 985, GAP = 15; // margen, ancho y hasta dónde llega el contenido
export const CHECK = "M 6.5 11.5 L 9.5 14.5 L 15.5 8", PLUS = "M 11 6.5 V 15.5 M 6.5 11 H 15.5", MINUS = "M 7 11 H 15";
export type Col = { t: string; c: string; d: string; list: string[]; more?: string };
export type Block = { h: number; draw: (y: number) => void };

// Los pinceles, el encabezado y el pie de cualquier documento de Marketing (el reporte del mes y la auditoría)
export type Sheet = { lang: Lang; kind: string; client: string; when: string };
export async function sheetKit(m: Sheet, style: SeoStyle, brand: SeoBrand, files: FontFiles) {
  const [{ PDFDocument, rgb, LineCapStyle }, fk, { loadImage }] = await Promise.all([import("pdf-lib"), import("@pdf-lib/fontkit"), import("@/lib/sales-pdf")]); // se bajan solo al armar el PDF
  const L = pdfText(m.lang), tpl = seoTpl(style.tpl), art = artOf(tpl.art!), base = seoBase(tpl.id), main = style.main || base.main, detail = style.detail || base.detail, mosaic = tpl.art === "mosaic";
  const pdf = await PDFDocument.create(); pdf.registerFontkit((fk as unknown as { default?: Parameters<typeof pdf.registerFontkit>[0] }).default ?? (fk as unknown as Parameters<typeof pdf.registerFontkit>[0]));
  pdf.setTitle(`${m.kind} · ${m.client} · ${m.when}`, { showInWindowTitleBar: true }); pdf.setAuthor(brand.company); pdf.setCreator(brand.powered ? "BrightPro" : brand.company); pdf.setLanguage(m.lang === "es" ? "es-US" : "en-US");
  const F = {} as Record<Weight, PDFFont>; for (const w of ["Regular", "Medium", "SemiBold", "Bold"] as Weight[]) F[w] = await pdf.embedFont(files[w]);
  const known = new Set(F.Regular.getCharacterSet()), logo = await loadImage(pdf, brand.logo), K = 0.75, H = 792;
  let page: PDFPage;

  // ---------- Pinceles ----------
  const col = (h: string) => { const [r, g, b] = rgbOf(h); return rgb(r / 255, g / 255, b / 255); };
  // Lo que Poppins no trae (emojis, otros alfabetos) se quita para que nunca salga un cuadrito vacío
  const safe = (s: string) => Array.from(s.normalize("NFC").replace(/[\u00a0\u202f\u2009]/g, " ")).filter((c) => known.has(c.codePointAt(0)!)).join("").replace(/ +([,.;:!?])/g, "$1");
  const wide = (s: string, z: number, f: Weight = "Regular") => F[f].widthOfTextAtSize(safe(s), z);
  const put = (s: string, x: number, y: number, z: number, f: Weight = "Regular", c = INK, at: "l" | "m" | "r" = "l") => { const t = safe(s); if (t) page.drawText(t, { x: (x - (at === "l" ? 0 : wide(t, z, f) / (at === "m" ? 2 : 1))) * K, y: H - y * K, size: z * K, font: F[f], color: col(c) }); };
  const wrap = (s: string, z: number, max: number, f: Weight = "Regular"): string[] => {
    const out: string[] = [];
    for (const p of safe(s.replace(/\r/g, "")).length ? s.split("\n") : []) { let l = ""; for (let w of safe(p).split(/\s+/).filter(Boolean)) {
      while (wide(w, z, f) > max) { let n = w.length - 1; while (n > 1 && wide(w.slice(0, n), z, f) > max) n--; if (l) { out.push(l); l = ""; } out.push(w.slice(0, n)); w = w.slice(n); } // una dirección larguísima se parte
      const n = l ? `${l} ${w}` : w; if (wide(n, z, f) <= max) l = n; else { out.push(l); l = w; } } if (l) out.push(l); }
    return out;
  };
  // La letra se achica un poco para que un nombre largo quepa en su lugar, sin cortarlo
  const fit = (s: string, z: number, max: number, f: Weight, min: number) => { let n = z; while (n > min && wide(s, n, f) > max) n -= 0.25; return n; };
  const lines = (l: string[], x: number, y: number, z: number, lh: number, f: Weight = "Regular", c = INK, at: "l" | "m" | "r" = "l") => { l.forEach((t, i) => put(t, x, y + lh * i + lh / 2 + z * 0.35, z, f, c, at)); return l.length * lh; };
  const box = (x: number, y: number, w: number, h: number, c: string) => page.drawRectangle({ x: x * K, y: H - (y + h) * K, width: w * K, height: h * K, color: col(c) });
  const dot = (x: number, y: number, r: number, c: string, edge?: number) => page.drawCircle({ x: x * K, y: H - y * K, size: r * K, color: col(c), ...(edge ? { borderColor: rgb(1, 1, 1), borderWidth: edge * K } : {}) });
  const path = (d: string, x: number, y: number, c: string, w: number, scale = K, cap = true) => page.drawSvgPath(d, { x: x * K, y: H - y * K, scale, borderColor: col(c), borderWidth: w, ...(cap ? { borderLineCap: LineCapStyle.Round } : {}) }); // w va en unidades del dibujo
  const n2 = (v: number) => Math.round(v * 1000) / 1000;
  // Pedazo de círculo que empieza arriba y gira como el reloj. from y to: de 0 a 1
  const arc = (x: number, y: number, r: number, from: number, to: number, c: string, w: number, cap = true) => {
    if (to - from <= 0) return;
    if (to - from >= 0.999) return page.drawCircle({ x: x * K, y: H - y * K, size: r * K, borderColor: col(c), borderWidth: w * K });
    const q = Math.max(1, Math.ceil((to - from) * 4)), step = ((to - from) / q) * 2 * Math.PI, k = (4 / 3) * Math.tan(step / 4) * r; let t = from * 2 * Math.PI, d = `M ${n2(r * Math.sin(t))} ${n2(-r * Math.cos(t))}`;
    for (let i = 0; i < q; i++) { const u = t + step; d += ` C ${n2(r * Math.sin(t) + k * Math.cos(t))} ${n2(-r * Math.cos(t) + k * Math.sin(t))} ${n2(r * Math.sin(u) - k * Math.cos(u))} ${n2(-r * Math.cos(u) - k * Math.sin(u))} ${n2(r * Math.sin(u))} ${n2(-r * Math.cos(u))}`; t = u; }
    path(d, x, y, c, w, K, cap);
  };
  const ring = (x: number, y: number, r: number, w: number, part: number, c: string, track: string) => { if (track !== "none") arc(x, y, r, 0, 1, track, w); if (part > 0) arc(x, y, r, 0, Math.max(0.004, part), c, w); };
  const head = (y: number, t: string, sub: string) => { put(t, L0, y + 18, 18, "Bold"); lines(wrap(sub, 12.5, W0), L0, y + 24.5, 12.5, 18, "Regular", GRAY); };
  const HEAD = 43;
  const legend = (y: number, l: [string, string][]) => { let x = L0; for (const [c, t] of l) { dot(x + 6, y + 9, 6, c); put(t, x + 18, y + 13.2, 12, "Regular", TEXT); x += 18 + wide(t, 12) + 18; } };

  // ---------- Encabezado de cada hoja ----------
  const drawArt = (list: Shape[], top: number) => list.forEach((q) => { const c = col(artColor(q, main, detail)); page.drawSvgPath(q.d, q.w ? { x: 0, y: top, borderColor: c, borderWidth: q.w, borderOpacity: q.o ?? 1 } : { x: 0, y: top, color: c, opacity: q.o ?? 1, borderWidth: 0 }); });
  const band = art.mode === "band", footUp = !mosaic && art.bottom ? 8 : 0, tones = main.toLowerCase() === "#1a2744" ? ["#1a2744", "#3a4a6b", "#6b7a96", "#aab4c5"] : [main, tint(main, 0.15), tint(main, 0.38), tint(main, 0.64)];
  const putLogo = (x: number, y: number, w: number, h: number): number => { if (!logo) return 0; const k = Math.min(w / logo.width, h / logo.height), a = logo.width * k, b = logo.height * k; page.drawImage(logo, { x: x * K, y: H - (y + (h + b) / 2) * K, width: a * K, height: b * K }); return a; };
  const newPage = (): number => { // devuelve dónde empieza el contenido
    page = pdf.addPage([612, H]); const i = pdf.getPageCount() - 1, kind = `${m.kind} · ${m.when}`;
    if (!mosaic && art.bottom) drawArt(art.bottom, ART_FOOT);
    if (band && i === 0) {
      drawArt(art.top, H); const ink = on(main);
      if (logo) { const k = Math.min(150 / logo.width, 38 / logo.height), a = logo.width * k, b = logo.height * k; box(L0, 16, a + 18, b + 14, "#ffffff"); putLogo(L0 + 9, 23, a, b); } else put(brand.company, L0, 48, fit(brand.company, 20, 250, "Bold", 11), "Bold", ink);
      put(m.client, L0, 92, fit(m.client, 14, 250, "Bold", 9), "Bold", ink); put(kind, L0, 110, fit(kind, 12, 250, "Regular", 9), "Regular", ink);
      return art.h / K + 18;
    }
    if (mosaic) MOSAIC[i % 3].forEach(([r, c, t]) => box(586 + c * 23, r * 23, 22, 22, t === 4 ? detail : tones[t]));
    else if (band) { box(0, 0, 816, 10, main); box(0, 10, 816, 4, detail); } else if (i === 0) drawArt(art.top, H); else box(0, 0, 816, 10, main);
    const w = logo ? (logo.width < logo.height * 1.6 ? putLogo(L0, 25, 140, 62) : putLogo(L0, 34, 140, 48)) : 0, x = logo ? L0 + w + 18 : L0; // un logo cuadrado va más alto, para que se lea
    if (logo) { put(m.client, x, 52, fit(m.client, 13, 566 - x, "Bold", 9), "Bold"); put(kind, x, 71, fit(kind, 12.5, 566 - x, "Regular", 9), "Regular", GRAY); }
    else { put(brand.company, x, 52, fit(brand.company, 17, 566 - x, "Bold", 10), "Bold"); const t = `${m.client} · ${kind}`; put(t, x, 73, fit(t, 12.5, 566 - x, "Regular", 8), "Regular", GRAY); }
    return 97;
  };

  const grid = (p: Points, x: number, y: number, size: number) => {
    const lat = p.map((q) => q[0]), lng = p.map((q) => q[1]), a = Math.min(...lat), b = Math.max(...lat), c = Math.min(...lng), d = Math.max(...lng), n = Math.max(2, Math.round(Math.sqrt(p.length))), step = size / n, r = step * 0.454;
    for (const q of p) { const px = x + step / 2 + (d > c ? (q[1] - c) / (d - c) : 0.5) * (size - step), py = y + step / 2 + (b > a ? (b - q[0]) / (b - a) : 0.5) * (size - step), k = rankOf(q[2]), t = k === 3 ? "20+" : String(q[2]), z = step * (k === 3 ? 0.34 : 0.39);
      dot(px, py, r, BAND[k]); if (z >= 6) put(t, px, py + z * 0.35, z, "SemiBold", k === 1 || k === 2 ? INK : "#ffffff", "m"); }
  };

  const mark = (x: number, y: number, c: string, d: string) => { dot(x + 11, y + 11, 11, c); path(d, x, y, "#ffffff", 2.2); };
  const cols = (l: Col[]) => { const two = l.length > 1, w = two ? 338 : W0, rows = l.map((c) => c.list.map((x) => wrap(x, 13, w - 32))), one = (r: string[]) => Math.max(22, r.length * 20) + 10, h = 32 + Math.max(...rows.map((r, i) => r.reduce((a, x) => a + one(x), 0) + (l[i].more ? 24 : 0)));
    return { h, draw: (y: number) => l.forEach((c, i) => { const x = L0 + i * 366; put(c.t, x, y + 16, 15, "Bold"); let yy = y + 32; rows[i].forEach((r) => { mark(x, yy + 5, c.c, c.d); lines(r, x + 32, yy + (r.length === 1 ? 6 : 5), 13, 20); yy += one(r); }); if (c.more) put(c.more, x + 32, yy + 14, 12.5, "Regular", GRAY); }) }; };
  const some = (l: string[], extra: number, max: number) => { const n = extra + Math.max(0, l.length - max); return { list: l.slice(0, max), more: n ? L.more(n) : "" }; };
  const start = band ? art.h / K + 18 : 97, MIN = 9, sum = (l: Block[]) => l.reduce((a, b) => a + b.h, 0), tall = (l: Block[]) => sum(l) + Math.max(0, l.length - 1) * MIN;
  // Acomoda los grupos en hojas, pone el pie y entrega el archivo
  const finish = (groups: Block[][]): Promise<Uint8Array> => {
  const sheets: Block[][] = [[]]; const room = (i: number) => END - footUp - (i ? 97 : start);
  for (const g of groups) {
    if (!g.length) continue;
    const now = sheets[sheets.length - 1]; if (now.length && tall([...now, ...g]) <= room(sheets.length - 1)) { now.push(...g); continue; }
    if (now.length) sheets.push([]);
    for (const b of g) { const s = sheets[sheets.length - 1]; if (s.length && tall([...s, b]) > room(sheets.length - 1)) sheets.push([b]); else s.push(b); }
  }
  sheets.forEach((s, i) => { let y = newPage(); const g = Math.min(GAP + 12, Math.max(MIN, (room(i) - sum(s)) / Math.max(1, s.length - 1))); for (const b of s) { b.draw(y); y += b.h + g; } });
  pdf.getPages().forEach((p, i, all) => { page = p; const y = 1021 - footUp; page.drawLine({ start: { x: L0 * K, y: H - (y - 24) * K }, end: { x: R0 * K, y: H - (y - 24) * K }, thickness: 0.75, color: col(LINE) });
    put([brand.site, brand.phone].filter(Boolean).join(" · ") || brand.company, L0, y, 12, "Regular", GRAY); put(`${brand.powered ? `${L.by} · ` : ""}${L.page(i + 1, all.length)}`, R0, y, 12, "Regular", GRAY, "r"); });
  return pdf.save();
  };
  return { L, F, K, H, main, detail, mosaic, corner: art.mode === "corner", start, footUp, MIN, sum, tall, col, wide, put, wrap, fit, lines, box, dot, path, arc, ring, head, HEAD, legend, grid, cols, some, n2, finish, get page() { return page; } };
}

export async function buildSeoPdf(m: Model, points: Record<string, Points | null>, style: SeoStyle, brand: SeoBrand, files: FontFiles, off: Part[] = []): Promise<Uint8Array> {
  const kit = await sheetKit({ lang: m.lang, kind: pdfText(m.lang).kind, client: m.client, when: m.period }, style, brand, files), use = (p: Part) => m.has[p] && !off.includes(p);
  const { L, K, H, main, detail, mosaic, start, footUp, tall, col, wide, put, wrap, fit, lines, box, dot, path, arc, ring, head, HEAD, legend, grid, cols, some, n2 } = kit;

  // ---------- Hoja 1 ----------
  const title = (): Block => { const t = wrap(m.title, 28, kit.corner && !mosaic ? 560 : W0, "Bold"), s = wrap(m.note, 14, W0); return { h: t.length * 34 + 6 + s.length * 22, draw: (y) => { lines(t, L0, y, 28, 34, "Bold"); lines(s, L0, y + t.length * 34 + 6, 14, 22, "Regular", TEXT); } }; };
  const COLOR = { clicks: BLUE, views: PURPLE, visits: detail, map: GREEN };
  const rings = (): Block => ({ h: 181, draw: (y) => { const w = W0 / m.rings.length; m.rings.forEach((r, i) => {
    const x = L0 + w * (i + 0.5), c = COLOR[r.k], s = 136 / 150;
    ring(x, y + 68, 66 * s, 12 * s, r.fill, c, tint(c, 0.85)); if (r.back !== null) ring(x, y + 68, 51 * s, 6 * s, r.back, BACK, TRACK);
    const z = fit(r.now, r.k === "map" ? 25.4 : 29, 76, "Bold", 12); put(r.now, x, y + 68 + z * 0.35, z, "Bold", INK, "m");
    put(L.ring[r.k], x, y + 158, fit(L.ring[r.k], 14, w - 6, "Bold", 10), "Bold", INK, "m");
    // La palabra sale solo si cabe con letra legible (abajo, en el mapa, sale completa)
    const was = r.was !== null ? L.before(r.was) : "", full = r.word ? [m.lang === "es" ? `«${r.word}»` : `“${r.word}”`, was].filter(Boolean).join(", ") : was, sub = wide(full, 10.5) <= w - 4 ? full : was; put(sub, x, y + 175.5, fit(sub, 12, w - 4, "Regular", 8.5), "Regular", GRAY, "m");
  }); } });
  const map = (size: number): Block | null => {
    const now = m.map && points[m.map.now.key]; if (!m.map || !now?.length) return null;
    const was = m.map.was ? points[m.map.was.key] ?? null : null, hh = HEAD + 15 + 26, h = hh + size + 15 + 18, cap = (b: string, s: typeof m.map.now, x0: number, y: number) => { const t = ` · ${mapDay(s, m.lang)} · ${L.avg(s.atrp)}`, bw = wide(b, 13, "Bold"), x = Math.min(x0, R0 - bw - wide(t, 13)); put(b, x, y + 14, 13, "Bold"); put(t, x + bw, y + 14, 13, "Regular", GRAY); };
    return { h, draw: (y) => {
      head(y, L.mapT(m.map!.k), L.mapS); const gy = y + hh, cy = y + HEAD + 15, pct = topPct(now), cx = was?.length ? L0 + W0 / 2 : 560, x2 = R0 - size;
      if (was?.length) { cap(L.was, m.map!.was!, L0, cy); grid(was, L0, gy, size); cap(L.now, m.map!.now, x2, cy); grid(now, x2, gy, size); } else { cap(L.now, m.map!.now, L0, cy); grid(now, L0, gy, size); }
      const s = 124 / 130, my = gy + size / 2 - 38; ring(cx, my, 56 * s, 13 * s, pct / 100, DEEP, MINT); put(`${pct}%`, cx, my + 9.5, 26.7, "Bold", INK, "m");
      const t = wrap(L.top3, 13, 140, "SemiBold"), th = lines(t, cx, my + 68, 13, 18, "SemiBold", INK, "m"); if (was?.length) put(L.before(`${topPct(was)}%`), cx, my + 68 + th + 17, 12, "Regular", GRAY, "m");
      legend(gy + size + 15, L.bands.map((t, i) => [BAND[i], t]));
    } };
  };
  const google = (): Block => ({ h: 191, draw: (y) => {
    const g = m.google, c = m.came;
    if (g) {
      put(L.dayT, L0, y + 18, 18, "Bold"); put(L.dayS, L0, y + 37.5, 12.5, "Regular", GRAY);
      const wd = c ? 384 : W0 - 16, x0 = L0 + 8, y0 = y + 49, top = Math.max(...g.views, 1), px = (i: number) => x0 + (wd * i) / Math.max(1, g.views.length - 1), py = (v: number, t = top) => y0 + 112 - (90 * v) / t;
      const line = (l: number[], t: number) => l.map((v, i) => `${i ? "L" : "M"} ${n2(px(i))} ${n2(py(v, t))}`).join(" ");
      kit.page.drawSvgPath(`${line(g.views, top)} L ${n2(px(g.views.length - 1))} ${n2(y0 + 112)} L ${n2(x0)} ${n2(y0 + 112)} Z`, { x: 0, y: H, scale: K, color: col("#e9e1f8"), borderWidth: 0 });
      path(line(g.views, top), 0, 0, PURPLE, 2.4); kit.page.drawLine({ start: { x: x0 * K, y: H - (y0 + 112) * K }, end: { x: (x0 + wd) * K, y: H - (y0 + 112) * K }, thickness: 0.75, color: col("#c9d0d8") });
      // Pocos clics: un círculo por día con su número. Muchos: su propia línea azul
      const many = g.clicks.filter((v) => v > 0).length > 16 || Math.max(...g.clicks) > 99, ct = Math.max(...g.clicks, 1);
      if (many) path(line(g.clicks, ct * 1.6), 0, 0, BLUE, 2.2); else g.clicks.forEach((v, i) => { if (v > 0) { dot(px(i), y0 + 112, 8.5, BLUE, 1.5); put(String(v), px(i), y0 + 116, 11, "Bold", "#ffffff", "m"); } });
      const i = g.views.indexOf(top), tag = L.times(top.toLocaleString("en-US")), left = px(i) - 9 - wide(tag, 11.5, "SemiBold") > x0; put(tag, px(i) + (left ? -9 : 9), py(top) + 5, 11.5, "SemiBold", PURPLE, left ? "r" : "l");
      if (many) { const j = g.clicks.indexOf(ct), ct2 = L.clicks(ct.toLocaleString("en-US")), r = px(j) + 9 + wide(ct2, 11.5, "SemiBold") < x0 + wd; put(ct2, px(j) + (r ? 9 : -9), py(ct, ct * 1.6) - 4, 11.5, "SemiBold", BLUE, r ? "l" : "r"); }
      put(g.from, x0, y0 + 138, 11, "Medium", GRAY); put(g.to, x0 + wd, y0 + 138, 11, "Medium", GRAY, "r");
    }
    if (c) {
      const x = g ? 480 : L0, cy = y + 47 + 71, PIE: Record<string, string> = { direct: main, organic: BLUE, social: detail, gbp: GREEN, ads: PURPLE, referral: "#5b8def", other: BACK }; put(L.fromT, x, y + 18, 18, "Bold"); put(c.label, x, y + 37.5, 12.5, "Regular", GRAY);
      let t = 0; const s = 124 / 130, cut = c.list.length > 1 ? 0.0055 : 0; for (const q of c.list) { const f = q.n / c.n; arc(x + 62, cy, 46 * s, t, t + Math.max(f - cut, 0.004), PIE[q.k], 20 * s, false); t += f; }
      const nn = c.n.toLocaleString("en-US"); put(nn, x + 62, cy + 5, fit(nn, 23, 62, "Bold", 11), "Bold", INK, "m"); put(L.visits, x + 62, cy + 18.5, 10.5, "Medium", GRAY, "m");
      const y1 = cy - (c.list.length * 21) / 2; c.list.forEach((q, i) => { const yy = y1 + i * 21 + 14.5; dot(x + 143, yy - 4, 5, PIE[q.k]); put(L.ch[q.k], x + 155, yy, 12); put(q.n.toLocaleString("en-US"), x + 155 + wide(L.ch[q.k], 12) + 7, yy, 12, "Bold"); });
    }
  } });

  // ---------- Hoja 2 ----------
  const rivals = (): Block => ({ h: HEAD + 15 + 18 + 15 + 20 + m.rivals.length * 48 + 6, draw: (y) => {
    head(y, L.winT, `${L.winS} · ${L.scanOf(m.scanDay)}`); legend(y + HEAD + 15, [[main, L.you], [detail, L.them]]);
    const y0 = y + HEAD + 48, sx = 704 / 716, X = (v: number) => L0 + (250 + (Math.min(21, Math.max(1, v)) - 1) * 22) * sx, bottom = y0 + 20 + m.rivals.length * 48;
    for (const v of [1, 5, 10, 15, 20]) { kit.page.drawLine({ start: { x: X(v) * K, y: H - (y0 + 20) * K }, end: { x: X(v) * K, y: H - bottom * K }, thickness: 0.75, color: col("#e6eaee") }); put(String(v), X(v), y0 + 12.5, 12, "SemiBold", GRAY, "m"); }
    m.rivals.forEach((r, i) => {
      const cy = y0 + 49 + i * 48 - 6, sub = r.first ? L.first(r.name) : r.tie ? L.tie(r.name) : L.above(r.name), max = Math.min(X(Math.min(r.me, r.them)) - 26 - L0, 330);
      box(L0, cy - 17, Math.max(wide(sub, fit(sub, 12, Math.max(max, 224), "Medium", 7.5), "Medium"), 236) + 5, 38, "#ffffff");
      put(r.k, L0, cy - 2, fit(r.k, 13.5, 236, "Bold", 8), "Bold"); put(sub, L0, cy + 15, fit(sub, 12, Math.max(max, 224), "Medium", 7.5), "Medium", r.first ? DEEP : GRAY);
      let a = X(r.me), b = X(r.them); const near = Math.abs(a - b) < 38; if (near) { const mid = (a + b) / 2, s = r.me <= r.them ? -1 : 1; a = mid + s * 19; b = mid - s * 19; }
      if (!near) kit.page.drawLine({ start: { x: b * K, y: H - cy * K }, end: { x: a * K, y: H - cy * K }, thickness: 7 * K, color: col(tint(detail, 0.62)) });
      dot(b, cy, 17.7, detail); put(r.them.toFixed(1), b, cy + 4.3, 11.8, "Bold", on(detail), "m"); dot(a, cy, r.first ? 19.5 : 17.7, main); put(r.me.toFixed(1), a, cy + 4.3, r.first ? 12.8 : 11.8, "Bold", on(main), "m");
    });
  } });
  const chance = (): Block => { const n = m.chance.length, w = W0 / n - 14, todo = m.chance.map((c) => wrap(c.todo, 12.5, w)), name = m.chance.map((c) => wrap(c.name, 13.5, w, "Bold")), nl = Math.max(...name.map((x) => x.length)), tl = Math.max(...todo.map((x) => x.length));
    return { h: HEAD + 15 + 116 + nl * 18 + 18 + 4 + tl * 18, draw: (y) => { head(y, L.opT, L.opS); const y0 = y + HEAD + 15, top = Math.max(...m.chance.map((c) => c.n)); m.chance.forEach((c, i) => {
      const x = L0 + (W0 / n) * (i + 0.5), d = Math.max(54, 116 * Math.sqrt(c.n / top)), fill = [main, detail, PURPLE][i], ink = on(fill), s = c.n.toLocaleString("en-US"), z = fit(s, d * 0.28, d * 0.74, "Bold", 10), big = d >= 96;
      dot(x, y0 + 58, d / 2, fill); put(s, x, y0 + 58 + (big ? 3 : z * 0.35), z, "Bold", ink, "m"); if (big) put(L.timesW, x, y0 + 80, 12, "Medium", ink, "m");
      let yy = y0 + 116; yy += lines(name[i], x, yy, 13.5, 18, "Bold", INK, "m"); if (c.a !== null) put(L.spots(c.a, c.b!), x, yy + 13, 12, "Regular", GRAY, "m"); lines(todo[i], x, y0 + 116 + nl * 18 + 22, 12.5, 18, "Regular", INK, "m"); }); } }; };
  const speed = (): Block => ({ h: HEAD + 15 + 84 + 6 + 19, draw: (y) => { head(y, L.spT, L.spS(m.speed!.dev, m.speed!.day)); const y0 = y + HEAD + 15, l = m.speed!.cats, w = W0 / l.length; l.forEach((c, i) => {
    const x = L0 + w * (i + 0.5), t = c.n >= 90 ? GREEN : c.n >= 50 ? "#f08a24" : RED; ring(x, y0 + 42, 43 * 0.84, 9 * 0.84, c.n / 100, t, tint(t, 0.84)); put(String(c.n), x, y0 + 49.4, 21, "Bold", INK, "m"); put(L.cats[c.k as Cat], x, y0 + 103, 12.5, "SemiBold", INK, "m"); }); } });

  // ---------- Hoja 3 ----------
  const did = (max: number): Block => { const c = cols([...(m.did.length ? [{ t: L.done, c: GREEN, d: CHECK, ...some(m.did, m.didMore, max) }] : []), ...(m.doing.length ? [{ t: L.doing, c: BLUE, d: PLUS, ...some(m.doing, m.doingMore, max) }] : [])]); return { h: HEAD + 12 + c.h, draw: (y) => { head(y, L.didT, L.didS); c.draw(y + HEAD + 12); } }; };
  const plan = (air: number): Block => { const p = m.plan!, sub = wrap(p.line, 12.5, W0), rows = p.stages.map((s) => ({ s, steps: s.steps.flatMap((x) => wrap(x, 14, 370, "SemiBold")), goal: wrap(s.goal, 14, 190, "Bold") })), hs = rows.map((r) => Math.max(94, 20 + r.steps.length * 21, 20 + r.goal.length * 20)), COL = [main, BLUE, PURPLE, GREEN], top = 25 + sub.length * 18 + 15;
    return { h: top + hs.reduce((a, x) => a + x, 0) + (rows.length - 1) * air, draw: (y) => { put(L.planT, L0, y + 18, 18, "Bold"); lines(sub, L0, y + 24.5, 12.5, 18, "Regular", GRAY); let yy = y + top; rows.forEach((r, i) => {
      const cy = yy + hs[i] / 2; if (i < rows.length - 1) { const next = yy + hs[i] + air + hs[i + 1] / 2; box(L0 + 45, cy + 49, 4, next - cy - 98, LINE); }
      ring(L0 + 47, cy, 41, 8, r.s.b / 90, COL[i], "#e8ecf0"); put(L.days, L0 + 47, cy - 3, 11.5, "Medium", GRAY, "m"); put(L.range(r.s.a, r.s.b), L0 + 47, cy + 14, 15, "Bold", INK, "m");
      const a = cy - (18 + r.steps.length * 21) / 2; put(r.s.when + (r.s.more ? ` · ${L.steps(r.s.more)}` : ""), 172, a + 13, 12, "Regular", GRAY); lines(r.steps, 172, a + 18, 14, 21, "SemiBold");
      const b = cy - (18 + r.goal.length * 20) / 2; put(L.goal, 570, b + 13, 12, "Regular", GRAY); lines(r.goal, 570, b + 18, 14, 20, "Bold"); yy += hs[i] + air; }); } }; };
  const last = (max: number): Block | null => { const l: Col[] = [...(use("plan") && m.keep.length ? [{ t: L.keepT, c: RED, d: MINUS, list: m.keep.slice(0, max) }] : []), ...(use("need") ? [{ t: L.needT, c: detail, d: PLUS, list: m.need }] : [])]; return l.length ? cols(l) : null; };
  const note = (): Block => { const l = wrap([use("plan") ? L.note : "", use("rings") && m.rings.some((r) => r.back !== null && r.k !== "map") ? L.noteB(m.days) : "", m.sources.length ? `${L.src}: ${m.sources.join(", ")}.` : ""].filter(Boolean).join(" "), 12, W0); return { h: l.length * 18, draw: (y) => { lines(l, L0, y, 12, 18, "Regular", GRAY); } }; };

  // ---------- Acomodar en hojas ----------
  const ok = (l: (Block | null | false)[]) => l.filter((b): b is Block => Boolean(b));
  const page1 = (size: number) => ok([title(), use("rings") && rings(), use("map") && map(size), use("google") && google()]);
  // El mapa se achica un poco si el mensaje es largo o la plantilla lleva franja
  let one = page1(266); for (let s = 262; s >= 198 && tall(one) > END - footUp - start; s -= 4) one = page1(s);
  // La última hoja: si no cabe, menos aire entre etapas y menos renglones («y 3 más»)
  const page3 = (max: number, air: number, keep: number) => ok([use("did") && did(max), use("plan") && plan(air), last(keep), note()]);
  let end = page3(7, 22, 3); for (const [a, b, c] of [[7, 16, 3], [6, 12, 3], [5, 10, 3], [5, 8, 2], [4, 8, 2], [3, 8, 2]]) if (tall(end) > END - footUp - 97) end = page3(a, b, c);
  // Ni así cabe: se usan dos hojas completas, y la nota va junto con lo que necesitamos, nunca sola
  if (tall(end) > END - footUp - 97 && end.length > 1) { end = page3(7, 16, 3); const b = end.pop()!, a = end.pop()!; end.push({ h: a.h + 24 + b.h, draw: (y) => { a.draw(y); b.draw(y + a.h + 24); } }); }
  const groups = [one, ok([use("rivals") && rivals(), use("chance") && chance(), use("speed") && speed()]), end];
  return kit.finish(groups);
}
