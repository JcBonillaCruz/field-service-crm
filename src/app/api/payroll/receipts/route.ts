import { NextResponse, type NextRequest } from "next/server";
import { createTranslator } from "next-intl";
import { brandRow } from "@/lib/white-label";
import { logoImg, logoSize } from "@/lib/email-logo";
import { getSession } from "@/lib/session";
import { canSeeCompanyMoney } from "@/lib/payroll-server";
import { buildReportPdf } from "@/lib/report-pdf";
import { loadSavedPays } from "@/lib/payroll-settings";
import { DocL, stubPdf } from "@/lib/payroll-pdf";
import { intlTag } from "@/i18n/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso N.1b · Manda a cada persona SU recibo de pago en PDF, a su correo de BrightPro y en su idioma.
// Quien no tiene correo (cuadrilla sin app) se avisa: su recibo se descarga o se comparte desde la pantalla.
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export async function POST(request: NextRequest) {
  const { supabase, current, user } = await getSession();
  if (!current || !canSeeCompanyMoney(current.role)) return NextResponse.json({ error: "NO_ACCESS" }, { status: 403 });
  const key = process.env.RESEND_API_KEY, fromAddr = process.env.TEAM_FROM_EMAIL || process.env.SALES_FROM_EMAIL;
  if (!key || !fromAddr) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 501 });
  const body = await request.json().catch(() => ({})) as { ids?: unknown };
  const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200) : [];
  if (!ids.length) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });

  const pays = await loadSavedPays(supabase, current.id, { ids }).catch(() => []);
  if (!pays.length) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const years = Array.from(new Set(pays.map((p) => p.paid_on.slice(0, 4))));
  const [team, prefs, plan, langs, ...all] = await Promise.all([
    supabase.rpc("team_members", { p_company: current.id }),
    supabase.from("sales_prefs").select("logo_url, org_info").eq("company_id", current.id).maybeSingle(),
    brandRow(supabase, current.id),
    supabase.from("profiles").select("id, language").in("id", pays.map((p) => p.user_id)),
    ...years.map((y) => loadSavedPays(supabase, current.id, { from: `${y}-01-01`, to: `${y}-12-31`, ...(pays.length === 1 ? { user: pays[0].user_id } : {}) })),
  ]);
  const members = new Map(((team.data ?? []) as { user_id: string; email: string }[]).map((m) => [m.user_id, m.email]));
  const langOf = new Map(((langs.data ?? []) as { id: string; language: string | null }[]).map((l) => [l.id, l.language]));
  const logo = (prefs.data?.logo_url as string | null | undefined) ?? null, dims = await logoSize(logo);
  const org = (prefs.data?.org_info ?? {}) as { address?: string; email?: string };
  const white = Boolean((plan as { data?: { white_label?: boolean } | null } | null)?.data?.white_label);
  const msgs: Record<"en" | "es", Record<string, unknown>> = { en: (await import("@/messages/en.json")).default as never, es: (await import("@/messages/es.json")).default as never };
  const sent: string[] = [], noEmail: string[] = [], failed: string[] = [];
  for (const p of pays) {
    const to = members.get(p.user_id);
    if (!to) { noEmail.push(p.person_name); continue; }
    const saved = langOf.get(p.user_id), lang: "en" | "es" = saved === "es" || saved === "en" ? saved : request.cookies.get("bp_lang")?.value === "en" ? "en" : "es", tag = intlTag(lang);
    const t = createTranslator({ locale: lang, messages: msgs[lang] as never, namespace: "payDoc" as never }) as unknown as DocL["t"];
    const tf = createTranslator({ locale: lang, messages: msgs[lang] as never, namespace: "finLib" as never }) as unknown as { (k: string): string; has: (k: string) => boolean };
    const pay = (m: string) => { const k = `pay.${m.replace(/[^A-Za-z0-9]/g, "")}`; return tf.has(k) ? tf(k) : m; };
    const L: DocL = { t, lang, company: current.name, logo, address: org.address, noBrand: white, pay,
      money: (v) => new Intl.NumberFormat(tag, { style: "currency", currency: "USD" }).format(Number(v) || 0), date: (d) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString(tag, { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) };
    try {
      const doc = stubPdf(p, all.flat(), L), pdf = await buildReportPdf(doc);
      const hi = esc(t("mailHi", { name: p.person_name.split(" ")[0] })), text = t("mailBody", { a: L.date(p.period_from), b: L.date(p.period_to) });
      const html = `<div style="background:#f6f7f9;padding:24px 12px;font-family:Arial,Helvetica,sans-serif"><div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:28px 30px;color:#1f2937;font-size:15px;line-height:1.6">
${logo ? logoImg(logo, current.name, dims, 200, 60) : `<p style="margin:0 0 18px;font-size:18px;font-weight:bold;color:#0b1f3a">${esc(current.name)}</p>`}
<p style="margin:18px 0 14px">${hi}</p><p style="margin:0 0 14px">${esc(text)}</p><p style="margin:0">${esc(user.fullName || "")}<br><span style="color:#6b7280">${esc(current.name)}</span></p></div></div>`;
      const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: `${current.name.replace(/[<>"]/g, "")} <${fromAddr}>`, to: [to], reply_to: org.email || user.email || undefined, subject: t("mailSubject", { company: current.name, d: L.date(p.paid_on) }), html, text: `${t("mailHi", { name: p.person_name.split(" ")[0] })}\n\n${text}\n\n${current.name}`,
          attachments: [{ filename: doc.fileName, content: Buffer.from(pdf).toString("base64") }] }) });
      (res.ok ? sent : failed).push(p.person_name);
    } catch { failed.push(p.person_name); }
    if (pays.length > 2) await new Promise((ok) => setTimeout(ok, 550)); // el servicio de correo permite 2 por segundo
  }
  return NextResponse.json({ sent, noEmail, failed });
}
