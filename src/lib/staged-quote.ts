// =====================================================================
// Paso C.4 · Cotización POR ETAPAS (módulo Construcción · pantallas 3 y 5 del diseño aprobado)
// La cotización es la de siempre (sales_docs + sales_lines → misma plantilla PDF). Además guarda:
//   sales_docs.staged  = plantilla, inicio planeado, etapas (incluye / no incluye / cantidades / quién /
//                        días / % avance / precio) y el calendario de pagos (cada pago: % y qué lo libera).
//   construction_quote_costs.data = lo interno "Solo tú" por etapa: mano de obra, materiales, subcontratistas.
// Las partidas (sales_lines) se escriben solas: una por etapa. Al aceptar y firmar → proyecto + factura del Pago 1.
// =====================================================================
import type { SalesLine } from "@/lib/sales";
import { TEMPLATE_KINDS, TemplateKind, TemplatePayment, TemplateStage, WHO, Who, newId } from "@/lib/construction";
import { normalizeProject, paymentRows } from "@/lib/construction-projects";

export type ScopeRow = { t: string; q: string };
export type QStage = TemplateStage & { price: number; scope: ScopeRow[] };
export type Staged = {
  v: 1; template_id: string | null; kind: TemplateKind; start_date: string | null; auto_project: boolean;
  stages: QStage[]; payments: TemplatePayment[];
};
export type Material = { id: string; item_id: string | null; name: string; qty: number; cost: number };
export type SubRow = { id: string; name: string; trade: string; quote_no: string; cost: number; markup: number };
export type StageCost = { labor: number; materials: Material[]; subs: SubRow[] };
export type QuoteCosts = { stages: Record<string, StageCost> };

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
export const round2 = (n: number) => Math.round(n * 100) / 100;
const isDay = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

// El dueño o "por definir": sin precio y no frena ningún pago
export const unpriced = (w: Who) => w === "owner" || w === "tbd";
export const stagePrice = (s: QStage) => (unpriced(s.who) ? 0 : round2(Math.max(0, num(s.price))));

export const blankQStage = (): QStage => ({ id: newId(), name: "", includes: "", excludes: "", who: "us", days: 1, weight: 0, price: 0, scope: [] });

export function stagesFromTemplate(stages: TemplateStage[], payments: TemplatePayment[]) {
  const map = new Map<string, string>();
  const st: QStage[] = stages.map((s) => { const id = newId(); map.set(s.id, id); return { ...s, id, price: 0, scope: [] }; });
  const pays: TemplatePayment[] = payments.map((p) => {
    const sid = p.stage_id ? map.get(p.stage_id) ?? null : null;
    return { id: newId(), percent: p.percent, trigger: p.trigger === "stage" && sid ? "stage" : "sign", stage_id: p.trigger === "stage" ? sid : null };
  });
  return { stages: st, payments: pays };
}

export function normalizeStaged(v: unknown): Staged | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (!Array.isArray(r.stages)) return null;
  const stages: QStage[] = (r.stages as Record<string, unknown>[]).map((s) => ({
    id: String(s.id || newId()), name: String(s.name ?? ""), includes: String(s.includes ?? ""), excludes: String(s.excludes ?? ""),
    who: (WHO as readonly string[]).includes(String(s.who)) ? (s.who as Who) : "us",
    days: Math.max(1, Math.round(num(s.days)) || 1), weight: Math.max(0, num(s.weight)), price: Math.max(0, num(s.price)),
    scope: (Array.isArray(s.scope) ? s.scope as Record<string, unknown>[] : []).map((x) => ({ t: String(x.t ?? ""), q: String(x.q ?? "") })),
  }));
  const ids = new Set(stages.map((s) => s.id));
  const payments: TemplatePayment[] = (Array.isArray(r.payments) ? r.payments as Record<string, unknown>[] : []).map((p) => {
    const sid = p.stage_id ? String(p.stage_id) : null;
    const trig = p.trigger === "stage" && sid && ids.has(sid) ? "stage" : "sign";
    return { id: String(p.id || newId()), percent: Math.max(0, num(p.percent)), trigger: trig as "sign" | "stage", stage_id: trig === "stage" ? sid : null };
  });
  return {
    v: 1, template_id: r.template_id ? String(r.template_id) : null,
    kind: (TEMPLATE_KINDS as readonly string[]).includes(String(r.kind)) ? (r.kind as TemplateKind) : "remodeling",
    start_date: isDay(r.start_date) ? String(r.start_date) : null, auto_project: r.auto_project !== false, stages, payments,
  };
}

export function normalizeCosts(v: unknown): QuoteCosts {
  const out: QuoteCosts = { stages: {} };
  const st = v && typeof v === "object" ? (v as { stages?: Record<string, Record<string, unknown>> }).stages : null;
  if (!st || typeof st !== "object") return out;
  for (const [k, c] of Object.entries(st)) {
    out.stages[k] = {
      labor: Math.max(0, num(c?.labor)),
      materials: (Array.isArray(c?.materials) ? c.materials as Record<string, unknown>[] : []).map((m) => ({ id: String(m.id || newId()), item_id: m.item_id ? String(m.item_id) : null, name: String(m.name ?? ""), qty: Math.max(0, num(m.qty)), cost: Math.max(0, num(m.cost)) })),
      subs: (Array.isArray(c?.subs) ? c.subs as Record<string, unknown>[] : []).map((s) => ({ id: String(s.id || newId()), name: String(s.name ?? ""), trade: String(s.trade ?? ""), quote_no: String(s.quote_no ?? ""), cost: Math.max(0, num(s.cost)), markup: Math.max(0, num(s.markup)) })),
    };
  }
  return out;
}
export const emptyCost = (): StageCost => ({ labor: 0, materials: [], subs: [] });
export const subToClient = (s: SubRow) => round2(s.cost * (1 + s.markup / 100));
export function stageCostTotals(c: StageCost | undefined) {
  if (!c) return { labor: 0, materials: 0, subs: 0, subsClient: 0, total: 0 };
  const materials = round2(c.materials.reduce((a, m) => a + m.qty * m.cost, 0));
  const subs = round2(c.subs.reduce((a, s) => a + s.cost, 0));
  const subsClient = round2(c.subs.reduce((a, s) => a + subToClient(s), 0));
  return { labor: round2(c.labor), materials, subs, subsClient, total: round2(c.labor + materials + subs) };
}
export function quoteCostTotals(st: QStage[], costs: QuoteCosts) {
  let labor = 0, materials = 0, subs = 0;
  st.forEach((s) => { const t = stageCostTotals(costs.stages[s.id]); labor += t.labor; materials += t.materials; subs += t.subs; });
  return { labor: round2(labor), materials: round2(materials), subs: round2(subs), total: round2(labor + materials + subs) };
}
// Solo se guarda lo de las etapas que siguen en la cotización
export const pruneCosts = (st: QStage[], costs: QuoteCosts): QuoteCosts => ({ stages: Object.fromEntries(st.map((s) => [s.id, costs.stages[s.id]]).filter(([, c]) => c)) });

// Peso de cada etapa en el avance del proyecto: si la plantilla ya lo trae se respeta; si no, sale del precio
export function withWeights(st: QStage[]): QStage[] {
  if (st.length && st.every((s) => s.weight > 0)) return st;
  const tot = st.reduce((a, s) => a + stagePrice(s), 0);
  if (tot <= 0) return st.map((s) => ({ ...s, weight: s.weight > 0 ? s.weight : round2(100 / Math.max(1, st.length)) }));
  return st.map((s) => ({ ...s, weight: s.weight > 0 ? s.weight : Math.max(1, round2((stagePrice(s) / tot) * 100)) }));
}

// Pagos con su monto y qué etapas cubren (misma lógica que el Proyecto: al firmar primero, luego por etapa)
export function payPlan(st: QStage[], pays: TemplatePayment[], total: number) {
  const p = normalizeProject({ id: "q", company_id: "q", name: "q", start_date: "2026-01-01", contract_amount: total, stages: st, payments: pays });
  return paymentRows(p).map((r) => ({ id: r.id, n: r.n, percent: r.percent, amount: r.amount, stageIdx: r.stageIdx, from: r.stageFrom, to: r.stageTo }));
}
// "Libera: Pago N" de cada etapa
export function releaseMap(st: QStage[], pays: TemplatePayment[]) {
  const m = new Map<string, number>();
  payPlan(st, pays, 0).forEach((r) => { if (r.stageIdx != null) for (let i = r.from; i <= r.to; i++) if (st[i]) m.set(st[i].id, r.n); });
  return m;
}

// ---------- Textos para el cliente (idioma del cliente) ----------
type Lang = "en" | "es";
const TX = {
  en: {
    notIncluded: "Not included:", byOwner: "By owner", tbd: "To be determined", allowance: "Allowance",
    schedule: "PAYMENT SCHEDULE", onSign: "Upon approval of the quote", after: (n: number, name: string) => `When stage ${n}${name ? ` (${name})` : ""} is complete`,
    foot: "Each payment is invoiced when its stages are complete. Approved change orders are added to the next payment.",
    sign: "By signing, the customer accepts this scope, price and payment schedule.",
  },
  es: {
    notIncluded: "No incluye:", byOwner: "Lo hace el dueño", tbd: "Por definir", allowance: "Allowance",
    schedule: "CALENDARIO DE PAGOS", onSign: "Al aprobar la cotización", after: (n: number, name: string) => `Al terminar la etapa ${n}${name ? ` (${name})` : ""}`,
    foot: "Cada pago se factura cuando sus etapas están terminadas. Las órdenes de cambio aprobadas se suman al siguiente pago.",
    sign: "Al firmar, el cliente acepta este alcance, precio y calendario de pagos.",
  },
};
export const stagedTx = (lang: Lang) => TX[lang];

// Una partida por etapa (lo que ve el cliente en la plantilla PDF de siempre)
export function stagesToLines(st: QStage[], lang: Lang): SalesLine[] {
  const T = TX[lang];
  return st.filter((s) => s.name.trim()).map((s, i) => {
    const price = stagePrice(s);
    const scope = s.scope.filter((x) => x.t.trim()).map((x, k) => `${String.fromCharCode(97 + (k % 26))}) ${x.t.trim()}${x.q.trim() ? ` (${x.q.trim()})` : ""}`);
    const head = s.who === "owner" ? T.byOwner : s.who === "tbd" ? T.tbd : s.who === "allowance" ? T.allowance : "";
    const desc = [head, s.includes.trim(), scope.join("\n"), s.excludes.trim() ? `${T.notIncluded} ${s.excludes.trim()}` : ""].filter(Boolean).join("\n");
    return { position: i, item_id: null, name: s.name.trim(), description: desc || null, quantity: 1, unit: null, rate: price, discount: 0, discount_type: "flat", amount: price, image_url: null };
  });
}

// Calendario de pagos que sale en la cotización (pantalla y PDF)
export function scheduleView(v: unknown, total: number, lang: Lang) {
  const s = normalizeStaged(v);
  if (!s || !s.payments.length) return null;
  const T = TX[lang];
  const rows = payPlan(s.stages, s.payments, total).map((r) => ({
    pct: `${+r.percent}%`, amount: r.amount,
    when: r.stageIdx == null ? T.onSign : T.after(r.stageIdx + 1, s.stages[r.stageIdx]?.name ?? ""),
  }));
  return { title: T.schedule, rows, foot: T.foot };
}
