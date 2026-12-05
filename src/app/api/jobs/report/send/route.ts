import { NextResponse, type NextRequest } from "next/server";
import { logoImg, logoSize } from "@/lib/email-logo";
import { getSession } from "@/lib/session";
import { canManageSales, pdfOf } from "@/lib/sales";
import { isDocLang } from "@/lib/doc-lang";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// =====================================================================
// Paso 7.7 · Manda SOLO el reporte de servicio por correo (sin la factura).
// La oficina ya subió el PDF y creó el enlace (service_report_publish); aquí se adjunta ese mismo PDF,
// se manda con el nombre de la compañía y el botón "Ver el reporte", y queda como "Enviado" en el historial.
// =====================================================================
type Body = { token: string; to: string[]; cc?: string[]; subject: string; body: string; lang?: string };
const okEmail = (e: string) => /^\S+@\S+\.\S+$/.test(e);
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function POST(request: NextRequest) {
  const { supabase, current, user } = await getSession();
  if (!current || !canManageSales(current.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const key = process.env.RESEND_API_KEY, fromAddr = process.env.SALES_FROM_EMAIL;
  if (!key || !fromAddr) return NextResponse.json({ error: "Email sending isn't set up yet.", code: "not_configured" }, { status: 501 });

  let b: Body;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
  const to = (b.to ?? []).map((e) => e.trim()).filter(Boolean);
  const cc = (b.cc ?? []).map((e) => e.trim()).filter(Boolean);
  if (!to.length || [...to, ...cc].some((e) => !okEmail(e))) return NextResponse.json({ error: "Check the email addresses.", code: "emails" }, { status: 400 });
  if (!b.subject?.trim()) return NextResponse.json({ error: "Enter a subject.", code: "subject" }, { status: 400 });

  // El renglón del historial (la regla de la tabla solo deja verlo a dueño/manager/oficina de esa compañía)
  const { data: row } = await supabase.from("job_service_reports").select("id, company_id, job_id, file_path, lang").eq("share_token", b.token).maybeSingle();
  if (!row || row.company_id !== current.id || !row.file_path) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: blob } = await supabase.storage.from("service-reports").download(row.file_path as string);
  if (!blob) return NextResponse.json({ error: "The report file couldn't be read." }, { status: 500 });
  const pdf = Buffer.from(await blob.arrayBuffer());
  if (pdf.length > 3_500_000) return NextResponse.json({ error: "too_large", code: "too_large" }, { status: 413 });

  const [{ data: job }, { data: co }, { data: prefs }, { data: plan }] = await Promise.all([
    supabase.from("jobs").select("number").eq("id", row.job_id).maybeSingle(),
    supabase.from("companies").select("name").eq("id", current.id).maybeSingle(),
    supabase.from("sales_prefs").select("logo_url, org_info, pdf_settings").eq("company_id", current.id).maybeSingle(),
    supabase.from("company_plans").select("white_label").eq("company_id", current.id).maybeSingle(),
  ]);
  const lang = isDocLang(b.lang) ? b.lang : (isDocLang(row.lang) ? row.lang : "en");
  const company = (co?.name as string | undefined) || "BrightPro";
  const accent0 = pdfOf((prefs?.pdf_settings ?? null) as never).accent;
  const accent = accent0 === "#2f3437" ? "#0f766e" : accent0;
  const logo = (prefs?.logo_url as string | null | undefined) ?? null;
  const logoDims = await logoSize(logo); // Paso 10e: Outlook
  const white = Boolean((plan as { white_label?: boolean } | null)?.white_label);
  const origin = request.headers.get("origin") || `https://${request.headers.get("host")}`;
  const link = `${origin}/report/${b.token}`;
  const es = lang === "es";
  const btn = `<a href="${link}" style="display:inline-block;background:${accent};color:#ffffff;text-decoration:none;font-weight:600;padding:12px 26px;border-radius:8px;font-size:15px">${es ? "Ver el reporte" : "View the report"}</a>`;
  const paras = b.body.split(/\n{2,}/).map((p) => p.includes("{link}")
    ? `<p style="margin:0 0 16px">${esc(p.replace("{link}", "").trim()).replace(/\n/g, "<br>")}</p><p style="margin:0 0 20px">${btn}</p>`
    : `<p style="margin:0 0 16px">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb">
<tr><td style="background:${accent};height:6px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:26px 32px 8px">${logo ? logoImg(logo, company, logoDims, 220, 70) : `<p style="margin:0;font-size:20px;font-weight:700;color:#0b1f3a">${esc(company)}</p>`}</td></tr>
<tr><td style="padding:8px 32px 4px"><table role="presentation" width="100%" style="background:#f8fafc;border-radius:10px"><tr>
<td style="padding:14px 18px"><p style="margin:0;color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:.5px">${es ? "Reporte de servicio" : "Service report"}</p>
<p style="margin:4px 0 0;font-size:18px;font-weight:700;color:#0b1f3a">${esc(String(job?.number ?? ""))}</p></td></tr></table></td></tr>
<tr><td style="padding:20px 32px 10px;font-size:15px;line-height:1.6">${paras}${b.body.includes("{link}") ? "" : `<p style="margin:0 0 20px">${btn}</p>`}</td></tr>
<tr><td style="padding:14px 32px 24px;border-top:1px solid #f1f5f9;color:#94a3b8;font-size:12px">${esc(company)}${white ? "" : ` · ${es ? "Enviado con" : "Sent with"} <b style="color:#0b1f3a">Bright</b><b style="color:#e8713a">Pro</b>`}</td></tr>
</table></td></tr></table></body></html>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `${company.replace(/[<>"]/g, "")} <${fromAddr}>`, to, cc: cc.length ? cc : undefined,
      reply_to: (prefs?.org_info as { email?: string } | null)?.email || user.email, subject: b.subject.trim(), html,
      text: b.body.replace(/\{link\}/g, link) + (b.body.includes("{link}") ? "" : `\n\n${link}`),
      attachments: [{ filename: `${es ? "reporte-de-servicio" : "service-report"}-${String(job?.number ?? "").replace(/[^A-Za-z0-9-]+/g, "")}.pdf`, content: pdf.toString("base64") }],
    }),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    return NextResponse.json({ error: `The email couldn't be sent: ${(j as { message?: string }).message ?? res.statusText}` }, { status: 502 });
  }
  await supabase.rpc("service_report_mark_sent", { p_token: b.token, p_sent_to: [...to, ...cc].join(", "), p_channel: "email" });
  return NextResponse.json({ ok: true });
}
