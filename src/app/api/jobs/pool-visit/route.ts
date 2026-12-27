import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { admin, brandOf, sendEmail } from "@/lib/jobs-notify";
import { customerContact, logNotice } from "@/lib/customer-notices";
import { MailReading, poolVisitMail } from "@/lib/pool-mail";
import { poolRanges, poolSettings } from "@/lib/pools";
import { ReadingKey, fcMinimum, readingState } from "@/lib/pool-chem";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso M.3d · Correo al cliente después de una visita de alberca. Lo llama el celular al guardar la visita.
// Se manda una sola vez (emailed_at) y solo si la compañía lo tiene prendido y el cliente tiene correo.
const LAB: Record<"es" | "en", Record<string, string>> = {
  es: { fc: "Cloro", ph: "pH", ta: "Alcalinidad", cya: "CYA", ch: "Calcio", salt: "Sal", tempF: "Temperatura" },
  en: { fc: "Chlorine", ph: "pH", ta: "Alkalinity", cya: "CYA", ch: "Calcium", salt: "Salt", tempF: "Temp" },
};
const TASK: Record<"es" | "en", Record<string, string>> = {
  es: { brush: "Cepillamos", vacuum: "Aspiramos", baskets: "Limpiamos las canastas", pump: "Revisamos la bomba", filter: "Limpiamos el filtro", cell: "Limpiamos la celda de sal" },
  en: { brush: "Brushed", vacuum: "Vacuumed", baskets: "Emptied the baskets", pump: "Checked the pump", filter: "Cleaned the filter", cell: "Cleaned the salt cell" },
};

export async function POST(request: NextRequest) {
  const { current, user } = await getSession();
  if (!current) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  let b: { visitId?: string; poolId?: string };
  try { b = await request.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
  if (!b.visitId || !b.poolId) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  const db = admin();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is missing" });

  const { data: pv } = await db.from("pool_visits")
    .select("id, company_id, pool_id, job_id, done_at, readings, tasks, photo, emailed_at")
    .eq("visit_id", b.visitId).eq("pool_id", b.poolId).maybeSingle();
  if (!pv || pv.company_id !== current.id) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Permiso: dueño, gerente u oficina, o el técnico asignado a esa visita
  if (!["owner", "manager", "office"].includes(current.role)) {
    const { data: t } = await db.from("job_visit_techs").select("user_id").eq("visit_id", b.visitId).eq("user_id", user.id).maybeSingle();
    if (!t) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }
  if (pv.emailed_at) return NextResponse.json({ ok: true, skipped: "already" });

  const { data: st } = await db.from("pool_settings").select("*").eq("company_id", current.id).maybeSingle();
  const S = poolSettings(st);
  if (!S.email_client) return NextResponse.json({ ok: true, skipped: "off" });

  const { data: job } = await db.from("jobs").select("id, company_id, number, title, customer_id, customer_name, customer_phone, site_address").eq("id", pv.job_id).maybeSingle();
  if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: pool } = await db.from("pools").select("id, name, water, customer_id").eq("id", b.poolId).maybeSingle();

  const contact = await customerContact(db, job as Parameters<typeof customerContact>[1]);
  if (!contact.email) return NextResponse.json({ ok: true, skipped: "no_email" });
  const lang = contact.lang === "es" ? "es" : "en";
  const brand = await brandOf(db, current.id);
  const { data: pref } = await db.from("sales_prefs").select("org_info").eq("company_id", current.id).maybeSingle();
  const companyPhone = ((pref?.org_info as { phone?: string } | null)?.phone) || null;

  // Lecturas → tarjetas (verde si está bien, rojo si se corrigió)
  const ranges = poolRanges(S);
  const water = ((pool?.water as "chlorine" | "salt") ?? "chlorine");
  const readings = (pv.readings ?? {}) as Record<string, number>;
  const cya = Number(readings.cya ?? 40);
  const order: ReadingKey[] = ["fc", "ph", "ta", "cya", "ch", ...(water === "salt" ? ["salt" as const] : [])];
  const mReads: MailReading[] = [];
  for (const k of order) {
    const raw = readings[k];
    if (raw == null || !Number.isFinite(Number(raw))) continue;
    const num = Number(raw);
    const rr = ranges as unknown as Record<string, { min: number; max: number }>;
    const [lo, hi] = k === "fc" ? [fcMinimum(cya, water), ranges.fcMax] : [rr[k].min, rr[k].max];
    mReads.push({ label: LAB[lang][k] ?? k, value: num.toLocaleString(lang === "es" ? "es-US" : "en-US"), num, lo, hi, state: readingState(k, num, { cya, kind: water }, ranges) });
  }

  // Tareas que el técnico marcó
  const tasks = ((pv.tasks ?? []) as { id: string; label: string | null; on: boolean }[])
    .filter((t) => t.on).map((t) => (t.label && t.label.trim()) || TASK[lang][t.id] || "").filter(Boolean);

  // Foto (link firmado por 7 días)
  let photoUrl: string | null = null;
  if (pv.photo) { const { data: su } = await db.storage.from("job-photos").createSignedUrl(pv.photo as string, 60 * 60 * 24 * 7); photoUrl = su?.signedUrl ?? null; }

  // Fecha de la visita y próxima visita de este cliente
  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(lang === "es" ? "es-US" : "en-US", { weekday: "long", day: "numeric", month: "long", timeZone: brand.timezone });
  const dateText = fmtDay(pv.done_at as string);
  let nextText: string | null = null;
  if (pool?.customer_id) {
    const { data: jids } = await db.from("jobs").select("id").eq("company_id", current.id).eq("customer_id", pool.customer_id).is("cancelled_at", null).limit(300);
    const ids = (jids ?? []).map((j) => j.id as string);
    if (ids.length) {
      const { data: nv } = await db.from("job_visits").select("starts_at").in("job_id", ids).gt("starts_at", new Date().toISOString()).eq("status", "scheduled").order("starts_at", { ascending: true }).limit(1);
      if (nv?.[0]?.starts_at) nextText = fmtDay(nv[0].starts_at as string);
    }
  }

  const { subject, html, text } = poolVisitMail({ brand, lang, first: contact.first, poolName: (pool?.name as string | null) ?? null, dateText, photoUrl, readings: mReads, tasks, nextText, phone: companyPhone });

  const ok = await sendEmail({ brand, to: [contact.email], subject, html, text });
  if (!ok) return NextResponse.json({ ok: false, error: "send_failed" });

  await db.from("pool_visits").update({ emailed_at: new Date().toISOString() }).eq("id", pv.id);
  await logNotice(db, { job: job as Parameters<typeof logNotice>[1]["job"], visitId: b.visitId, message: lang === "es" ? "Resumen de la visita enviado al cliente por correo" : "Visit summary emailed to the customer", detail: contact.email });
  return NextResponse.json({ ok: true, to: contact.email });
}
