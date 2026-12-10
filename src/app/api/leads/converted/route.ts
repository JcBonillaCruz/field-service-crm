import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { admin } from "@/lib/push";
import { addressText, brandOf, emailShell, sendEmail, whenText, customerEmail } from "@/lib/jobs-notify";
import { ensureToken } from "@/lib/customer-notices";
import { appOrigin } from "@/lib/team";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso 9.3/9.4 · El lead se convirtió en trabajo y/o cotización. Si es trabajo con fecha, se le confirma al cliente por correo.
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

export async function POST(req: NextRequest) {
  const { supabase, current, user } = await getSession();
  if (!current || !canManageJobs(current.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as { lead?: string; job?: string; quote?: string; notify?: boolean };
  const leadId = uuid(b.lead), jobId = uuid(b.job), quoteId = uuid(b.quote);
  if (!leadId || (!jobId && !quoteId)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const { data: lead } = await supabase.from("leads").select("id, company_id, email, lang, name, customer_id, status").eq("id", leadId).eq("company_id", current.id).maybeSingle();
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: "converted", converted_at: now, handled_by: user.id, handled_by_name: user.fullName || user.email };
  if (jobId) patch.job_id = jobId;
  if (quoteId) patch.quote_id = quoteId;
  const { error } = await supabase.from("leads").update(patch).eq("id", leadId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  let emailed = false;
  if (jobId && b.notify) {
    const db = admin();
    const { data: job } = await supabase.from("jobs").select("id, company_id, number, title, customer_id, customer_name, customer_phone, site_address").eq("id", jobId).eq("company_id", current.id).maybeSingle();
    const { data: visit } = await supabase.from("job_visits").select("id, visit_no, starts_at, ends_at, arrival_window_min").eq("job_id", jobId).order("visit_no").limit(1).maybeSingle();
    if (db && job && visit?.starts_at) {
      const to = (lead.email as string | null) || (job.customer_id ? await customerEmail(db, job.customer_id as string) : null);
      if (to) {
        const brand = await brandOf(db, current.id);
        const es = lead.lang === "es";
        const first = String(lead.name).split(" ")[0];
        const when = whenText(visit as never, brand.timezone);
        // Paso 11.2: botón "Cambiar fecha" (el cliente escoge otra fecha en el calendario) en lugar de "responda a este correo"
        const token = await ensureToken(db, visit.id as string);
        const changeUrl = token ? `${appOrigin(req.headers.get("origin") || `https://${req.headers.get("host")}`)}/visit/${token}?a=change` : null;
        emailed = await sendEmail({
          brand, to: [to], subject: es ? `Su cita está confirmada · ${brand.companyName}` : `Your appointment is confirmed · ${brand.companyName}`,
          html: emailShell({
            brand, heading: es ? "¡Su cita está confirmada!" : "Your appointment is confirmed!",
            intro: es ? `Hola ${first}, confirmamos su servicio con ${brand.companyName}.` : `Hi ${first}, your service with ${brand.companyName} is confirmed.`,
            rows: [[es ? "Cuándo" : "When", when], [es ? "Servicio" : "Service", (job.title as string) ?? ""], [es ? "Dirección" : "Address", addressText(job.site_address as never)], [es ? "Referencia" : "Reference", job.number as string]],
            button: changeUrl ? { label: es ? "Cambiar fecha" : "Change the date", url: changeUrl } : undefined,
            footer: changeUrl
              ? (es ? `${brand.companyName} · Si necesita otra fecha, toque Cambiar fecha.` : `${brand.companyName} · If you need another date, tap Change the date.`)
              : (es ? `${brand.companyName} · Responda a este correo si necesita cambiar la hora.` : `${brand.companyName} · Reply to this email if you need to change the time.`),
          }),
          text: `${es ? "Cita confirmada" : "Appointment confirmed"}: ${when}`,
        });
      }
    }
  }
  return NextResponse.json({ ok: true, emailed });
}
