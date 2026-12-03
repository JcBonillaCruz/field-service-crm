import type { SupabaseClient } from "@supabase/supabase-js";

// =====================================================================
// Paso 7.4 · Cuadrillas (módulo Limpieza)
//   Cuadrilla = encargada + miembros. Miembros con app (user_id) o sin app (solo nombre).
//   El trabajo se asigna a la cuadrilla: sus miembros con app quedan como colaboradores de la visita.
//   Los miembros sin app: la encargada marca su asistencia y horas; cobran con la tarifa guardada aquí.
// =====================================================================
export type Crew = {
  id: string; company_id: string; name: string; color: string; lead_id: string | null; notes: string | null;
  is_active: boolean; position: number; created_at: string;
};
export type CrewMember = {
  id: string; company_id: string; crew_id: string; user_id: string | null; name: string | null; phone: string | null;
  is_active: boolean; position: number;
};
export type CrewPayType = "hourly" | "percent" | "per_job";
export type CrewPay = { member_id: string; worker_type: "employee" | "subcontractor"; pay_type: CrewPayType | null; pay_rate: number | null };
export type CrewWithMembers = Crew & { members: CrewMember[] };

export const CREW_COLORS = ["#14a39a", "#6366f1", "#e8713a", "#db2777", "#0ea5e9", "#84cc16", "#a855f7", "#f59e0b"];

export async function loadCrews(sb: SupabaseClient, companyId: string): Promise<{ crews: CrewWithMembers[]; needsSql: boolean }> {
  const [c, m] = await Promise.all([
    sb.from("crews").select("*").eq("company_id", companyId).order("position").order("name"),
    sb.from("crew_members").select("id, company_id, crew_id, user_id, name, phone, is_active, position").eq("company_id", companyId).order("position"),
  ]);
  if (c.error || m.error) return { crews: [], needsSql: true };
  const members = (m.data ?? []) as CrewMember[];
  return { crews: ((c.data ?? []) as Crew[]).map((x) => ({ ...x, members: members.filter((y) => y.crew_id === x.id) })), needsSql: false };
}

// Colaboradores con app de la cuadrilla, la encargada primero (mismo orden que pone la base de datos)
export function crewAppIds(crew: CrewWithMembers, activeIds?: Set<string>): string[] {
  const ids = crew.members.filter((m) => m.is_active && m.user_id && (!activeIds || activeIds.has(m.user_id)))
    .sort((a, b) => Number(b.user_id === crew.lead_id) - Number(a.user_id === crew.lead_id) || a.position - b.position)
    .map((m) => m.user_id as string);
  return Array.from(new Set(ids));
}

export type RosterMember = {
  id: string; user_id: string | null; name: string; phone: string | null; has_app: boolean; is_lead: boolean;
  present: boolean | null; hours: number | null; note: string | null; marked_by_name: string | null; marked_at: string | null;
};
export type Roster = { crew: { id: string; name: string; color: string; lead_id: string | null; lead_name: string | null }; can_mark: boolean; members: RosterMember[] };

export function crewError(e: { message?: string; code?: string; hint?: string } | null | undefined): string {
  if (!e) return "";
  const m = `${e.message ?? ""}`;
  if (e.code === "42P01" || e.code === "PGRST202" || /does not exist|Could not find/.test(m)) return "sql";
  if (m.includes("NO_ACCESS")) return "access";
  if (m.includes("BAD_HOURS")) return "hours";
  return "save";
}
