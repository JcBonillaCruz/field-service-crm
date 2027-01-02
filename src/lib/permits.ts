import { createClient } from "@/lib/supabase/client";
import { fileId, uploadReason, compressPhoto } from "@/lib/photo-compress";
import { signJobFiles, uploadJobFile } from "@/lib/job-storage";
import { isoDay } from "@/lib/jobs";

// =====================================================================
// Paso M.0b · Permisos de la ciudad (HVAC, Plomería, Electricidad, Construcción/Remodelación, Restauración)
//  Verde = pasó · Rojo = no pasó · Anaranjado = falta algo (pedirlo, que lo aprueben, la fecha o el resultado).
//  El dinero (lo que cobra la ciudad y lo que se cobra) vive aparte: solo lo leen el dueño y el gerente.
// =====================================================================
export const PERMIT_MODULES = ["hvac", "plumbing", "electrical", "construction", "restoration"];
export const hasPermits = (mod: string) => PERMIT_MODULES.includes(mod);
export const PERMIT_KINDS = ["electrical", "plumbing", "mechanical", "building", "gas", "other"] as const;
export type PermitKind = (typeof PERMIT_KINDS)[number];
export const DEFAULT_KIND: Record<string, PermitKind> = { hvac: "mechanical", plumbing: "plumbing", electrical: "electrical" };
export type PermitStatus = "check" | "needed" | "requested" | "approved" | "scheduled" | "passed" | "failed" | "not_required";
export type PermitEvent = { at: string; by: string | null; status: PermitStatus; on: string | null; note?: string | null };
export type Permit = {
  id: string; company_id: string; job_id: string | null; project_id: string | null; stage_id: string | null; kind: PermitKind; status: PermitStatus;
  city: string | null; number: string | null; requested_on: string | null; approved_on: string | null;
  inspect_on: string | null; inspect_from: string | null; inspect_to: string | null; inspect_by: string | null;
  result_note: string | null; result_photo: string | null; result_at: string | null; result_by_name: string | null;
  file_path: string | null; file_name: string | null; history: PermitEvent[]; created_at: string; updated_at: string;
};
// Permiso que todavía no existe en la base (id vacío): se crea al guardar
export const newPermit = (o: Pick<Permit, "company_id" | "job_id" | "project_id" | "kind" | "city">): Permit => ({
  id: "", stage_id: null, status: "needed", number: null, requested_on: null, approved_on: null, inspect_on: null, inspect_from: null, inspect_to: null, inspect_by: null,
  result_note: null, result_photo: null, result_at: null, result_by_name: null, file_path: null, file_name: null, history: [], created_at: "", updated_at: "", ...o,
});
export const PERMIT_COLS = "id, company_id, job_id, project_id, stage_id, kind, status, city, number, requested_on, approved_on, inspect_on, inspect_from, inspect_to, inspect_by, result_note, result_photo, result_at, result_by_name, file_path, file_name, history, created_at, updated_at";
export type PermitRow = Permit & {
  jobs: { number: string; customer_name: string; title: string | null; cancelled_at: string | null; job_types: { name: string } | null } | null;
  construction_projects: { name: string; status: string } | null;
};

export type Tone = "green" | "red" | "orange" | "gray";
export const toneOf = (p: Pick<Permit, "status">): Tone => (p.status === "passed" ? "green" : p.status === "failed" ? "red" : p.status === "not_required" ? "gray" : "orange");
export const TONES: Record<Tone, { fg: string; bg: string; line: string }> = {
  green: { fg: "#15803d", bg: "#eefaf1", line: "#15803d" }, red: { fg: "#b4123c", bg: "#fff1f3", line: "#d3183f" },
  orange: { fg: "#a8470f", bg: "#fff4ea", line: "#e8713a" }, gray: { fg: "#4b5b70", bg: "#f1f4f8", line: "#cbd5df" },
};
export const isOpen = (p: Pick<Permit, "status">) => p.status !== "passed" && p.status !== "not_required";

// Qué falta hacer (llave del texto) y en qué orden sale en la lista
export type PermitNeed = "check" | "request" | "wait" | "date" | "today" | "late" | "coming" | "failed" | "passed" | "none";
export function needOf(p: Pick<Permit, "status" | "inspect_on">, today = isoDay(new Date())): PermitNeed {
  switch (p.status) {
    case "check": return "check";
    case "needed": return "request";
    case "requested": return "wait";
    case "approved": return "date";
    case "scheduled": return !p.inspect_on ? "date" : p.inspect_on === today ? "today" : p.inspect_on < today ? "late" : "coming";
    case "failed": return "failed";
    case "passed": return "passed";
    default: return "none";
  }
}
const ORDER: PermitNeed[] = ["failed", "today", "late", "date", "request", "check", "coming", "wait", "passed", "none"];
export const sortPermits = <T extends Permit>(l: T[]): T[] => [...l].sort((a, b) => ORDER.indexOf(needOf(a)) - ORDER.indexOf(needOf(b)) || (a.inspect_on ?? "9").localeCompare(b.inspect_on ?? "9") || a.created_at.localeCompare(b.created_at));
export const permitHref = (p: Permit) => (p.job_id ? `/dashboard/jobs/${p.job_id}#permits` : `/dashboard/construction/projects/${p.project_id}#permits`);

export async function loadPermits(companyId: string): Promise<PermitRow[] | null> {
  const { data, error } = await createClient().from("city_permits")
    .select(`${PERMIT_COLS}, jobs ( number, customer_name, title, cancelled_at, job_types ( name ) ), construction_projects ( name, status )`)
    .eq("company_id", companyId).neq("status", "not_required").order("updated_at", { ascending: false }).limit(1000);
  if (error) return null;
  return ((data ?? []) as unknown as PermitRow[]).filter((p) => !p.jobs?.cancelled_at && p.construction_projects?.status !== "cancelled");
}

// ---------- Archivos: el PDF del permiso y la foto de la etiqueta ----------
type Owner = Pick<Permit, "company_id" | "job_id" | "project_id">;
export async function uploadPermitFile(o: Owner, file: File): Promise<{ path: string } | { error: string }> {
  let body: Blob = file, ext = "pdf", mime = "application/pdf";
  if (file.type !== "application/pdf") {
    if (!file.type.startsWith("image/")) return { error: "PDF / JPG / PNG" };
    try { const c = await compressPhoto(file, { label: true }); body = c.blob; ext = c.ext; mime = c.mime; } catch (e) { return { error: (e as Error).message }; }
  } else if (file.size > 20 * 1024 * 1024) return { error: "20 MB max" };
  if (o.job_id) return uploadJobFile({ companyId: o.company_id, jobId: o.job_id, body, ext, mime });
  const path = `construction/${o.company_id}/${o.project_id}/${fileId()}.${ext}`;
  const up = await createClient().storage.from("job-photos").upload(path, body, { contentType: mime, cacheControl: "31536000", upsert: false });
  return up.error ? { error: uploadReason(up.error) } : { path };
}
export async function signPermitFile(o: Owner, path: string): Promise<string | null> {
  if (o.job_id) return (await signJobFiles(o.job_id, [path]))[path] ?? null;
  const { data } = await createClient().storage.from("job-photos").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
