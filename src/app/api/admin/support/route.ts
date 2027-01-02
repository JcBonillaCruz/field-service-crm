import { NextResponse } from "next/server";
import { isBetaDeploy, requireAdminApi } from "@/lib/admin-guard";
import { pushToUsers } from "@/lib/push";
import { originOf } from "@/lib/stripe";
import { statusList } from "@/lib/support";
import { clip, esc, supportInbox, supportMail } from "@/lib/support-mail";

export const dynamic = "force-dynamic";

// Paso N.3 · El super admin contesta un ticket o una idea y le cambia el estado.
// La persona recibe un correo en su idioma, un aviso en la campanita y lo ve en Ayuda › Mis solicitudes.
export async function POST(req: Request) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = clip(b.id, 40), reply = clip(b.reply, 4000);
  const { data: row } = await g.db.from("support_requests").select("id, number, kind, status, email, lang, message, company_id, user_id").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "missing" }, { status: 404 });
  const wanted = typeof b.status === "string" && statusList(row.kind as string).includes(b.status) ? b.status : null;
  if (!reply && !wanted) return NextResponse.json({ error: "bad" }, { status: 400 });
  if (reply) {
    const { error } = await g.db.from("support_messages").insert({ request_id: id, from_admin: true, author_name: "BrightPro", body: reply });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const status = wanted ?? (row.status === "open" ? "answered" : row.status);
  await g.db.from("support_requests").update({ status, updated_at: new Date().toISOString() }).eq("id", id);

  let mailed = false;
  if (reply) {
    const es = row.lang !== "en", idea = row.kind === "idea";
    const otherEnv = g.env === "beta" && !isBetaDeploy();
    const link = `${otherEnv ? "https://beta.brightproapp.com" : originOf(req)}/dashboard?help=${id}`;
    const w = es
      ? { s: idea ? `Sobre tu idea #${row.number} para BrightPro` : `Respuesta a tu ticket #${row.number}`, h: "Te contestamos", you: "Tú escribiste", b: "Ver en BrightPro" }
      : { s: idea ? `About your idea #${row.number} for BrightPro` : `Reply to your ticket #${row.number}`, h: "We replied", you: "You wrote", b: "Open in BrightPro" };
    mailed = await supportMail({ to: row.email as string, replyTo: supportInbox(), subject: w.s,
      html: `<div style="font-family:Arial,sans-serif;color:#0b1f3a;max-width:560px"><h2 style="margin:0 0 12px;color:#0f766e">${w.h}</h2><div style="white-space:pre-wrap;font-size:15px;line-height:1.5">${esc(reply)}</div>
        <p style="margin:20px 0 6px;color:#5b6b78;font-size:13px">${w.you}</p><div style="background:#f4f7f8;border-radius:10px;padding:12px 14px;white-space:pre-wrap;font-size:13.5px;color:#334155">${esc(row.message as string)}</div>
        ${row.user_id ? `<p style="margin:22px 0 0"><a href="${link}" style="display:inline-block;background:#0b1f3a;color:#fff;text-decoration:none;font-weight:bold;padding:11px 18px;border-radius:10px">${w.b}</a></p>` : ""}</div>`,
      text: `${reply}\n\n${w.you}: ${row.message}${row.user_id ? `\n\n${link}` : ""}` });
    if (row.company_id && row.user_id) {
      await g.db.from("job_notices").insert({ company_id: row.company_id, user_id: row.user_id, kind: "support", title: idea ? "BrightPro replied to your idea" : "BrightPro replied to your ticket", body: `#${row.number} · ${reply}`.slice(0, 160), href: `/dashboard?help=${id}` });
      if (!otherEnv) await pushToUsers(row.company_id as string, [row.user_id as string], { title: w.s, body: reply.slice(0, 140), url: `/dashboard?help=${id}`, tag: `sup-${id}` }).catch(() => 0);
    }
  }
  return NextResponse.json({ ok: true, status, mailed });
}
