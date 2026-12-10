import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { canManageJobs, jobError } from "@/lib/jobs";
import { JobInfo, VisitInfo, admin, brandOf, notifyTechs, whenText } from "@/lib/jobs-notify";
import { logNotice, sendCustomerNotice } from "@/lib/customer-notices";
import { appOrigin } from "@/lib/team";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// =====================================================================
// Paso 11.2 · La oficina acepta la fecha que escogió el cliente (un clic desde la ventana "pidió reagendar").
//  1. Mueve la visita con visit_schedule (mismos permisos y mismo historial que al moverla en el calendario).
//  2. La cita queda confirmada (la escogió el cliente) y no le vuelve a llegar "confirme su cita".
//  3. Avisa a los colaboradores de la visita (campana + push) y le manda al cliente el correo con la nueva fecha.
// =====================================================================
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

export async function POST(request: NextRequest) {
  const { supabase, current, user } = await getSession();
  if (!current || !canManageJobs(current.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = await request.json().catch(() => ({})) as { visitId?: string };
  const visitId = uuid(b.visitId);
  if (!visitId) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  // Se lee con la sesión del usuario: la seguridad de la base decide si puede verla
  const { data: v } = await supabase.from("job_visits")
    .select("id, visit_no, job_id, starts_at, ends_at, arrival_window_min, customer_reply, requested_start, requested_end, job_visit_techs ( user_id )")
    .eq("id", visitId).eq("company_id", current.id).maybeSingle();
  const visit = v as (VisitInfo & { job_id: string; customer_reply: string | null; requested_start: string | null; requested_end: string | null; job_visit_techs: { user_id: string }[] }) | null;
  if (!visit) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (visit.customer_reply !== "reschedule" || !visit.requested_start) return NextResponse.json({ error: "no_request" }, { status: 409 });
  if (new Date(visit.requested_start).getTime() < Date.now()) return NextResponse.json({ error: "past" }, { status: 409 });

  const dur = visit.starts_at && visit.ends_at ? new Date(visit.ends_at).getTime() - new Date(visit.starts_at).getTime() : 3600000;
  const starts = visit.requested_start, ends = visit.requested_end || new Date(new Date(starts).getTime() + dur).toISOString();
  const { error } = await supabase.rpc("visit_schedule", { p_visit: visitId, p_starts: starts, p_ends: ends, p_window: null, p_techs: null, p_lead: null });
  if (error) return NextResponse.json({ error: jobError(error) }, { status: 400 });

  const db = admin();
  if (!db) return NextResponse.json({ ok: true, customer: null });
  // visit_schedule borró la respuesta del cliente (cambió la fecha); la dejamos confirmada y sin "confirme su cita"
  await db.from("job_visits").update({ customer_reply: "confirmed", customer_reply_at: new Date().toISOString(), reminder_sent_at: new Date().toISOString() }).eq("id", visitId);

  const { data: job } = await db.from("jobs").select("id, company_id, number, title, customer_id, customer_name, customer_phone, site_address").eq("id", visit.job_id).maybeSingle();
  if (!job) return NextResponse.json({ ok: true, customer: null });
  const brand = await brandOf(db, current.id);
  const moved: VisitInfo = { ...visit, starts_at: starts, ends_at: ends };
  const origin = appOrigin(request.headers.get("origin") || `https://${request.headers.get("host")}`);
  const actor = { id: user.id, name: user.fullName || user.email || "Office" };
  await logNotice(db, { job: job as JobInfo, visitId, kind: "customer_reply", message: "New date accepted", detail: whenText(moved, brand.timezone), actor });

  const { data: s } = await db.from("job_settings").select("notify_tech_assign").eq("company_id", current.id).maybeSingle();
  const techs = visit.job_visit_techs.map((t) => t.user_id);
  if (s?.notify_tech_assign !== false && techs.length) await notifyTechs(db, { job: job as JobInfo, visit: moved, userIds: techs, kind: "rescheduled", brand, origin, email: false });
  const customer = await sendCustomerNotice(db, { kind: "rescheduled", job: job as JobInfo, visit: { ...moved, id: visitId }, brand, origin, actor });
  // Los avisos de la campana sobre esta respuesta ya quedaron atendidos
  await db.from("job_notices").update({ read_at: new Date().toISOString() }).eq("job_id", job.id).eq("kind", "customer_reply").is("read_at", null).then(() => null, () => null);
  return NextResponse.json({ ok: true, customer });
}
