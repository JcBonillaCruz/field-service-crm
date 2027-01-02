import { hidesBrand } from "@/lib/white-label";
import type { SupabaseClient } from "@supabase/supabase-js";
import { balanceOf, pdfOf } from "@/lib/sales";
import { admin } from "@/lib/push";
import { cardPctFor, docCardPct } from "@/lib/stripe-sync";
import { cardView } from "@/lib/card-price";
import { logoSize } from "@/lib/email-logo";
import { loadDoc } from "@/lib/sales-server";
import { companyTz } from "@/lib/company-day";
import { buildSalesPdf, pdfFileName } from "@/lib/sales-pdf";
import { emailHtml, ensureToken, loadPhotos, pdfInputFrom } from "@/lib/sales-mail";
import { isDocLang } from "@/lib/doc-lang";

// =====================================================================
// Envío de una cotización / factura por correo (Resend) con el PDF y el pixel de "abierto".
// Paso 8: sale de /api/sales/send para que el conector MCP mande exactamente igual que la app.
// =====================================================================
export type SendInput = {
  supabase: SupabaseClient; companyId: string; actor: { name: string; email: string };
  id: string; to: string[]; cc?: string[]; bcc?: string[]; subject: string; body: string; attachPdf?: boolean; fileIds?: string[]; reminder?: boolean;
  lang?: string; extra?: { filename: string; content: string }[]; origin: string;
  via?: string; // Paso 8: "AI assistant" → queda anotado en la actividad
  // Paso 8b: el token de una app de IA es de solo lectura; el enlace y el "enviado" se guardan con funciones de la base (mcp_*)
  rpc?: boolean;
  followup?: number; // Paso 11.6: seguimiento automático N.º (queda así en la actividad)
};
export type SendResult = { ok: true; to: string[] } | { ok: false; status: number; error: string; code?: string };

export const okEmail = (e: string) => /^\S+@\S+\.\S+$/.test(e);

export async function sendSalesDoc(i: SendInput): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  const fromAddr = process.env.SALES_FROM_EMAIL;
  if (!key || !fromAddr) return { ok: false, status: 501, code: "not_configured", error: "Email sending isn't set up yet. Add RESEND_API_KEY and SALES_FROM_EMAIL in Vercel." };
  const { supabase, companyId } = i;
  const to = (i.to ?? []).map((e) => e.trim()).filter(Boolean);
  const cc = (i.cc ?? []).map((e) => e.trim()).filter(Boolean);
  const bcc = (i.bcc ?? []).map((e) => e.trim()).filter(Boolean);
  if (!to.length || [...to, ...cc, ...bcc].some((e) => !okEmail(e))) return { ok: false, status: 400, error: "Check the email addresses." };
  if (!i.subject?.trim()) return { ok: false, status: 400, error: "Enter a subject." };

  const { data: row } = await supabase.from("sales_docs").select("kind").eq("id", i.id).eq("company_id", companyId).maybeSingle();
  if (!row) return { ok: false, status: 404, error: "Not found" };
  const d = await loadDoc(supabase, companyId, row.kind, i.id);
  if (!d) return { ok: false, status: 404, error: "Not found" };
  const token = i.rpc
    ? await supabase.rpc("mcp_share_token", { p_doc: d.doc.id }).then((r) => {
        if (r.error) throw new Error(r.error.hint || r.error.message);
        return r.data as string;
      })
    : await ensureToken(supabase, d.doc);
  if (!token) return { ok: false, status: 500, error: "The link couldn't be created. Did you run the SQL for Paso 3.31?" };

  const lang = isDocLang(i.lang) ? i.lang : d.lang;
  const link = `${i.origin}/share/${token}${lang !== d.lang ? `?lang=${lang}` : ""}`;
  const attachments: { filename: string; content: string }[] = [];
  // Paso 10.2 / 10b: ¿la empresa cobra en línea? (botón "Pagar ahora" y precio con tarjeta a la vista)
  const sdb = admin();
  const online = d.doc.kind === "invoice" ? await cardPctFor(sdb, companyId) : { pct: 0, active: false };
  const pct = online.active ? await docCardPct(sdb, d.doc) : 0; // Paso 10d: el cliente ve el precio normal
  const view = cardView(d.doc, d.lines, pct);
  if (i.attachPdf !== false) {
    const bytes = await buildSalesPdf({ ...pdfInputFrom(d, undefined, lang), photos: await loadPhotos(supabase, d.doc, d.files, d.lines), cardPct: pct, tz: await companyTz(supabase, companyId) });
    attachments.push({ filename: pdfFileName(d.doc), content: Buffer.from(bytes).toString("base64") });
  }
  for (const f of d.files.filter((x) => (i.fileIds ?? []).includes(x.id))) {
    const { data: blob } = await supabase.storage.from("sales-attachments").download(f.path);
    if (blob) attachments.push({ filename: f.name, content: Buffer.from(await blob.arrayBuffer()).toString("base64") });
  }
  // Paso 5.13: reporte de servicio. Solo PDFs de verdad, máximo 2 y 3.5 MB entre todos
  const extra = (Array.isArray(i.extra) ? i.extra : []).slice(0, 2).filter((x) => typeof x?.content === "string" && x.content.startsWith("JVBER") && /^[A-Za-z0-9+/=]+$/.test(x.content));
  if (extra.reduce((a, x) => a + x.content.length, 0) > 4_700_000) return { ok: false, status: 413, error: "The service report is too large to email. Remove some photos from the job and try again." };
  extra.forEach((x) => attachments.push({ filename: `${String(x.filename || "service-report").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/\.pdf$/i, "").slice(0, 80)}.pdf`, content: x.content }));
  const accent = pdfOf(d.prefs.pdf_settings).accent === "#2f3437" ? "#0f766e" : pdfOf(d.prefs.pdf_settings).accent;
  // Paso 10.2: botón "Pagar ahora" si la empresa ya cobra en línea y la factura tiene saldo
  const payLink = online.active && balanceOf(d.doc) > 0 ? link : null;
  const html = emailHtml({ body: i.body, link, pixel: `${i.origin}/api/track/${token}.gif`, doc: view.doc, companyName: d.companyName, logoUrl: d.prefs.logo_url, accent, whiteLabel: hidesBrand(d.prefs), lang, payLink, logoSize: await logoSize(d.prefs.logo_url) });
  // Sale con el nombre de la COMPAÑÍA (el cliente reconoce el negocio, no a una persona), desde la dirección de BrightPro
  const senderName = (d.companyName || "BrightPro").replace(/[<>"]/g, "");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `${senderName} <${fromAddr}>`, to, cc: cc.length ? cc : undefined, bcc: bcc.length ? bcc : undefined,
      reply_to: d.prefs.org_info?.email || i.actor.email || undefined, subject: i.subject.trim(), html,
      text: i.body.replace(/\{link\}/g, link), attachments: attachments.length ? attachments : undefined,
    }),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    return { ok: false, status: 502, error: `The email couldn't be sent: ${(j as { message?: string }).message ?? res.statusText}` };
  }
  const noun = d.doc.kind === "quote" ? "Quote" : "Invoice";
  const message = `${i.followup ? `Automatic follow-up ${i.followup} emailed to ${to.join(", ")}` : i.reminder ? `Payment reminder emailed to ${to.join(", ")}` : `${noun} emailed to ${to.join(", ")}`}${i.via ? ` (${i.via})` : ""}`;
  const detail = attachments.length ? `Attachments: ${attachments.map((a) => a.filename).join(", ")}` : null;
  if (i.rpc) {
    await supabase.rpc("mcp_mark_sent", { p_doc: d.doc.id, p_to: to, p_message: message, p_detail: detail });
  } else {
    const now = new Date().toISOString();
    await supabase.from("sales_docs").update({
      emails: to, last_email_at: now, sent_at: d.doc.sent_at ?? now, updated_at: now, ...(d.doc.status === "draft" ? { status: "sent" } : {}),
    }).eq("id", d.doc.id);
    await supabase.from("sales_activity").insert({ company_id: companyId, entity: d.doc.kind, entity_id: d.doc.id, actor_name: i.actor.name, message, detail });
  }
  return { ok: true, to };
}
