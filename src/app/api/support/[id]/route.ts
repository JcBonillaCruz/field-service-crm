import { NextResponse } from "next/server";
import { admin, pushToAdmins } from "@/lib/push";
import { getSession } from "@/lib/session";
import { originOf } from "@/lib/stripe";
import { clip, esc, supportInbox, supportMail } from "@/lib/support-mail";

export const dynamic = "force-dynamic";

// Paso N.3 · La persona escribe otra vez en su propia solicitud
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const { user } = await getSession();
  const db = admin();
  if (!user) return NextResponse.json({ error: "auth" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "server" }, { status: 500 });
  const text = clip(((await req.json().catch(() => ({}))) as Record<string, unknown>).message, 4000);
  if (text.length < 2 || !/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.json({ error: "bad" }, { status: 400 });
  const { data: row } = await db.from("support_requests").select("id, number, kind, status, email, name").eq("id", params.id).eq("user_id", user.id).maybeSingle();
  if (!row) return NextResponse.json({ error: "missing" }, { status: 404 });
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db.from("support_messages").select("id", { count: "exact", head: true }).eq("request_id", row.id).eq("from_admin", false).gte("created_at", since);
  if ((count ?? 0) >= 15) return NextResponse.json({ error: "rate" }, { status: 429 });
  const who = user.fullName || user.email || "";
  const { error } = await db.from("support_messages").insert({ request_id: row.id, body: text, author_name: who });
  if (error) return NextResponse.json({ error: "send" }, { status: 500 });
  // Una idea ya decidida (la vamos a hacer, lista…) conserva su estado
  await db.from("support_requests").update({ updated_at: new Date().toISOString(), ...(row.kind === "ticket" || row.status === "answered" ? { status: "open" } : {}) }).eq("id", row.id);
  const link = `${originOf(req)}/admin/support?id=${row.id}`;
  await supportMail({ to: supportInbox(), replyTo: row.email as string, subject: `#${row.number} · Respondió: ${who}`,
    html: `<div style="font-family:Arial,sans-serif;color:#0b1f3a;max-width:560px"><p style="margin:0 0 8px;color:#5b6b78">${esc(who)} escribió en su solicitud:</p><div style="background:#f4f7f8;border-radius:10px;padding:12px 14px;white-space:pre-wrap;font-size:14px">${esc(text)}</div><p style="margin:18px 0 0"><a href="${link}" style="color:#0f766e;font-weight:bold">Contestar en el panel</a></p></div>`,
    text: `${text}\n\n${link}` });
  await pushToAdmins({ title: `💬 #${row.number} ${who}`, body: text.slice(0, 140), url: `/admin/support?id=${row.id}`, tag: `sup-${row.id}` }).catch(() => 0);
  return NextResponse.json({ ok: true });
}
