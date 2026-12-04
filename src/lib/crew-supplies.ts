import type { SupabaseClient } from "@supabase/supabase-js";

// =====================================================================
// Paso 7.6 · Suministros del equipo de trabajo (módulo Limpieza)
//   Mañana: se entrega a cada equipo (franelas contadas, trapeador, aspiradora, químicos).
//   Tarde: se recibe → bien · a lavar (franelas) · se usó (químicos) · dañado · falta.
//   Dañado/falta: reponer (gasto), descontar del pago (Nómina) o la absorbe la empresa. Nada se borra.
// =====================================================================
export type SupplyKind = "cloth" | "tool" | "consumable";
export type Supply = {
  id: string; name: string; kind: SupplyKind; unit: string | null; unit_cost: number; on_hand: number; in_laundry: number;
  min_qty: number; is_active: boolean; position: number;
};
export type KitRow = { supply_id: string; qty: number };
export type SupplyCrew = { id: string; name: string; color: string; lead_id: string | null; supply_kit: KitRow[]; members: { key: string; name: string }[] };
export type SupplyLine = {
  id: string; day_id: string; supply_id: string; qty_out: number;
  qty_back: number | null; qty_laundry: number | null; qty_used: number | null; qty_damaged: number | null; qty_missing: number | null; note: string | null;
};
export type SupplyDay = {
  id: string; crew_id: string; day: string; status: "out" | "closed"; out_note: string | null; in_note: string | null;
  out_by_name: string | null; out_at: string | null; in_by_name: string | null; in_at: string | null; lines: SupplyLine[];
};
export type Decision = "pending" | "replace" | "deduct" | "absorb";
export type Incident = {
  id: string; day_id: string | null; crew_id: string | null; supply_id: string | null; supply_name: string; kind: "damaged" | "missing";
  qty: number; unit_cost: number; amount: number; happened_on: string; note: string | null; person_key: string | null; person_name: string | null;
  decision: Decision; decision_note: string | null; decided_by_name: string | null; decided_at: string | null; reported_by_name: string | null; created_at: string;
};
export type SupplyMove = { id: string; supply_id: string; kind: string; qty: number; crew_id: string | null; note: string | null; actor_name: string | null; created_at: string };

export type SuppliesData = {
  supplies: Supply[]; crews: SupplyCrew[]; days: SupplyDay[]; incidents: Incident[]; moves: SupplyMove[]; outNow: Record<string, number>; needsSql: boolean;
};

const n = (v: unknown) => Number(v) || 0;
export const qtyFmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, ""));
export const usd = (v: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(v || 0);

// Lo que suma una línea al recibir (tiene que dar lo que salió)
export const lineSum = (l: { back: number; laundry: number; used: number; damaged: number; missing: number }) => l.back + l.laundry + l.used + l.damaged + l.missing;

export async function loadSupplies(sb: SupabaseClient, companyId: string, from: string, to: string): Promise<SuppliesData> {
  const [s, c, m, d, i, mv, open, team] = await Promise.all([
    sb.from("crew_supplies").select("*").eq("company_id", companyId).order("position").order("name"),
    sb.from("crews").select("id, name, color, lead_id, supply_kit, is_active").eq("company_id", companyId).eq("is_active", true).order("position").order("name"),
    sb.from("crew_members").select("id, crew_id, user_id, name, is_active").eq("company_id", companyId).eq("is_active", true).order("position"),
    sb.from("crew_supply_days").select("*, lines:crew_supply_lines(*)").eq("company_id", companyId).gte("day", from).lte("day", to).order("day", { ascending: false }),
    sb.from("crew_supply_incidents").select("*").eq("company_id", companyId).order("created_at", { ascending: false }).limit(300),
    sb.from("crew_supply_moves").select("id, supply_id, kind, qty, crew_id, note, actor_name, created_at").eq("company_id", companyId).order("created_at", { ascending: false }).limit(400),
    // Lo que sigue afuera (días sin recibir, de cualquier fecha)
    sb.from("crew_supply_days").select("lines:crew_supply_lines(supply_id, qty_out)").eq("company_id", companyId).eq("status", "out"),
    sb.rpc("job_team", { p_company: companyId }),
  ]);
  if (s.error || d.error) return { supplies: [], crews: [], days: [], incidents: [], moves: [], outNow: {}, needsSql: true };
  type MemberRow = { id: string; crew_id: string; user_id: string | null; name: string | null };
  const members = (m.data ?? []) as MemberRow[];
  const names = new Map(((team.data ?? []) as { user_id: string; full_name: string }[]).map((x) => [x.user_id, x.full_name]));
  const fullName = (r: MemberRow) => (r.user_id ? names.get(r.user_id) : null) || r.name || "—";
  const outNow: Record<string, number> = {};
  for (const day of (open.data ?? []) as { lines: { supply_id: string; qty_out: number }[] }[]) for (const l of day.lines ?? []) outNow[l.supply_id] = (outNow[l.supply_id] ?? 0) + n(l.qty_out);
  return {
    supplies: ((s.data ?? []) as Supply[]).map((x) => ({ ...x, unit_cost: n(x.unit_cost), on_hand: n(x.on_hand), in_laundry: n(x.in_laundry), min_qty: n(x.min_qty) })),
    crews: ((c.data ?? []) as { id: string; name: string; color: string; lead_id: string | null; supply_kit: unknown }[]).map((x) => ({
      id: x.id, name: x.name, color: x.color, lead_id: x.lead_id,
      supply_kit: (Array.isArray(x.supply_kit) ? x.supply_kit : []).map((k: { supply_id: string; qty: unknown }) => ({ supply_id: k.supply_id, qty: n(k.qty) })),
      members: members.filter((y) => y.crew_id === x.id).map((y) => ({ key: y.user_id ?? y.id, name: fullName(y) })),
    })),
    days: ((d.data ?? []) as SupplyDay[]).map((x) => ({ ...x, lines: (x.lines ?? []).map((l) => ({ ...l, qty_out: n(l.qty_out) })) })),
    incidents: ((i.error ? [] : i.data) ?? []).map((x: Incident) => ({ ...x, qty: n(x.qty), amount: n(x.amount), unit_cost: n(x.unit_cost) })),
    moves: ((mv.error ? [] : mv.data) ?? []) as SupplyMove[],
    outNow,
    needsSql: false,
  };
}

// Cargos por daños que se descuentan del pago de cada persona en el periodo (Nómina)
export type SupplyCharge = { person_key: string; amount: number; supply_name: string; qty: number; kind: "damaged" | "missing"; happened_on: string };
export async function loadSupplyCharges(sb: SupabaseClient, companyId: string, from: string, to: string): Promise<Record<string, SupplyCharge[]>> {
  const { data, error } = await sb.from("crew_supply_incidents").select("person_key, amount, supply_name, qty, kind, happened_on")
    .eq("company_id", companyId).eq("decision", "deduct").gte("happened_on", from).lte("happened_on", to);
  const out: Record<string, SupplyCharge[]> = {};
  if (error) return out;
  for (const c of (data ?? []) as SupplyCharge[]) if (c.person_key) (out[c.person_key] ??= []).push({ ...c, amount: n(c.amount), qty: n(c.qty) });
  return out;
}

export function supplyError(e: { message?: string; code?: string; hint?: string } | null | undefined): { key: string; hint: string } {
  const m = `${e?.message ?? ""}`;
  const hint = e?.hint ?? "";
  if (!e) return { key: "save", hint };
  if (e.code === "42P01" || e.code === "PGRST202" || /does not exist|Could not find/.test(m)) return { key: "sql", hint };
  for (const k of ["NOT_ENOUGH", "BAD_SUM", "DAY_CLOSED", "REASON_REQUIRED", "NAME_REQUIRED", "PERSON_REQUIRED", "ALREADY_DECIDED", "REOPEN_DECIDED", "BAD_QTY", "NO_ACCESS"])
    if (m.includes(k)) return { key: k, hint };
  return { key: "save", hint };
}
