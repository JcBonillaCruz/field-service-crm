// =====================================================================
// Paso C.5 · Órdenes de cambio (pantalla 7 del diseño aprobado)
// Una orden de cambio es una cotización de siempre (misma plantilla PDF, mismo enlace para firmar)
// con sales_docs.change_order lleno y ligada al proyecto (construction_project_id).
// Solo las FIRMADAS se suman al contrato (lo hace _construction_co_apply en la base de datos, una vez).
// =====================================================================
import { newId } from "@/lib/construction";

export type CoKind = "material" | "labor" | "sub";
export const CO_KINDS: CoKind[] = ["material", "labor", "sub"];
export const CO_KIND_STYLE: Record<CoKind, { bd: string; fg: string }> = {
  material: { bd: "#14a39a", fg: "#0f766e" }, labor: { bd: "#60a5fa", fg: "#1d4ed8" }, sub: { bd: "#c4b5fd", fg: "#6d28d9" },
};
export type CoBilling = "next" | "separate" | "spread";
export const CO_BILLING: CoBilling[] = ["next", "separate", "spread"];

export type CoLine = { id: string; name: string; kind: CoKind; qty: number; rate: number };
export type CoDetail = { id: string; label: string; value: string };
export type CoOption = { id: string; title: string; desc: string; price: number; pick: boolean };
export type CoCost = { id: string; label: string; amount: number };
export type ChangeOrder = {
  v: 1; title: string; description: string; stage_id: string | null; stage_name: string; details: CoDetail[]; options: CoOption[];
  chosen: string | null; billing: CoBilling; extra_days: number; lines: CoLine[];
  applied_at?: string | null; invoice_id?: string | null;
};

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const lineAmount = (l: Pick<CoLine, "qty" | "rate">) => r2(num(l.qty) * num(l.rate));
export const linesTotal = (ls: CoLine[]) => r2(ls.reduce((a, l) => a + lineAmount(l), 0));

export const blankLine = (kind: CoKind = "material"): CoLine => ({ id: newId(), name: "", kind, qty: 1, rate: 0 });
export const blankChangeOrder = (): ChangeOrder => ({
  v: 1, title: "", description: "", stage_id: null, stage_name: "", details: [], options: [], chosen: null, billing: "next", extra_days: 0, lines: [blankLine()],
});

export function normalizeCo(raw: unknown): ChangeOrder | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const arr = (x: unknown) => (Array.isArray(x) ? (x as Record<string, unknown>[]) : []);
  return {
    v: 1, title: String(r.title ?? ""), description: String(r.description ?? ""), stage_id: r.stage_id ? String(r.stage_id) : null, stage_name: String(r.stage_name ?? ""),
    details: arr(r.details).map((d) => ({ id: String(d.id || newId()), label: String(d.label ?? ""), value: String(d.value ?? "") })),
    options: arr(r.options).map((o) => ({ id: String(o.id || newId()), title: String(o.title ?? ""), desc: String(o.desc ?? ""), price: Math.max(0, num(o.price)), pick: Boolean(o.pick) })),
    chosen: r.chosen ? String(r.chosen) : null,
    billing: (CO_BILLING as string[]).includes(String(r.billing)) ? (r.billing as CoBilling) : "next",
    extra_days: Math.max(0, Math.round(num(r.extra_days))),
    lines: arr(r.lines).map((l) => ({ id: String(l.id || newId()), name: String(l.name ?? ""), kind: (CO_KINDS as string[]).includes(String(l.kind)) ? (l.kind as CoKind) : "material", qty: num(l.qty), rate: num(l.rate) })),
    applied_at: r.applied_at ? String(r.applied_at) : null, invoice_id: r.invoice_id ? String(r.invoice_id) : null,
  };
}
export const isChangeOrder = (doc: { change_order?: unknown } | null | undefined) => Boolean(doc && doc.change_order && typeof doc.change_order === "object");

// CO-0001, CO-0002… por compañía
export const coNumber = (n: number) => `CO-${String(n).padStart(4, "0")}`;
export function nextCoNumber(existing: string[]) {
  const max = existing.reduce((m, s) => { const k = Number(/^CO-(\d+)$/.exec(s)?.[1] ?? 0); return k > m ? k : m; }, 0);
  return coNumber(max + 1);
}

// Estado que se ve en la app
export type CoState = "draft" | "waiting" | "signed" | "declined" | "void";
export function coState(status: string): CoState {
  if (["accepted", "invoiced", "paid"].includes(status)) return "signed";
  if (status === "declined") return "declined";
  if (status === "void") return "void";
  if (["sent", "viewed"].includes(status)) return "waiting";
  return "draft";
}
export const CO_STATE_TONE: Record<CoState, "green" | "orange" | "gray" | "red" | "teal"> = {
  draft: "gray", waiting: "orange", signed: "green", declined: "red", void: "gray",
};

// ---------- Lo que ve el cliente (pantalla, enlace y PDF) ----------
type Lang = "en" | "es";
const TX = {
  en: {
    title: "CHANGE ORDER", stage: "Stage affected", details: "Selections", options: "Options to choose from", chosen: "Selected", pick: "Choose one option when you sign. The one you choose becomes this change order.",
    billing: { next: "Added to the next progress payment", separate: "Billed on its own invoice once signed", spread: "Spread over the remaining payments" },
    days: (n: number) => `Adds ${n} day${n === 1 ? "" : "s"} to the schedule`, contract: "Only signed change orders are added to the contract.",
  },
  es: {
    title: "ORDEN DE CAMBIO", stage: "Etapa afectada", details: "Lo que escogió", options: "Opciones para escoger", chosen: "Elegida", pick: "Escoja una opción al firmar. La que elija se vuelve esta orden de cambio.",
    billing: { next: "Se suma al siguiente pago de avance", separate: "Se cobra en su propia factura al firmar", spread: "Se reparte en los pagos que faltan" },
    days: (n: number) => `Agrega ${n} día${n === 1 ? "" : "s"} al calendario`, contract: "Solo las órdenes firmadas se suman al contrato.",
  },
};
export function coView(raw: unknown, lang: Lang) {
  const c = normalizeCo(raw); if (!c) return null;
  const T = TX[lang];
  const chosen = c.chosen ?? c.options.find((o) => o.pick)?.id ?? null;
  return {
    T, title: T.title, name: c.title, description: c.description, stage: c.stage_name ? `${T.stage}: ${c.stage_name}` : "",
    details: c.details.filter((d) => d.label.trim() || d.value.trim()),
    options: c.options.map((o, i) => ({ ...o, letter: String.fromCharCode(65 + i), on: o.id === chosen })),
    notes: [T.billing[c.billing], c.extra_days > 0 ? T.days(c.extra_days) : "", T.contract].filter(Boolean),
  };
}
