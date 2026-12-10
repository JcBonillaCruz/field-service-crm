import { NextResponse, type NextRequest } from "next/server";
import { admin } from "@/lib/push";
import { brandOf, emailShell, pushToUsers, sendEmail, userEmails, whenText } from "@/lib/jobs-notify";
import { logNotice } from "@/lib/customer-notices";
import { linkState, reschedDays, reschedHours, visitByToken } from "@/lib/visit-link";
import { appOrigin } from "@/lib/team";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso 5.8 · El cliente confirma su cita o pide otro horario desde el enlace del recordatorio (no necesita cuenta).
// Confirmar: queda en la ficha del trabajo, sin ruido. Pedir otro horario: campana + push a la oficina y correo al dueño.
export async function POST(request: NextRequest) {
  const b = await request.json().catch(() => null) as { token?: string; action?: string; note?: string; start?: string } | null;
  const action = b?.action === "confirm" ? "confirmed" : b?.action === "reschedule" ? "reschedule" : null;
  if (!b?.token || !action) return NextResponse.json({ result: "bad_request" }, { status: 400 });
  const db = admin();
  if (!db) return NextResponse.json({ result: "unavailable" }, { status: 503 });
  const v = await visitByToken(db, b.token);
  if (!v) return NextResponse.json({ result: "not_found" }, { status: 404 });
  const state = linkState(v);
  if (state !== "open") return NextResponse.json({ result: state });

  const note = action === "reschedule" ? (b.note ?? "").trim().slice(0, 500) || null : null;
  // Paso 11.2 · La fecha que escogió el cliente: tiene que ser uno de los horarios libres que le mostramos
  let reqStart: string | null = null, reqEnd: string | null = null;
  if (action === "reschedule" && b.start) {
    const brand0 = await brandOf(db, v.company_id);
    const hours = await reschedHours(db, v.company_id);
    const slot = hours ? reschedDays(hours, brand0.timezone, v.starts_at).flatMap((d) => d.slots).find((x) => x.start === new Date(b.start!).toISOString()) : null;
    if (!slot) return NextResponse.json({ result: "slot_gone" });
    const dur = v.starts_at && v.ends_at ? new Date(v.ends_at).getTime() - new Date(v.starts_at).getTime() : 0;
    reqStart = slot.start;
    reqEnd = dur > 0 ? new Date(new Date(slot.start).getTime() + dur).toISOString() : slot.end;
  }
  const same = v.customer_reply === action && (v.customer_reply_note ?? null) === note && (v.requested_start ? new Date(v.requested_start).toISOString() : null) === reqStart;
  if (same) return NextResponse.json({ result: action });
  const patch: Record<string, unknown> = { customer_reply: action, customer_reply_at: new Date().toISOString(), customer_reply_note: note };
  if (v.requested_start !== undefined) { patch.requested_start = reqStart; patch.requested_end = reqEnd; }
  const { error } = await db.from("job_visits").update(patch).eq("id", v.id);
  if (error) return NextResponse.json({ result: "unavailable" }, { status: 503 });

  const job = v.jobs, who = job.customer_name || "The customer";
  await logNotice(db, {
    job, visitId: v.id, kind: "customer_reply", actor: { id: null, name: who },
    message: action === "confirmed" ? "Customer confirmed the appointment" : reqStart ? "Customer picked a new date" : "Customer asked for another time",
    detail: [reqStart ? `${whenText({ starts_at: reqStart, ends_at: reqEnd, arrival_window_min: v.arrival_window_min } as never, (await brandOf(db, job.company_id)).timezone)}` : null, note].filter(Boolean).join(" · ") || null,
  });
  if (action === "reschedule") {
    const brand = await brandOf(db, job.company_id);
    const when = whenText(v, brand.timezone);
    const wants = reqStart ? whenText({ ...v, starts_at: reqStart, ends_at: reqEnd } as never, brand.timezone) : null;
    const title = wants ? `📅 ${who} wants to reschedule` : `📅 ${who} asked for another time`;
    const body = wants ? `${when} → ${wants}${note ? ` · "${note}"` : ""} · ${job.number}` : `${note ? `"${note}" · ` : ""}${when} · ${job.number}`;
    const { data: office } = await db.from("company_members").select("user_id, role").eq("company_id", job.company_id).in("role", ["owner", "manager", "office"]).eq("is_active", true);
    const ids = (office ?? []).map((o) => o.user_id as string);
    if (ids.length) {
      await db.from("job_notices").insert(ids.map((user_id) => ({ company_id: job.company_id, user_id, job_id: job.id, kind: "customer_reply", title, body })));
      await pushToUsers(db, job.company_id, ids, { title, body, url: `/dashboard/jobs/${job.id}`, tag: `cust-${v.id}` });
      const owners = (office ?? []).filter((o) => o.role === "owner").map((o) => o.user_id as string);
      const people = await userEmails(db, owners);
      const origin = appOrigin(request.headers.get("origin") || `https://${request.headers.get("host")}`);
      await Promise.all(Array.from(people.values()).map((p) => sendEmail({
        brand: { ...brand, companyName: "BrightPro" }, to: [p.email], subject: `${title.replace("📅 ", "")} · ${job.number}`,
        html: emailShell({
          brand: { ...brand, logoUrl: null, companyName: "BrightPro" }, heading: wants ? "A customer picked a new date" : "A customer asked for another time",
          intro: wants
            ? `Hi ${p.name.split(" ")[0]}, ${who} can't make the appointment and picked a new date. Open BrightPro to accept it in one click, or call them to agree on another time.`
            : `Hi ${p.name.split(" ")[0]}, ${who} can't make the appointment and asked to move it. Call them to set the new time.`,
          rows: [["Customer", who], ["Phone", job.customer_phone ?? ""], ["Appointment", when], ["New date they want", wants ?? ""], ["Their note", note ?? ""], ["Job", `${job.number}${job.title ? ` · ${job.title}` : ""}`]],
          button: { label: wants ? "Review the new date" : "Open the job", url: `${origin}/dashboard/jobs/${job.id}` }, footer: `BrightPro · ${brand.companyName}`,
        }),
        text: `${title.replace("📅 ", "")} (${when}${wants ? ` → ${wants}` : ""}). ${note ?? ""}`,
      })));
    }
  }
  return NextResponse.json({ result: action, requested: reqStart });
}
