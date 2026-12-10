import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { admin } from "@/lib/push";
import { brandOf, emailShell, sendEmail } from "@/lib/jobs-notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso 9.4 · Descartar un lead (con razón). Mensaje opcional al cliente (por ejemplo: "no damos servicio en su zona").
export async function POST(req: NextRequest) {
  const { supabase, current, user } = await getSession();
  if (!current || !canManageJobs(current.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as { lead?: string; reason?: string; message?: string };
  const id = typeof b.lead === "string" && /^[0-9a-f-]{36}$/i.test(b.lead) ? b.lead : null;
  const reason = typeof b.reason === "string" ? b.reason.trim().slice(0, 200) : "";
  const message = typeof b.message === "string" ? b.message.trim().slice(0, 1000) : "";
  if (!id || !reason) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const { data: lead } = await supabase.from("leads").select("id, email, lang, name").eq("id", id).eq("company_id", current.id).maybeSingle();
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { error } = await supabase.from("leads").update({ status: "discarded", discarded_at: new Date().toISOString(), discard_reason: reason, handled_by: user.id, handled_by_name: user.fullName || user.email }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  let emailed = false;
  const db = admin();
  if (message && lead.email && db) {
    const brand = await brandOf(db, current.id);
    const es = lead.lang === "es";
    emailed = await sendEmail({
      brand, to: [lead.email as string], subject: es ? `Sobre su solicitud · ${brand.companyName}` : `About your request · ${brand.companyName}`,
      html: emailShell({ brand, heading: es ? "Sobre su solicitud" : "About your request", intro: message, rows: [], footer: brand.companyName }),
      text: message,
    });
  }
  return NextResponse.json({ ok: true, emailed });
}
