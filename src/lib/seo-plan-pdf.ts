import type { PDFFont, PDFPage } from "pdf-lib";
import { Lang, PortalBrand, PortalView, inLang } from "@/lib/seo-portal";
import { fmtDate } from "@/lib/seo";
import { loadImage } from "@/lib/sales-pdf";
import { portalText } from "@/components/seo/portal/text";
import { stagesOf } from "@/lib/seo-stages";

// =====================================================================
// Paso M.5b2 · El plan y el avance del cliente en PDF: hoja vertical, logo de la agencia arriba, sin cajas ni cuadrícula.
// Sale en el idioma que el cliente está leyendo. Igual que su pantalla: no lleva el tiempo trabajado.
// =====================================================================
const safe = (t: string) => t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/[^\x20-\x7e\xa0-\xff–—]/g, "");
export async function buildPlanPdf(v: PortalView, brand: PortalBrand, lang: Lang, zone: string): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const L = portalText(lang), tag = lang === "es" ? "es-US" : "en-US", T = lang === "es" ? { done: "Hecho", next: "Para el", all: "Lo que hemos hecho", made: "Al" } : { done: "Done", next: "Due", all: "What we've done", made: "As of" };
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${L.planT(v.plan.days)} · ${v.business}`); pdf.setAuthor(brand.company); pdf.setCreator(brand.powered ? "BrightPro" : brand.company);
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold), logo = await loadImage(pdf, brand.logo);
  const W = 612, H = 792, M = 46, ink = rgb(0.043, 0.122, 0.227), gray = rgb(0.333, 0.396, 0.478), line = rgb(0.875, 0.9, 0.918), teal = rgb(0.059, 0.463, 0.431);
  let page: PDFPage = pdf.addPage([W, H]), y = H - M;
  const put = (s: string, x: number, yy: number, size: number, f: PDFFont = font, color = ink) => page.drawText(safe(s), { x, y: yy, size, font: f, color });
  const wide = (s: string, size: number, f: PDFFont = font) => f.widthOfTextAtSize(safe(s), size);
  const right = (s: string, x: number, yy: number, size: number, f: PDFFont = font, color = ink) => put(s, x - wide(s, size, f), yy, size, f, color);
  const wrap = (s: string, size: number, max: number, f: PDFFont = font) => { const out: string[] = []; let l = ""; for (const w of safe(s).split(/\s+/)) { const n = l ? `${l} ${w}` : w; if (wide(n, size, f) <= max || !l) l = n; else { out.push(l); l = w; } } if (l) out.push(l); return out; };
  const need = (h: number) => { if (y - h < M + 22) { page = pdf.addPage([W, H]); y = H - M; } };
  const rule = () => page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.7, color: line });
  const day = (d: string) => fmtDate(d, tag, { day: "numeric", month: "short" }).replace(".", "");

  // Encabezado
  if (logo) { const k = Math.min(48 / logo.height, 190 / logo.width); page.drawImage(logo, { x: M, y: y - logo.height * k, width: logo.width * k, height: logo.height * k }); }
  else put(brand.company, M, y - 18, 16, bold);
  right(v.business, W - M, y - 14, 11, bold); right(`${T.made} ${fmtDate(v.today, tag, { day: "numeric", month: "long", year: "numeric" })}`, W - M, y - 29, 9, font, gray);
  y -= 78; put(L.planT(v.plan.days), M, y, 22, bold);
  y -= 17; put(`${fmtDate(v.plan.start, tag, { day: "numeric", month: "long" })} – ${fmtDate(stagesOf(v, L)[2].to, tag, { day: "numeric", month: "long", year: "numeric" })}`, M, y, 10, font, gray);
  // Números grandes con su letrero abajo
  const n = v.plan.steps.length, done = v.plan.steps.filter((x) => x.st === "done").length, dd = Math.min(Math.max(v.plan.day, 0), v.plan.days);
  y -= 42;
  ([[`${n ? Math.round((done / n) * 100) : 0}%`, lang === "es" ? "Avance" : "Progress"], [L.of(done, n), lang === "es" ? "Pasos hechos" : "Steps done"], [L.of(dd, v.plan.days), lang === "es" ? "Días" : "Days"]] as const).forEach(([a, b], i) => { put(a, M + i * 174, y, 21, bold); put(b, M + i * 174, y - 14, 9, font, gray); });
  y -= 40;
  // Etapas
  for (const s of stagesOf(v, L)) {
    if (!s.steps.length) continue;
    need(62); put(`${s.i + 1}. ${s.name}`, M, y, 12.5, bold); right(`${day(s.from)} – ${day(s.to)}  ·  ${L.of(s.done, s.steps.length)}`, W - M, y, 9, font, gray);
    y -= 9; rule();
    for (const x of s.steps) {
      const l = wrap(inLang(x, lang), 9.5, 340);
      need(l.length * 12 + 8); y -= 14;
      l.forEach((t, i) => put(t, M, y - i * 12, 9.5));
      right(x.st === "done" ? T.done : x.st === "todo" ? `${T.next} ${day(x.due)}` : L.step[x.st], W - M, y, 9, x.st === "todo" ? font : bold, x.st === "todo" ? gray : x.st === "done" ? teal : ink);
      y -= (l.length - 1) * 12 + 5; rule();
    }
    y -= 26;
  }
  if (v.did.length) {
    need(62); put(T.all, M, y, 12.5, bold); y -= 9; rule();
    for (const x of v.did) {
      const l = wrap(inLang(x, lang), 9.5, 330); need(l.length * 12 + 8); y -= 14; l.forEach((t, i) => put(t, M, y - i * 12, 9.5));
      right(new Date(x.at).toLocaleString(tag, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: zone }), W - M, y, 9, font, gray);
      y -= (l.length - 1) * 12 + 5; rule();
    }
  }
  const pages = pdf.getPages();
  pages.forEach((p, i) => { p.drawText(safe([brand.company, brand.phone].filter(Boolean).join("  ·  ")), { x: M, y: 26, size: 8, font, color: gray }); const r = `${brand.powered ? `${L.sentWith} BrightPro  ·  ` : ""}${i + 1} / ${pages.length}`; p.drawText(safe(r), { x: W - M - font.widthOfTextAtSize(safe(r), 8), y: 26, size: 8, font, color: gray }); });
  return pdf.save();
}
