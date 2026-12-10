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
// Paso C.9b: íconos de estación de dos tonos (relleno suave + línea), mismos trazos en todas partes
//   Medidas = cinta métrica · Diseño = plano · Corte = disco de sierra · Ensamble = gabinete de 2 puertas
//   Acabado = rodillo · Listo = caja empacada · Instalación/entrega = camión · Terminada = palomita
export const STATION_ART: Record<Station, { fill: string; line: string }> = {
  measure: { fill: "M3.5 10a5.5 5.5 0 1 0 11 0 5.5 5.5 0 1 0-11 0z",
    line: "M9 15.5a5.5 5.5 0 1 1 5.5-5.5v2.5h6.5v3zM9 8.5v3M7.5 10h3M17.5 12.5v1.6" },
  design: { fill: "M4 4h16v16H4z", line: "M4 4h16v16H4zM4 10h6V4M14 20v-6h6M10 14h4M17 7.5h.01" },
  cutting: { fill: "M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z",
    line: "M12 3l1.8 2.4 2.9-.8.5 3 2.8 1.2-1.4 2.6 1.4 2.6-2.8 1.2-.5 3-2.9-.8L12 21l-1.8-2.4-2.9.8-.5-3-2.8-1.2L5.4 12 4 9.4l2.8-1.2.5-3 2.9.8zM12 14.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z" },
  assembly: { fill: "M4 4.5h16v15H4z", line: "M4 4.5h16v15H4zM12 4.5v15M9.5 10.5v3M14.5 10.5v3M5.5 19.5v1.5M18.5 19.5v1.5" },
  finish: { fill: "M3.5 4h13v5h-13z", line: "M3.5 4h13v5h-13zM16.5 6.5h3V12H11v3M10 15h2v6h-2z" },
  ready: { fill: "M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z", line: "M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5zM3.5 7.5 12 12l8.5-4.5M12 12v9M7.8 5.3l8.4 4.5" },
  handoff: { fill: "M2.5 6h11v10h-11z", line: "M2.5 6h11v10h-11zM13.5 9.5H18l3 3.5V16h-7.5M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" },
  done: { fill: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", line: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.3l2.8 2.8 5.4-5.5" },
};
export const STATION_ICON: Record<Station, string> = Object.fromEntries(STATIONS.map((x) => [x, STATION_ART[x].line])) as Record<Station, string>;
export const DESIGN_COLOR: Record<DesignStatus, "gray" | "orange" | "red" | "green"> = { pending: "gray", sent: "orange", changes: "red", approved: "green" };

export type Measure = { id: string; area: string; width: string; height: string; depth: string; note: string };
export type Specs = { wood: string; door: string; finish: string; color: string; hardware: string; countertop: string };
export const SPEC_KEYS = ["wood", "door", "finish", "color", "hardware", "countertop"] as const;
export type StationLog = { s: Station; from?: Station; at: string; by: string };

export type CabinetOrder = {
  id: string; number: number; code: string; title: string; customer_id: string | null; customer_name: string; project_id: string | null;
  address: string; po_number: string; fulfillment: Fulfillment; station: Station; rush: boolean;
  promised_date: string | null; start_date: string | null; measure_date: string | null; measured_by: string;
  measurements: Measure[]; specs: Specs; design_status: DesignStatus; design_notes: string;
  approved_name: string; approved_at: string | null; approved_sig: string;
  price: number; notes: string; station_log: StationLog[]; done_on: string | null; created_at: string; updated_at: string;
  // Paso C.9b: diseño enviado al cliente por enlace
  share_token: string; design_show_price: boolean; design_sent_at: string | null; design_sent_to: string; design_sent_via: string;
  design_viewed_at: string | null; design_signed_via: "in_person" | "link" | null; design_change_note: string; design_change_at: string | null;
  est_cost: number; initial_expense_id: string | null; // Paso C.10c: costo de material inicial (su gasto en Gastos)
};
export const ORDER_COLS = "id, number, code, title, customer_id, project_id, address, po_number, fulfillment, station, rush, promised_date, start_date, measure_date, measured_by, measurements, specs, design_status, design_notes, approved_name, approved_at, approved_sig, price, notes, station_log, done_on, created_at, updated_at, share_token, design_show_price, design_sent_at, design_sent_to, design_sent_via, design_viewed_at, design_signed_via, design_change_note, design_change_at, est_cost, initial_expense_id";
// Para listas (sin firma ni medidas)
export const ORDER_LIST_COLS = "id, number, code, title, customer_id, project_id, address, po_number, fulfillment, station, rush, promised_date, design_status, price, station_log, done_on, created_at, updated_at";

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
    id: str(r.id), number: Number(r.number) || 0, code: str(r.code) || orderCode(Number(r.number) || 0), title: str(r.title), customer_id: r.customer_id ? str(r.customer_id) : null,
    customer_name: customerName || str(r.customer_name), project_id: r.project_id ? str(r.project_id) : null,
    address: str(r.address), po_number: str(r.po_number), fulfillment: pick(r.fulfillment, FULFILLMENT, "install"),
    station: pick(r.station, STATIONS, "measure"), rush: Boolean(r.rush),
    promised_date: day(r.promised_date), start_date: day(r.start_date), measure_date: day(r.measure_date), measured_by: str(r.measured_by),
    measurements: (Array.isArray(r.measurements) ? r.measurements as Record<string, unknown>[] : []).map((m) => ({
      id: str(m.id) || mid(), area: str(m.area), width: str(m.width), height: str(m.height), depth: str(m.depth), note: str(m.note) })),
    specs: normalizeSpecs(r.specs), design_status: pick(r.design_status, DESIGN_STATUS, "pending"), design_notes: str(r.design_notes),
    approved_name: str(r.approved_name), approved_at: r.approved_at ? str(r.approved_at) : null, approved_sig: str(r.approved_sig),
    price: Number(r.price) || 0, notes: str(r.notes),
    station_log: (Array.isArray(r.station_log) ? r.station_log as Record<string, unknown>[] : []).map((x) => ({
      s: pick(x.s, STATIONS, "measure"), from: x.from ? pick(x.from, STATIONS, "measure") : undefined, at: str(x.at), by: str(x.by) })),
    done_on: day(r.done_on), created_at: str(r.created_at), updated_at: str(r.updated_at),
    share_token: str(r.share_token), design_show_price: r.design_show_price !== false, design_sent_at: r.design_sent_at ? str(r.design_sent_at) : null,
    design_sent_to: str(r.design_sent_to), design_sent_via: str(r.design_sent_via), design_viewed_at: r.design_viewed_at ? str(r.design_viewed_at) : null,
    design_signed_via: r.design_signed_via === "link" ? "link" : r.design_signed_via === "in_person" ? "in_person" : null,
    design_change_note: str(r.design_change_note), design_change_at: r.design_change_at ? str(r.design_change_at) : null,
    est_cost: Number(r.est_cost) || 0, initial_expense_id: r.initial_expense_id ? str(r.initial_expense_id) : null,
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
export type OrderMaterial = { id: string; item_id: string | null; name: string; unit: string; qty: number; unit_cost: number; used_qty: number; position: number; kind: "initial" | "new"; expense_id: string | null; vendor: string };
export const MAT_COLS = "id, item_id, name, unit, qty, unit_cost, used_qty, position, kind, expense_id, vendor";
export const normalizeMaterial = (r: Record<string, unknown>): OrderMaterial => ({
  id: str(r.id), item_id: r.item_id ? str(r.item_id) : null, name: str(r.name), unit: str(r.unit),
  qty: Number(r.qty) || 0, unit_cost: Number(r.unit_cost) || 0, used_qty: Number(r.used_qty) || 0, position: Number(r.position) || 0,
  kind: r.kind === "initial" ? "initial" : "new", expense_id: r.expense_id ? str(r.expense_id) : null, vendor: str(r.vendor),
});
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const materialCost = (m: OrderMaterial[]) => r2(m.reduce((a, x) => a + x.qty * x.unit_cost, 0));
// Paso C.10h: lo que suma aparte de Gastos = solo el material del inventario (lo escrito a mano "nuevo" ya tiene su gasto; "inicial" va dentro del costo inicial)
export const inventoryCost = (m: OrderMaterial[]) => r2(m.filter((x) => x.item_id).reduce((a, x) => a + x.qty * x.unit_cost, 0));
export const initialDetailed = (m: OrderMaterial[]) => r2(m.filter((x) => !x.item_id && x.kind === "initial").reduce((a, x) => a + x.qty * x.unit_cost, 0));

// Paso C.9b · Enlace público del diseño (/design/<token>)
export const designUrl = (token: string) => `${typeof window !== "undefined" ? window.location.origin : ""}/design/${token}`;
export function designTextMessage(lang: "en" | "es", v: { customer: string; company: string; code: string; url: string }) {
  const first = v.customer.split(/\s+/)[0] || v.customer;
  return lang === "es"
    ? `Hola ${first}, le compartimos el diseño de sus gabinetes (${v.code}) de ${v.company}. Revíselo y fírmelo aquí: ${v.url}`
    : `Hi ${first}, here is the design for your cabinets (${v.code}) from ${v.company}. Please review and sign it here: ${v.url}`;
}
export function designEmailText(lang: "en" | "es", v: { customer: string; company: string; code: string; title: string }) {
  const first = v.customer.split(/\s+/)[0] || v.customer;
  return lang === "es"
    ? { subject: `Diseño de sus gabinetes ${v.code} - ${v.company}`,
        body: `Hola ${first},\n\nLe compartimos el diseño de sus gabinetes (${v.title}) con las medidas, el material, el acabado y los planos.\n\nRevíselo con calma. Si todo está bien, fírmelo desde el enlace; si quiere algún cambio, escríbanos ahí mismo.\n\n{link}\n\nGracias,\n${v.company}` }
    : { subject: `Your cabinet design ${v.code} - ${v.company}`,
        body: `Hi ${first},\n\nHere is the design for your cabinets (${v.title}) with the measurements, material, finish and plans.\n\nPlease review it. If everything looks good, sign it from the link; if you'd like any changes, let us know right there.\n\n{link}\n\nThank you,\n${v.company}` };
}
