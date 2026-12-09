// =====================================================================
// Paso C.10 · Trabajos ↔ Construcción
//   Un trabajo puede ir ligado a un proyecto + etapa, o a una orden del taller (medición / instalación-entrega).
//   Ligado = se agenda y se asigna como cualquier trabajo (Calendario, Despacho, celular del técnico),
//   pero NO se factura aparte: se cobra con la factura de avance (proyecto) o con la orden (taller).
//   Al terminar: la oficina confirma si la etapa quedó terminada; la orden del taller avanza sola.
// =====================================================================
import type { SupabaseClient } from "@supabase/supabase-js";

export type LinkedJob = {
  id: string; number: string; title: string; status: string; stage_id: string | null; cabinet_visit: "measure" | "install" | null;
  completed_at: string | null; stage_check_at: string | null; starts_at: string | null; techs: string[];
};

const JOB_COLS = "id, number, title, status, construction_stage_id, cabinet_visit, completed_at, stage_check_at, cancelled_at";

// Visitas ligadas a un proyecto o a una orden del taller, con su fecha y quién va
export async function loadLinkedJobs(sb: SupabaseClient, by: { project?: string; order?: string }): Promise<LinkedJob[] | null> {
  let q = sb.from("jobs").select(JOB_COLS).is("cancelled_at", null).order("created_at", { ascending: true }).limit(300);
  q = by.project ? q.eq("construction_project_id", by.project) : q.eq("cabinet_order_id", by.order ?? "");
  const { data, error } = await q;
  if (error) return null; // falta el SQL de C.10
  const jobs = (data ?? []) as Record<string, unknown>[];
  if (!jobs.length) return [];
  const ids = jobs.map((j) => String(j.id));
  const { data: visits } = await sb.from("job_visits").select("id, job_id, starts_at, visit_no").in("job_id", ids).order("visit_no");
  const vlist = (visits ?? []) as { id: string; job_id: string; starts_at: string | null; visit_no: number }[];
  const { data: vt } = vlist.length ? await sb.from("job_visit_techs").select("visit_id, user_id").in("visit_id", vlist.map((v) => v.id)) : { data: [] };
  const techRows = (vt ?? []) as { visit_id: string; user_id: string }[];
  const userIds = Array.from(new Set(techRows.map((x) => x.user_id)));
  const { data: profs } = userIds.length ? await sb.from("profiles").select("id, full_name").in("id", userIds) : { data: [] };
  const nameOf = new Map(((profs ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name || ""]));
  return jobs.map((j) => {
    const vs = vlist.filter((v) => v.job_id === j.id);
    // La próxima visita (o la última si ya pasaron todas)
    const now = Date.now();
    const next = vs.find((v) => v.starts_at && new Date(v.starts_at).getTime() >= now - 12 * 3600000) ?? vs[vs.length - 1];
    const vids = new Set(vs.map((v) => v.id));
    const techs = Array.from(new Set(techRows.filter((t) => vids.has(t.visit_id)).map((t) => nameOf.get(t.user_id) ?? ""))).filter(Boolean);
    return {
      id: String(j.id), number: String(j.number ?? ""), title: String(j.title ?? ""), status: String(j.status ?? ""),
      stage_id: j.construction_stage_id ? String(j.construction_stage_id) : null,
      cabinet_visit: j.cabinet_visit === "measure" || j.cabinet_visit === "install" ? j.cabinet_visit : null,
      completed_at: j.completed_at ? String(j.completed_at) : null, stage_check_at: j.stage_check_at ? String(j.stage_check_at) : null,
      starts_at: next?.starts_at ?? null, techs,
    };
  });
}

// "¿La etapa quedó terminada?": visitas terminadas que la oficina no ha respondido, de etapas que no están terminadas
export const pendingChecks = (jobs: LinkedJob[], doneStages: Set<string>) =>
  jobs.filter((j) => j.status === "completed" && !j.stage_check_at && j.stage_id && !doneStages.has(j.stage_id));

export const newJobHref = (q: Record<string, string>) => `/dashboard/jobs/new?${new URLSearchParams(q).toString()}`;
export const JOB_STATUS_TONE: Record<string, "gray" | "teal" | "orange" | "green" | "red"> = {
  unscheduled: "gray", scheduled: "teal", on_my_way: "orange", in_progress: "orange", on_hold: "red", completed: "green", cancelled: "gray",
};
