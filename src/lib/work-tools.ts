import type { SupabaseClient } from "@supabase/supabase-js";

// =====================================================================
// Paso 7.6g · Inventario → Herramientas de trabajo (todos los módulos)
//   Quién tiene cada herramienta, en qué condición está y dónde está guardada (bodega/van · pasillo · anaquel · casilla),
//   con la línea de tiempo de todo lo que le pasó. Nada se borra.
//   Cambios SOLO por las funciones de la base de datos: tool_save, tool_move, tool_confirm, tool_set_condition, tool_archive.
// =====================================================================
export type ToolCondition = "good" | "needs_maintenance" | "failing" | "in_repair" | "repaired" | "parts_only" | "lost";
export const CONDITIONS: ToolCondition[] = ["good", "needs_maintenance", "failing", "in_repair", "repaired", "parts_only", "lost"];
// Color de cada condición (punto + texto); las tarjetas siguen blancas
export const COND_META: Record<ToolCondition, { color: string; bg: string }> = {
  good: { color: "#15803d", bg: "#ecfdf3" },
  needs_maintenance: { color: "#b45309", bg: "#fff7ed" },
  failing: { color: "#be123c", bg: "#fff1f2" },
  in_repair: { color: "#4f46e5", bg: "#eef2ff" },
  repaired: { color: "#0f766e", bg: "#e9f7f4" },
  parts_only: { color: "#64748b", bg: "#f1f5f9" },
  lost: { color: "#7f1d1d", bg: "#fef2f2" },
};
// Estas necesitan atención (salen en el filtro "Con problemas")
export const NEEDS_ATTENTION: ToolCondition[] = ["needs_maintenance", "failing", "in_repair", "lost"];

export type ToolPhoto = { url: string; path: string };
export type HolderKind = "location" | "member" | "person";
export type WorkTool = {
  id: string; company_id: string; name: string; category: string | null; brand: string | null; model: string | null; serial: string | null;
  barcode: string | null; purchase_date: string | null; purchase_cost: number | null; notes: string | null; photos: ToolPhoto[];
  condition: ToolCondition; holder_kind: HolderKind; location_id: string | null; spot_aisle: string | null; spot_shelf: string | null; spot_bin: string | null;
  holder_user_id: string | null; holder_name: string | null; holder_phone: string | null; since: string;
  is_active: boolean; archived_reason: string | null; created_at: string; updated_at: string;
};
export type ToolEvent = {
  id: string; tool_id: string; kind: string; from_label: string | null; to_label: string | null; from_user_id: string | null; to_user_id: string | null;
  condition: string | null; note: string | null; photo_url: string | null;
  confirm_status: "pending" | "ok" | "disputed" | "missed" | null; confirm_condition: string | null; confirm_note: string | null;
  confirmed_at: string | null; confirmed_by_name: string | null; actor_name: string | null; created_at: string;
};
export type ToolLoc = { id: string; name: string; kind: "warehouse" | "van"; assigned_user_id: string | null };
export type ToolPerson = { user_id: string; full_name: string; role: string };
export type ToolsData = { tools: WorkTool[]; locations: ToolLoc[]; team: ToolPerson[]; pending: ToolEvent[]; needsSql: boolean };

const normTool = (x: WorkTool): WorkTool => ({
  ...x, photos: Array.isArray(x.photos) ? x.photos : [], purchase_cost: x.purchase_cost == null ? null : Number(x.purchase_cost),
});

// Oficina (dueño, manager, oficina): todas las herramientas, ubicaciones y equipo
export async function loadTools(sb: SupabaseClient, companyId: string): Promise<ToolsData> {
  const [w, l, tm, p] = await Promise.all([
    sb.from("work_tools").select("*").eq("company_id", companyId).order("name").limit(5000),
    sb.from("inventory_locations").select("id, name, kind, assigned_user_id").eq("company_id", companyId).eq("is_active", true).order("is_default", { ascending: false }).order("name"),
    sb.rpc("tool_team", { p_company: companyId }),
    sb.from("work_tool_events").select("*").eq("company_id", companyId).in("confirm_status", ["pending", "disputed"]).order("created_at", { ascending: false }).limit(500),
  ]);
  if (w.error) return { tools: [], locations: [], team: [], pending: [], needsSql: true };
  return {
    tools: ((w.data ?? []) as WorkTool[]).map(normTool),
    locations: (l.data ?? []) as ToolLoc[],
    team: (tm.error ? [] : tm.data ?? []) as ToolPerson[],
    pending: (p.error ? [] : p.data ?? []) as ToolEvent[],
    needsSql: false,
  };
}

export async function loadTool(sb: SupabaseClient, companyId: string, id: string): Promise<{ tool: WorkTool | null; events: ToolEvent[]; needsSql: boolean }> {
  const [w, e] = await Promise.all([
    sb.from("work_tools").select("*").eq("company_id", companyId).eq("id", id).maybeSingle(),
    sb.from("work_tool_events").select("*").eq("tool_id", id).order("created_at", { ascending: false }).limit(500),
  ]);
  if (w.error) return { tool: null, events: [], needsSql: toolError(w.error).key === "sql" };
  return { tool: w.data ? normTool(w.data as WorkTool) : null, events: (e.data ?? []) as ToolEvent[], needsSql: false };
}

// Colaborador: lo que tiene él y las entregas que le falta confirmar (sin costos)
export type MyTools = { tools: WorkTool[]; pending: ToolEvent[]; events: ToolEvent[]; team: ToolPerson[]; locations: ToolLoc[]; needsSql: boolean };
export async function loadMyTools(sb: SupabaseClient, companyId: string, userId: string): Promise<MyTools> {
  const [w, tm, pl] = await Promise.all([
    sb.from("work_tools").select("*").eq("company_id", companyId).eq("holder_user_id", userId).eq("is_active", true).order("name"),
    sb.rpc("tool_team", { p_company: companyId }),
    // Paso 7.6g2: bodegas y vans para regresar la herramienta (el colaborador no lee inventory_locations)
    sb.rpc("tool_places", { p_company: companyId }),
  ]);
  if (w.error) return { tools: [], pending: [], events: [], team: [], locations: [], needsSql: toolError(w.error).key === "sql" };
  const tools = ((w.data ?? []) as WorkTool[]).map((x) => ({ ...normTool(x), purchase_cost: null }));
  // La historia de lo que tiene él (para ver de dónde vino y cómo llegó)
  const ev = tools.length
    ? await sb.from("work_tool_events").select("*").in("tool_id", tools.map((x) => x.id)).order("created_at", { ascending: false }).limit(400)
    : { data: [] };
  const events = (ev.data ?? []) as ToolEvent[];
  return {
    tools, events, team: (tm.error ? [] : tm.data ?? []) as ToolPerson[], locations: (pl.error ? [] : pl.data ?? []) as ToolLoc[], needsSql: false,
    pending: events.filter((e) => e.confirm_status === "pending" && e.to_user_id === userId),
  };
}

// Para el atajo de Mis trabajos: null = no tiene herramientas ni entregas; si no, cuántas le falta confirmar
export async function myToolsBadge(sb: SupabaseClient, companyId: string, userId: string): Promise<number | null> {
  const [w, p] = await Promise.all([
    sb.from("work_tools").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("holder_user_id", userId).eq("is_active", true),
    sb.from("work_tool_events").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("to_user_id", userId).eq("confirm_status", "pending"),
  ]);
  if (w.error || p.error) return null;
  if (!w.count && !p.count) return null;
  return p.count ?? 0;
}

// Historial del jefe de cada van / carro
export type LocLead = { id: string; user_id: string | null; user_name: string | null; started_at: string; ended_at: string | null; changed_by_name: string | null };
export async function loadLocationLeads(sb: SupabaseClient, locationId: string): Promise<LocLead[]> {
  const { data, error } = await sb.from("inventory_location_leads").select("id, user_id, user_name, started_at, ended_at, changed_by_name")
    .eq("location_id", locationId).order("started_at", { ascending: false }).limit(50);
  return error ? [] : ((data ?? []) as LocLead[]);
}
export async function loadToolsAt(sb: SupabaseClient, companyId: string, locationId: string): Promise<WorkTool[]> {
  const { data, error } = await sb.from("work_tools").select("*").eq("company_id", companyId).eq("location_id", locationId).eq("is_active", true).order("name");
  return error ? [] : ((data ?? []) as WorkTool[]).map(normTool);
}

export const usdOrDash = (v: number | null) => (v == null ? null : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(v));
export const spotText =(t: Pick<WorkTool, "spot_aisle" | "spot_shelf" | "spot_bin">) => [t.spot_aisle, t.spot_shelf, t.spot_bin].filter(Boolean).join(" · ");

export function toolError(e: { message?: string; code?: string; hint?: string } | null | undefined): { key: string; hint: string } {
  const m = `${e?.message ?? ""}`;
  const hint = e?.hint ?? "";
  if (!e) return { key: "save", hint };
  if (e.code === "42P01" || e.code === "PGRST202" || e.code === "PGRST205" || /does not exist|Could not find/.test(m)) return { key: "sql", hint };
  for (const k of ["NAME_REQUIRED", "BARCODE_EXISTS", "PHOTO_LIMIT", "LOCATION_REQUIRED", "PERSON_REQUIRED", "SAME_HOLDER", "REASON_REQUIRED", "ALREADY_DONE", "ARCHIVED", "BAD_CONDITION", "NO_ACCESS"])
    if (m.includes(k)) return { key: k, hint };
  return { key: "save", hint };
}
