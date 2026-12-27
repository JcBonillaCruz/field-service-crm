import type { SupabaseClient } from "@supabase/supabase-js";
import { SalesDoc, SalesLine, SalesPrefs, money, balanceOf } from "@/lib/sales";
import { logoImg } from "@/lib/email-logo";
import { DocLang, docDate, docLangOf, docTx } from "@/lib/doc-lang";
import { PdfInput } from "@/lib/sales-pdf";
import { Tree, quotePhotos } from "@/lib/trees";

// Descarga las fotos (JPG/PNG) adjuntas a la FACTURA para ponerlas en el PDF
export async function loadPhotos(supabase: SupabaseClient, doc: SalesDoc, files: { name: string; path: string; mime: string | null }[], lines: SalesLine[] = []) {
  if (doc.kind === "quote") return loadTreePhotos(supabase, doc.id, lines);
  if (doc.kind !== "invoice") return [];
  const imgs = files.filter((f) => /^image\/(jpe?g|png)$/i.test(f.mime ?? "") || /\.(jpe?g|png)$/i.test(f.name)).slice(0, 12);
  const out: { name: string; bytes: Uint8Array }[] = [];
  for (const f of imgs) {
    const { data } = await supabase.storage.from("sales-attachments").download(f.path);
    if (data) out.push({ name: f.name, bytes: new Uint8Array(await data.arrayBuffer()) });
  }
  return out;
}

// Paso M.4a: una cotización hecha desde una visita de árboles lleva la foto de cada árbol
export async function treePhotosOf(supabase: SupabaseClient, quoteId: string, lines: SalesLine[]) {
  const { data } = await supabase.from("tree_visits").select("trees").eq("quote_id", quoteId).limit(1).maybeSingle();
  return data ? quotePhotos({ trees: data.trees as Tree[] }, lines).slice(0, 12) : [];
}
async function loadTreePhotos(supabase: SupabaseClient, quoteId: string, lines: SalesLine[]): Promise<{ name: string; bytes: Uint8Array }[]> {
  const got = await Promise.all((await treePhotosOf(supabase, quoteId, lines)).map(async (p) => {
    const { data } = await supabase.storage.from("job-photos").download(p.path);
    return data ? { name: p.name, bytes: new Uint8Array(await data.arrayBuffer()) } : null;
  }));
  return got.flatMap((x) => (x ? [x] : []));
}

// lang: idioma del cliente (Paso 6.2d); si no se pasa, el de su ficha (loadDoc lo trae)
export const pdfInputFrom = (d: { doc: SalesDoc; lines: SalesLine[]; prefs: SalesPrefs; companyName: string; lang?: DocLang }, variant?: PdfInput["variant"], lang?: DocLang): PdfInput => ({
  lang: lang ?? d.lang ?? "en",
  doc: d.doc, lines: d.lines, companyName: d.companyName, logoUrl: d.prefs.logo_url, org: d.prefs.org_info ?? {}, pdf: d.prefs.pdf_settings ?? {},
  whiteLabel: d.prefs.white_label, hideZero: d.doc.kind === "quote" ? d.prefs.quote_settings.hide_zero_lines : d.prefs.invoice_settings.hide_zero_lines, variant,
});

export function newToken() {
  const a = new Uint8Array(18);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function ensureToken(supabase: SupabaseClient, doc: SalesDoc) {
  if (doc.share_token) return doc.share_token;
  const t = newToken();
  const { error } = await supabase.from("sales_docs").update({ share_token: t }).eq("id", doc.id);
  return error ? null : t;
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// **negrita**, *cursiva*, __subrayado__ del cuadro de texto
const rich = (t: string) => esc(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/__([^_]+)__/g, "<u>$1</u>").replace(/\*([^*]+)\*/g, "<i>$1</i>");

// Correo bonito con botón, en los colores de la compañía
export function emailHtml(o: { body: string; link: string; pixel: string; doc: SalesDoc; companyName: string; logoUrl: string | null; accent: string; whiteLabel: boolean; lang?: DocLang; payLink?: string | null; logoSize?: { w: number; h: number } | null }) {
  const isQuote = o.doc.kind === "quote";
  const lang: DocLang = o.lang ?? "en", L = docTx(lang);
  // Paso 10.2/10e: botones "a prueba de Outlook" (tabla con color de fondo), centrados, uno debajo del otro con espacio
  const button = (href: string, label: string, solid: boolean) =>
    `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;border-collapse:separate">`
    + `<tr><td align="center" bgcolor="${solid ? o.accent : "#ffffff"}" style="background:${solid ? o.accent : "#ffffff"};border:1px solid ${o.accent};border-radius:8px;padding:11px 24px">`
    + `<a href="${href}" style="color:${solid ? "#ffffff" : o.accent};font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;line-height:18px;text-decoration:none;display:inline-block">${label}</a>`
    + `</td></tr></table>`;
  const payBtn = !isQuote && o.payLink ? button(o.payLink, `${lang === "es" ? "Pagar ahora" : "Pay now"} · ${money(balanceOf(o.doc))}`, false) : "";
  // Outlook no respeta márgenes: el espacio entre botones va como un renglón vacío de 12px
  const gap = `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td height="12" style="height:12px;font-size:0;line-height:0">&nbsp;</td></tr></table>`;
  const btn = `${button(o.link, L.viewBtn[o.doc.kind], true)}${payBtn ? gap + payBtn : ""}`;
  const paras = o.body.split(/\n{2,}/).map((p) => p.includes("{link}")
    ? `<p style="margin:0 0 16px">${rich(p.replace("{link}", "").trim()).replace(/\n/g, "<br>")}</p><div style="margin:0 0 20px">${btn}</div>`
    : `<p style="margin:0 0 16px">${rich(p).replace(/\n/g, "<br>")}</p>`).join("");
  const amount = isQuote ? money(o.doc.total) : money(balanceOf(o.doc));
  return `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb">
<tr><td style="background:${o.accent};height:6px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:26px 32px 8px">${o.logoUrl ? logoImg(o.logoUrl, o.companyName, o.logoSize, 220, 70) : `<p style="margin:0;font-size:20px;font-weight:700;color:#0b1f3a">${esc(o.companyName)}</p>`}</td></tr>
<tr><td style="padding:8px 32px 4px"><table role="presentation" width="100%" style="background:#f8fafc;border-radius:10px"><tr>
<td style="padding:16px 18px"><p style="margin:0;color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:.5px">${L.noun[o.doc.kind]} ${esc(o.doc.number)}</p>
<p style="margin:4px 0 0;font-size:24px;font-weight:700;color:#0b1f3a">${amount}</p>
${!isQuote && o.doc.due_date ? `<p style="margin:4px 0 0;color:#64748b;font-size:13px">${L.dueOn(docDate(o.doc.due_date, lang))}</p>` : ""}
${isQuote && o.doc.expiry_date ? `<p style="margin:4px 0 0;color:#64748b;font-size:13px">${L.validUntil(docDate(o.doc.expiry_date, lang))}</p>` : ""}</td></tr></table></td></tr>
<tr><td style="padding:20px 32px 10px;font-size:15px;line-height:1.6">${paras}</td></tr>
<tr><td style="padding:14px 32px 24px;border-top:1px solid #f1f5f9;color:#94a3b8;font-size:12px">${esc(o.companyName)}${o.whiteLabel ? "" : ` · ${L.sentWith} <b style="color:#0b1f3a">Bright</b><b style="color:#e8713a">Pro</b>`}</td></tr>
</table></td></tr></table><img src="${o.pixel}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px"></body></html>`;
}

// Paso 6.2d · Idioma del enlace público /share: ?lang= (el cliente lo cambió) → el de su ficha → el de su navegador
export async function shareLang(customerId: string | null | undefined, override: string | null | undefined, acceptLanguage: string | null, leadId?: string | null): Promise<DocLang> {
  if (override === "en" || override === "es") return override;
  const { admin } = await import("@/lib/push");
  const db = admin();
  if (db && customerId) {
    const { data } = await db.from("customers").select("language").eq("id", customerId).maybeSingle();
    const l = (data as { language?: string | null } | null)?.language;
    if (l) return docLangOf(l);
  } else if (db && leadId) {
    const { data } = await db.from("leads").select("lang").eq("id", leadId).maybeSingle();
    if ((data as { lang?: string } | null)?.lang) return docLangOf((data as { lang: string }).lang);
  }
  return /^\s*es\b/i.test(acceptLanguage ?? "") ? "es" : "en";
}
