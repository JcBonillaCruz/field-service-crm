// =====================================================================
// Paso C.9 · Fábrica de gabinetes (solo empresas con giro "Cabinet making")
//   Orden = trabajo de gabinetes para un dueño de casa o un contratista (con su PO).
//   Fabrica e instala, o solo fabrica (entrega / recoge el cliente).
//   Estaciones: medidas → diseño → corte → ensamble → acabado → listo → instalación/entrega → terminada.
//   No se corta sin el diseño aprobado con firma del cliente (la base de datos también lo impide).
// =====================================================================

import { diffDays } from "@/lib/construction-projects";

export const isCabinetShop = (industry: string | null | undefined) => /cabinet/i.test(industry ?? "");

export const STATIONS = ["measure", "design", "cutting", "assembly", "finish", "ready", "handoff", "done"] as const;
export type Station = (typeof STATIONS)[number];
export const FULFILLMENT = ["install", "delivery", "pickup"] as const;
export type Fulfillment = (typeof FULFILLMENT)[number];
export const DESIGN_STATUS = ["pending", "sent", "changes", "approved"] as const;
export type DesignStatus = (typeof DESIGN_STATUS)[number];
export const CUT_INDEX = 2; // desde "cutting" hace falta el diseño aprobado

// Color de cada estación (franja delgada y puntito; las tarjetas siguen blancas)
export const STATION_COLOR: Record<Station, string> = {
  measure: "#64748b", design: "#7c3aed", cutting: "#c2410c", assembly: "#b45309", finish: "#0e7490", ready: "#0f766e", handoff: "#2563eb", done: "#059669",
};
// Ícono de línea por estación (24 px)
export const STATION_ICON: Record<Station, string> = {
  measure: "M3 17 17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2",
  design: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4M4 4h6M4 8h3",
  cutting: "M6 6a3 3 0 1 0 0 .01M6 18a3 3 0 1 0 0 .01M8.5 7.5 20 18M8.5 16.5 20 6",
  assembly: "M4 7h16v13H4zM4 12h16M10 7v13M8 3h8v4H8z",
  finish: "M7 3h10v6H7zM12 9v4M9 13h6l-1 8h-4z",
  ready: "m5 12 5 5 9-10",
  handoff: "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01",
  done: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 12l3 3 5-6",
};
export const DESIGN_COLOR: Record<DesignStatus, "gray" | "orange" | "red" | "green"> = { pending: "gray", sent: "orange", changes: "red", approved: "green" };

export type Measure = { id: string; area: string; width: string; height: string; depth: string; note: string };
export type Specs = { wood: string; door: string; finish: string; color: string; hardware: string; countertop: string };
export const SPEC_KEYS = ["wood", "door", "finish", "color", "hardware", "countertop"] as const;
export type StationLog = { s: Station; from?: Station; at: string; by: string };

export type CabinetOrder = {
  id: string; number: number; title: string; customer_id: string | null; customer_name: string; project_id: string | null;
  address: string; po_number: string; fulfillment: Fulfillment; station: Station; rush: boolean;
  promised_date: string | null; measure_date: string | null; measured_by: string;
  measurements: Measure[]; specs: Specs; design_status: DesignStatus; design_notes: string;
  approved_name: string; approved_at: string | null; approved_sig: string;
  price: number; notes: string; station_log: StationLog[]; done_on: string | null; created_at: string; updated_at: string;
};
export const ORDER_COLS = "id, number, title, customer_id, project_id, address, po_number, fulfillment, station, rush, promised_date, measure_date, measured_by, measurements, specs, design_status, design_notes, approved_name, approved_at, approved_sig, price, notes, station_log, done_on, created_at, updated_at";
// Para listas (sin firma ni medidas)
export const ORDER_LIST_COLS = "id, number, title, customer_id, project_id, address, po_number, fulfillment, station, rush, promised_date, design_status, price, station_log, done_on, created_at, updated_at";

const str = (v: unknown) => (v == null ? "" : String(v));
const day = (v: unknown) => (v ? String(v).slice(0, 10) : null);
const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
export const mid = () => Math.random().toString(36).slice(2, 10);

export function normalizeSpecs(v: unknown): Specs {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { wood: str(o.wood), door: str(o.door), finish: str(o.finish), color: str(o.color), hardware: str(o.hardware), countertop: str(o.countertop) };
}
export function normalizeOrder(r: Record<string, unknown>, customerName = ""): CabinetOrder {
  return {
    id: str(r.id), number: Number(r.number) || 0, title: str(r.title), customer_id: r.customer_id ? str(r.customer_id) : null,
    customer_name: customerName || str(r.customer_name), project_id: r.project_id ? str(r.project_id) : null,
    address: str(r.address), po_number: str(r.po_number), fulfillment: pick(r.fulfillment, FULFILLMENT, "install"),
    station: pick(r.station, STATIONS, "measure"), rush: Boolean(r.rush),
    promised_date: day(r.promised_date), measure_date: day(r.measure_date), measured_by: str(r.measured_by),
    measurements: (Array.isArray(r.measurements) ? r.measurements as Record<string, unknown>[] : []).map((m) => ({
      id: str(m.id) || mid(), area: str(m.area), width: str(m.width), height: str(m.height), depth: str(m.depth), note: str(m.note) })),
    specs: normalizeSpecs(r.specs), design_status: pick(r.design_status, DESIGN_STATUS, "pending"), design_notes: str(r.design_notes),
    approved_name: str(r.approved_name), approved_at: r.approved_at ? str(r.approved_at) : null, approved_sig: str(r.approved_sig),
    price: Number(r.price) || 0, notes: str(r.notes),
    station_log: (Array.isArray(r.station_log) ? r.station_log as Record<string, unknown>[] : []).map((x) => ({
      s: pick(x.s, STATIONS, "measure"), from: x.from ? pick(x.from, STATIONS, "measure") : undefined, at: str(x.at), by: str(x.by) })),
    done_on: day(r.done_on), created_at: str(r.created_at), updated_at: str(r.updated_at),
  };
}
export const orderCode = (n: number) => `CAB-${String(n).padStart(4, "0")}`;
export const stationIndex = (s: Station) => STATIONS.indexOf(s);
export const needsApproval = (s: Station) => stationIndex(s) >= CUT_INDEX;

// Atraso: días pasados de la fecha prometida (solo órdenes sin terminar)
export function lateDays(o: Pick<CabinetOrder, "station" | "promised_date">, today: string) {
  if (o.station === "done" || !o.promised_date) return 0;
  return Math.max(0, diffDays(o.promised_date, today));
}
// "late" = pasó la fecha · "soon" = faltan 0–3 días · "ok"
export function dueState(o: Pick<CabinetOrder, "station" | "promised_date">, today: string): "late" | "soon" | "ok" | "none" {
  if (o.station === "done" || !o.promised_date) return "none";
  const left = diffDays(today, o.promised_date);
  return left < 0 ? "late" : left <= 3 ? "soon" : "ok";
}
// Avance por estación (para la barrita de la tarjeta)
export const stationPct = (s: Station) => Math.round((stationIndex(s) / (STATIONS.length - 1)) * 100);

// Material de la orden
export type OrderMaterial = { id: string; item_id: string | null; name: string; unit: string; qty: number; unit_cost: number; used_qty: number; position: number };
export const MAT_COLS = "id, item_id, name, unit, qty, unit_cost, used_qty, position";
export const normalizeMaterial = (r: Record<string, unknown>): OrderMaterial => ({
  id: str(r.id), item_id: r.item_id ? str(r.item_id) : null, name: str(r.name), unit: str(r.unit),
  qty: Number(r.qty) || 0, unit_cost: Number(r.unit_cost) || 0, used_qty: Number(r.used_qty) || 0, position: Number(r.position) || 0,
});
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const materialCost = (m: OrderMaterial[]) => r2(m.reduce((a, x) => a + x.qty * x.unit_cost, 0));
