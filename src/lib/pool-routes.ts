import type { TechChip, VisitStatus } from "@/lib/jobs";
import { readingState, type ReadingKey } from "@/lib/pool-chem";
import { PoolSettings, Readings, Water, isDue, poolRanges, tasksOf } from "@/lib/pools";

// Paso M.3c · Rutas: tipos y cosas chicas que comparten la oficina, la hoja impresa y el técnico
export const MISS_REASONS = ["gate", "dog", "weather", "refused", "other"] as const;
export type MissReason = (typeof MISS_REASONS)[number];
export type MissBack = "tomorrow" | "end" | "office";
export type MoveReason = "rain" | "tech" | "truck" | "other";
export type StopPool = { id: string; name: string | null; gallons: number; water: Water; gate_code: string | null; gate_note: string | null; dog: string | null; note: string | null; saved: Readings | null; last: { at: string; readings: Readings } | null; tasks_last: Record<string, string> };
export type Stop = {
  visit_id: string; job_id: string; number: string; title: string | null; customer: string; phone: string | null; site: { street?: string | null; unit?: string | null; city?: string | null; state?: string | null; zip?: string | null } | null;
  starts_at: string; ends_at: string; status: VisitStatus; started_at: string | null; finished_at: string | null; lat: number | null; lng: number | null; techs: TechChip[]; miss: { reason: MissReason; note: string | null; back: MissBack } | null; pools: StopPool[];
};
export type RouteInfo = { miles: number; drive_min: number; geometry: [number, number][] | null; start: { lat: number; lng: number; label?: string } | null; end: { lat: number; lng: number; label?: string } | null; visit_ids: string[] };
export type RoutesData = { settings: Partial<PoolSettings> | null; days: Record<string, { n: number; techs: Record<string, number> }>; stops: Stop[]; routes: Record<string, RouteInfo> };
export type Moved = { visit_id: string; job_id: string; was: string; was_tech: string | null; starts_at: string; ends_at: string; tech: string | null };
export type PoolDay = { settings: Partial<PoolSettings> | null; stops: Record<string, { pools: StopPool[]; miss: MissReason | null }> };

export const leadOf = (s: Stop) => s.techs[0]?.user_id ?? "none";
export type StopState = "done" | "miss" | "now" | "todo";
export const stopState = (s: Pick<Stop, "status" | "miss">): StopState => (s.miss || s.status === "on_hold" ? "miss" : s.status === "completed" ? "done" : s.status === "scheduled" ? "todo" : "now");
export const canMove = (s: Stop) => s.status === "scheduled";
// La peor lectura: primero cloro y pH (seguridad), luego lo demás
export function badReading(r: Readings | null | undefined, p: Pick<StopPool, "water">, st: PoolSettings): { k: ReadingKey; dir: 1 | -1 } | null {
  if (!r) return null;
  const ranges = poolRanges(st);
  for (const k of ["fc", "ph", "ta", "cya", "ch", "salt"] as const) { const v = r[k]; if (v == null || (k === "salt" && p.water !== "salt")) continue; const s = readingState(k, v, { cya: r.cya ?? 40, kind: p.water }, ranges); if (s) return { k, dir: s }; }
  return null;
}
// Lo que toca hoy y no es de cada visita (limpiar filtro, celda…)
export const dueTasks = (p: StopPool, st: PoolSettings, at: Date) => tasksOf(st, p.water).filter((t) => t.months > 0 && isDue(p.tasks_last[t.id], t.months, at));
export const stopAddress = (s: Stop["site"], full = false) => (s ? [[s.street, s.unit].filter(Boolean).join(" "), s.city, full ? [s.state, s.zip].filter(Boolean).join(" ") : ""].filter((x) => x && x.trim()).join(", ") : "");
