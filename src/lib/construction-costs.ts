// =====================================================================
// Paso C.7 · Construcción — Costo vs presupuesto por etapa + Subcontratistas → Gastos
//   Presupuesto de cada etapa: el que pongas tú; si no, el costo estimado repartido por el peso de la etapa.
//   Gastado: gastos (Expenses) ligados al proyecto y a esa etapa — incluye lo que ya le pagaste a los subs.
//   Por pagar a subs: lo que cada sub te cobra menos lo que ya le pagaste, repartido entre sus etapas.
//   Proyectado = gastado + por pagar a subs · Diferencia = presupuesto − proyectado (verde sobra, rojo se pasa).
// Todo esto es interno: solo dueño y manager.
// =====================================================================

import type { Project, ProjectStage } from "@/lib/construction-projects";
import { diffDays } from "@/lib/construction-projects";

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
export const r2 = (v: number) => Math.round(v * 100) / 100;

export const SUB_STATUS = ["wait", "run", "done"] as const;
export type SubStatus = (typeof SUB_STATUS)[number];

// Paso C.7b: oficios (uno por subcontratista) y tu lista de subcontratistas
export const TRADES = ["hvac", "plumbing", "electrical", "insulation", "drywall", "framing", "demolition", "protection",
  "concrete", "roofing", "painting", "flooring", "tile", "cabinets", "countertops", "windows_doors", "siding", "landscaping", "cleaning", "other"] as const;
export type Vendor = { id: string; name: string; trade: string; phone: string; email: string; notes: string };
export const VENDOR_COLS = "id, name, trade, phone, email, notes";
export const normalizeVendor = (r: Record<string, unknown>): Vendor => ({
  id: String(r.id), name: String(r.name ?? ""), trade: String(r.trade ?? ""), phone: String(r.phone ?? ""), email: String(r.email ?? ""), notes: String(r.notes ?? ""),
});

export type Sub = {
  id: string; vendor_id: string | null; project_id: string; name: string; trade: string; stage_ids: string[];
  quote_ref: string; invoice_ref: string; cost: number; price: number; status: SubStatus;
  start_date: string | null; due_date: string | null; done_at: string | null;
  phone: string; email: string; notes: string; created_at: string;
};
export const SUB_COLS = "id, vendor_id, project_id, name, trade, stage_ids, quote_ref, invoice_ref, cost, price, status, start_date, due_date, done_at, phone, email, notes, created_at";

export function normalizeSub(r: Record<string, unknown>): Sub {
  const st = String(r.status);
  return {
    id: String(r.id), vendor_id: r.vendor_id ? String(r.vendor_id) : null, project_id: String(r.project_id), name: String(r.name ?? ""), trade: String(r.trade ?? ""),
    stage_ids: Array.isArray(r.stage_ids) ? (r.stage_ids as unknown[]).map(String) : [],
    quote_ref: String(r.quote_ref ?? ""), invoice_ref: String(r.invoice_ref ?? ""),
    cost: Math.max(0, n(r.cost)), price: Math.max(0, n(r.price)),
    status: (SUB_STATUS as readonly string[]).includes(st) ? (st as SubStatus) : "wait",
    start_date: r.start_date ? String(r.start_date).slice(0, 10) : null, due_date: r.due_date ? String(r.due_date).slice(0, 10) : null,
    done_at: r.done_at ? String(r.done_at).slice(0, 10) : null,
    phone: String(r.phone ?? ""), email: String(r.email ?? ""), notes: String(r.notes ?? ""), created_at: String(r.created_at ?? ""),
  };
}

export type CostExp = {
  id: string; project_id: string | null; stage_id: string | null; subcontract_id: string | null;
  expense_date: string; category: string; vendor: string | null; amount: number; cost_type: string;
  payment_mode: string | null; reference: string | null; notes: string | null;
};
export const COST_EXP_COLS = "id, project_id, stage_id, subcontract_id, expense_date, category, vendor, amount, cost_type, payment_mode, reference, notes";
export const normalizeExp = (r: Record<string, unknown>): CostExp => ({
  id: String(r.id), project_id: r.project_id ? String(r.project_id) : null, stage_id: r.stage_id ? String(r.stage_id) : null,
  subcontract_id: r.subcontract_id ? String(r.subcontract_id) : null, expense_date: String(r.expense_date ?? "").slice(0, 10),
  category: String(r.category ?? "Other"), vendor: r.vendor ? String(r.vendor) : null, amount: n(r.amount), cost_type: String(r.cost_type ?? "other"),
  payment_mode: r.payment_mode ? String(r.payment_mode) : null, reference: r.reference ? String(r.reference) : null, notes: r.notes ? String(r.notes) : null,
});

// Categoría de Gastos según el tipo de costo (las mismas que usa el módulo de Gastos)
export const CATEGORY_BY_TYPE: Record<string, string> = { material: "Materials & Supplies", labor: "Payroll & Labor", other: "Other" };
export const SUB_CATEGORY = "Subcontractors";

// ---------- estado de un subcontratista ----------
export type SubStateKey = "done_early" | "done_ontime" | "done_late" | "late" | "ok" | "wait";
export const SUB_TONE: Record<SubStateKey, "green" | "teal" | "red" | "gray" | "orange"> = {
  done_early: "green", done_ontime: "green", done_late: "orange", late: "red", ok: "teal", wait: "gray",
};
export function subState(s: Sub, today: string): { key: SubStateKey; days: number } {
  if (s.status === "done") {
    if (!s.due_date || !s.done_at) return { key: "done_ontime", days: 0 };
    const d = diffDays(s.due_date, s.done_at);
    return d < 0 ? { key: "done_early", days: -d } : d === 0 ? { key: "done_ontime", days: 0 } : { key: "done_late", days: d };
  }
  if (s.due_date && s.due_date < today) return { key: "late", days: diffDays(s.due_date, today) };
  return s.status === "run" ? { key: "ok", days: 0 } : { key: "wait", days: 0 };
}

// ---------- pagado por cada sub ----------
export function paidBySub(exps: CostExp[]) {
  const m = new Map<string, number>();
  exps.forEach((e) => { if (e.subcontract_id) m.set(e.subcontract_id, r2((m.get(e.subcontract_id) ?? 0) + e.amount)); });
  return m;
}

// ---------- presupuesto por etapa ----------
export function autoBudgets(stages: ProjectStage[], estCost: number) {
  const W = stages.reduce((a, s) => a + s.weight, 0);
  const out = new Map<string, number>();
  let used = 0;
  stages.forEach((s, i) => {
    const last = i === stages.length - 1;
    const v = last ? r2(estCost - used) : r2(W ? (estCost * s.weight) / W : estCost / Math.max(1, stages.length));
    used = r2(used + v);
    out.set(s.id, Math.max(0, v));
  });
  return out;
}

export type StageCostRow = { stage: ProjectStage | null; idx: number; budget: number; auto: boolean; spent: number; inv: number; subOwed: number; projected: number; diff: number; exps: CostExp[] };

// C.11b: inv = material sacado del inventario por etapa (suma al gastado)
export function stageCosts(p: Project, estCost: number, budgets: Record<string, number>, exps: CostExp[], subs: Sub[], inv: Map<string, number> = new Map()) {
  const auto = autoBudgets(p.stages, estCost);
  const ids = new Set(p.stages.map((s) => s.id));
  const paid = paidBySub(exps);
  const owed = new Map<string, number>(); // stage_id ('' = sin etapa) → por pagar a subs
  subs.forEach((s) => {
    const left = Math.max(0, r2(s.cost - (paid.get(s.id) ?? 0)));
    if (!left) return;
    const mine = p.stages.filter((x) => s.stage_ids.includes(x.id));
    if (!mine.length) { owed.set("", r2((owed.get("") ?? 0) + left)); return; }
    const W = mine.reduce((a, x) => a + x.weight, 0);
    let used = 0;
    mine.forEach((x, i) => {
      const v = i === mine.length - 1 ? r2(left - used) : r2(W ? (left * x.weight) / W : left / mine.length);
      used = r2(used + v);
      owed.set(x.id, r2((owed.get(x.id) ?? 0) + v));
    });
  });
  const rows: StageCostRow[] = p.stages.map((s, i) => {
    const own = Object.prototype.hasOwnProperty.call(budgets, s.id);
    const budget = own ? Math.max(0, n(budgets[s.id])) : auto.get(s.id) ?? 0;
    const list = exps.filter((e) => e.stage_id === s.id);
    const invS = inv.get(s.id) ?? 0;
    const spent = r2(list.reduce((a, e) => a + e.amount, 0) + invS);
    const subOwed = owed.get(s.id) ?? 0;
    const projected = r2(spent + subOwed);
    return { stage: s, idx: i, budget, auto: !own, spent, inv: invS, subOwed, projected, diff: r2(budget - projected), exps: list };
  });
  const loose = exps.filter((e) => !e.stage_id || !ids.has(e.stage_id));
  let looseInv = 0;
  inv.forEach((v, k) => { if (!ids.has(k)) looseInv = r2(looseInv + v); });
  const looseSpent = r2(loose.reduce((a, e) => a + e.amount, 0) + looseInv);
  const looseOwed = owed.get("") ?? 0;
  if (loose.length || looseOwed || looseInv) rows.push({ stage: null, idx: -1, budget: 0, auto: false, spent: looseSpent, inv: looseInv, subOwed: looseOwed, projected: r2(looseSpent + looseOwed), diff: r2(-(looseSpent + looseOwed)), exps: loose });
  const tot = rows.reduce((a, r) => ({ budget: a.budget + r.budget, spent: a.spent + r.spent, subOwed: a.subOwed + r.subOwed }), { budget: 0, spent: 0, subOwed: 0 });
  const total = { budget: r2(tot.budget), spent: r2(tot.spent), subOwed: r2(tot.subOwed), projected: r2(tot.spent + tot.subOwed), diff: r2(tot.budget - tot.spent - tot.subOwed) };
  return { rows, total, paid };
}

// Costo con el que se calcula la ganancia: el estimado, o lo proyectado si ya se pasó
export const effectiveCost = (estCost: number, projected: number) => Math.max(estCost, projected);
