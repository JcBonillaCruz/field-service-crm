// =====================================================================
// Paso C.8 · Diario de obra, fotos por etapa y punch list / quejas del cliente
//   Diario: un registro por obra y por día (clima, quién trabajó y horas, qué se hizo, material, problemas, fotos).
//   Fotos: bucket job-photos, carpeta construction/<empresa>/<obra>/<id>.webp — comprimidas en el teléfono (~100 KB).
//   Punch list: lo que falta corregir antes de entregar. Queja: lo que reportó el cliente. Abierta → Corrigiendo → Resuelta.
// =====================================================================

import { createClient } from "@/lib/supabase/client";
import { compressPhoto, fileId, uploadReason } from "@/lib/photo-compress";

export const WEATHER = ["sun", "cloud", "rain", "storm", "hot", "cold", "wind"] as const;
export type Weather = (typeof WEATHER)[number];
export const WEATHER_ICON: Record<Weather, { d: string; c: string }> = {
  sun: { c: "#f59e0b", d: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" },
  cloud: { c: "#64748b", d: "M17.5 19H7a5 5 0 1 1 1-9.9A6 6 0 0 1 19.4 11 4 4 0 0 1 17.5 19z" },
  rain: { c: "#0284c7", d: "M17.5 15H7a5 5 0 1 1 1-9.9A6 6 0 0 1 19.4 7 4 4 0 0 1 17.5 15zM8 18l-1 3M12 18l-1 3M16 18l-1 3" },
  storm: { c: "#7c3aed", d: "M17.5 14H7a5 5 0 1 1 1-9.9A6 6 0 0 1 19.4 6 4 4 0 0 1 17.5 14zM13 14l-3 4h4l-3 4" },
  hot: { c: "#e11d48", d: "M14 14.8V4a2 2 0 1 0-4 0v10.8a4 4 0 1 0 4 0zM12 9v7" },
  cold: { c: "#0ea5e9", d: "M12 2v20M4.9 7l14.2 10M4.9 17 19.1 7M9 4l3 3 3-3M9 20l3-3 3 3" },
  wind: { c: "#0f766e", d: "M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7" },
};

export type CrewRow = { name: string; hours: number };
export type SiteLog = {
  id: string; company_id: string; project_id: string; log_date: string; weather: Weather | null; stage_id: string | null;
  crew: CrewRow[]; work_done: string; materials: string; problems: string;
  author_id: string | null; author_name: string; updated_by_name: string; created_at: string; updated_at: string;
};
export const LOG_COLS = "id, company_id, project_id, log_date, weather, stage_id, crew, work_done, materials, problems, author_id, author_name, updated_by_name, created_at, updated_at";

const str = (v: unknown) => (v == null ? "" : String(v));
export function normalizeLog(r: Record<string, unknown>): SiteLog {
  return {
    id: str(r.id), company_id: str(r.company_id), project_id: str(r.project_id), log_date: str(r.log_date).slice(0, 10),
    weather: (WEATHER as readonly string[]).includes(str(r.weather)) ? (r.weather as Weather) : null,
    stage_id: r.stage_id ? str(r.stage_id) : null,
    crew: (Array.isArray(r.crew) ? r.crew as Record<string, unknown>[] : []).map((c) => ({ name: str(c.name), hours: Math.max(0, Number(c.hours) || 0) })).filter((c) => c.name.trim()),
    work_done: str(r.work_done), materials: str(r.materials), problems: str(r.problems),
    author_id: r.author_id ? str(r.author_id) : null, author_name: str(r.author_name), updated_by_name: str(r.updated_by_name),
    created_at: str(r.created_at), updated_at: str(r.updated_at),
  };
}
export const crewHours = (c: CrewRow[]) => Math.round(c.reduce((a, x) => a + x.hours, 0) * 10) / 10;

export type SitePhoto = {
  id: string; project_id: string; path: string; caption: string; stage_id: string | null; log_id: string | null; punch_id: string | null; co_doc_id: string | null;
  cabinet_order_id?: string | null; shop_kind?: string | null; // Paso C.9: fotos de la orden de gabinetes (medidas / diseño / avance)
  taken_on: string; uploaded_by: string | null; uploaded_by_name: string; created_at: string; url?: string;
};
export const PHOTO_COLS = "id, project_id, path, caption, stage_id, log_id, punch_id, co_doc_id, cabinet_order_id, shop_kind, taken_on, uploaded_by, uploaded_by_name, created_at";
export function normalizePhoto(r: Record<string, unknown>): SitePhoto {
  return {
    id: str(r.id), project_id: str(r.project_id), path: str(r.path), caption: str(r.caption),
    stage_id: r.stage_id ? str(r.stage_id) : null, log_id: r.log_id ? str(r.log_id) : null, punch_id: r.punch_id ? str(r.punch_id) : null, co_doc_id: r.co_doc_id ? str(r.co_doc_id) : null,
    cabinet_order_id: r.cabinet_order_id ? str(r.cabinet_order_id) : null, shop_kind: r.shop_kind ? str(r.shop_kind) : null,
    taken_on: str(r.taken_on).slice(0, 10), uploaded_by: r.uploaded_by ? str(r.uploaded_by) : null, uploaded_by_name: str(r.uploaded_by_name), created_at: str(r.created_at),
  };
}

export const PUNCH_STATUS = ["open", "fixing", "done"] as const;
export type PunchStatus = (typeof PUNCH_STATUS)[number];
export const PUNCH_KINDS = ["complaint", "punch"] as const;
export type PunchKind = (typeof PUNCH_KINDS)[number];
export const PUNCH_COLOR: Record<PunchStatus, string> = { open: "#e11d48", fixing: "#ea580c", done: "#059669" };
export type PunchItem = {
  id: string; project_id: string; kind: PunchKind; title: string; detail: string; stage_id: string | null; responsible: string;
  status: PunchStatus; reported_on: string; resolved_on: string | null; created_by_name: string; created_at: string; updated_at: string;
};
export const PUNCH_COLS = "id, project_id, kind, title, detail, stage_id, responsible, status, reported_on, resolved_on, created_by_name, created_at, updated_at";
export function normalizePunch(r: Record<string, unknown>): PunchItem {
  return {
    id: str(r.id), project_id: str(r.project_id), kind: r.kind === "complaint" ? "complaint" : "punch", title: str(r.title), detail: str(r.detail),
    stage_id: r.stage_id ? str(r.stage_id) : null, responsible: str(r.responsible),
    status: (PUNCH_STATUS as readonly string[]).includes(str(r.status)) ? (r.status as PunchStatus) : "open",
    reported_on: str(r.reported_on).slice(0, 10), resolved_on: r.resolved_on ? str(r.resolved_on).slice(0, 10) : null,
    created_by_name: str(r.created_by_name), created_at: str(r.created_at), updated_at: str(r.updated_at),
  };
}

// ---------- archivos ----------
const BUCKET = "job-photos";
export async function uploadSitePhoto(o: {
  companyId: string; projectId: string; file: File; actor: string; stageId?: string | null; logId?: string | null; punchId?: string | null; coDocId?: string | null; takenOn?: string; caption?: string;
  orderId?: string | null; shopKind?: string | null; // Paso C.9: orden de gabinetes (sin obra)
}): Promise<{ photo: SitePhoto } | { error: string }> {
  const sb = createClient();
  let c;
  try { c = await compressPhoto(o.file); } catch (e) { return { error: (e as Error).message }; }
  const path = `construction/${o.companyId}/${o.orderId ? `shop-${o.orderId}` : o.projectId}/${fileId()}.${c.ext}`;
  const up = await sb.storage.from(BUCKET).upload(path, c.blob, { contentType: c.mime, cacheControl: "31536000", upsert: false });
  if (up.error) return { error: uploadReason(up.error) };
  const { data, error } = await sb.from("construction_photos").insert({
    company_id: o.companyId, project_id: o.orderId ? null : o.projectId, path,
    ...(o.orderId ? { cabinet_order_id: o.orderId, shop_kind: o.shopKind || "progress" } : {}), caption: o.caption?.trim() || null,
    stage_id: o.stageId || null, log_id: o.logId || null, punch_id: o.punchId || null, co_doc_id: o.coDocId || null,
    ...(o.takenOn ? { taken_on: o.takenOn } : {}), uploaded_by_name: o.actor,
  }).select(PHOTO_COLS).single();
  if (error || !data) { await sb.storage.from(BUCKET).remove([path]); return { error: error?.message ?? "save failed" }; }
  return { photo: normalizePhoto(data as Record<string, unknown>) };
}
export async function signSitePhotos(paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!paths.length) return out;
  const { data } = await createClient().storage.from(BUCKET).createSignedUrls(paths, 3600);
  ((data ?? []) as { path: string | null; signedUrl: string }[]).forEach((x) => { if (x.path && x.signedUrl) out[x.path] = x.signedUrl; });
  return out;
}
export async function removeSitePhoto(p: SitePhoto) {
  const sb = createClient();
  const { error } = await sb.from("construction_photos").delete().eq("id", p.id);
  if (!error) await sb.storage.from(BUCKET).remove([p.path]);
  return !error;
}
