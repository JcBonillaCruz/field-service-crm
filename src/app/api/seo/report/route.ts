import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { subsOn } from "@/lib/admin-data";
import { canManageSales } from "@/lib/sales";
import { brandOf, emailShell, sendEmail } from "@/lib/jobs-notify";
import { appOrigin } from "@/lib/team";
import { fmtDate, isUuid } from "@/lib/seo";
import { portalPath } from "@/lib/seo-portal";
import { SEO_BUCKET } from "@/lib/seo-portal-server";
import { pdfText } from "@/lib/seo-pdf-text";
import { examText } from "@/lib/seo-exam-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso M.5e · Mandar el reporte: el PDF ya está en el almacén privado. Queda en el enlace del cliente y sale por correo, adjunto.
// Quién puede, y que el archivo sea de ese cliente, lo decide la base (seo_pdf_send) con la sesión de quien llama.
type Sent = { company_id: string; customer_id: string; person: string; token: string | null; email: string | null };
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { client?: unknown; month?: unknown; exam?: unknown; path?: unknown; lang?: unknown; note?: unknown; name?: unknown } | null, bad = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!b || !isUuid(b.client) || !(isUuid(b.exam) || (typeof b.month === "string" && /^\d{4}-\d{2}-01$/.test(b.month))) || typeof b.path !== "string" || typeof b.name !== "string" || !/^[a-z0-9-]{1,100}\.pdf$/.test(b.name)) return bad("BAD_DATA", 400);
  const { supabase, current } = await getSession(), db = admin();
  if (!db || !current || !subsOn(current.industry) || !canManageSales(current.role)) return bad("NO_ACCESS", 403);
  const lang = b.lang === "en" ? "en" : "es", L = pdfText(lang), note = typeof b.note === "string" ? b.note.trim().slice(0, 600) : "", exam = isUuid(b.exam), A = examText(lang).mail, subject = exam ? A.subj : L.mail.subj(fmtDate(b.month as string, lang === "es" ? "es-US" : "en-US", { month: "long" })), text = [subject, note].filter(Boolean).join("\n\n");
  const { data, error } = exam // Paso M.5f3: la auditoría sale igual que el reporte del mes
    ? await supabase.rpc("seo_exam_pdf_send", { p_id: b.exam, p_path: b.path, p_name: b.name, p_body: text }) : await supabase.rpc("seo_pdf_send", { p_client: b.client, p_month: b.month, p_path: b.path, p_name: b.name, p_body: text });
  if (error || !data) { const code = ["RECENT", "NOT_ACTIVE", "NO_ACCESS"].find((x) => error?.message.includes(x)); if (!code) console.error("seo report:", error?.message); return bad(code ?? "FAILED", code ? 409 : 500); }
  const i = data as Sent, out = { token: i.token, email: i.email };
  if (!i.email) return NextResponse.json({ ...out, sent: false });
  const [brand, file] = await Promise.all([brandOf(db, i.company_id), db.storage.from(SEO_BUCKET).download(b.path)]);
  if (!file.data) return NextResponse.json({ ...out, sent: false });
  const url = i.token ? `${appOrigin(`https://${req.headers.get("host")}`)}${portalPath(i.token)}` : null, intro = (exam ? A : L.mail).hi(i.person.split(" ")[0]);
  const sent = await sendEmail({
    brand, to: [i.email], subject: `${subject} · ${brand.companyName}`, attachments: [{ filename: b.name, content: Buffer.from(await file.data.arrayBuffer()).toString("base64") }],
    html: emailShell({ brand, heading: subject, intro, rows: [[L.mail.note, note]], ...(url ? { button: { label: L.mail.btn, url } } : {}), footer: [brand.companyName, url && L.mail.foot].filter(Boolean).join(" · ") }),
    text: [intro, note, url].filter(Boolean).join("\n\n"),
  });
  return NextResponse.json({ ...out, sent });
}
