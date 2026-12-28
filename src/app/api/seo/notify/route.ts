import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { brandOf, emailShell, sendEmail } from "@/lib/jobs-notify";
import { shareLang } from "@/lib/sales-mail";
import { appOrigin } from "@/lib/team";
import { isUuid } from "@/lib/seo";
import { accessHow, answered, portalPath } from "@/lib/seo-portal";
import { loadPortal } from "@/lib/seo-portal-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso M.5b · Correo al cliente: "te escribimos" (solo, como mucho uno cada 15 min y no si lo está viendo) o recordatorio de lo que falta (a mano).
// Quién puede y cuándo toca lo decide la base (seo_mail_info) con la sesión de quien llama.
type Info = { why?: string; email: string; token: string; company_id: string; customer_id: string; person: string; author: string; last: { kind: string; body: string | null; title: string | null } | null };
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { client?: string; remind?: boolean } | null;
  if (!isUuid(b?.client)) return NextResponse.json({ sent: false, why: "bad" }, { status: 400 });
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("seo_mail_info", { p_client: b!.client, p_remind: Boolean(b!.remind) });
  if (error || !data) return NextResponse.json({ sent: false, why: "failed" }, { status: 403 });
  const i = data as Info;
  if (i.why) return NextResponse.json({ sent: false, why: i.why });
  const db = admin();
  if (!db) return NextResponse.json({ sent: false, why: "failed" });
  const [brand, lang, got] = await Promise.all([brandOf(db, i.company_id), shareLang(i.customer_id, null, null), b!.remind ? loadPortal(db, i.token, false) : null]);
  const es = lang === "es", first = i.person.split(" ")[0], ask = i.last?.kind === "ask";
  const url = `${appOrigin(`https://${req.headers.get("host")}`)}${portalPath(i.token)}`;
  const need: string[] = [];
  if (got) {
    const v = got.view, name = accessHow(lang, "");
    for (const a of v.approvals) if (a.status === "waiting") need.push(`${es ? "Aprobar" : "Approve"}: ${a.title}`);
    for (const k of v.access) need.push(`${es ? "Darnos acceso" : "Give us access"}: ${name[k].name}`);
    if (v.photos) need.push(es ? `Mandar fotos (${v.photos.got} de ${v.photos.want})` : `Send photos (${v.photos.got} of ${v.photos.want})`);
    if (v.quiz && !v.quiz_done) need.push(es ? `Contestar el cuestionario (${v.quiz.filter(answered).length} de ${v.quiz.length})` : `Answer the questions (${v.quiz.filter(answered).length} of ${v.quiz.length})`);
  }
  const heading = b!.remind ? (es ? "Nos falta algo de tu parte" : "We need something from you") : ask ? (es ? "Falta tu aprobación" : "We need your approval") : (es ? "Tienes un mensaje" : "You have a message");
  const intro = b!.remind ? (es ? `Hola ${first}, para seguir avanzando con tu negocio necesitamos esto. Lo haces desde tu celular, sin contraseña.` : `Hi ${first}, to keep moving on your business we need the following. You can do it from your phone, no password.`)
    : ask ? (es ? `Hola ${first}, ya está listo para que lo revises. Lo puedes aprobar o pedir un cambio desde tu celular.` : `Hi ${first}, this is ready for you to review. You can approve it or ask for a change from your phone.`)
      : (es ? `Hola ${first}, ${i.author.split(" ")[0]} te escribió. Contesta desde tu enlace.` : `Hi ${first}, ${i.author.split(" ")[0]} wrote to you. Reply from your link.`);
  const rows: [string, string][] = b!.remind ? need.map((x, n) => [String(n + 1), x]) : [[es ? "Para aprobar" : "To approve", i.last?.title ?? ""], [es ? "Mensaje" : "Message", i.last?.body ?? ""]];
  const link = `${url}${!b!.remind ? `?t=${ask ? "approve" : "messages"}` : ""}`;
  const sent = await sendEmail({
    brand, to: [i.email], subject: `${heading} · ${brand.companyName}`,
    html: emailShell({ brand, heading, intro, rows, button: { label: es ? (ask ? "Ver y aprobar" : "Abrir mi enlace") : (ask ? "Review and approve" : "Open my link"), url: link }, footer: `${brand.companyName} · ${es ? "Este enlace es solo tuyo, no lo compartas." : "This link is only for you, please don't share it."}` }),
    text: `${intro}\n${rows.map((r) => r[1]).filter(Boolean).join("\n")}\n${link}`,
  });
  return NextResponse.json({ sent, why: sent ? undefined : "failed" });
}
