// =====================================================================
// Paso C.6 · Tablero de Construcción (pantalla 1 del diseño aprobado)
// Todo se calcula aquí con los proyectos, sus facturas de avance, pagos y órdenes de cambio.
// Las alertas salen solas de los datos; cada una tiene una clave fija para saber si ya se vio.
// =====================================================================

import { Sub, SubStateKey, subState } from "@/lib/construction-costs";
import {
  Project, PayRow, addDays, diffDays, moneySummary, projectProgress,
} from "@/lib/construction-projects";
import { coState } from "@/lib/change-orders";

export type DashInvoice = {
  id: string; number: string; status: string; total: number; amount_paid: number; written_off: number;
  doc_date: string | null; due_date: string | null; construction_project_id: string | null; construction_payment_id: string | null;
};
export type DashPayment = { amount: number; paid_on: string; invoice_id: string };
export type DashCo = { id: string; number: string; status: string; total: number; title: string; project_id: string; created_at: string; updated_at: string };

export type HealthKey = "ontime" | "risk" | "verylate" | "stopped";
export const HEALTH_STYLE: Record<HealthKey, { c: string; tone: "teal" | "orange" | "red" | "gray" }> = {
  ontime: { c: "#059669", tone: "teal" }, risk: { c: "#f59e0b", tone: "orange" }, verylate: { c: "#e11d48", tone: "red" }, stopped: { c: "#64748b", tone: "gray" },
};

export type AlertType = "verylate" | "late" | "stop" | "overdue" | "ready" | "cowait" | "codecl" | "sublate" | "complaint" | "shoplate" | "stagecheck";
// Paso C.10: visitas terminadas de una etapa que la oficina no ha confirmado
export type DashCheck = { job_id: string; number: string; project_id: string; stage_id: string };
// Paso C.9: órdenes del taller de gabinetes sin terminar (para atrasos y entregas de la semana)
export type DashShop = { id: string; number: number; code?: string; title: string; customer_name: string; promised_date: string | null; station: string; fulfillment: string };
// Paso C.8: quejas / punch list abiertos y diario de hoy
export type DashPunch = { id: string; project_id: string; kind: "complaint" | "punch"; title: string; status: "open" | "fixing" | "done"; responsible: string; reported_on: string; photos: number };
// Paso C.7: subcontratista con lo pagado (solo dueño/manager)
export type DashSub = Sub & { paid: number };
export type DashAlert = {
  key: string; type: AlertType; href: string; at: string | null; rank: number;
  p: Record<string, string | number>; project?: Project; row?: PayRow;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const SUB_RANK: Record<SubStateKey, number> = { late: 0, ok: 1, wait: 2, done_late: 3, done_ontime: 4, done_early: 4 };
export const bal = (x: DashInvoice) => r2(Number(x.total) - Number(x.amount_paid) - Number(x.written_off || 0));
const PROJ = "/dashboard/construction/projects";

export function buildDashboard(projects: Project[], invoices: DashInvoice[], payments: DashPayment[], cos: DashCo[], costs: Map<string, number> | null, today: string, subsIn: DashSub[] = [], punchIn: DashPunch[] = [], diaryIn: string[] = [], shopIn: DashShop[] = [], checksIn: DashCheck[] = []) {
  const open = projects.filter((p) => p.status === "active" || p.status === "paused");
  const byId = new Map(projects.map((p) => [p.id, p]));

  // ---------- salud y avance ----------
  const rows = open.map((p) => {
    const prog = projectProgress(p, today);
    const m = moneySummary(p);
    const stopStage = p.stages.find((s) => s.status === "stop") ?? null;
    const health: HealthKey = p.status === "paused" || stopStage ? "stopped" : prog.late > 5 ? "verylate" : prog.late >= 1 ? "risk" : "ontime";
    const idx = p.stages.findIndex((s) => s.status === "run" || s.status === "stop");
    const curIdx = idx >= 0 ? idx : p.stages.findIndex((s) => s.status === "wait");
    const cur = curIdx >= 0 ? p.stages[curIdx] : null;
    const next = curIdx >= 0 ? p.stages.slice(curIdx + 1).find((s) => s.status !== "done") ?? null : null;
    return { p, prog, m, health, stopStage, cur, next };
  });
  const health = { ontime: 0, risk: 0, verylate: 0, stopped: 0 } as Record<HealthKey, number>;
  rows.forEach((r) => { health[r.health]++; });

  // ---------- facturas de avance ----------
  const consInv = invoices.filter((x) => x.construction_project_id && x.status !== "void");
  const invByPay = new Map<string, DashInvoice>();
  consInv.forEach((x) => { if (x.construction_payment_id) invByPay.set(x.construction_payment_id, x); });
  const owed = consInv.filter((x) => x.status !== "draft" && x.status !== "written_off" && bal(x) > 0.004);
  const overdue = owed.filter((x) => x.due_date && x.due_date < today);

  // Etapas terminadas sin factura enviada (o con factura en borrador)
  const ready = rows.flatMap((r) => r.m.ready
    .filter((pr) => { const inv = invByPay.get(pr.id); return !inv || inv.status === "draft"; })
    .map((pr) => {
      const st = pr.stageIdx != null ? r.p.stages[pr.stageIdx] : null;
      return { r, pay: pr, draft: invByPay.get(pr.id) ?? null, stageName: st?.name ?? "", doneAt: st?.done_at ?? null };
    }));
  const readyAmount = r2(ready.reduce((a, x) => a + x.pay.amount, 0));

  // ---------- dinero ----------
  const consIds = new Set(consInv.map((x) => x.id));
  const consPays = payments.filter((x) => consIds.has(x.invoice_id));
  const month = today.slice(0, 7);
  const invById = new Map(consInv.map((x) => [x.id, x]));
  const monthPays = consPays.filter((x) => (x.paid_on || "").slice(0, 7) === month)
    .map((x) => { const inv = invById.get(x.invoice_id)!; return { ...x, number: inv.number, project: (inv.construction_project_id && byId.get(inv.construction_project_id)) || null }; })
    .sort((a, b) => b.paid_on.localeCompare(a.paid_on));
  const collectedMonth = r2(monthPays.reduce((a, x) => a + Number(x.amount), 0));
  const contracts = r2(rows.reduce((a, r) => a + r.m.current, 0));
  const owedAmount = r2(owed.reduce((a, x) => a + bal(x), 0));

  // Últimos 6 meses: cobrado en el mes · lo facturado ese mes que sigue sin cobrarse
  const [ty, tm] = today.split("-").map(Number);
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(ty, tm - 1 - (5 - i), 1));
    const key = d.toISOString().slice(0, 7);
    return {
      key, m: d.getUTCMonth(),
      paid: r2(consPays.filter((x) => (x.paid_on || "").slice(0, 7) === key).reduce((a, x) => a + Number(x.amount), 0)),
      due: r2(owed.filter((x) => (x.doc_date || "").slice(0, 7) === key).reduce((a, x) => a + bal(x), 0)),
    };
  });

  // Ganancia promedio (solo dueño/gerente: costos estimados)
  let margin: number | null = null;
  const marginRows = costs ? rows.map((r) => { const cost = costs.get(r.p.id) ?? 0; return { r, cost, profit: r2(r.m.current - cost), pct: cost > 0 && r.m.current > 0 ? Math.round(((r.m.current - cost) / r.m.current) * 100) : null }; }) : [];
  if (costs) {
    const ms = rows.map((r) => ({ cur: r.m.current, cost: costs.get(r.p.id) ?? 0 })).filter((x) => x.cost > 0 && x.cur > 0).map((x) => (x.cur - x.cost) / x.cur);
    margin = ms.length ? Math.round((ms.reduce((a, b) => a + b, 0) / ms.length) * 100) : null;
  }
  const startingSoon = open.filter((p) => p.start_date > today && diffDays(today, p.start_date) <= 7).length;

  // ---------- alertas (todas; las nuevas son las que no se han visto) ----------
  const alerts: DashAlert[] = [];
  rows.forEach(({ p, prog, health: h, stopStage, cur }) => {
    const href = `${PROJ}/${p.id}?from=dash`;
    if (h === "stopped") {
      alerts.push({ key: `stop:${p.id}:${stopStage?.id ?? "paused"}`, type: "stop", href, at: p.updated_at || null, rank: 3,
        p: { name: p.name, stage: stopStage?.name ?? "", why: stopStage?.note ? `· ${stopStage.note}` : "" }, project: p });
    } else if (h === "verylate" || h === "risk") {
      alerts.push({ key: `${h === "verylate" ? "verylate" : "late"}:${p.id}`, type: h === "verylate" ? "verylate" : "late", href, at: null, rank: h === "verylate" ? 1 : 4,
        p: { name: p.name, n: prog.late, stage: cur?.name ?? "", pct: prog.actual, plan: prog.planned }, project: p });
    }
  });
  overdue.forEach((x) => {
    const p = x.construction_project_id ? byId.get(x.construction_project_id) : undefined;
    alerts.push({ key: `overdue:${x.id}`, type: "overdue", href: `/dashboard/invoices/${x.id}`, at: x.due_date, rank: 0,
      p: { num: x.number, name: p?.name ?? "", amount: bal(x), n: x.due_date ? diffDays(x.due_date, today) : 0 } });
  });
  ready.forEach((x) => {
    alerts.push({ key: `ready:${x.pay.id}`, type: "ready", href: `${PROJ}/${x.r.p.id}?from=dash`, at: x.doneAt, rank: 2,
      p: { name: x.r.p.name, stage: x.stageName, n: x.pay.n, amount: x.pay.amount }, project: x.r.p, row: x.pay });
  });
  cos.forEach((c) => {
    const st = coState(c.status);
    const p = byId.get(c.project_id);
    if (!p || (p.status !== "active" && p.status !== "paused")) return;
    const href = `${PROJ}/${c.project_id}/change-orders/${c.id}`;
    if (st === "waiting") alerts.push({ key: `cowait:${c.id}`, type: "cowait", href, at: c.updated_at || c.created_at, rank: 5,
      p: { num: c.number, name: p.name, title: c.title, amount: Number(c.total) || 0, n: Math.max(0, diffDays((c.updated_at || c.created_at).slice(0, 10), today)) } });
    if (st === "declined") alerts.push({ key: `codecl:${c.id}`, type: "codecl", href, at: c.updated_at || c.created_at, rank: 6,
      p: { num: c.number, name: p.name, title: c.title, amount: Number(c.total) || 0 } });
  });
  // Paso C.7: subcontratistas — solo los de obras abiertas; atrasados primero
  const subs = subsIn.filter((x) => { const p = byId.get(x.project_id); return p && (p.status === "active" || p.status === "paused"); })
    .map((x) => ({ ...x, st: subState(x, today), project: byId.get(x.project_id)! }))
    .sort((a, b) => SUB_RANK[a.st.key] - SUB_RANK[b.st.key] || b.st.days - a.st.days || (a.due_date ?? "9").localeCompare(b.due_date ?? "9"));
  subs.filter((x) => x.st.key === "late").forEach((x) => {
    const stage = x.project.stages.find((s) => x.stage_ids.includes(s.id));
    alerts.push({ key: `sublate:${x.id}:${x.due_date}`, type: "sublate", href: `${PROJ}/${x.project_id}?from=dash#subs`, at: x.due_date, rank: 3,
      p: { sub: x.name, name: x.project.name, stage: stage?.name ?? x.trade ?? "", n: x.st.days, d: x.due_date ?? "" }, project: x.project });
  });
  // Paso C.8: quejas del cliente sin resolver (de obras abiertas)
  const punch = punchIn.filter((x) => { const p = byId.get(x.project_id); return p && (p.status === "active" || p.status === "paused"); });
  punch.filter((x) => x.kind === "complaint" && x.status !== "done").forEach((x) => {
    const p = byId.get(x.project_id)!;
    alerts.push({ key: `complaint:${x.id}`, type: "complaint", href: `${PROJ}/${x.project_id}?from=dash#punch`, at: x.reported_on, rank: 1,
      p: { name: p.name, title: x.title, n: Math.max(0, diffDays(x.reported_on, today)) }, project: p });
  });
  // Quejas abiertas primero; luego el avance del punch list por obra
  const complaints = punch.filter((x) => x.kind === "complaint" && x.status !== "done").sort((a, b) => a.reported_on.localeCompare(b.reported_on))
    .map((x) => ({ ...x, project: byId.get(x.project_id)! }));
  const punchBy = new Map<string, { done: number; total: number }>();
  punch.filter((x) => x.kind === "punch").forEach((x) => { const v = punchBy.get(x.project_id) ?? { done: 0, total: 0 }; v.total++; if (x.status === "done") v.done++; punchBy.set(x.project_id, v); });
  const punchRows = Array.from(punchBy.entries()).filter(([, v]) => v.done < v.total).map(([id, v]) => ({ project: byId.get(id)!, ...v }));
  const diarySet = new Set(diaryIn);
  const diary = rows.filter((r) => r.p.status === "active" && r.prog.started).map((r) => ({ p: r.p, stage: r.cur?.name ?? "", done: diarySet.has(r.p.id) }));
  // Paso C.10: terminó la visita de una etapa → la oficina confirma si la etapa quedó terminada (una alerta por etapa)
  const seenStage = new Set<string>();
  checksIn.forEach((x) => {
    const p = byId.get(x.project_id); if (!p) return;
    const i = p.stages.findIndex((s) => s.id === x.stage_id); const st = p.stages[i];
    if (!st || st.status === "done" || seenStage.has(`${p.id}:${st.id}`)) return;
    seenStage.add(`${p.id}:${st.id}`);
    alerts.push({ key: `stagecheck:${x.job_id}`, type: "stagecheck", href: `${PROJ}/${p.id}?from=dash#stages`, at: null, rank: 1,
      p: { name: p.name, stage: st.name, n: i + 1, job: x.number }, project: p });
  });
  // Paso C.9: orden de gabinetes que pasó su fecha prometida
  shopIn.filter((x) => x.station !== "done" && x.promised_date && x.promised_date < today).forEach((x) => {
    alerts.push({ key: `shoplate:${x.id}:${x.promised_date}`, type: "shoplate", href: `/dashboard/construction/shop/${x.id}`, at: x.promised_date, rank: 2,
      p: { code: x.code || `CAB-${String(x.number).padStart(4, "0")}`, name: x.title, n: diffDays(x.promised_date!, today) } });
  });
  alerts.sort((a, b) => a.rank - b.rank || String(b.at ?? "").localeCompare(String(a.at ?? "")));

  // ---------- esta semana (hoy + 6 días) ----------
  const end = addDays(today, 6);
  const inWeek = (d: string | null | undefined) => !!d && d >= today && d <= end;
  type Ev = { day: string; kind: "start" | "end" | "deliver" | "due"; title: string; sub: string; href: string };
  const week: Ev[] = [];
  rows.forEach(({ p, prog }) => {
    p.stages.forEach((s) => {
      if (s.status === "wait" && inWeek(s.start)) week.push({ day: s.start, kind: "start", title: s.name, sub: p.name, href: `${PROJ}/${p.id}?from=dash` });
      else if ((s.status === "run" || s.status === "stop") && inWeek(s.end)) week.push({ day: s.end, kind: "end", title: s.name, sub: p.name, href: `${PROJ}/${p.id}?from=dash` });
    });
    if (inWeek(prog.end)) week.push({ day: prog.end, kind: "deliver", title: p.name, sub: p.customer_name ?? "", href: `${PROJ}/${p.id}?from=dash` });
  });
  owed.forEach((x) => {
    if (inWeek(x.due_date)) week.push({ day: x.due_date as string, kind: "due", title: x.number, sub: (x.construction_project_id && byId.get(x.construction_project_id)?.name) || "", href: `/dashboard/invoices/${x.id}` });
  });
  shopIn.forEach((x) => {
    if (x.station !== "done" && inWeek(x.promised_date)) week.push({ day: x.promised_date as string, kind: "deliver", title: `${x.code || `CAB-${String(x.number).padStart(4, "0")}`} · ${x.title}`, sub: x.customer_name, href: `/dashboard/construction/shop/${x.id}` });
  });
  week.sort((a, b) => a.day.localeCompare(b.day));

  return {
    rows, health, ready, readyAmount, monthPays, marginRows, byId, owed, overdue, owedAmount, collectedMonth, contracts, months, margin, startingSoon, alerts,
    week: week.slice(0, 10), openCount: open.length, subs, complaints, punchRows, diary,
  };
}
export type Dashboard = ReturnType<typeof buildDashboard>;
