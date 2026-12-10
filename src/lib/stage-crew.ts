// =====================================================================
// Paso C.11c · Gente por etapa y costo de mano de obra (solo dueño y manager)
//   Con app  → horas del reloj (tiempo "en sitio" de los trabajos ligados a la etapa) + horas a mano si hace falta
//   Sin app  → horas escritas a mano
//   Por hora     = horas × tarifa
//   Por trabajo  = monto fijo por la etapa
// La mano de obra se cuenta aparte del costo estimado de material y baja la ganancia del proyecto.
// =====================================================================

export type CrewPay = "hourly" | "per_job";
export type StageCrew = {
  id: string; stage_id: string; user_id: string | null; crew_member_id: string | null; name: string;
  pay_type: CrewPay; rate: number; manual_hours: number; note: string; position: number;
};
export const SCREW_COLS = "id, stage_id, user_id, crew_member_id, name, pay_type, rate, manual_hours, note, position";
const str = (v: unknown) => (v == null ? "" : String(v));
export const normalizeStageCrew = (r: Record<string, unknown>): StageCrew => ({
  id: str(r.id), stage_id: str(r.stage_id), user_id: r.user_id ? str(r.user_id) : null, crew_member_id: r.crew_member_id ? str(r.crew_member_id) : null,
  name: str(r.name), pay_type: r.pay_type === "per_job" ? "per_job" : "hourly", rate: Number(r.rate) || 0, manual_hours: Number(r.manual_hours) || 0,
  note: str(r.note), position: Number(r.position) || 0,
});

// Minutos del reloj por etapa y persona (RPC construction_stage_hours)
export type StageHours = { stage_id: string; user_id: string; minutes: number; open_now: boolean; first_day: string | null; last_day: string | null };
export const normalizeHours = (r: Record<string, unknown>): StageHours => ({
  stage_id: str(r.stage_id), user_id: str(r.user_id), minutes: Number(r.minutes) || 0, open_now: Boolean(r.open_now),
  first_day: r.first_day ? str(r.first_day).slice(0, 10) : null, last_day: r.last_day ? str(r.last_day).slice(0, 10) : null,
});
export const hoursKey = (stage: string, user: string) => `${stage}:${user}`;
export const hoursMap = (list: StageHours[]) => new Map(list.map((h) => [hoursKey(h.stage_id, h.user_id), h]));

// A quién se puede poner en una etapa: tu equipo con app y la gente sin app de tus cuadrillas (con su tarifa guardada)
export type CrewOption = { key: string; user_id: string | null; crew_member_id: string | null; name: string; hint: string; pay_type: CrewPay; rate: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

// Horas que cuentan de una persona en su etapa
export function crewMinutes(c: StageCrew, hours: Map<string, StageHours>) {
  const clock = c.user_id ? hours.get(hoursKey(c.stage_id, c.user_id))?.minutes ?? 0 : 0;
  return { clock, manual: Math.round(c.manual_hours * 60), total: clock + Math.round(c.manual_hours * 60) };
}
export function crewCost(c: StageCrew, hours: Map<string, StageHours>) {
  if (c.pay_type === "per_job") return r2(c.rate);
  return r2((crewMinutes(c, hours).total / 60) * c.rate);
}
// Mano de obra por etapa ('' = de una etapa que ya no existe)
export function laborByStage(crew: StageCrew[], hours: Map<string, StageHours>) {
  const m = new Map<string, number>();
  crew.forEach((c) => m.set(c.stage_id, r2((m.get(c.stage_id) ?? 0) + crewCost(c, hours))));
  return m;
}
export const laborTotal = (crew: StageCrew[], hours: Map<string, StageHours>) => r2(crew.reduce((a, c) => a + crewCost(c, hours), 0));

// Enlace al resumen de horas de esa persona en Reportes → Horas
export const hoursHref = (userId: string, day?: string | null) => `/dashboard/jobs/timesheets?u=${userId}${day ? `&d=${day}` : ""}`;
