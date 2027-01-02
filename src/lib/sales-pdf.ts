import { permitNote } from "@/lib/sales";
import { PDFDocument, PDFFont, PDFImage, PDFPage, StandardFonts, rgb } from "pdf-lib";
import { cardView, cashDiscountLabel } from "@/lib/card-price";
import { TPL_ICONS, detailOf, tplOf } from "@/lib/pdf-templates";
import { panelColors } from "@/lib/doc-icons";
import { ART_FOOT, Shape, artColor, artOf } from "@/lib/pdf-art";
import { AddressSnap, PdfSettings, SalesDoc, SalesLine, addressLines, balanceOf, discountSummary, num2, pdfOf, taxRows } from "@/lib/sales";
import { DocLang, docDate, docMeta, docTitle, docTx } from "@/lib/doc-lang";
import { depositAmount } from "@/lib/templates";
import { isSnap, progressView, remainingText } from "@/lib/progress-invoice";
import { scheduleView } from "@/lib/staged-quote";
import { coView, isChangeOrder } from "@/lib/change-orders";

export type PdfInput = {
  doc: SalesDoc; lines: SalesLine[]; companyName: string; logoUrl: string | null;
  org: { address?: string; phone?: string; email?: string; website?: string }; pdf: PdfSettings; whiteLabel: boolean;
  hideZero?: boolean; variant?: "full" | "delivery" | "packing";
  photos?: { name: string; bytes: Uint8Array }[]; // fotos del trabajo (4 por hoja)
  tz?: string; // zona de la compañía para la fecha de la firma
  lang?: DocLang; // Paso 6.2d: idioma del cliente
  cardPct?: number; // Paso 10b: precio con tarjeta (0 = no se muestra)
};
export const MAX_PDF_PHOTOS = 12;

const hex = (h: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  const n = parseInt(m ? m[1] : "2f3437", 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const INK = rgb(0.043, 0.122, 0.227);
const TEXT = rgb(0.25, 0.29, 0.34);
const MUTED = rgb(0.45, 0.5, 0.56);
const LINE = rgb(0.86, 0.88, 0.91);
const RED = rgb(0.86, 0.15, 0.27);
const SHADE = rgb(0.96, 0.957, 0.953);

export async function loadImage(pdf: PDFDocument, url: string | null): Promise<PDFImage | null> {
  if (!url) return null;
  try {
    let bytes: Uint8Array;
    if (url.startsWith("data:")) bytes = Uint8Array.from(Buffer.from(url.split(",")[1] ?? "", "base64"));
    else { const r = await fetch(url); if (!r.ok) return null; bytes = new Uint8Array(await r.arrayBuffer()); }
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return await pdf.embedPng(bytes);
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return await pdf.embedJpg(bytes);
    return null; // WEBP/SVG no se pueden poner en el PDF
  } catch { return null; }
}

export async function buildSalesPdf(inputRaw: PdfInput): Promise<Uint8Array> {
  // Paso 10d: el cliente ve el precio normal (con tarjeta) y, si pagó en efectivo, su descuento
  const cv = cardView(inputRaw.doc, inputRaw.lines, inputRaw.cardPct ?? 0);
  const input: PdfInput = { ...inputRaw, doc: cv.doc, lines: cv.lines };
  const { doc, companyName, org } = input;
  const s = pdfOf(input.pdf);
  const variant = input.variant ?? "full";
  const priced = variant === "full";
  const isQuote = doc.kind === "quote";
  const lang: DocLang = input.lang ?? "en";
  const L = docTx(lang);
  const lines = input.lines.filter((l) => !(priced && input.hideZero && Number(l.amount) === 0));
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${L.noun[doc.kind]} ${doc.number}`);
  pdf.setAuthor(companyName);
  pdf.setCreator(input.whiteLabel ? companyName : "BrightPro");
  const tp = tplOf(s.template);
  const fam = tp.font === "serif" ? [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold] : tp.font === "mono" ? [StandardFonts.Courier, StandardFonts.CourierBold] : [StandardFonts.Helvetica, StandardFonts.HelveticaBold];
  const font = await pdf.embedFont(fam[0]);
  const bold = await pdf.embedFont(fam[1]);
  const logo = await loadImage(pdf, input.logoUrl);
  const sign = doc.signature_data ? await loadImage(pdf, doc.signature_data) : null;

  const W = 612, H = 792;
  const M0 = s.margin === "narrow" ? 36 : s.margin === "wide" ? 68 : 50;
  // Plantillas de recibo: columna angosta al centro
  const M = tp.receipt ? 160 : M0;
  const MV = M0; // margen de arriba y abajo
  const base = s.font_size === "small" ? 8.5 : s.font_size === "large" ? 10.5 : 9.5;
  const accent = hex(s.accent);
  const right = W - M;
  // Paso P.5: segundo color y los cuadros de color de "Signature"
  const detail = detailOf(s.template) ? (/^#[0-9a-f]{6}$/i.test(s.accent2) ? s.accent2 : null) : null;
  const panel = tp.header === "panel";
  const pc0 = panelColors(s.accent, detail ?? detailOf(s.template) ?? s.accent, tp.light);
  const pc = { bg: hex(pc0.bg), ink: hex(pc0.ink), pop: hex(pc0.pop), main: hex(pc0.main), detail: hex(pc0.detail) };

  // Helvetica solo entiende Latin-1: cambiamos lo raro para que no truene
  const safe = (t: string) => (t ?? "").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...")
    .replace(/[^\x0a\x20-\x7e\xa0-\xff]/g, "");
  const widthOf = (t: string, f: PDFFont, size: number) => f.widthOfTextAtSize(safe(t), size);
  function wrap(t: string, f: PDFFont, size: number, max: number): string[] {
    const out: string[] = [];
    safe(t).split("\n").forEach((para) => {
      const words = para.split(/\s+/);
      let cur = "";
      words.forEach((w) => {
        const next = cur ? `${cur} ${w}` : w;
        if (widthOf(next, f, size) <= max) cur = next;
        else {
          if (cur) out.push(cur);
          if (widthOf(w, f, size) > max) { let chunk = ""; for (const ch of w) { if (widthOf(chunk + ch, f, size) > max) { out.push(chunk); chunk = ch; } else chunk += ch; } cur = chunk; }
          else cur = w;
        }
      });
      out.push(cur);
    });
    return out;
  }

  let page: PDFPage = pdf.addPage([W, H]);
  const pages: PDFPage[] = [page];
  let y = H - MV;
  const text = (t: string, x: number, yy: number, o: { f?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; align?: "left" | "right" | "center" } = {}) => {
    const f = o.f ?? font, size = o.size ?? base, str = safe(t);
    const w = f.widthOfTextAtSize(str, size);
    const xx = o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
    page.drawText(str, { x: xx, y: yy, size, font: f, color: o.color ?? TEXT });
  };
  // Ícono solo, sin fondo (plantillas ✦). Devuelve cuánto hay que mover el texto
  const icon = (d: string, x: number, yy: number, o: { color?: ReturnType<typeof rgb>; size?: number } = {}) => {
    if (!tp.icons) return 0;
    const sz = o.size ?? 11;
    page.drawSvgPath(d, { x, y: yy + sz * 0.82, scale: sz / 24, color: o.color ?? accent, borderWidth: 0 });
    return sz + 6;
  };
  // Paso P.2: dibujo SVG de la plantilla (arriba en la primera hoja, abajo en todas)
  const art = tp.art ? artOf(tp.art) : null;
  const drawArt = (p: PDFPage, shapes: Shape[], top: number) => shapes.forEach((q) => {
    const c = hex(artColor(q, s.accent, detail));
    p.drawSvgPath(q.d, q.w ? { x: 0, y: top, borderColor: c, borderWidth: q.w, borderOpacity: q.o ?? 1 } : { x: 0, y: top, color: c, opacity: q.o ?? 1, borderWidth: 0 });
  });
  const artPage = (p: PDFPage) => {
    if (!art) return;
    if (art.bottom?.length) drawArt(p, art.bottom, ART_FOOT);
    if (art.frame) {
      p.drawRectangle({ x: 20, y: 20, width: W - 40, height: H - 40, borderColor: accent, borderWidth: 1.4 });
      p.drawRectangle({ x: 25, y: 25, width: W - 50, height: H - 50, borderColor: accent, borderWidth: 0.5 });
    }
  };
  artPage(page);
  // Rectángulo con esquinas redondas (x, abajo)
  const box = (x: number, yy: number, w: number, h: number, o: { color: ReturnType<typeof rgb>; opacity?: number }) => {
    if (!tp.round) return page.drawRectangle({ x, y: yy, width: w, height: h, color: o.color, opacity: o.opacity });
    const r = 6;
    page.drawSvgPath(`M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`, { x, y: yy + h, color: o.color, opacity: o.opacity ?? 1, borderWidth: 0 });
  };
  const newPage = () => { page = pdf.addPage([W, H]); pages.push(page); artPage(page); y = H - MV; };
  const ensure = (h: number) => { if (y - h < MV + 28) { newPage(); return true; } return false; };

  // ---------- Encabezado (izquierda y derecha se miden por separado para que nada se monte) ----------
  const title = isChangeOrder(doc) && variant === "full" ? (lang === "es" ? "ORDEN DE CAMBIO" : "CHANGE ORDER") : docTitle(lang, doc.kind, variant);
  const logoMax = s.logo_px > 0 ? s.logo_px * 0.75 : s.logo_size === "small" ? 80 : s.logo_size === "large" ? 190 : 135; // px de pantalla → puntos del PDF
  const titleSize = tp.receipt ? 18 : tp.titleWeight === "bold" ? 22 : 26;
  const titleFont = tp.titleWeight === "bold" ? bold : font;
  const orgLines: [string, string | null][] = s.show_org_address ? [
    ...(org.address ?? "").split("\n").filter((l) => l.trim()).map((l, i) => [l, i === 0 ? TPL_ICONS.pin : null] as [string, string | null]),
    [org.phone ?? "", TPL_ICONS.phone], [org.email ?? "", TPL_ICONS.mail], [org.website ?? "", TPL_ICONS.globe],
  ].filter(([l]) => (l as string).trim()) as [string, string | null][] : [];
  // Con el título a la derecha, un logo ancho no lo puede tapar. En las plantillas con dibujo el logo va más discreto.
  const titleRight = !tp.receipt && (tp.header === "classic" || tp.header === "split") && art?.mode !== "band";
  const logoW = tp.receipt ? 220 : Math.min(art && !s.logo_px ? 210 : 400, titleRight ? right - M - Math.max(120, titleFont.widthOfTextAtSize(safe(title), titleSize)) - 24 : 400);
  const drawLogo = (x: number, yTop: number, align: "left" | "right" | "center") => {
    if (!logo) return yTop;
    const sc = Math.min((art && !s.logo_px ? Math.min(logoMax, 92) : logoMax) / logo.height, logoW / logo.width);
    const w = logo.width * sc, h = logo.height * sc;
    const lx = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    page.drawImage(logo, { x: lx, y: yTop - h, width: w, height: h });
    return yTop - h - 10;
  };
  const drawOrg = (x: number, yTop: number, align: "left" | "right" | "center", withName = true) => {
    let yy = yTop;
    if (withName) { text(companyName, x, yy - base - 1, { f: bold, size: base + 1.5, color: INK, align }); yy -= base + 7; }
    orgLines.forEach(([l, d]) => {
      const off = tp.icons && align === "left" ? 17 : 0;
      if (off && d) icon(d, x, yy - base);
      text(l, x + off, yy - base, { align }); yy -= base + (tp.icons ? 6 : 3);
    });
    return yy;
  };
  const drawTitle = (x: number, yTop: number, align: "left" | "right" | "center", color = INK) => {
    let yy = yTop - titleSize;
    text(title, x, yy, { f: titleFont, size: titleSize, color: tp.header === "split" ? accent : color, align });
    yy -= 16; text(`# ${doc.number}`, x, yy, { f: bold, size: base + 0.5, color: INK, align });
    if (!isQuote && priced) {
      yy -= 22; text(L.balanceDue, x, yy, { f: bold, size: base - 0.5, color: MUTED, align });
      if (tp.icons && align === "right") icon(TPL_ICONS.wallet, x - widthOf(L.balanceDue, bold, base - 0.5) - 18, yy);
      yy -= 17; text(`$${num2(balanceOf(doc))}`, x, yy, { f: bold, size: base + 5, color: INK, align });
    }
    return yy - 8;
  };
  // Achica la letra hasta que el texto quepa en el ancho
  const fitSize = (t: string, f: PDFFont, size: number, max: number) => { let z = size; while (z > 6 && widthOf(t, f, z) > max) z -= 0.5; return z; };
  if (panel) {
    // Paso P.5 "Signature": logo · datos de la empresa · letrero de color con el título y el número
    const PW = Math.round((right - M) * 0.36), x3 = right - PW, x2 = M + Math.round((right - M) * 0.33), info = x3 - x2 - 26;
    const rows: { t: string; d: string | null; first: boolean }[] = [];
    if (logo) wrap(companyName, bold, base + 0.5, info).slice(0, 2).forEach((l) => rows.push({ t: l, d: null, first: false }));
    const nameRows = rows.length;
    orgLines.forEach(([l, d]) => wrap(l, font, base - 1, info - 15).slice(0, 2).forEach((w, i) => rows.push({ t: w, d: i ? null : d, first: true })));
    const rh = base + 4.5, h = Math.max(84, rows.length * rh + 18), top = y;
    page.drawRectangle({ x: M, y: top - h, width: x3 - M, height: h, color: rgb(0.976, 0.98, 0.984) });
    page.drawRectangle({ x: x3, y: top - h, width: PW, height: h, color: pc.bg });
    if (logo) {
      const mw = x2 - M - 26, sc = Math.min((h - 22) / logo.height, mw / logo.width);
      page.drawImage(logo, { x: M + 12 + (mw - logo.width * sc) / 2, y: top - h / 2 - (logo.height * sc) / 2, width: logo.width * sc, height: logo.height * sc });
    } else {
      const mw = x2 - M - 24, ns = Math.max(11, fitSize(companyName, bold, 15, mw)), ls = wrap(companyName, bold, ns, mw).slice(0, 3);
      ls.forEach((l, i) => text(l, M + 12 + mw / 2, top - h / 2 + (ls.length * (ns + 3)) / 2 - ns - i * (ns + 3) + 2, { f: bold, size: ns, color: pc.detail, align: "center" }));
    }
    page.drawLine({ start: { x: x2, y: top - 12 }, end: { x: x2, y: top - h + 12 }, thickness: 0.8, color: LINE });
    let ry = top - h / 2 + (rows.length * rh) / 2 - base + 1;
    rows.forEach((r, i) => {
      if (i < nameRows) text(r.t, x2 + 12, ry, { f: bold, size: base + 0.5, color: INK });
      else { if (r.d) icon(r.d, x2 + 12, ry, { size: 9, color: pc.detail }); text(r.t, x2 + 27, ry, { size: base - 1, color: TEXT }); }
      ry -= rh;
    });
    const ts = fitSize(title, bold, 26, PW - 28), nx = x3 + PW / 2, num = `# ${doc.number}`;
    text(title, nx, top - h / 2 + 2, { f: bold, size: ts, color: pc.ink, align: "center" });
    text(num, nx, top - h / 2 - 19, { f: bold, size: fitSize(num, bold, base + 3.5, PW - 28), color: pc.pop, align: "center" });
    y = top - h - 8;
  } else if (art && art.mode === "corner") { drawArt(page, art.top, H); y = Math.min(y, H - 30 - (art.drop ?? 0)); }
  if (panel) { /* ya está dibujado */ } else if (art && art.mode === "band") {
    drawArt(page, art.top, H);
    const WHITE = rgb(1, 1, 1);
    const nameMax = right - M - Math.max(widthOf(title, titleFont, titleSize), widthOf(`# ${doc.number}`, font, base + 1)) - 24;
    let ns = 17; while (ns > 10 && widthOf(companyName, bold, ns) > nameMax) ns -= 0.5;
    text(wrap(companyName, bold, ns, nameMax)[0] ?? "", M, H - 46, { f: bold, size: ns, color: WHITE });
    text(title, right, H - 42, { f: titleFont, size: titleSize, color: WHITE, align: "right" });
    text(`# ${doc.number}`, right, H - 59, { size: base + 1, color: WHITE, align: "right" });
    const t0 = H - art.h - 12;
    let l = drawLogo(M, t0, "left");
    l = drawOrg(M, l, "left", false);
    let r = t0;
    if (!isQuote && priced) {
      text(L.balanceDue, right, r - base, { f: bold, size: base - 0.5, color: MUTED, align: "right" });
      text(`$${num2(balanceOf(doc))}`, right, r - base - 18, { f: bold, size: base + 5, color: INK, align: "right" });
      r -= base + 26;
    }
    y = Math.min(l, r) - 10;
  } else if (tp.header === "band") {
    page.drawRectangle({ x: 0, y: H - 100, width: W, height: 100, color: accent });
    text(companyName, M, H - 58, { f: bold, size: 15, color: rgb(1, 1, 1) });
    text(title, right, H - 54, { f: titleFont, size: titleSize, color: rgb(1, 1, 1), align: "right" });
    text(`# ${doc.number}`, right, H - 74, { size: base + 1, color: rgb(1, 1, 1), align: "right" });
    let l = drawLogo(M, H - 118, "left");
    l = drawOrg(M, l, "left", false);
    let r = H - 118;
    if (!isQuote && priced) {
      text(L.balanceDue, right, r - base, { f: bold, size: base - 0.5, color: MUTED, align: "right" });
      text(`$${num2(balanceOf(doc))}`, right, r - base - 18, { f: bold, size: base + 5, color: INK, align: "right" });
      r -= base + 26;
    }
    y = Math.min(l, r) - 10;
  } else if (tp.header === "centered") {
    let c = drawLogo(W / 2, y, "center");
    c = drawOrg(W / 2, c, "center");
    y = drawTitle(W / 2, c - 10, "center");
  } else if (tp.header === "reversed") {
    const l = drawTitle(M, y, "left");
    let r = drawLogo(right, y, "right");
    r = drawOrg(right, r, "right");
    y = Math.min(l, r) - 6;
  } else {
    let l = drawLogo(M, y, "left");
    l = drawOrg(M, l, "left");
    const r = drawTitle(right, y, "right");
    y = Math.min(l, r) - 6;
    if (tp.header === "split") { page.drawRectangle({ x: M, y: y - 4, width: right - M, height: 3, color: accent }); y -= 12; }
  }
  y -= 14;
  if (tp.border) page.drawRectangle({ x: M - 16, y: MV - 4, width: right - M + 32, height: H - 2 * MV + 24, borderColor: rgb(0.8, 0.82, 0.86), borderWidth: 1.2 });

  // ---------- Bill To / Job Site / datos ----------
  const blockTop = y;
  const addr = (label: string, name: string | null, a: AddressSnap, x: number) => {
    let yy = blockTop;
    const off = icon(label === L.billTo ? TPL_ICONS.user : TPL_ICONS.pin, x, yy);
    text(label, x + off, yy, { color: MUTED }); yy -= base + (tp.icons ? 7 : 4);
    if (name) { text(name, x, yy, { f: bold, color: accent }); yy -= base + 4; }
    addressLines(a).forEach((l) => { wrap(l, font, base, 150).forEach((w) => { text(w, x, yy); yy -= base + 3; }); });
    return yy;
  };
  if (panel) {
    // Cliente y lugar del trabajo, con su raya en medio
    const half = (right - M) / 2, site = doc.site_address ?? null;
    const col = (label: string, d: string, name: string | null, a: AddressSnap, x: number, max: number) => {
      let yy = blockTop; icon(d, x, yy, { size: 13, color: pc.main }); const tx = x + 20;
      wrap(label.toUpperCase(), bold, base, max).slice(0, 2).forEach((l) => { text(l, tx, yy, { f: bold, color: pc.main }); yy -= base + 5; });
      if (name) wrap(name, bold, base + 0.5, max).forEach((l) => { text(l, tx, yy, { f: bold, size: base + 0.5, color: INK }); yy -= base + 4; });
      addressLines(a).forEach((l) => wrap(l, font, base, max).forEach((w) => { text(w, tx, yy); yy -= base + 3.5; }));
      return yy;
    };
    let lo = col(L.billTo, TPL_ICONS.user, doc.customer_name, doc.billing_address, M, half - 40);
    if (site) {
      lo = Math.min(lo, col(site.label ? `${L.jobSite} - ${site.label}` : L.jobSiteShip, TPL_ICONS.pin, null, site, M + half + 14, half - 40));
      page.drawLine({ start: { x: M + half, y: blockTop + 10 }, end: { x: M + half, y: lo + base }, thickness: 0.8, color: LINE });
    }
    // Franja con las fechas y lo que falta por pagar
    y = lo - 8;
    const m2 = docMeta(lang, doc), lh = base + 6, fh = Math.max(m2.length * lh + 14, 46);
    page.drawRectangle({ x: M, y: y - fh, width: right - M, height: fh, color: rgb(0.976, 0.98, 0.984) });
    const lw = Math.max(...m2.map(([k]) => widthOf(`${k}:`, font, base)), 0);
    m2.forEach(([k, v], i) => { const yy = y - 8 - base - i * lh; text(`${k}:`, M + 12 + lw, yy, { color: MUTED, align: "right" }); text(v, M + 20 + lw, yy, { f: bold, color: pc.main }); });
    if (priced) {
      const k = isQuote ? L.total : L.balanceDue, v = `$${num2(isQuote ? Number(doc.total) : balanceOf(doc))}`;
      text(k, right - 14, y - fh / 2 + 7, { f: bold, size: base, color: MUTED, align: "right" });
      text(v, right - 14, y - fh / 2 - 12, { f: bold, size: base + 8, color: pc.main, align: "right" });
    }
    y -= fh + 16;
  } else {
  let low = addr(L.billTo, doc.customer_name, doc.billing_address, M);
  if (doc.site_address && !tp.receipt) low = Math.min(low, addr(doc.site_address.label ? `${L.jobSite} - ${doc.site_address.label}` : L.jobSiteShip, null, doc.site_address, M + 165));
  const meta = docMeta(lang, doc);
  let my = blockTop - (base + 4);
  if (tp.meta === "right" && !tp.receipt) {
    meta.forEach(([k, v]) => { text(`${k} :`, right - (lang === "es" ? 104 : 90), my, { color: MUTED, align: "right" }); text(v, right, my, { color: INK, align: "right" }); my -= base + 6; });
  }
  y = Math.min(low, my) - 14;
  if (tp.meta === "row" || tp.receipt) {
    const cells = meta.slice(0, tp.receipt ? 3 : 4);
    const cw = (right - M) / Math.max(1, cells.length);
    page.drawRectangle({ x: M, y: y - 30, width: right - M, height: 32, borderColor: LINE, borderWidth: 0.8 });
    cells.forEach(([k, v], i) => {
      text(k, M + i * cw + 6, y - 11, { size: base - 1.5, color: MUTED });
      text(v, M + i * cw + 6, y - 24, { size: base - 0.5, color: INK });
      if (i) page.drawLine({ start: { x: M + i * cw, y: y - 30 }, end: { x: M + i * cw, y: y + 2 }, thickness: 0.6, color: LINE });
    });
    y -= 46;
  }
  }
  if (doc.subject) {
    text(`${L.subject} :`, M, y, { color: MUTED }); y -= base + 3;
    wrap(doc.subject, font, base, right - M).forEach((l) => { text(l, M, y, { color: INK }); y -= base + 3; });
    y -= 8;
  }

  // ---------- Tabla ----------
  const cQty = tp.receipt ? (priced ? right - 120 : right - 8) : priced ? right - 200 : right - 20;
  const cRate = tp.receipt ? right - 58 : right - 100, cAmt = right - (tp.receipt ? 2 : 8);
  const cName = tp.receipt ? M + 4 : M + 34;
  const descMax = (priced ? cQty - (tp.receipt ? 34 : 40) : cQty - 60) - cName;
  // Paso P.5 "Signature": cada dato en su propia columna, con líneas finas entre ellas
  const pCols = priced ? [28, 0.3, 0.7, 48, 72, 78] : [28, 0.3, 0.7, 70];
  if (variant === "packing") pCols.push(56);
  const flex = right - M - pCols.reduce((a, b) => a + (b > 1 ? b : 0), 0);
  const pw = pCols.map((v) => (v > 1 ? v : v * flex)), px = pw.map((_, i) => M + pw.slice(0, i).reduce((a, b) => a + b, 0));
  const panelHead = () => {
    const h = base + 13, ty = y - h + 7.5, c = pc.ink;
    page.drawRectangle({ x: M, y: y - h, width: right - M, height: h, color: pc.bg });
    text("#", px[0] + pw[0] / 2, ty, { f: bold, color: c, align: "center" });
    text(L.item, px[1] + 7, ty, { f: bold, color: c }); text(L.description, px[2] + 7, ty, { f: bold, color: c });
    text(L.qty, px[3] + pw[3] / 2, ty, { f: bold, color: c, align: "center" });
    if (priced) { text(L.rate, px[4] + pw[4] - 8, ty, { f: bold, color: c, align: "right" }); text(L.amount, right - 8, ty, { f: bold, color: c, align: "right" }); }
    if (variant === "packing") text(L.packed, px[4] + pw[4] / 2, ty, { f: bold, color: c, align: "center" });
    y -= h;
  };
  const panelRow = (l: SalesLine | null, i: number, min = 0) => {
    const nl = l ? wrap(l.name, bold, base, pw[1] - 14) : [], dl = l?.description ? wrap(l.description, font, base - 0.5, pw[2] - 14) : [];
    const h = Math.max(nl.length * (base + 3.5), dl.length * (base + 3), l?.unit ? base * 2 + 1 : 0, min - 12) + 12;
    if (ensure(h)) panelHead();
    if (i % 2) page.drawRectangle({ x: M, y: y - h, width: right - M, height: h - 0.4, color: rgb(0.976, 0.98, 0.984) });
    const ty = y - base - 5;
    if (l) {
      text(String(i + 1), px[0] + pw[0] / 2, ty, { color: MUTED, align: "center" });
      nl.forEach((t, k) => text(t, px[1] + 7, ty - k * (base + 3.5), { f: bold, color: INK }));
      dl.forEach((t, k) => text(t, px[2] + 7, ty - k * (base + 3), { size: base - 0.5, color: MUTED }));
      text(num2(l.quantity), px[3] + pw[3] / 2, ty, { f: bold, color: pc.detail, align: "center" });
      if (l.unit) text(l.unit, px[3] + pw[3] / 2, ty - base - 1, { size: base - 2, color: MUTED, align: "center" });
      if (priced) { text(num2(l.rate), px[4] + pw[4] - 8, ty, { align: "right" }); text(num2((Number(l.quantity) || 0) * (Number(l.rate) || 0)), right - 8, ty, { f: bold, color: INK, align: "right" }); }
      if (variant === "packing") page.drawRectangle({ x: px[4] + pw[4] / 2 - 5, y: ty - 2, width: 10, height: 10, borderColor: MUTED, borderWidth: 0.8 });
    }
    [...px, right].forEach((x) => page.drawLine({ start: { x, y }, end: { x, y: y - h }, thickness: 0.5, color: LINE }));
    y -= h;
    page.drawLine({ start: { x: M, y }, end: { x: right, y }, thickness: 0.5, color: LINE });
  };
  const head = () => {
    const h = base + 12;
    const filled = tp.table === "dark" || tp.table === "accent";
    if (tp.table === "lines") page.drawLine({ start: { x: M, y: y - h }, end: { x: right, y: y - h }, thickness: 1.5, color: accent });
    else if (tp.table === "light") box(M, y - h, right - M, h, { color: accent, opacity: 0.12 });
    else if (tp.table === "grid") page.drawRectangle({ x: M, y: y - h, width: right - M, height: h, color: rgb(0.945, 0.96, 0.976), borderColor: rgb(0.8, 0.82, 0.86), borderWidth: 0.8 });
    else box(M, y - h, right - M, h, { color: accent });
    const c = filled ? rgb(1, 1, 1) : INK;
    const ty = y - h + 7;
    if (!tp.receipt) text("#", M + 12, ty, { f: bold, color: c, align: "center" });
    text(tp.receipt ? L.item : L.itemDesc, cName, ty, { f: bold, color: c });
    text(L.qty, cQty, ty, { f: bold, color: c, align: "right" });
    if (priced) { text(L.rate, cRate, ty, { f: bold, color: c, align: "right" }); text(L.amount, cAmt, ty, { f: bold, color: c, align: "right" }); }
    if (variant === "packing") text(L.packed, cAmt, ty, { f: bold, color: c, align: "right" });
    y -= h + 4;
  };
  if (panel) {
    panelHead();
    lines.forEach((l, i) => panelRow(l, i));
    // Renglones vacíos para que un documento corto no se vea a medias
    for (let i = lines.length; i < 5; i++) if (y - 24 > MV + 260) panelRow(null, i, 24);
  } else {
  head();
  lines.forEach((l, i) => {
    const nameL = wrap(l.name, font, base + 0.5, descMax);
    const descL = l.description && !tp.receipt ? wrap(l.description, font, base - 0.5, descMax) : [];
    const h = nameL.length * (base + 4) + descL.length * (base + 2) + 10;
    if (ensure(h)) head();
    // El fondo del renglón va primero: dibujado después aclaraba las letras
    if (tp.table === "accent" && i % 2) page.drawRectangle({ x: M, y: y - h, width: right - M, height: h, color: rgb(0.973, 0.98, 0.988) });
    let yy = y - base - 2;
    if (!tp.receipt) text(String(i + 1), M + 12, yy, { align: "center" });
    nameL.forEach((t) => { text(t, cName, yy, { size: base + 0.5, color: INK }); yy -= base + 4; });
    descL.forEach((t) => { text(t, cName, yy, { size: base - 0.5, color: MUTED }); yy -= base + 2; });
    text(num2(l.quantity), cQty, y - base - 2, { align: "right" });
    if (l.unit && !tp.receipt) text(l.unit, cQty, y - base * 2 - 4, { size: base - 1.5, color: MUTED, align: "right" });
    if (priced) {
      text(num2(l.rate), cRate, y - base - 2, { align: "right" });
      text(num2((Number(l.quantity) || 0) * (Number(l.rate) || 0)), cAmt, y - base - 2, { align: "right" });
    }
    if (variant === "packing") page.drawRectangle({ x: cAmt - 12, y: y - base - 4, width: 10, height: 10, borderColor: MUTED, borderWidth: 0.8 });
    y -= h;
    if (tp.table === "grid") page.drawRectangle({ x: M, y, width: right - M, height: h, borderColor: rgb(0.8, 0.82, 0.86), borderWidth: 0.6 });
    else page.drawLine({ start: { x: M, y }, end: { x: right, y }, thickness: 0.6, color: LINE });
  });
  if (!lines.length) { text(L.noItems, (M + right) / 2, y - 16, { color: MUTED, align: "center" }); y -= 28; }
  }
  let notesInPanel = false;

  // ---------- Totales (descuento abajo en rojo, como Zoho) ----------
  if (priced) {
    const d = discountSummary(doc, input.lines);
    const rows: { k: string; v: string; red?: boolean; strong?: boolean; shade?: boolean }[] = [{ k: L.subTotal, v: num2(d.gross) }];
    if (d.total > 0) rows.push({ k: doc.coupon_code ? `${L.discount} (${doc.coupon_code})` : doc.discount_type === "percent" && Number(doc.discount_value) && !d.itemDisc ? `${L.discount} (${+doc.discount_value}%)` : L.discount, v: `(-) ${num2(d.total)}`, red: true });
    for (const x of doc.surcharges ?? []) rows.push({ k: `${x.name}${x.kind === "percent" ? ` (${+x.value}%)` : ""}`, v: num2(Number(x.amount) || 0) });
    for (const x of taxRows(doc)) rows.push({ k: `${x.name || L.tax} (${+x.rate}%)`, v: num2(x.amount) });
    if (doc.tax_mode === "exempt") rows.push({ k: doc.tax_cert_number ? `${L.taxExempt} · ${L.cert(doc.tax_cert_number)}` : L.taxExempt, v: num2(0) });
    if (Number(doc.shipping) !== 0) rows.push({ k: doc.shipping_type === "percent" ? `${L.shipping} (${+Number(doc.shipping_value)}%)` : L.shipping, v: num2(doc.shipping) });
    if (Number(doc.adjustment) !== 0) rows.push({ k: doc.adjustment_label || L.adjustment, v: num2(doc.adjustment) });
    rows.push({ k: L.total, v: `$${num2(doc.total)}`, strong: true, shade: isQuote });
    // Paso 6.10: depósito pedido en la cotización
    const dep = isQuote ? depositAmount(Number(doc.total), doc.deposit_type, doc.deposit_value) : 0;
    if (dep > 0) {
      rows.push({ k: L.depositDue(doc.deposit_type === "percent" ? `${+Number(doc.deposit_value)}%` : ""), v: `$${num2(dep)}`, strong: true });
      if (dep < Number(doc.total)) rows.push({ k: L.depositRest, v: num2(Number(doc.total) - dep) });
    }
    if (!isQuote) {
      // Paso 6.10: el depósito aplicado va en su propio renglón; "Payment Made" es solo lo demás
      const depApplied = Math.min(Number(doc.amount_paid) || 0, Number(doc.deposit_applied) || 0);
      if (depApplied > 0) rows.push({ k: L.depositApplied(""), v: `(-) ${num2(depApplied)}`, red: true });
      if (Number(doc.amount_paid) - depApplied > 0.004) rows.push({ k: L.paymentMade, v: `(-) ${num2(Number(doc.amount_paid) - depApplied)}`, red: true });
      const cashOff = Number(doc.cash_discount ?? 0); // Paso 10d: descuento por pago en efectivo
      if (Number(doc.written_off) - cashOff > 0.004) rows.push({ k: L.writtenOff, v: `(-) ${num2(Number(doc.written_off) - cashOff)}` });
      if (cashOff > 0) rows.push({ k: cashDiscountLabel(lang), v: `(-) ${num2(cashOff)}`, red: true });
      rows.push({ k: L.balanceDue, v: `$${num2(balanceOf(doc))}`, strong: true, shade: true });
    }
    if (panel) {
      // Cuadro de color con las notas a la izquierda y los totales a la derecha
      const lastRow = rows[rows.length - 1].shade ? rows.pop()! : null, lh = base + 7.5, noteW = (right - M) * 0.46 - 34;
      const nl = doc.notes ? wrap(doc.notes, font, base, noteW) : [];
      const h = Math.max(rows.length * lh + (lastRow ? 48 : 22), 76);
      notesInPanel = nl.length > 0 && nl.length * (base + 3.5) <= h - 24;
      ensure(h);
      page.drawRectangle({ x: M, y: y - h, width: right - M, height: h, color: pc.bg });
      if (notesInPanel) {
        icon(TPL_ICONS.service, M + 13, y - h / 2 - 7, { size: 20, color: pc.ink });
        nl.forEach((l, i) => text(l, M + 44, y - h / 2 + (nl.length * (base + 3.5)) / 2 - base + 1 - i * (base + 3.5), { color: pc.ink }));
      }
      let ty = y - 14 - base / 2;
      const kx = right - 92;
      rows.forEach((r) => { text(r.k, kx, ty, { f: r.strong ? bold : font, color: pc.ink, align: "right" }); text(r.v, right - 12, ty, { f: r.strong ? bold : font, color: pc.ink, align: "right" }); ty -= lh; });
      if (lastRow) {
      const vs = fitSize(lastRow.v, bold, base + 6, 118), vw = widthOf(lastRow.v, bold, vs);
      ty = y - h + 15;
      text(lastRow.v, right - 12, ty, { f: bold, size: vs, color: pc.pop, align: "right" });
      text(lastRow.k, Math.min(kx, right - 12 - vw - 14), ty, { f: bold, size: base + 2.5, color: pc.ink, align: "right" });
      }
      y -= h + 10;
    } else {
    ensure(rows.length * 22 + 10);
    y -= 8;
    rows.forEach((r) => {
      const acc = r.shade && tp.totals === "accent";
      const tw = tp.receipt ? right - M : 230;
      if (r.shade && tp.totals !== "plain") box(right - tw, y - 18, tw, 24, { color: acc ? accent : SHADE });
      if (r.shade && tp.totals === "plain") page.drawLine({ start: { x: right - tw, y: y + 6 }, end: { x: right, y: y + 6 }, thickness: 1.2, color: INK });
      if (tp.totals === "box") page.drawRectangle({ x: right - tw, y: y - 18, width: tw, height: 24, borderColor: LINE, borderWidth: 0.6 });
      const white = rgb(1, 1, 1);
      text(r.k, right - 110, y - 10, { f: r.strong ? bold : font, color: acc ? white : r.strong ? INK : TEXT, align: "right" });
      text(r.v, cAmt, y - 10, { f: r.strong ? bold : font, color: acc ? white : r.red ? RED : r.strong ? INK : TEXT, align: "right" });
      y -= 24;
    });
    }
  }

  // ---------- Paso C.3: "Project progress" de la factura de avance (misma plantilla, solo se agrega contenido) ----------
  if (!isQuote && priced && isSnap(doc.progress)) {
    const snap = doc.progress;
    const v = progressView(snap, lang, Number(doc.total) || 0);
    const GREEN = rgb(0.02, 0.59, 0.41), TEAL = rgb(0.06, 0.46, 0.43), GRAY = rgb(0.8, 0.84, 0.88), SOFT = rgb(0.48, 0.53, 0.6), MINT = rgb(0.914, 0.969, 0.957);
    const check = (x: number, yy: number, sz: number) => {
      page.drawLine({ start: { x: x + sz * 0.22, y: yy + sz * 0.5 }, end: { x: x + sz * 0.42, y: yy + sz * 0.28 }, thickness: 1.4, color: rgb(1, 1, 1) });
      page.drawLine({ start: { x: x + sz * 0.42, y: yy + sz * 0.28 }, end: { x: x + sz * 0.8, y: yy + sz * 0.72 }, thickness: 1.4, color: rgb(1, 1, 1) });
    };
    ensure(60); y -= 22;
    text(v.title, M, y, { f: bold, size: base - 1.5, color: MUTED }); y -= 16;
    v.steps.forEach((g) => {
      const need = 30 + g.stages.length * (base + 5);
      ensure(Math.min(need, 200));
      const cx = M + 9, top = y, startPage = page;
      const col = g.state === "paid" ? GREEN : g.state === "now" ? TEAL : GRAY;
      page.drawCircle({ x: cx, y: top - 4, size: 8, color: g.state === "wait" ? rgb(1, 1, 1) : col, borderColor: col, borderWidth: 1.5 });
      if (g.state === "paid") check(cx - 6, top - 10, 12);
      if (g.state === "now") text(String(g.n), cx, top - 7.5, { f: bold, size: base - 1, color: rgb(1, 1, 1), align: "center" });
      const tx = M + 26, tc = g.state === "wait" ? SOFT : INK;
      text(g.title, tx, top - 7, { f: bold, size: base, color: tc });
      text(`$${num2(g.amount)}`, right, top - 7, { f: bold, size: base, color: tc, align: "right" });
      let yy = top - 7 - base - 4;
      text(g.status, tx, yy, { f: bold, size: base - 1, color: g.state === "paid" ? GREEN : g.state === "now" ? TEAL : SOFT }); yy -= base + 4;
      g.stages.forEach((x) => {
        if (yy < MV + 36) { // la etapa no cabe: hoja nueva
          newPage(); yy = y - 6;
        }
        const bc = x.state === "done" ? GREEN : x.state === "run" ? rgb(0.08, 0.64, 0.6) : GRAY;
        page.drawRectangle({ x: tx, y: yy - 2, width: 9, height: 9, color: x.state === "done" ? GREEN : x.state === "run" ? MINT : rgb(1, 1, 1), borderColor: bc, borderWidth: 1 });
        if (x.state === "done") check(tx, yy - 2, 9);
        const c2 = x.state === "wait" ? SOFT : INK;
        text(x.label, tx + 14, yy, { f: bold, size: base - 1, color: c2 });
        const lw = widthOf(x.label, bold, base - 1) + 3;
        const nm = wrap(x.name, font, base - 1, right - tx - 14 - lw - 60)[0] ?? "";
        text(nm, tx + 14 + lw, yy, { size: base - 1, color: c2 });
        if (x.note) text(x.note, tx + 14 + lw + widthOf(nm, font, base - 1) + 5, yy, { size: base - 1, color: SOFT });
        yy -= base + 5;
      });
      if (!g.last && page === startPage) page.drawLine({ start: { x: cx, y: top - 13 }, end: { x: cx, y: yy + 4 }, thickness: 1.5, color: g.state === "paid" ? GREEN : rgb(0.89, 0.91, 0.93) });
      y = yy - 6;
    });
    // Resumen del contrato
    const sum: [string, string, boolean][] = [[v.T.original, `$${num2(snap.contract)}`, false]];
    if (snap.change_orders !== 0) { sum.push([v.T.co, `+$${num2(snap.change_orders)}`, false]); sum.push([v.T.revised, `$${num2(v.revised)}`, true]); }
    sum.push([v.T.prev, `-$${num2(v.prev)}`, false], [v.T.thisLine, `-$${num2(Number(doc.total) || 0)}`, false], [v.T.after, `$${num2(v.after)}`, true]);
    ensure(sum.length * (base + 9) + 30);
    y -= 6;
    const half = tp.receipt ? right : M + (right - M) / 2 - 12;
    text(v.T.summary, M, y, { f: bold, size: base - 1.5, color: MUTED }); y -= 8;
    const remY = y;
    sum.forEach(([k, val, strong], i) => {
      page.drawLine({ start: { x: M, y }, end: { x: half, y }, thickness: i === sum.length - 1 ? 0.9 : 0.5, color: i === sum.length - 1 ? INK : LINE });
      y -= base + 4;
      text(k, M, y, { f: strong ? bold : font, color: strong ? INK : TEXT });
      text(val, half, y, { f: strong ? bold : font, color: strong ? INK : TEXT, align: "right" });
      y -= 5;
    });
    const rem = remainingText(v, (n) => `$${num2(n)}`);
    if (rem && !tp.receipt) {
      let ry = remY - base - 4;
      wrap(rem, font, base - 1, right - half - 24).forEach((l) => { text(l, half + 24, ry, { size: base - 1, color: TEXT }); ry -= base + 3; });
    } else if (rem) { y -= 6; wrap(rem, font, base - 1, right - M).forEach((l) => { text(l, M, y, { size: base - 1, color: TEXT }); y -= base + 3; }); }
    y -= 10;
  }

  // ---------- Paso C.4: calendario de pagos de la cotización por etapas ----------
  const sched = isQuote && priced ? scheduleView(doc.staged, Number(doc.total) || 0, lang) : null;
  if (sched) {
    ensure(40 + Math.min(sched.rows.length, 6) * (base + 9)); y -= 22;
    text(sched.title, M, y, { f: bold, size: base - 1.5, color: MUTED }); y -= 8;
    const colW = Math.min(right - M, 380);
    sched.rows.forEach((r) => {
      const ls = wrap(r.when, font, base, colW - 46 - 80);
      ensure(ls.length * (base + 3) + 10);
      page.drawLine({ start: { x: M, y }, end: { x: M + colW, y }, thickness: 0.5, color: LINE });
      y -= base + 4;
      text(r.pct, M, y, { f: bold, color: INK });
      ls.forEach((l, k) => text(l, M + 46, y - k * (base + 3), { color: TEXT }));
      text(`$${num2(r.amount)}`, M + colW, y, { f: bold, color: INK, align: "right" });
      y -= (ls.length - 1) * (base + 3) + 5;
    });
    y -= 6;
    wrap(sched.foot, font, base - 1, right - M).forEach((l) => { ensure(base + 3); text(l, M, y, { size: base - 1, color: MUTED }); y -= base + 3; });
    y -= 6;
  }

  // ---------- Paso C.5: orden de cambio (etapa, descripción, lo que escogió, opciones y cómo se cobra) ----------
  const cov = isQuote && priced && isChangeOrder(doc) ? coView(doc.change_order, lang) : null;
  if (cov) {
    const W2 = right - M;
    ensure(60); y -= 22;
    text(cov.title + (cov.name ? ` · ${cov.name}` : ""), M, y, { f: bold, size: base - 1.5, color: MUTED }); y -= base + 6;
    if (cov.stage) { ensure(base + 4); text(cov.stage, M, y, { f: bold, color: INK }); y -= base + 4; }
    if (cov.description) wrap(cov.description, font, base, W2).forEach((l) => { ensure(base + 3); text(l, M, y, { color: TEXT }); y -= base + 3; });
    if (cov.details.length) {
      y -= 4;
      const colW = Math.min(W2, 380);
      cov.details.forEach((d) => {
        ensure(base + 9);
        page.drawLine({ start: { x: M, y }, end: { x: M + colW, y }, thickness: 0.5, color: LINE });
        y -= base + 4;
        text(d.label, M, y, { color: MUTED });
        text(d.value, M + colW, y, { f: bold, color: INK, align: "right" });
        y -= 5;
      });
    }
    if (cov.options.length) {
      y -= 8; ensure(base + 6); text(cov.T.options, M, y, { f: bold, size: base - 1, color: MUTED }); y -= base + 4;
      cov.options.forEach((o) => {
        const ls = o.desc ? wrap(o.desc, font, base - 1, W2 - 110) : [];
        ensure((ls.length + 1) * (base + 3) + 8);
        text(`${o.letter} · ${o.title}${o.on ? `  (${cov.T.chosen})` : ""}`, M, y, { f: bold, color: o.on ? INK : TEXT });
        text(`$${num2(o.price)}`, right, y, { f: bold, color: INK, align: "right" });
        y -= base + 3;
        ls.forEach((l) => { text(l, M + 10, y, { size: base - 1, color: MUTED }); y -= base + 2; });
        y -= 3;
      });
      wrap(cov.T.pick, font, base - 1, W2).forEach((l) => { ensure(base + 3); text(l, M, y, { size: base - 1, color: MUTED }); y -= base + 3; });
    }
    y -= 4;
    cov.notes.forEach((n) => wrap(`• ${n}`, font, base - 1, W2).forEach((l) => { ensure(base + 3); text(l, M, y, { size: base - 1, color: MUTED }); y -= base + 3; }));
    y -= 6;
  }

  // ---------- Notas, términos y firma ----------
  const para = (label: string, body: string | null, note = false) => {
    if (!body) return;
    const ls = wrap(body, font, base, right - M);
    ensure(ls.length * (base + 3) + 30);
    y -= 14; const off = icon(note ? TPL_ICONS.note : panel ? TPL_ICONS.award : TPL_ICONS.shield, M, y, panel ? { size: 13, color: pc.main } : {}); text(panel ? label.toUpperCase() : label, M + off, y, panel ? { f: bold, color: pc.main } : { color: MUTED }); y -= base + (tp.icons ? 8 : 5);
    ls.forEach((l) => { if (ensure(base + 3)) y -= 4; text(l, M, y, { color: INK }); y -= base + 3; });
  };
  // Paso C.0: qué cubre el anticipo y qué cubre el pago final (misma plantilla, mismo estilo que Notas)
  if (doc.kind === "quote" && depositAmount(Number(doc.total), doc.deposit_type, doc.deposit_value) > 0) {
    para(L.depositCovers, doc.deposit_note ?? null, true);
    para(L.finalCovers, doc.final_note ?? null, true);
  }
  { const pn = permitNote(doc); if (pn) para(L.permitTitle, L.permit[pn]); } // Paso M.0b
  if (!notesInPanel) para(L.notes, doc.notes, true);
  para(L.termsConditions, doc.terms);
  // Firma del cliente: abajo, justo arriba del pie de página de la última hoja (se ve más profesional)
  if (doc.signed_name && doc.signed_at) {
    const sc = sign ? Math.min(60 / sign.height, 220 / sign.width) : 0;
    const sh = sign ? sign.height * sc : 0;
    const bh = 18 + sh + 8 + base * 2 + 10;
    if (y - bh < MV + 48) newPage();
    let sy = MV + 40 + bh;
    text(L.signedBy, M, sy - base, { f: bold, color: INK }); sy -= base + 10;
    if (sign) { page.drawImage(sign, { x: M, y: sy - sh, width: sign.width * sc, height: sh }); sy -= sh + 4; }
    page.drawLine({ start: { x: M, y: sy }, end: { x: M + 230, y: sy }, thickness: 0.6, color: MUTED }); sy -= base + 3;
    text(`${doc.signed_name} - ${docDate(doc.signed_at, lang, input.tz)}`, M, sy, { color: TEXT });
    y = MV + 40;
  }
  if (variant !== "full") {
    ensure(60); y -= 40;
    page.drawLine({ start: { x: M, y }, end: { x: M + 220, y }, thickness: 0.6, color: MUTED });
    page.drawLine({ start: { x: right - 160, y }, end: { x: right, y }, thickness: 0.6, color: MUTED });
    text(L.receivedBy, M, y - 12, { color: MUTED }); text(L.date, right - 160, y - 12, { color: MUTED });
  }

  // ---------- Fotos del trabajo: 4 por hoja (2 × 2), con su margen ----------
  const photos = (input.photos ?? []).slice(0, MAX_PDF_PHOTOS);
  const embedded: { img: PDFImage; name: string }[] = [];
  for (const ph of photos) {
    try {
      const b = ph.bytes;
      const img = b[0] === 0x89 && b[1] === 0x50 ? await pdf.embedPng(b) : b[0] === 0xff && b[1] === 0xd8 ? await pdf.embedJpg(b) : null;
      if (img) embedded.push({ img, name: ph.name });
    } catch { /* foto dañada: se salta */ }
  }
  for (let i = 0; i < embedded.length; i += 4) {
    newPage();
    text(i === 0 ? L.jobPhotos : L.jobPhotosMore, M, y - 14, { f: bold, size: base + 4, color: INK });
    text(`${L.noun[doc.kind]} # ${doc.number}`, right, y - 14, { color: MUTED, align: "right" });
    const top = y - 34, gap = 14;
    const cw = (right - M - gap) / 2, ch = (top - (MV + 40) - gap) / 2;
    embedded.slice(i, i + 4).forEach((p, k) => {
      const cx = M + (k % 2) * (cw + gap), cy = top - Math.floor(k / 2) * (ch + gap);
      page.drawRectangle({ x: cx, y: cy - ch, width: cw, height: ch, color: rgb(0.97, 0.975, 0.98), borderColor: LINE, borderWidth: 0.6 });
      const sc = Math.min((cw - 12) / p.img.width, (ch - 28) / p.img.height);
      const w = p.img.width * sc, h = p.img.height * sc;
      page.drawImage(p.img, { x: cx + (cw - w) / 2, y: cy - 6 - h - ((ch - 28) - h) / 2, width: w, height: h });
      const label = p.name.length > 48 ? p.name.slice(0, 45) + "..." : p.name;
      text(label, cx + 6, cy - ch + 8, { size: base - 1.5, color: MUTED });
    });
  }

  // ---------- Pie de página en cada hoja ----------
  pages.forEach((p, i) => {
    page = p;
    if (panel) {
      // Pie de color: teléfono a la izquierda y el lema de la empresa a la derecha
      p.drawRectangle({ x: M, y: MV - 8, width: right - M, height: 26, color: pc.bg });
      const contact = org.phone || org.email || org.website || companyName, d = org.phone ? TPL_ICONS.phone : org.email ? TPL_ICONS.mail : org.website ? TPL_ICONS.globe : null;
      if (d) icon(d, M + 12, MV + 1.5, { size: 12, color: pc.ink });
      text(contact, M + (d ? 30 : 12), MV + 2, { f: bold, size: base, color: pc.ink });
      const room = right - M - 60 - widthOf(contact, bold, base), msg = s.footer_text.slice(0, 140) || (org.phone ? org.website || companyName : "");
      const ms = widthOf(msg, bold, 7.5) <= room ? fitSize(msg, bold, base, room) : 7, ml = wrap(msg, bold, ms, room).slice(0, 2);
      ml.forEach((l, k) => text(l, right - 12, MV + 2 + (ml.length - 1) * 4.5 - k * 9, { f: bold, size: ms, color: pc.ink, align: "right" }));
      const fy = MV - 21; let gx = M;
      if (input.whiteLabel && s.footer_logo && logo) { const lh = Math.min(11, (70 * logo.height) / logo.width), lw = (logo.width / logo.height) * lh; p.drawImage(logo, { x: gx, y: fy - 2, width: lw, height: lh }); gx += lw + 10; }
      if (!input.whiteLabel || s.show_powered) {
        text(L.poweredBy, gx, fy, { size: base - 2, color: MUTED }); gx += widthOf(L.poweredBy, font, base - 2) + 5;
        text("Bright", gx, fy, { f: bold, size: base, color: INK }); text("Pro", gx + widthOf("Bright", bold, base), fy, { f: bold, size: base, color: rgb(0.91, 0.44, 0.23) });
      }
      text(`${i + 1}`, right, fy, { size: base - 1.5, color: MUTED, align: "right" });
      return;
    }
    p.drawLine({ start: { x: M, y: MV + 18 }, end: { x: right, y: MV + 18 }, thickness: 0.5, color: LINE });
    let fx = M;
    // C.4f: marca blanca — logo de la compañía en el pie
    if (input.whiteLabel && s.footer_logo && logo) {
      const lh = 12, lw = Math.min(70, (logo.width / logo.height) * lh);
      p.drawImage(logo, { x: fx, y: MV + 2, width: lw, height: lw / (logo.width / logo.height) });
      fx += lw + 10;
    }
    if (s.footer_text) { text(s.footer_text.slice(0, 140), fx, MV + 5, { size: base - 1.5, color: MUTED }); fx += widthOf(s.footer_text.slice(0, 140), font, base - 1.5) + 14; }
    // Sin plan pagado siempre sale "Powered by BrightPro"; con marca blanca la compañía decide
    if (!input.whiteLabel || s.show_powered) {
      text(L.poweredBy, fx, MV + 5, { size: base - 2, color: MUTED });
      text("Bright", fx + widthOf(L.poweredBy, font, base - 2) + 5, MV + 5, { f: bold, size: base, color: INK });
      text("Pro", fx + widthOf(L.poweredBy, font, base - 2) + 5 + widthOf("Bright", bold, base), MV + 5, { f: bold, size: base, color: rgb(0.91, 0.44, 0.23) });
    }
    text(`${i + 1}`, right, MV + 5, { size: base - 1.5, color: MUTED, align: "right" });
  });
  return pdf.save();
}

export const pdfFileName = (doc: SalesDoc, variant?: string) =>
  `${variant === "delivery" ? "Delivery-Note-" : variant === "packing" ? "Packing-Slip-" : ""}${doc.number}.pdf`.replace(/[^\w.\-]+/g, "_");
