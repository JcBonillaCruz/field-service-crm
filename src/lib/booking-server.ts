import { brandRow } from "@/lib/white-label";
import type { SupabaseClient } from "@supabase/supabase-js";
import { brandOf, emailShell, pushToUsers, sendEmail, userEmails, type Brand } from "@/lib/jobs-notify";
import { BookingForm, FORM_SELECT, Lead, LEAD_SELECT, completeFields, leadAddress, normHours } from "@/lib/booking";

// =====================================================================
// Paso 9 (solo servidor) · formulario público, aviso a la oficina y confirmación al cliente
// =====================================================================
export type PublicForm = {
  form: BookingForm; companyId: string; companySlug: string; brand: Brand; phone: string | null; whiteLabel: boolean; brandColor: string; website: string | null;
};

export async function loadPublicForm(db: SupabaseClient, companySlug: string, formSlug: string): Promise<PublicForm | null> {
  const cs = companySlug.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
  const fs = formSlug.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
  if (!cs || !fs) return null;
  const { data: c } = await db.from("companies").select("id, website").eq("book_slug", cs).maybeSingle();
  if (!c) return null;
  const { data: f } = await db.from("booking_forms").select(FORM_SELECT).eq("company_id", c.id).eq("slug", fs).maybeSingle();
  if (!f) return null;
  const [brand, { data: prefs }, { data: plan }] = await Promise.all([
    brandOf(db, c.id as string),
    db.from("sales_prefs").select("org_info, pdf_settings").eq("company_id", c.id).maybeSingle(),
    brandRow(db, c.id),
  ]);
  const org = (prefs?.org_info ?? {}) as { phone?: string };
  const pdf = (prefs?.pdf_settings ?? {}) as { accent?: string; color?: string };
  const brandColor = [pdf.accent, pdf.color].find((x) => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x)) ?? "#0f766e";
  const form = f as BookingForm;
  return {
    form: { ...form, fields: completeFields(form.fields), hours: normHours(form.hours) },
    companyId: c.id as string, companySlug: cs, brand, phone: (org.phone ?? "").trim() || null,
    whiteLabel: Boolean((plan as { white_label?: boolean } | null)?.white_label), brandColor,
    website: typeof c.website === "string" && /^https?:\/\//i.test(c.website) ? c.website : typeof c.website === "string" && c.website.includes(".") ? `https://${c.website}` : null,
  };
}

// Dueño, gerente y oficina (los que ven y convierten leads)
export async function leadPeople(db: SupabaseClient, companyId: string) {
  const { data } = await db.from("company_members").select("user_id, role, is_active").eq("company_id", companyId).in("role", ["owner", "manager", "office"]);
  return ((data ?? []) as { user_id: string; is_active: boolean | null }[]).filter((m) => m.is_active !== false).map((m) => m.user_id);
}

const when = (l: Pick<Lead, "preferred_start" | "preferred_end">, tz: string, lang: "en" | "es" = "en") => {
  if (!l.preferred_start) return lang === "es" ? "Lo antes posible" : "As soon as possible";
  const tag = lang === "es" ? "es-US" : "en-US";
  const s = new Date(l.preferred_start);
  const day = s.toLocaleDateString(tag, { timeZone: tz, weekday: "long", month: "long", day: "numeric" });
  const t = (d: Date) => d.toLocaleTimeString(tag, { timeZone: tz, hour: "numeric", minute: "2-digit" });
  return l.preferred_end ? `${day}, ${t(s)} – ${t(new Date(l.preferred_end))}` : `${day}, ${t(s)}`;
};
const SRC: Record<string, string> = { google: "Google Business", facebook: "Facebook", instagram: "Instagram", web: "Website", nextdoor: "Nextdoor", whatsapp: "WhatsApp", qr: "QR code", other: "Other" };
export const sourceName = (s: string) => SRC[s] ?? s;

// Campana + push + correo a la oficina. again = recordatorio de un lead que sigue sin atender
export async function notifyOffice(db: SupabaseClient, lead: Lead, origin: string, again = false) {
  const people = await leadPeople(db, lead.company_id);
  if (!people.length) return { bell: 0, push: 0, emails: 0 };
  const brand = await brandOf(db, lead.company_id);
  const tz = brand.timezone;
  const mins = Math.round((Date.now() - new Date(lead.created_at).getTime()) / 60000);
  const waiting = mins < 90 ? `${mins} min` : `${Math.round(mins / 60)} h`;
  const title = again ? `⏰ Lead still waiting (${waiting}): ${lead.name}` : `🔔 New lead: ${lead.name}`;
  const body = [lead.service, when(lead, tz), sourceName(lead.source)].filter(Boolean).join(" · ");
  const url = `/dashboard/jobs/leads?lead=${lead.id}`;
  const { error } = await db.from("job_notices").insert(people.map((user_id) => ({ company_id: lead.company_id, user_id, job_id: null, kind: "lead", title, body })));
  const push = await pushToUsers(db, lead.company_id, people, { title, body, url, tag: `lead-${lead.id}` });
  const list = await userEmails(db, people);
  const rows: [string, string][] = [["Name", lead.name], ["Phone", lead.phone ?? ""], ["Email", lead.email ?? ""], ["Service", lead.service ?? ""],
    ["Requested", when(lead, tz)], ["Address", leadAddress(lead)], ["Source", sourceName(lead.source)], ["Form", lead.form_name ?? ""], ["Note", lead.note ?? ""]];
  const oks = await Promise.all(Array.from(list.values()).map((p) => sendEmail({
    brand, to: [p.email], subject: again ? `Reminder: ${lead.name} is waiting for a call` : `New booking request from ${lead.name}`,
    html: emailShell({
      brand, heading: again ? "This lead is still waiting" : "You have a new lead",
      intro: again ? `It came in ${waiting} ago and nobody has contacted ${lead.name.split(" ")[0]} yet.` : `${lead.name.split(" ")[0]} just asked for a service through your online booking form. Call them back fast — speed wins the job.`,
      rows, button: { label: "Open the lead", url: `${origin}${url}` },
      footer: `${brand.companyName} · BrightPro online booking`,
    }),
    text: `${title}\n${body}\n${lead.phone ?? ""}\n${origin}${url}`,
  })));
  return { bell: error ? 0 : people.length, push, emails: oks.filter(Boolean).length };
}

// Al cliente: "recibimos tu solicitud" (en su idioma)
export async function confirmToCustomer(pf: PublicForm, lead: Lead) {
  if (!lead.email) return false;
  const es = lead.lang === "es";
  const first = lead.name.split(" ")[0];
  const thanks = (es ? pf.form.thanks_es : pf.form.thanks_en)?.trim();
  return sendEmail({
    brand: pf.brand, to: [lead.email],
    subject: es ? `Recibimos su solicitud · ${pf.brand.companyName}` : `We received your request · ${pf.brand.companyName}`,
    html: emailShell({
      brand: pf.brand, heading: es ? "¡Recibimos su solicitud!" : "We got your request!",
      intro: thanks || (es ? `Hola ${first}, gracias por escribirnos. Revisaremos su solicitud y le contactaremos pronto para confirmar.` : `Hi ${first}, thanks for reaching out. We'll review your request and contact you shortly to confirm.`),
      rows: [[es ? "Servicio" : "Service", lead.service ?? ""], [es ? "Horario pedido" : "Requested time", when(lead, pf.brand.timezone, es ? "es" : "en")],
        [es ? "Dirección" : "Address", leadAddress(lead)], [es ? "Teléfono" : "Phone", lead.phone ?? ""]],
      footer: es ? `${pf.brand.companyName} · Esto es una solicitud: su cita queda confirmada cuando le contactemos.${pf.phone ? ` Tel. ${pf.phone}` : ""}`
        : `${pf.brand.companyName} · This is a request — your visit is confirmed once we contact you.${pf.phone ? ` Phone ${pf.phone}` : ""}`,
    }),
    text: es ? `Recibimos su solicitud. ${pf.brand.companyName} le contactará pronto.` : `We received your request. ${pf.brand.companyName} will contact you shortly.`,
  });
}

// Paso P.2: recordatorios de seguimiento de los prospectos (campana + push a la oficina, una sola vez por fecha)
async function processProspectFollowups(db: SupabaseClient) {
  const { data } = await db.from("leads").select("id, company_id, name, phone, follow_up_note").lte("follow_up_at", new Date().toISOString()).is("follow_up_sent_at", null)
    .not("stage", "in", "(lost,converted)").limit(200);
  let n = 0;
  for (const l of (data ?? []) as { id: string; company_id: string; name: string; phone: string | null; follow_up_note: string | null }[]) {
    const { data: mine } = await db.from("leads").update({ follow_up_sent_at: new Date().toISOString() }).eq("id", l.id).is("follow_up_sent_at", null).select("id");
    if (!mine?.length) continue;
    const people = await leadPeople(db, l.company_id);
    if (!people.length) continue;
    const title = `📞 Follow up with ${l.name}`, body = l.follow_up_note || l.phone || "Prospect follow-up is due", href = `/dashboard/prospects/${l.id}`;
    await db.from("job_notices").insert(people.map((user_id) => ({ company_id: l.company_id, user_id, job_id: null, kind: "lead", title, body, href })));
    await pushToUsers(db, l.company_id, people, { title, body, url: href, tag: `prospect-${l.id}` }).catch(() => 0);
    n++;
  }
  return n;
}

// Leads que siguen "Nuevo" más horas de las que eligió la empresa → se vuelve a avisar (máximo 3 veces)
export async function processLeadRealerts(db: SupabaseClient, origin: string) {
  await processProspectFollowups(db).catch(() => 0);
  const { data: rows } = await db.from("leads").select(`${LEAD_SELECT}, last_alert_at, alerts_sent`).eq("status", "new").neq("source", "manual").lt("alerts_sent", 3)
    .lt("last_alert_at", new Date(Date.now() - 3600_000).toISOString()).limit(200);
  const list = (rows ?? []) as (Lead & { last_alert_at: string; alerts_sent: number })[];
  if (!list.length) return 0;
  const ids = Array.from(new Set(list.map((l) => l.company_id)));
  const { data: sets } = await db.from("job_settings").select("company_id, lead_realert_hours").in("company_id", ids);
  const hours = new Map(((sets ?? []) as { company_id: string; lead_realert_hours: number | null }[]).map((s) => [s.company_id, s.lead_realert_hours ?? 2]));
  let n = 0;
  for (const l of list) {
    const h = hours.get(l.company_id) ?? 2;
    if (!h || Date.now() - new Date(l.last_alert_at).getTime() < h * 3600_000) continue;
    // Se marca primero (si dos procesos corren a la vez, solo uno avisa)
    const { data: claimed } = await db.from("leads").update({ last_alert_at: new Date().toISOString(), alerts_sent: l.alerts_sent + 1 })
      .eq("id", l.id).eq("last_alert_at", l.last_alert_at).select("id");
    if (!claimed?.length) continue;
    await notifyOffice(db, l, origin, true).catch(() => null);
    n++;
  }
  return n;
}
