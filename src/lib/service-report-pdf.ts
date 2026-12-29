import type { PDFFont, PDFImage, PDFPage, RGB } from "pdf-lib";
import { DOC_ICONS, panelColors } from "@/lib/doc-icons";
import { ART_FOOT, ArtId, Shape, artColor, artOf } from "@/lib/pdf-art";

// =====================================================================
// Paso 7.5b · Dibujo del reporte de servicio (PDF real, tamaño carta) con 3 plantillas.
// El contenido lo arma service-report.ts según lo que la oficina eligió incluir; aquí solo se dibuja bonito:
// encabezado con logo y datos de la empresa, banda con el resumen de la visita, secciones en tarjetas,
// checklist por cuarto con palomitas, reportes con fotos, revisión final, firma y fotos en cuadrícula.
// =====================================================================
// Paso 7.5c: 13 plantillas. Cada una combina un estilo de encabezado, de títulos y de la banda de resumen,
// con su color principal (primary) y su color de detalle (accent). Si la empresa elige su color de marca,
// ese color reemplaza al principal (y al de detalle en las plantillas marcadas con brandAccent).
export type SRHeader = "plain" | "band" | "centered" | "boxed" | "topbar" | "sidebar" | "art" | "panel";
export type SRHeading = "bar" | "underline" | "caps" | "pill" | "dot";
export type SRFacts = "soft" | "outline" | "solid" | "lines";
export type SRTplCfg = { header: SRHeader; heading: SRHeading; facts: SRFacts; primary: string; accent: string; head?: string; brandAccent?: boolean; art?: ArtId; light?: boolean };
export const SR_TPL = {
  classic:   { header: "plain",    heading: "bar",       facts: "soft",    primary: "#0f766e", accent: "#14a39a", brandAccent: true },
  modern:    { header: "band",     heading: "bar",       facts: "soft",    primary: "#0f766e", accent: "#e8713a", head: "#0b1f3a" },
  minimal:   { header: "plain",    heading: "caps",      facts: "lines",   primary: "#334155", accent: "#0f766e" },
  elegant:   { header: "centered", heading: "underline", facts: "lines",   primary: "#1e293b", accent: "#b08d57" },
  fresh:     { header: "topbar",   heading: "pill",      facts: "soft",    primary: "#15803d", accent: "#22c55e", brandAccent: true },
  ocean:     { header: "band",     heading: "dot",       facts: "outline", primary: "#1d4ed8", accent: "#38bdf8", head: "#1e3a8a" },
  sunset:    { header: "boxed",    heading: "bar",       facts: "soft",    primary: "#c2410c", accent: "#f59e0b", brandAccent: true },
  corporate: { header: "sidebar",  heading: "underline", facts: "outline", primary: "#1e3a8a", accent: "#3b82f6", brandAccent: true },
  bold:      { header: "band",     heading: "pill",      facts: "solid",   primary: "#7c2d12", accent: "#fb923c", head: "primary" },
  pastel:    { header: "boxed",    heading: "dot",       facts: "soft",    primary: "#6d28d9", accent: "#a78bfa", brandAccent: true },
  graphite:  { header: "band",     heading: "caps",      facts: "lines",   primary: "#1f2937", accent: "#f59e0b", head: "#111827" },
  royal:     { header: "centered", heading: "pill",      facts: "solid",   primary: "#5b21b6", accent: "#c4b5fd", brandAccent: true },
  sky:       { header: "topbar",   heading: "bar",       facts: "outline", primary: "#0369a1", accent: "#0ea5e9", brandAccent: true },
  // Paso P.5: el mismo "Signature" de las cotizaciones y facturas, en oscuro y en claro
  signature: { header: "panel", heading: "bar", facts: "soft", primary: "#071d49", accent: "#f97316" },
  signatureLight: { header: "panel", heading: "bar", facts: "outline", primary: "#1a2744", accent: "#e8713a", light: true },
  // Con dibujo (los mismos de las cotizaciones y facturas)
  mosaic: { header: "art", art: "mosaic", heading: "bar", facts: "soft", primary: "#1a2744", accent: "#64748b" },
  voltage: { header: "art", art: "voltage", heading: "caps", facts: "solid", primary: "#111827", accent: "#eab308" },
  climate: { header: "art", art: "climate", heading: "bar", facts: "outline", primary: "#1d4e89", accent: "#e8622c" },
  halftone: { header: "art", art: "halftone", heading: "underline", facts: "soft", primary: "#0f766e", accent: "#14a39a" },
  blueprint: { header: "art", art: "blueprint", heading: "underline", facts: "outline", primary: "#123a6b", accent: "#3b82f6" },
  velocity: { header: "art", art: "velocity", heading: "bar", facts: "solid", primary: "#111827", accent: "#06b6d4" },
  contour: { header: "art", art: "contour", heading: "caps", facts: "soft", primary: "#0f2f38", accent: "#0d9488" },
  hex: { header: "art", art: "hex", heading: "bar", facts: "outline", primary: "#1e3a8a", accent: "#3b82f6" },
} satisfies Record<string, SRTplCfg>;
export type SRTemplate = keyof typeof SR_TPL;
export const SR_TEMPLATES = Object.keys(SR_TPL) as SRTemplate[];
// Color de marca aplicado a una plantilla
export function tplColors(t: SRTemplate, brand?: string | null, detail?: string | null) {
  const c: SRTplCfg = SR_TPL[t] ?? SR_TPL.classic;
  const ok = Boolean(brand && /^#[0-9a-f]{6}$/i.test(brand));
  const primary = ok ? (brand as string) : c.primary;
  const own = detail && /^#[0-9a-f]{6}$/i.test(detail) ? detail : null; // Paso P.5: color de detalle propio
  const accent = own ?? (ok && c.brandAccent ? (brand as string) : c.accent);
  const head = c.head === "primary" ? primary : c.head ?? primary;
  return { ...c, primary, accent, head, own, icons: Boolean(c.art) || c.header === "panel", panel: panelColors(primary, accent, c.light) };
}

export type SRSection =
  | { kind: "message"; title: string; text: string }
  | { kind: "text"; title: string; text: string }
  | { kind: "arrival"; title: string; status: string; ok: boolean; byLine: string; items: { area: string; note: string; byLine: string; photos: Uint8Array[] }[] }
  | { kind: "checklist"; title: string; summary: string; groups: { room: string; count: string; items: { label: string; done: boolean; who?: string }[] }[] }
  | { kind: "table"; title: string; columns: { label: string; width: number; align?: "right" }[]; rows: { cells: string[]; section?: boolean }[]; hideHeader?: boolean }
  | { kind: "notes"; title: string; items: { text: string; byLine: string }[] }
  | { kind: "final"; title: string; byLine: string; note?: string }
  | { kind: "signature"; title: string; image: Uint8Array | null; name: string; byLine: string }
  | { kind: "photos"; title: string; items: { jpg: Uint8Array; caption?: string }[] };

export type SRDoc = {
  template: SRTemplate;
  brand?: string | null; // color de la marca (opcional)
  accent?: string | null; // Paso P.5: color de detalle (opcional)
  lang: "en" | "es";
  title: string;
  company: { name: string; lines: string[]; logo: Uint8Array | null };
  headline: { customer: string; address: string; number: string };
  facts: { label: string; value: string }[]; // banda del resumen (fecha, quién atendió, servicio, tiempo)
  sections: SRSection[];
  thanks: string;
  fileName: string;
  footer: string;
  noBrand?: boolean; // marca blanca: el archivo no dice BrightPro por dentro
};

const safe = (t: unknown) => String(t ?? "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/−/g, "-").replace(/→/g, ">")
  .replace(/…/g, "...").replace(/×/g, "x").replace(/[•·]/g, "·").replace(/[^\x20-\x7e\xa0-\xff–—]/g, "");

type Pal = { primary: RGB; accent: RGB; soft: RGB; head: RGB; headInk: RGB; ink: RGB; gray: RGB; light: RGB; line: RGB; okSoft: RGB; ok: RGB; warnSoft: RGB; warn: RGB; card: RGB };

export async function buildServiceReportPdf(doc: SRDoc): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const hex = (h: string) => { const n = parseInt(h.slice(1), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
  const cfg = tplColors(doc.template, doc.brand, doc.accent);
  // Mezcla con blanco (para los fondos suaves sacados del color principal)
  const mix = (h: string, k: number) => { const n = parseInt(h.slice(1), 16); const f = (v: number) => (v + (255 - v) * k) / 255; return rgb(f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)); };
  const dark = (h: string) => { const n = parseInt(h.slice(1), 16); return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 150; };
  const P: Pal = {
    ink: hex("#0b1f3a"), gray: hex("#5b6b80"), light: hex("#94a3b8"), line: hex("#e2e8f0"), warn: hex("#c2410c"), warnSoft: hex("#fff4ec"), card: hex("#f8fafc"),
    primary: hex(cfg.primary), accent: hex(cfg.accent), soft: mix(cfg.primary, 0.92), okSoft: mix(cfg.primary, 0.9), ok: hex(cfg.primary),
    head: hex(cfg.head), headInk: dark(cfg.head) ? hex("#ffffff") : hex("#0b1f3a"),
  };
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${doc.title} · ${doc.company.name}`); pdf.setAuthor(doc.company.name); pdf.setCreator(doc.noBrand ? doc.company.name : "BrightPro");
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 612, H = 792, M = 44, CW = W - M * 2, BOTTOM = M + 30;
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;

  const T = (s: string, x: number, yy: number, size: number, f: PDFFont = font, color: RGB = P.ink) => page.drawText(safe(s), { x, y: yy, size, font: f, color });
  const wOf = (s: string, size: number, f: PDFFont = font) => f.widthOfTextAtSize(safe(s), size);
  const wrap = (s: string, size: number, max: number, f: PDFFont = font): string[] => {
    const out: string[] = [];
    for (const para of safe(s).split(/\n/)) {
      let line = "";
      for (const w of para.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${w}` : w;
        if (f.widthOfTextAtSize(next, size) <= max || !line) line = next; else { out.push(line); line = w; }
      }
      out.push(line);
    }
    return out.length ? out : [""];
  };
  const fit = (s: string, size: number, max: number, f: PDFFont = font) => {
    let t = safe(s);
    if (f.widthOfTextAtSize(t, size) <= max) return t;
    while (t.length > 1 && f.widthOfTextAtSize(`${t}...`, size) > max) t = t.slice(0, -1);
    return `${t}...`;
  };
  // Rectángulo con esquinas redondas (x, top = esquina de arriba a la izquierda)
  const rr = (x: number, top: number, w: number, h: number, r: number, o: { fill?: RGB; border?: RGB; bw?: number }) => {
    r = Math.min(r, w / 2, h / 2);
    const d = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
    page.drawSvgPath(d, { x, y: top, color: o.fill, borderColor: o.border, borderWidth: o.border ? o.bw ?? 0.8 : 0 });
  };
  const checkBox = (x: number, top: number, done: boolean) => {
    if (done) {
      rr(x, top, 10, 10, 2.5, { fill: P.ok });
      page.drawSvgPath("M 2.4 5.2 L 4.3 7.2 L 7.8 3", { x, y: top, borderColor: hex("#ffffff"), borderWidth: 1.4 });
    } else rr(x, top, 10, 10, 2.5, { border: P.light, bw: 0.9 });
  };
  // Paso P.2: dibujo SVG de la plantilla (arriba en la primera hoja, abajo en todas)
  const art = cfg.art ? artOf(cfg.art) : null;
  const drawArt = (shapes: Shape[], top: number) => shapes.forEach((q) => {
    const c = hex(artColor(q, cfg.primary, cfg.own));
    page.drawSvgPath(q.d, q.w ? { x: 0, y: top, borderColor: c, borderWidth: q.w, borderOpacity: q.o ?? 1 } : { x: 0, y: top, color: c, opacity: q.o ?? 1, borderWidth: 0 });
  });
  if (art?.bottom?.length) drawArt(art.bottom, ART_FOOT);
  const newPage = () => { page = pdf.addPage([W, H]); y = H - M; if (art?.bottom?.length) drawArt(art.bottom, ART_FOOT); if (cfg.header === "sidebar") page.drawRectangle({ x: 0, y: 0, width: 14, height: H, color: P.primary }); };
  const need = (h: number) => { if (y - h < BOTTOM) newPage(); };
  const imgCache = new Map<Uint8Array, PDFImage | null>();
  const jpg = async (b: Uint8Array) => {
    if (imgCache.has(b)) return imgCache.get(b) ?? null;
    let im: PDFImage | null = null;
    try { im = await pdf.embedJpg(b); } catch { try { im = await pdf.embedPng(b); } catch { im = null; } }
    imgCache.set(b, im); return im;
  };

  // ---------------- Encabezado ----------------
  let logo: PDFImage | null = null;
  if (doc.company.logo) { try { logo = await pdf.embedPng(doc.company.logo); } catch { logo = await jpg(doc.company.logo); } }
  const logoDims = (maxW: number, maxH: number) => { if (!logo) return { w: 0, h: 0 }; const k = Math.min(maxW / logo.width, maxH / logo.height); return { w: logo.width * k, h: logo.height * k }; };

  const white = hex("#ffffff");
  const sub = (on: RGB) => (on === white ? hex("#dbe3ee") : P.gray);
  // Franja lateral de color en todas las hojas (Corporativa)
  const sidebar = () => { if (cfg.header === "sidebar") page.drawRectangle({ x: 0, y: 0, width: 14, height: H, color: P.primary }); };
  sidebar();
  // Sin logo, el nombre ya va grande a la izquierda: a la derecha solo los datos de contacto
  const companyRight = (top: number, color: RGB = P.ink) => {
    const right = (logo ? [doc.company.name, ...doc.company.lines] : ["", ...doc.company.lines]).slice(0, 4);
    right.forEach((l, i) => { if (!l) return; const f = i === 0 ? bold : font, sz = i === 0 ? 10.5 : 8.5; const t = fit(l, sz, 250, f); T(t, W - M - wOf(t, sz, f), top - 11 - i * 12.5, sz, f, i === 0 ? color : sub(color)); });
    return right.length * 12.5;
  };
  const logoOrName = (x: number, top: number, maxW: number, maxH: number, nameColor: RGB, chip = false) => {
    if (logo) {
      const d = logoDims(maxW, maxH);
      if (chip) rr(x, top + 6, d.w + 16, d.h + 12, 8, { fill: white });
      page.drawImage(logo, { x: chip ? x + 8 : x, y: top - d.h, width: d.w, height: d.h });
      return { w: d.w + (chip ? 16 : 0), h: d.h };
    }
    T(fit(doc.company.name, 16, maxW + 120, bold), x, top - 16, 16, bold, nameColor);
    return { w: wOf(doc.company.name, 16, bold), h: 20 };
  };
  const titleLine = (yy: number, color: RGB, caps = false, align: "left" | "center" = "left") => {
    const t = caps ? doc.title.toUpperCase() : doc.title, sz = caps ? 18 : 22;
    const x = align === "center" ? (W - wOf(t, sz, bold)) / 2 : M;
    T(t, x, yy, sz, bold, color);
    return x;
  };

  const pn = { bg: hex(cfg.panel.bg), ink: hex(cfg.panel.ink), pop: hex(cfg.panel.pop), main: hex(cfg.panel.main), detail: hex(cfg.panel.detail) };
  const icon = (d: string, x: number, base: number, size: number, color: RGB) => page.drawSvgPath(d, { x, y: base + size * 0.82, scale: size / 24, color, borderWidth: 0 });
  if (cfg.header === "panel") {
    // Logo · datos de la empresa · letrero de color con el título y el número
    const PW = 190, x3 = W - M - PW, x2 = M + 172, ls = doc.company.lines.slice(0, 4), h = Math.max(84, (ls.length + (logo ? 1 : 0)) * 14 + 22), top = H - M + 8;
    page.drawRectangle({ x: M, y: top - h, width: x3 - M, height: h, color: P.card });
    page.drawRectangle({ x: x3, y: top - h, width: PW, height: h, color: pn.bg });
    if (logo) { const d = logoDims(146, h - 22); page.drawImage(logo, { x: M + 86 - d.w / 2, y: top - h / 2 - d.h / 2, width: d.w, height: d.h }); }
    else {
      let ns = 15; while (ns > 11 && wOf(doc.company.name, ns, bold) > 148) ns -= 0.5;
      const nl = wrap(doc.company.name, ns, 148, bold).slice(0, 3);
      nl.forEach((l, i) => { const t = fit(l, ns, 150, bold); T(t, M + 86 - wOf(t, ns, bold) / 2, top - h / 2 + (nl.length * (ns + 3)) / 2 - ns + 2 - i * (ns + 3), ns, bold, pn.detail); });
    }
    page.drawLine({ start: { x: x2, y: top - 12 }, end: { x: x2, y: top - h + 12 }, thickness: 0.7, color: P.line });
    const all = [...(logo ? [doc.company.name] : []), ...ls];
    let ry = top - h / 2 + (all.length * 14) / 2 - 10;
    all.forEach((l, i) => {
      if (logo && !i) T(fit(l, 9.5, x3 - x2 - 20, bold), x2 + 11, ry, 9.5, bold, P.ink);
      else { icon(/@/.test(l) ? DOC_ICONS.mail : /^[\d\s()+.\-]{7,}$/.test(l) ? DOC_ICONS.phone : /^\S+\.\S+$/.test(l) ? DOC_ICONS.globe : DOC_ICONS.pin, x2 + 11, ry, 9, pn.detail); let z = 8.5; while (z > 7 && wOf(l, z) > x3 - x2 - 34) z -= 0.25; T(fit(l, z, x3 - x2 - 34), x2 + 25, ry, z, font, P.gray); }
      ry -= 14;
    });
    let ts = 21; while (ts > 12 && wOf(doc.title, ts, bold) > PW - 24) ts -= 0.5;
    T(doc.title, x3 + (PW - wOf(doc.title, ts, bold)) / 2, top - h / 2 + 2, ts, bold, pn.ink);
    T(doc.headline.number, x3 + (PW - wOf(doc.headline.number, 11, bold)) / 2, top - h / 2 - 18, 11, bold, pn.pop);
    y = top - h - 26;
  } else if (art) {
    drawArt(art.top, H);
    if (art.mode === "band") {
      // Empresa y título en blanco sobre el dibujo; el logo y los datos, abajo en limpio
      const tw = wOf(doc.title, 21, bold), room = W - M * 2 - tw - 20;
      let ns = 17; while (ns > 10 && wOf(doc.company.name, ns, bold) > room) ns -= 0.5;
      T(fit(doc.company.name, ns, room, bold), M, H - 44, ns, bold, white);
      T(doc.title, W - M - tw, H - 42, 21, bold, white);
      T(doc.headline.number, W - M - wOf(doc.headline.number, 9.5), H - 58, 9.5, font, white);
      const top = H - art.h - 8;
      const d = logo ? logoDims(150, 50) : { w: 0, h: 0 };
      if (logo) page.drawImage(logo, { x: M, y: top - d.h, width: d.w, height: d.h });
      const ls = doc.company.lines.slice(0, 3);
      ls.forEach((l, i) => { const t = fit(l, 8.5, 260); T(t, logo ? W - M - wOf(t, 8.5) : M, top - 9 - i * 12.5, 8.5, font, P.gray); });
      y = top - Math.max(d.h, ls.length * 12.5) - 24;
    } else {
      const top = H - 34 - (art.drop ?? 0);
      const d = logoOrName(M, top, 130, 54, P.primary);
      const rh = companyRight(top);
      y = Math.min(top - d.h, top - rh) - 28;
      titleLine(y, P.primary);
      y -= 9; page.drawRectangle({ x: M, y: y - 2, width: 46, height: 3, color: P.accent });
      T(doc.headline.number, W - M - wOf(doc.headline.number, 9.5, bold), y + 11, 9.5, bold, P.primary);
      y -= 20;
    }
  } else if (cfg.header === "band") {
    // Banda de color arriba, a todo lo ancho
    const bandH = 118;
    page.drawRectangle({ x: 0, y: H - bandH, width: W, height: bandH, color: P.head });
    page.drawRectangle({ x: 0, y: H - bandH - 4, width: W, height: 4, color: P.accent });
    let tx = M;
    if (logo) { const d = logoOrName(M, H - 36, 96, 46, P.headInk, true); tx = M + d.w + 14; }
    T(doc.company.name, tx, H - 46, 14, bold, P.headInk);
    doc.company.lines.slice(0, 2).forEach((l, i) => T(fit(l, 8.5, 260), tx, H - 61 - i * 11, 8.5, font, sub(P.headInk)));
    const tw = wOf(doc.title, 21, bold);
    T(doc.title, W - M - tw, H - 50, 21, bold, P.headInk);
    const nw = wOf(doc.headline.number, 9.5, font);
    T(doc.headline.number, W - M - nw, H - 66, 9.5, font, P.accent);
    y = H - bandH - 26;
  } else if (cfg.header === "boxed") {
    // Recuadro de color suave con esquinas redondas
    const top = H - M + 10, h = 112;
    rr(M - 10, top, CW + 20, h, 14, { fill: P.soft });
    const d = logoOrName(M + 6, top - 16, 110, 44, P.primary);
    companyRight(top - 14);
    T(doc.title, M + 6, top - Math.max(d.h, 36) - 40, 20, bold, P.primary);
    const nw = wOf(doc.headline.number, 9.5, bold);
    T(doc.headline.number, W - M - 6 - nw, top - Math.max(d.h, 36) - 38, 9.5, bold, P.primary);
    y = top - h - 24;
  } else if (cfg.header === "centered") {
    // Logo, empresa y título al centro, con líneas finas
    let top = H - M;
    if (logo) { const d = logoDims(120, 48); page.drawImage(logo, { x: (W - d.w) / 2, y: top - d.h, width: d.w, height: d.h }); top -= d.h + 14; }
    const cn = doc.company.name; T(cn, (W - wOf(cn, 11, bold)) / 2, top - 10, 11, bold, P.primary); top -= 16;
    const info = doc.company.lines.slice(0, 3).join("  ·  ");
    if (info) { const t = fit(info, 8, CW); T(t, (W - wOf(t, 8)) / 2, top - 8, 8, font, P.gray); top -= 14; }
    top -= 12;
    page.drawLine({ start: { x: M, y: top }, end: { x: W - M, y: top }, thickness: 0.6, color: P.accent });
    titleLine(top - 30, P.ink, true, "center");
    const nt = doc.headline.number; T(nt, (W - wOf(nt, 9, font)) / 2, top - 46, 9, font, P.accent);
    page.drawLine({ start: { x: M, y: top - 58 }, end: { x: W - M, y: top - 58 }, thickness: 0.6, color: P.accent });
    y = top - 84;
  } else {
    // plain · topbar · sidebar: logo a la izquierda, empresa y datos a la derecha
    if (cfg.header === "topbar") page.drawRectangle({ x: 0, y: H - 10, width: W, height: 10, color: P.primary });
    const top = H - M - (cfg.header === "topbar" ? 6 : 0);
    const d = logoOrName(M + (cfg.header === "sidebar" ? 4 : 0), top, 130, 54, P.primary);
    const rh = companyRight(top);
    y = Math.min(top - d.h, top - rh) - 26;
    if (cfg.heading === "caps") {
      titleLine(y, P.ink, true);
      y -= 10; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: P.ink });
    } else {
      titleLine(y, cfg.header === "topbar" ? P.primary : P.ink);
      y -= 9; page.drawRectangle({ x: M, y: y - 2, width: 46, height: 3, color: P.accent });
    }
    const nw = wOf(doc.headline.number, 9.5, bold);
    T(doc.headline.number, W - M - nw, y + 11, 9.5, bold, P.primary);
    y -= 20;
  }

  // Cliente y dirección
  const hx = cfg.icons ? 19 : 0;
  if (cfg.icons) { icon(DOC_ICONS.user, M, y, 13, pn.main); icon(DOC_ICONS.pin, M + 1, y - 15, 11, pn.main); }
  T(doc.headline.customer, M + hx, y, 13, bold, P.ink); y -= 15;
  for (const l of wrap(doc.headline.address, 9.5, CW - hx).slice(0, 2)) { T(l, M + hx, y, 9.5, font, P.gray); y -= 12; }
  y -= 10;

  // Banda de resumen (suave, con bordes, sólida o con líneas)
  if (doc.facts.length) {
    const n = doc.facts.length, h = 50, gap = cfg.facts === "outline" ? 8 : 0;
    const cw = (CW - gap * (n - 1)) / n;
    if (cfg.facts === "soft") rr(M, y, CW, h, 10, { fill: P.soft });
    else if (cfg.facts === "solid") rr(M, y, CW, h, 10, { fill: P.primary });
    else if (cfg.facts === "lines") page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: P.line });
    const onSolid = cfg.facts === "solid";
    doc.facts.forEach((f, i) => {
      const bx = M + i * (cw + gap), x = bx + 14;
      if (cfg.facts === "outline") { rr(bx, y, cw, h, 8, { fill: white, border: P.line }); page.drawRectangle({ x: bx + 8, y: y - h + 10, width: 2, height: h - 20, color: P.accent }); }
      else if (i > 0 && cfg.facts !== "lines") page.drawLine({ start: { x: bx, y: y - 12 }, end: { x: bx, y: y - h + 12 }, thickness: 0.6, color: onSolid ? mix(cfg.primary, 0.35) : P.line });
      T(fit(f.label.toUpperCase(), 7, cw - 22, bold), x, y - 18, 7, bold, onSolid ? hex("#e2e8f0") : P.gray);
      const sz = wOf(f.value, 11.5, bold) > cw - 22 ? 9.5 : 11.5;
      T(fit(f.value, sz, cw - 22, bold), x, y - 35, sz, bold, onSolid ? white : P.ink);
    });
    y -= h;
    if (cfg.facts === "lines") page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: P.line });
    y -= 18;
  }

  // ---------------- Secciones ----------------
  // keep = espacio mínimo para el título y el arranque de su contenido (que el título no quede solo al final de la hoja)
  const SEC_ICON: Record<SRSection["kind"], string> = { message: DOC_ICONS.note, text: DOC_ICONS.note, arrival: DOC_ICONS.pin, checklist: DOC_ICONS.check, table: DOC_ICONS.service, notes: DOC_ICONS.note, final: DOC_ICONS.award, signature: DOC_ICONS.user, photos: DOC_ICONS.camera };
  let sec: SRSection["kind"] = "text";
  const heading = (text: string, extra?: string, keep = 54) => {
    need(keep);
    y -= 6;
    // Paso P.5: en los diseños premium cada sección lleva su ícono sólido
    const ix = cfg.icons ? 20 : 0;
    if (cfg.icons) icon(SEC_ICON[sec], M, y - 11, 13, pn.main);
    if (cfg.heading === "caps") {
      T(text.toUpperCase(), M + ix, y - 10, 9.5, bold, P.ink);
    } else if (cfg.icons && cfg.heading === "bar") {
      T(text, M + ix, y - 10.5, 12, bold, cfg.header === "panel" ? pn.main : P.ink);
    } else if (cfg.heading === "underline") {
      T(text, M + ix, y - 10.5, 12, bold, P.primary);
      page.drawLine({ start: { x: M, y: y - 16 }, end: { x: W - M, y: y - 16 }, thickness: 0.7, color: P.accent });
      y -= 4;
    } else if (cfg.heading === "pill") {
      const w = wOf(text, 10.5, bold) + 22;
      rr(M, y + 2, w, 19, 9.5, { fill: P.primary });
      T(text, M + 11, y - 11.5, 10.5, bold, white);
    } else if (cfg.heading === "dot") {
      page.drawCircle({ x: M + 4, y: y - 7, size: 4, color: P.accent });
      T(text, M + 14, y - 10.5, 12, bold, P.ink);
    } else {
      page.drawRectangle({ x: M, y: y - 12, width: 3, height: 13, color: P.accent });
      T(text, M + 10, y - 10.5, 12, bold, P.ink);
    }
    if (extra) { const w = wOf(extra, 8.5, bold); T(extra, W - M - w, y - 10, 8.5, bold, P.gray); }
    y -= 24;
  };
  const byLine = (s: string, x: number, size = 7.8) => { if (s) { T(fit(s, size, CW - (x - M)), x, y - size, size, font, P.light); y -= size + 4; } };
  const photoRow = async (items: { jpg: Uint8Array; caption?: string }[], cols: number, maxH: number, x0 = M, width = CW) => {
    const gap = 10, cw = (width - gap * (cols - 1)) / cols;
    for (let i = 0; i < items.length; i += cols) {
      const row = items.slice(i, i + cols);
      const imgs = await Promise.all(row.map((it) => jpg(it.jpg)));
      const dims = imgs.map((im) => { if (!im) return { w: 0, h: 0 }; const k = Math.min(cw / im.width, maxH / im.height); return { w: im.width * k, h: im.height * k }; });
      const hasCap = row.some((r) => r.caption);
      const rowH = Math.max(...dims.map((d) => d.h), 10) + (hasCap ? 14 : 0);
      need(rowH + 8);
      row.forEach((it, k) => {
        const im = imgs[k]; if (!im) return;
        const x = x0 + k * (cw + gap) + (cw - dims[k].w) / 2;
        page.drawImage(im, { x, y: y - dims[k].h, width: dims[k].w, height: dims[k].h });
        page.drawRectangle({ x, y: y - dims[k].h, width: dims[k].w, height: dims[k].h, borderColor: P.line, borderWidth: 0.6 });
        if (it.caption) T(fit(it.caption, 7.8, cw), x0 + k * (cw + gap), y - dims[k].h - 10, 7.8, font, P.gray);
      });
      y -= rowH + 8;
    }
  };

  for (const s of doc.sections) {
    sec = s.kind;
    if (s.kind === "message" || s.kind === "text") {
      const lines = wrap(s.text, 9.8, CW - 28);
      heading(s.title);
      const h = lines.length * 13.5 + 18;
      need(Math.min(h, 200));
      if (s.kind === "message" && cfg.facts !== "lines") rr(M, y, CW, h, 8, { fill: P.soft });
      let yy = y - 14;
      for (const l of lines) { if (yy < BOTTOM) { newPage(); yy = y - 14; } T(l, M + 14, yy, 9.8, font, P.ink); yy -= 13.5; }
      y = yy - 10;
    } else if (s.kind === "arrival") {
      heading(s.title, undefined, 90);
      need(34);
      rr(M, y, CW, 26, 7, { fill: s.ok ? P.okSoft : P.warnSoft });
      T(s.status, M + 12, y - 16.5, 10, bold, s.ok ? P.ok : P.warn);
      if (s.byLine) { const t = fit(s.byLine, 8, CW / 2); T(t, W - M - 12 - wOf(t, 8), y - 16, 8, font, P.gray); }
      y -= 36;
      for (const it of s.items) {
        const lines = wrap(it.note, 9.5, CW - 30);
        need(lines.length * 13 + 34);
        page.drawRectangle({ x: M, y: y - (lines.length * 13 + 22), width: 2.5, height: lines.length * 13 + 22, color: P.warn });
        if (it.area) { T(it.area, M + 12, y - 10, 9.5, bold, P.warn); y -= 14; }
        for (const l of lines) { T(l, M + 12, y - 10, 9.5, font, P.ink); y -= 13; }
        y -= 2; byLine(it.byLine, M + 12);
        if (it.photos.length) { y -= 4; await photoRow(it.photos.map((p) => ({ jpg: p })), 3, 120, M + 12, CW - 12); }
        y -= 8;
      }
    } else if (s.kind === "checklist") {
      heading(s.title, s.summary, 100);
      for (const g of s.groups) {
        // Encabezado del cuarto
        need(46);
        rr(M, y, CW, 20, 6, { fill: cfg.facts === "lines" ? P.card : P.soft });
        T(fit(g.room, 9.5, CW - 80, bold), M + 10, y - 13.5, 9.5, bold, P.ink);
        const cw = wOf(g.count, 8.5, bold); T(g.count, W - M - 10 - cw, y - 13.5, 8.5, bold, P.primary);
        y -= 26;
        // Puntos en dos columnas
        const colW = (CW - 16) / 2;
        for (let i = 0; i < g.items.length; i += 2) {
          const pair = g.items.slice(i, i + 2);
          const blocks = pair.map((it) => ({ lines: wrap(it.label, 9, colW - 22).slice(0, 3), who: it.who }));
          const h = Math.max(...blocks.map((b) => b.lines.length * 11.5 + (b.who ? 10 : 0))) + 6;
          need(h);
          pair.forEach((it, k) => {
            const x = M + 6 + k * (colW + 16), b = blocks[k];
            checkBox(x, y - 1, it.done);
            b.lines.forEach((l, li) => T(l, x + 16, y - 8.5 - li * 11.5, 9, font, it.done ? P.ink : P.gray));
            if (b.who) T(fit(b.who, 7.2, colW - 22), x + 16, y - 8.5 - b.lines.length * 11.5 + 1.5, 7.2, font, P.light);
          });
          y -= h;
        }
        y -= 6;
      }
    } else if (s.kind === "table") {
      heading(s.title, undefined, 80); // el título nunca se queda solo al final de la hoja
      const total = s.columns.reduce((a, c) => a + c.width, 0);
      const xs: number[] = []; let x = M;
      const ws = s.columns.map((c) => { xs.push(x); const w = (c.width / total) * CW; x += w; return w; });
      const header = () => {
        if (s.hideHeader) return;
        const solid = cfg.header === "panel";
        if (solid) page.drawRectangle({ x: M, y: y - 18, width: CW, height: 18, color: pn.bg }); else rr(M, y, CW, 18, 5, { fill: P.card });
        s.columns.forEach((c, i) => { const l = fit(c.label.toUpperCase(), 7, ws[i] - 12, bold); T(l, c.align === "right" ? xs[i] + ws[i] - 8 - wOf(l, 7, bold) : xs[i] + 8, y - 12, 7, bold, solid ? pn.ink : P.gray); });
        y -= 22;
      };
      need(44); header();
      for (const r of s.rows) {
        if (r.section) { need(22); T(fit(r.cells[0] ?? "", 9, CW - 16, bold), M + 8, y - 11, 9, bold, P.primary); y -= 17; continue; }
        const lines = wrap(r.cells[0] ?? "", 9, ws[0] - 14).slice(0, 3);
        const h = lines.length * 11.5 + 7;
        if (y - h < BOTTOM) { newPage(); header(); }
        lines.forEach((l, i) => T(l, xs[0] + 8, y - 10 - i * 11.5, 9, font, s.hideHeader ? P.gray : P.ink));
        r.cells.slice(1).forEach((c, k) => {
          const i = k + 1, col = s.columns[i]; if (!col) return;
          const t = fit(c, 9, ws[i] - 14);
          T(t, col.align === "right" ? xs[i] + ws[i] - 8 - wOf(t, 9) : xs[i] + 8, y - 10, 9, font, P.ink);
        });
        y -= h;
        page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: P.line });
      }
      y -= 12;
    } else if (s.kind === "notes") {
      heading(s.title);
      for (const n of s.items) {
        const lines = wrap(n.text, 9.5, CW - 28);
        const h = lines.length * 13 + 26;
        need(h + 6);
        rr(M, y, CW, h, 7, { fill: P.card, border: P.line });
        lines.forEach((l, i) => T(l, M + 12, y - 15 - i * 13, 9.5, font, P.ink));
        T(fit(n.byLine, 7.8, CW - 24), M + 12, y - h + 8, 7.8, font, P.light);
        y -= h + 6;
      }
      y -= 6;
    } else if (s.kind === "final") {
      heading(s.title, undefined, 80);
      const lines = s.note ? wrap(s.note, 9.5, CW - 56) : [];
      const h = 30 + lines.length * 13;
      need(h + 6);
      rr(M, y, CW, h, 8, { fill: P.okSoft });
      page.drawCircle({ x: M + 20, y: y - 15, size: 8, color: P.ok });
      page.drawSvgPath("M -3.6 0 L -1 2.8 L 3.8 -2.6", { x: M + 20, y: y - 15, borderColor: hex("#ffffff"), borderWidth: 1.6 });
      T(fit(s.byLine, 9.8, CW - 50, bold), M + 36, y - 18.5, 9.8, bold, P.ok);
      lines.forEach((l, i) => T(l, M + 36, y - 32 - i * 13, 9.5, font, P.ink));
      y -= h + 14;
    } else if (s.kind === "signature") {
      heading(s.title, undefined, 140);
      const boxW = 230, boxH = 80;
      need(boxH + 30);
      rr(M, y, boxW, boxH, 8, { fill: hex("#ffffff"), border: P.line });
      const im = s.image ? await jpg(s.image) : null;
      if (im) { const k = Math.min((boxW - 20) / im.width, (boxH - 14) / im.height); page.drawImage(im, { x: M + (boxW - im.width * k) / 2, y: y - boxH + (boxH - im.height * k) / 2, width: im.width * k, height: im.height * k }); }
      y -= boxH + 4;
      page.drawLine({ start: { x: M, y }, end: { x: M + boxW, y }, thickness: 0.8, color: P.gray });
      T(s.name, M, y - 12, 9.5, bold, P.ink); y -= 14;
      byLine(s.byLine, M);
      y -= 10;
    } else if (s.kind === "photos") {
      heading(s.title, String(s.items.length), 250);
      await photoRow(s.items, 2, 200);
      y -= 4;
    }
  }

  // Gracias
  if (doc.thanks) { const lines = wrap(doc.thanks, 8.5, CW); need(lines.length * 11 + 10); y -= 4; for (const l of lines) { T(l, M, y - 8, 8.5, font, P.gray); y -= 11; } }

  // Pie de página
  const pages = pdf.getPages();
  const es = doc.lang === "es";
  pages.forEach((p, i) => {
    if (cfg.header === "panel") {
      // Pie de color con el teléfono y el nombre de la empresa
      page = p; p.drawRectangle({ x: M, y: M - 8, width: CW, height: 24, color: pn.bg });
      const ph = doc.company.lines.find((l) => /^[\d\s()+.\-]{7,}$/.test(l)), r = safe(`${es ? "Página" : "Page"} ${i + 1} ${es ? "de" : "of"} ${pages.length}`);
      if (ph) icon(DOC_ICONS.phone, M + 12, M + 0.5, 11, pn.ink);
      T(ph ?? doc.company.name, M + (ph ? 28 : 12), M + 1, 9.5, bold, pn.ink);
      T(r, W - M - 12 - wOf(r, 8, bold), M + 1.5, 8, bold, pn.ink);
      const f = fit(doc.footer, 7.5, 230); T(f, (W - wOf(f, 7.5)) / 2, M + 1.5, 7.5, font, pn.ink);
      return;
    }
    p.drawLine({ start: { x: M, y: M + 12 }, end: { x: W - M, y: M + 12 }, thickness: 0.5, color: P.line });
    p.drawText(safe(`${doc.company.name} · ${doc.footer}`).slice(0, 100), { x: M, y: M, size: 7.5, font, color: P.light });
    const r = safe(`${es ? "Página" : "Page"} ${i + 1} ${es ? "de" : "of"} ${pages.length}`);
    p.drawText(r, { x: W - M - font.widthOfTextAtSize(r, 7.5), y: M, size: 7.5, font, color: P.light });
  });
  return pdf.save();
}
