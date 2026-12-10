// =====================================================================
// Paso C.2 · Módulo Construcción — Proyectos (pantalla 2 del diseño aprobado)
// Un proyecto copia las etapas y el calendario de pagos de una plantilla y lleva el avance real:
//   cada etapa: estado (pendiente / trabajando / detenida / terminada), % de avance, fechas, quién.
//   avance total = suma de (peso de la etapa × su avance). "Dónde debería ir hoy" sale de las fechas planeadas.
//   cada pago: se libera al firmar o al terminar su etapa. Etapa terminada = etapa cobrada (cobro en C.3).
// =====================================================================

import { TemplateKind, TEMPLATE_KINDS, TemplatePayment, TemplateStage, WHO, Who, newId } from "@/lib/construction";

export const STAGE_STATUS = ["wait", "run", "stop", "done"] as const;
export type StageStatus = (typeof STAGE_STATUS)[number];
export const PROJECT_STATUS = ["active", "paused", "done", "cancelled"] as const;
export type ProjectStatus = (typeof PROJECT_STATUS)[number];

export type ProjectStage = TemplateStage & {
  status: StageStatus; progress: number; start: string; end: string; crew: string; note: string; done_at: string | null;
};
// C.5: co_amount = órdenes de cambio firmadas que entran en este pago (co = cuáles)
export type PaymentCo = { doc: string; number: string; title: string; amount: number };
export type ProjectPayment = TemplatePayment & { paid_at: string | null; paid_amount: number; invoice_id: string | null; co_amount: number; co: PaymentCo[] };
export type ProjectCo = { doc: string; number: string; title: string; amount: number; billing: string; invoice_id: string | null; days: number; applied_at: string | null };

export type Project = {
  id: string; company_id: string; number: number; name: string;
  customer_id: string | null; address_id: string | null; template_id: string | null; quote_id: string | null;
  kind: TemplateKind; status: ProjectStatus; reference: string; start_date: string; end_date: string | null; due_date: string | null;
  contract_amount: number; notes: string; stages: ProjectStage[]; payments: ProjectPayment[];
  change_orders_total: number; change_orders: ProjectCo[]; // C.5: solo órdenes firmadas
  created_at: string; updated_at: string;
  customer_name?: string | null; address_text?: string | null;
};

export const PROJECT_COLS = "id, company_id, number, name, customer_id, address_id, template_id, quote_id, kind, status, reference, start_date, end_date, due_date, contract_amount, notes, stages, payments, change_orders_total, change_orders, created_at, updated_at";

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n: number) => Math.round(n * 100) / 100;
const isDay = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

// ---------- fechas como 'yyyy-mm-dd' (sin husos horarios) ----------
const toUtc = (s: string) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => fromUtc(toUtc(s) + n * 86400000);
export const diffDays = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / 86400000); // b − a
export const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const shortDay = (s: string | null | undefined) => { if (!s || !isDay(s)) return ""; const [y, m, d] = s.split("-").map(Number); return `${m}/${d}/${y}`; };
export const tinyDay = (s: string | null | undefined) => { if (!s || !isDay(s)) return ""; const [, m, d] = s.split("-").map(Number); return `${m}/${d}`; };

// Fechas planeadas: una etapa empieza al día siguiente de que termina la anterior
export function scheduleStages<T extends { days: number }>(stages: T[], start: string): (T & { start: string; end: string })[] {
  let cursor = start;
  return stages.map((s) => {
    const len = Math.max(1, Math.round(num(s.days)));
    const st = cursor; const en = addDays(st, len - 1);
    cursor = addDays(en, 1);
    return { ...s, start: st, end: en };
  });
}

// Copia la plantilla al proyecto (ids nuevos; los pagos siguen apuntando a su etapa)
export function fromTemplate(stages: TemplateStage[], payments: TemplatePayment[], start: string) {
  const map = new Map<string, string>();
  const base = stages.map((s) => { const id = newId(); map.set(s.id, id); return { ...s, id }; });
  const st: ProjectStage[] = scheduleStages(base, start).map((s) => ({ ...s, status: "wait", progress: 0, crew: "", note: "", done_at: null }));
  const pays: ProjectPayment[] = payments.map((p) => {
    const sid = p.stage_id ? map.get(p.stage_id) ?? null : null;
    return { id: newId(), percent: p.percent, trigger: p.trigger === "stage" && sid ? "stage" : "sign", stage_id: p.trigger === "stage" ? sid : null, paid_at: null, paid_amount: 0, invoice_id: null, co_amount: 0, co: [] };
  });
  return { stages: st, payments: pays };
}

export function normalizeProject(r: Record<string, unknown>): Project {
  const start = isDay(r.start_date) ? String(r.start_date) : todayStr();
  const raw = Array.isArray(r.stages) ? r.stages as Record<string, unknown>[] : [];
  const sched = scheduleStages(raw.map((s) => ({ days: num(s.days) })), start);
  const stages: ProjectStage[] = raw.map((s, i) => {
    const status = (STAGE_STATUS as readonly string[]).includes(String(s.status)) ? (s.status as StageStatus) : "wait";
    return {
      id: String(s.id || newId()), name: String(s.name ?? ""), includes: String(s.includes ?? ""), excludes: String(s.excludes ?? ""),
      who: (WHO as readonly string[]).includes(String(s.who)) ? (s.who as Who) : "us",
      days: Math.max(0, Math.round(num(s.days))), weight: Math.max(0, num(s.weight)),
      status, progress: status === "done" ? 100 : Math.min(100, Math.max(0, Math.round(num(s.progress)))),
      start: isDay(s.start) ? String(s.start) : sched[i].start, end: isDay(s.end) ? String(s.end) : sched[i].end,
      crew: String(s.crew ?? ""), note: String(s.note ?? ""), done_at: isDay(s.done_at) ? String(s.done_at) : null,
    };
  });
  const ids = new Set(stages.map((s) => s.id));
  const payments: ProjectPayment[] = (Array.isArray(r.payments) ? r.payments as Record<string, unknown>[] : []).map((p) => {
    const sid = p.stage_id ? String(p.stage_id) : null;
    const trig = p.trigger === "stage" && sid && ids.has(sid) ? "stage" : "sign";
    return {
      id: String(p.id || newId()), percent: Math.max(0, num(p.percent)), trigger: trig as "sign" | "stage", stage_id: trig === "stage" ? sid : null,
      paid_at: p.paid_at ? String(p.paid_at) : null, paid_amount: Math.max(0, num(p.paid_amount)), invoice_id: p.invoice_id ? String(p.invoice_id) : null,
      co_amount: Math.max(0, num(p.co_amount)),
      co: (Array.isArray(p.co) ? p.co as Record<string, unknown>[] : []).map((c) => ({ doc: String(c.doc ?? ""), number: String(c.number ?? ""), title: String(c.title ?? ""), amount: num(c.amount) })),
    };
  });
  return {
    id: String(r.id), company_id: String(r.company_id), number: num(r.number), name: String(r.name ?? ""),
    customer_id: r.customer_id ? String(r.customer_id) : null, address_id: r.address_id ? String(r.address_id) : null,
    template_id: r.template_id ? String(r.template_id) : null, quote_id: r.quote_id ? String(r.quote_id) : null,
    kind: (TEMPLATE_KINDS as readonly string[]).includes(String(r.kind)) ? (r.kind as TemplateKind) : "other",
    status: (PROJECT_STATUS as readonly string[]).includes(String(r.status)) ? (r.status as ProjectStatus) : "active",
    reference: String(r.reference ?? ""), start_date: start, end_date: isDay(r.end_date) ? String(r.end_date) : null, due_date: isDay(r.due_date) ? String(r.due_date) : null,
    contract_amount: Math.max(0, num(r.contract_amount)), notes: String(r.notes ?? ""), stages, payments,
    change_orders_total: num(r.change_orders_total),
    change_orders: (Array.isArray(r.change_orders) ? r.change_orders as Record<string, unknown>[] : []).map((c) => ({
      doc: String(c.doc ?? ""), number: String(c.number ?? ""), title: String(c.title ?? ""), amount: num(c.amount), billing: String(c.billing ?? "next"),
      invoice_id: c.invoice_id ? String(c.invoice_id) : null, days: num(c.days), applied_at: c.applied_at ? String(c.applied_at) : null,
    })),
    created_at: String(r.created_at ?? ""), updated_at: String(r.updated_at ?? ""),
  };
}

export const projectCode = (n: number) => `P-${String(n).padStart(4, "0")}`;
export const lastDay = (stages: { end: string }[], fallback: string) => stages.reduce((m, s) => (s.end > m ? s.end : m), fallback);

// ---------- avance ----------
const wSum = (stages: ProjectStage[]) => stages.reduce((a, s) => a + s.weight, 0);
export function actualPct(stages: ProjectStage[]) {
  const W = wSum(stages);
  if (!W) return stages.length ? Math.round((stages.filter((s) => s.status === "done").length / stages.length) * 100) : 0;
  return Math.round(stages.reduce((a, s) => a + s.weight * (s.status === "done" ? 100 : s.progress), 0) / W);
}
export function plannedPct(stages: ProjectStage[], day: string) {
  const W = wSum(stages) || stages.length;
  if (!W) return 0;
  const v = stages.reduce((a, s) => {
    const w = wSum(stages) ? s.weight : 1;
    if (day < s.start) return a;
    if (day >= s.end) return a + w * 100;
    const len = diffDays(s.start, s.end) + 1;
    return a + w * ((diffDays(s.start, day) + 1) / len) * 100;
  }, 0);
  return Math.round(v / W);
}

export type Health = "ok" | "late" | "very_late";
export function projectProgress(p: Project, today = todayStr()) {
  const actual = actualPct(p.stages);
  const end = p.end_date ?? lastDay(p.stages, p.start_date);
  const totalDays = Math.max(1, diffDays(p.start_date, end) + 1);
  const dayN = Math.min(totalDays, Math.max(0, diffDays(p.start_date, today) + 1));
  const planned = p.status === "done" ? 100 : plannedPct(p.stages, today);
  // Días de atraso: cuántos días atrás estaba planeado ir donde vamos hoy
  let late = 0;
  if (p.status !== "done" && p.status !== "cancelled" && actual < 100 && planned > actual) {
    let d = p.start_date; let guard = 0;
    while (d < today && plannedPct(p.stages, d) < actual && guard < 4000) { d = addDays(d, 1); guard++; }
    late = Math.max(0, diffDays(d, today));
  }
  const health: Health = late > 5 ? "very_late" : late >= 1 ? "late" : "ok";
  return { actual, planned, late, health, dayN, totalDays, end, started: today >= p.start_date };
}
export const HEALTH_COLOR: Record<Health, string> = { ok: "#059669", late: "#f59e0b", very_late: "#e11d48" };

// ---------- pagos ----------
export type PayState = "paid" | "ready" | "wait";
export type PayRow = ProjectPayment & { n: number; amount: number; base: number; state: PayState; stageIdx: number | null; stageFrom: number; stageTo: number; missing: ProjectStage[] };
export function paymentRows(p: Project): PayRow[] {
  const total = p.contract_amount;
  const idx = new Map(p.stages.map((s, i) => [s.id, i]));
  // orden: los de "al firmar" primero, luego por etapa
  const ordered = [...p.payments].sort((a, b) => (a.trigger === "sign" ? -1 : idx.get(a.stage_id ?? "") ?? 0) - (b.trigger === "sign" ? -1 : idx.get(b.stage_id ?? "") ?? 0));
  let used = 0; let prevStage = -1;
  return ordered.map((x, i) => {
    const last = i === ordered.length - 1;
    const pSum = p.payments.reduce((a, y) => a + y.percent, 0);
    const base = last && Math.abs(pSum - 100) < 0.01 ? round2(total - used) : round2((total * x.percent) / 100);
    used = round2(used + base);
    const amount = round2(base + x.co_amount); // C.5: + órdenes de cambio firmadas de este pago
    const si = x.trigger === "stage" ? idx.get(x.stage_id ?? "") ?? null : null;
    const from = prevStage + 1; const to = si ?? -1;
    const covered = si != null ? p.stages.slice(from, si + 1) : [];
    if (si != null) prevStage = si;
    const missing = covered.filter((s) => s.status !== "done");
    const state: PayState = x.paid_at ? "paid" : (si == null || p.stages[si]?.status === "done") ? "ready" : "wait";
    return { ...x, n: i + 1, amount, base, state, stageIdx: si, stageFrom: from, stageTo: to, missing };
  });
}
export function moneySummary(p: Project) {
  const rows = paymentRows(p);
  const collected = round2(rows.reduce((a, r) => a + (r.paid_at ? (r.paid_amount || r.amount) : 0), 0));
  const ready = rows.filter((r) => r.state === "ready");
  // C.5: contrato actual = original + órdenes firmadas. Las que se cobran aparte tienen su propia factura (no están en los pagos)
  const current = round2(p.contract_amount + p.change_orders_total);
  const separate = round2(p.change_orders.filter((c) => c.billing === "separate").reduce((a, c) => a + c.amount, 0));
  return { rows, collected, current, separate, balance: round2(Math.max(0, current - separate - collected)), readyAmount: round2(ready.reduce((a, r) => a + r.amount, 0)), ready };
}
export const stageCounts = (stages: ProjectStage[]) => ({
  done: stages.filter((s) => s.status === "done").length,
  run: stages.filter((s) => s.status === "run").length,
  stop: stages.filter((s) => s.status === "stop").length,
  wait: stages.filter((s) => s.status === "wait").length,
});

// Dirección del trabajo en una línea
export type AddressOpt = { id: string; label: string | null; street: string | null; unit: string | null; city: string | null; state: string | null; zip: string | null; is_primary: boolean | null };
export const addrText = (a: AddressOpt | null | undefined) => a ? [a.street, a.unit, a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter((x) => x && String(x).trim()).join(", ") : "";
