import type { SupabaseClient } from "@supabase/supabase-js";
import type { JobInfo, VisitInfo } from "@/lib/jobs-notify";
import { bookableDays, normHours, type BookHours, type Slot } from "@/lib/booking";

// Paso 5.8 · La visita detrás del enlace que recibe el cliente (solo servidor, con llave de servicio)
export type LinkedVisit = VisitInfo & {
  status: string; company_id: string; customer_reply: "confirmed" | "reschedule" | null; customer_reply_at: string | null; customer_reply_note: string | null;
  requested_start?: string | null; requested_end?: string | null; // Paso 11.2
  jobs: JobInfo & { cancelled_at: string | null };
};
export async function visitByToken(db: SupabaseClient, token: string): Promise<LinkedVisit | null> {
  if (!/^[a-f0-9]{32,64}$/i.test(token)) return null;
  const cols = "id, visit_no, status, starts_at, ends_at, arrival_window_min, company_id, customer_reply, customer_reply_at, customer_reply_note, jobs!inner ( id, company_id, number, title, customer_id, customer_name, customer_phone, site_address, cancelled_at )";
  let r = await db.from("job_visits").select(`${cols}, requested_start, requested_end`).eq("customer_token", token).maybeSingle();
  if (r.error) r = await db.from("job_visits").select(cols).eq("customer_token", token).maybeSingle() as typeof r; // sin el SQL del Paso 11
  return (r.data as unknown as LinkedVisit | null) ?? null;
}
// ¿El cliente todavía puede confirmar o pedir otro horario?
export function linkState(v: LinkedVisit): "open" | "cancelled" | "closed" {
  if (v.status === "cancelled" || v.jobs.cancelled_at) return "cancelled";
  if (v.status !== "scheduled" || !v.starts_at || new Date(v.starts_at).getTime() < Date.now()) return "closed";
  return "open";
}

// =====================================================================
// Paso 11.2 · Horarios que el cliente puede escoger para cambiar la fecha: los días y horas de trabajo de la compañía
// (Trabajos → Ajustes), de hora en hora, con al menos 12 horas de anticipación y hasta 30 días adelante.
// No revisa si el equipo está ocupado: la oficina acepta o propone otra hora.
// null = la compañía lo apagó (solo puede escribir una nota) o falta el SQL del Paso 11.
// =====================================================================
export const RESCHED_MAX_DAYS = 30;
export async function reschedHours(db: SupabaseClient, companyId: string): Promise<BookHours | null> {
  const { data, error } = await db.from("job_settings").select("business_days, day_start, day_end, cn_resched_online").eq("company_id", companyId).maybeSingle();
  if (error) return null;
  const s = (data ?? {}) as { business_days?: number[] | null; day_start?: string | null; day_end?: string | null; cn_resched_online?: boolean };
  if (s.cn_resched_online === false) return null;
  return normHours({ days: s.business_days?.length ? s.business_days : [1, 2, 3, 4, 5], start: (s.day_start ?? "08:00").slice(0, 5), end: (s.day_end ?? "17:00").slice(0, 5), step: 60, min_notice_h: 12, max_days: RESCHED_MAX_DAYS, blocked: [] });
}
export function reschedDays(h: BookHours, tz: string, current?: string | null): { day: string; slots: Slot[] }[] {
  // La hora que ya tiene no aparece como opción
  return bookableDays(h, tz).map((d) => ({ ...d, slots: d.slots.filter((x) => x.start !== (current ? new Date(current).toISOString() : "")) })).filter((d) => d.slots.length);
}
