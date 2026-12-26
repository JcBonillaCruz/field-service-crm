import type { SupabaseClient } from "@supabase/supabase-js";
import type { TeamMember } from "@/lib/jobs";
import { buildPnl, buildTeam, type RawReport } from "@/lib/job-reports";
import { applyTypePay, loadTypePay } from "@/lib/type-pay";
import { heaterMade, mergeRanges, num, readFindings, type FormData } from "@/lib/job-forms";
import { heaterAge } from "@/lib/heater-serial";

// =====================================================================
// Paso M.1 · Reporte de trabajos de los oficios nuevos (Plomería primero): Cobrado · Gastos · Ganancia del mes,
// los últimos 6 meses, de qué tipo de trabajo vino, cómo va el servicio, ventas por hacer y por técnico.
// La cuenta es la MISMA del reporte de Ganancias y pérdidas (buildPnl): lo cobrado de los trabajos terminados,
// menos material, mano de obra y gastos del trabajo. Solo dueño y gerente (dinero).
// =====================================================================
export type TradeMonth = { key: string; from: string; revenue: number; costs: number; profit: number };
export type TradeType = { name: string; jobs: number; revenue: number };
export type TradePerson = { user_id: string; name: string; jobs: number; revenue: number; onTimePct: number | null };
export type Opportunity = { key: "old_heater" | "galvanized" | "pressure" | "roots"; jobs: { job_id: string; number: string; customer: string }[] };
export type TradeReportData = {
  months: TradeMonth[]; // del más viejo al mes actual (6)
  current: { revenue: number; costs: number; profit: number; margin: number | null; jobs: number };
  previous: { revenue: number } | null;
  byType: TradeType[]; byPerson: TradePerson[];
  service: { onTimePct: number | null; firstVisitPct: number | null; avgTicket: number | null; callbacks: number; jobsDone: number };
  opportunities: Opportunity[];
};

const monthStart = (y: number, m: number) => new Date(y, m, 1);

type Range = { from: Date; to: Date };
// Los últimos "count" meses, del más viejo al actual
export function lastMonths(count: number, now = new Date()): Range[] {
  return Array.from({ length: count }, (_, i) => ({ from: monthStart(now.getFullYear(), now.getMonth() - count + 1 + i), to: monthStart(now.getFullYear(), now.getMonth() - count + 2 + i) }));
}

// Velocidad 4 (25 dic): varios meses en UNA sola llamada (job_reports_many) y las tarifas por tipo de trabajo una sola vez.
// Si la base todavía no tiene el SQL V.7, los pide uno por uno como antes.
export async function loadMonthReports(sb: SupabaseClient, companyId: string, ranges: Range[]): Promise<(RawReport | null)[]> {
  const from = ranges.map((r) => r.from.toISOString()), to = ranges.map((r) => r.to.toISOString());
  let raws: (RawReport | null)[];
  const many = ranges.length > 1 ? await sb.rpc("job_reports_many", { p_company: companyId, p_from: from, p_to: to }) : null;
  if (many && !many.error && Array.isArray(many.data)) raws = many.data as (RawReport | null)[];
  else raws = await Promise.all(ranges.map(async (_, i) => {
    const { data, error } = await sb.rpc("job_reports", { p_company: companyId, p_from: from[i], p_to: to[i] });
    return error || !data ? null : (data as RawReport);
  }));
  const ids = raws.flatMap((r) => (r?.labor ?? []).filter((l) => l.pay_type === "per_job" || l.pay_type === "percent").map((l) => l.job_id));
  if (!ids.length) return raws;
  const tp = await loadTypePay(sb, companyId, ids).catch(() => null);
  return raws.map((r) => (r ? applyTypePay(r, tp) : r));
}

export async function loadTradeReport(sb: SupabaseClient, companyId: string, team: TeamMember[], mod: string, ranges: Range[], raws: (RawReport | null)[]): Promise<TradeReportData | null> {
  const cur = raws[5];
  if (!cur) return null;
  const pnls = raws.map((r) => (r && r.labor ? buildPnl(r, team) : null));
  const months: TradeMonth[] = ranges.map((r, i) => ({
    key: `${r.from.getFullYear()}-${String(r.from.getMonth() + 1).padStart(2, "0")}`, from: r.from.toISOString(),
    revenue: pnls[i]?.totals.revenue ?? 0, costs: pnls[i]?.totals.costs ?? 0, profit: pnls[i]?.totals.profit ?? 0,
  }));
  const p = pnls[5];
  const tm = buildTeam(cur, team);
  const done = cur.jobs.filter((j) => j.is_done);
  const oneVisit = done.filter((j) => (j.visits ?? 1) <= 1).length;
  const byPersonRev = new Map((p?.byPerson ?? []).map((g) => [g.key, g]));

  return {
    months,
    current: { revenue: p?.totals.revenue ?? 0, costs: p?.totals.costs ?? 0, profit: p?.totals.profit ?? 0, margin: p?.totals.margin ?? null, jobs: p?.totals.jobs ?? done.length },
    previous: pnls[4] ? { revenue: pnls[4].totals.revenue } : null,
    byType: (p?.byType ?? []).map((g) => ({ name: g.name, jobs: g.jobs, revenue: g.revenue })).sort((a, b) => b.revenue - a.revenue),
    byPerson: tm.rows.filter((r) => r.jobsDone > 0).map((r) => ({
      user_id: r.user_id, name: r.name, jobs: r.jobsDone, revenue: byPersonRev.get(r.user_id)?.revenue ?? 0, onTimePct: r.onTimePct,
    })).sort((a, b) => b.revenue - a.revenue),
    service: {
      onTimePct: tm.totals.onTimePct, firstVisitPct: done.length ? Math.round((oneVisit / done.length) * 100) : null,
      avgTicket: p && p.totals.jobs ? Math.round(p.totals.revenue / p.totals.jobs) : null, callbacks: tm.totals.returns, jobsDone: done.length,
    },
    opportunities: mod === "plumbing" ? await loadOpportunities(sb, companyId) : [],
  };
}

// Ventas por hacer: lo que los formularios de plomería encontraron en los últimos 12 meses (un trabajo cuenta una vez)
async function loadOpportunities(sb: SupabaseClient, companyId: string): Promise<Opportunity[]> {
  const since = new Date(Date.now() - 365 * 86400000).toISOString();
  const [{ data }, { data: st }] = await Promise.all([
    sb.from("job_forms").select("job_id, kind, data, jobs!inner ( id, number, customer_name, cancelled_at )")
      .eq("company_id", companyId).in("kind", ["plumbing", "water_heater", "drain_camera"]).not("submitted_at", "is", null).gte("created_at", since).limit(2000),
    sb.from("job_settings").select("tuneup_ranges").eq("company_id", companyId).maybeSingle(),
  ]);
  const ranges = mergeRanges((st as { tuneup_ranges?: unknown } | null)?.tuneup_ranges);
  const maxAge = ranges.heater_age?.max ?? 10, maxPsi = ranges.water_psi?.max ?? 80;
  const out: Record<Opportunity["key"], Map<string, Opportunity["jobs"][number]>> = { old_heater: new Map(), galvanized: new Map(), pressure: new Map(), roots: new Map() };
  type Row = { job_id: string; kind: string; data: FormData; jobs: { id: string; number: string; customer_name: string; cancelled_at: string | null } };
  for (const r of (data ?? []) as unknown as Row[]) {
    if (r.jobs.cancelled_at) continue;
    const d = r.data ?? {}, job = { job_id: r.jobs.id, number: r.jobs.number, customer: r.jobs.customer_name };
    const age = heaterAge(heaterMade(d));
    if (age !== null && maxAge != null && age > maxAge) out.old_heater.set(job.job_id, job);
    if (d.pipe_type === "galvanized") out.galvanized.set(job.job_id, job);
    const psi = num(d.water_psi);
    if (psi !== null && maxPsi != null && psi > maxPsi) out.pressure.set(job.job_id, job);
    if (readFindings(d.findings).some((f) => f.problem === "roots")) out.roots.set(job.job_id, job);
  }
  return (Object.keys(out) as Opportunity["key"][]).map((k) => ({ key: k, jobs: Array.from(out[k].values()) })).filter((o) => o.jobs.length);
}
