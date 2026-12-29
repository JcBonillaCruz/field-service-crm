import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { jobBasics } from "@/lib/jobs-basics";
import JobsNeedSql from "@/components/jobs/JobsNeedSql";
import JobReports from "@/components/jobs/reports/JobReports";
import TimeTabs from "@/components/jobs/time/TimeTabs";
import ReportsOverview, { type Minis } from "@/components/reports/ReportsOverview";
import { buildParts, buildPnl, buildTeam, type RawReport } from "@/lib/job-reports";
import { withTypePay } from "@/lib/type-pay";
import PaymentsReport from "@/components/reports/PaymentsReport";
import { REPORT_PERIODS, finRange, pickPeriod, tzMidnight } from "@/lib/finance-period";
import { canSeeCompanyMoney, financeContext } from "@/lib/payroll-server";
import { loadOverview, loadReceived } from "@/lib/payments-report-server";
import { NEW_TRADES, moduleOf, subsOn } from "@/lib/admin-data";
import CompanyReportView from "@/components/finances/CompanyReportView";
import { loadCompanyReport, loadMonthCard } from "@/lib/company-report-server";
import { loadMarketingRaw } from "@/lib/marketing-roi-server";
import { lastMonths, loadMonthReports, loadTradeReport } from "@/lib/trade-report-server";
import TradeReport from "@/components/reports/TradeReport";

export const dynamic = "force-dynamic";

// Reportes (Paso 5.10 → Paso 10h): abre en el Resumen.
//   ?tab=pnl · payments · team · parts  → cada reporte. Horas, Nómina y Mi tiempo viven en sus páginas, con las mismas pestañas.
export default async function JobReportsPage({ searchParams }: { searchParams?: { tab?: string; p?: string; d?: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) redirect("/dashboard/jobs/mine");
  const canPay = current.role === "owner" || current.role === "manager";
  const canMoney = canSeeCompanyMoney(current.role);
  const tab = searchParams?.tab ?? "overview";

  if (tab === "payments" && canMoney) {
    const ctx = await financeContext();
    const range = finRange(pickPeriod(searchParams?.p, REPORT_PERIODS, "month"), searchParams?.d ?? ctx.today, ctx.weekStartsOn, ctx.today);
    const r = await loadReceived(supabase, current.id, range.from, range.to);
    return <><TimeTabs tab="payments" canPay={canPay} canMoney={canMoney} /><PaymentsReport rows={r.rows} ok={r.ok} range={range} today={ctx.today} /></>;
  }
  // Paso F.1: una agencia no tiene trabajos; sus ganancias salen de facturas, entradas y gastos (la misma cuenta de Finanzas → Reportes)
  const agency = subsOn(current.industry);
  if (tab === "pnl" && agency && canMoney) {
    const ctx = await financeContext();
    const range = finRange(pickPeriod(searchParams?.p, REPORT_PERIODS, "month"), searchParams?.d ?? ctx.today, ctx.weekStartsOn, ctx.today);
    const [r, marketing] = await Promise.all([
      loadCompanyReport(supabase, current.id, range, ctx.tz, ctx.weekStartsOn, ctx.today),
      loadMarketingRaw(supabase, current.id, range.from, range.to, ctx.tz).catch(() => null),
    ]);
    return <><TimeTabs tab="pnl" canPay={canPay} canMoney={canMoney} /><CompanyReportView range={range} today={ctx.today} report={r.report} extras={r.extras} buckets={r.buckets} base="/dashboard/jobs/reports?tab=pnl&"
      needsExpensesSql={r.needsExpensesSql} needsPayrollSql={r.needsPayrollSql} companyName={current.name} preparedBy={user.fullName || user.email || ""} marketing={marketing} /></>;
  }
  if (tab === "team" || tab === "parts" || (tab === "pnl" && canPay)) {
    // Velocidad (25 dic): los datos de este mes ya vienen con la pantalla (y con la precarga al pasar el mouse). Antes abría vacía y los pedía después.
    const [data, initial] = await Promise.all([jobBasics(current.id), loadMonthRaw(supabase, current.id).catch(() => null)]);
    if (data.needsSql) return <JobsNeedSql />;
    return <><TimeTabs tab={tab} canPay={canPay} canMoney={canMoney} /><JobReports key={tab} hideTabs companyId={current.id} team={data.team} weekStartsOn={data.settings.week_starts_on} initialTab={tab} initial={initial}
      companyName={current.name} preparedBy={data.team.find((m) => m.user_id === user.id)?.full_name ?? user.email ?? ""} /></>;
  }
  // Paso M.1: en los oficios nuevos (Plomería…) arriba va el Reporte de trabajos: Cobrado · Gastos · Ganancia (dueño y gerente)
  const mod = moduleOf(current.industry ?? null);
  const trade = canPay && NEW_TRADES.has(mod);
  // Velocidad 4 (25 dic): los 6 meses (o solo el actual) se piden una vez y los usan el reporte del oficio y las tarjetas.
  // El equipo y los meses salen de una vez, sin esperar a la zona horaria (solo la necesitan los cobros).
  const months = lastMonths(trade ? 6 : 1);
  const basicsP = jobBasics(current.id), monthsP = loadMonthReports(supabase, current.id, months);
  basicsP.catch(() => null); monthsP.catch(() => null); // si algo falla, cada tarjeta lo maneja abajo
  const ctx = await financeContext();
  const [ov, minis, tr, mc] = await Promise.all([
    canMoney ? loadOverview(supabase, current.id, ctx.today, ctx.weekStartsOn).catch(() => null) : Promise.resolve(null),
    monthsP.then((raws) => loadMinis(raws[raws.length - 1], current.id, user.id, canPay)).catch(() => null),
    trade ? Promise.all([jobBasics(current.id), monthsP]).then(([b, raws]) => loadTradeReport(supabase, current.id, b.team, mod, months, raws)).catch(() => null) : Promise.resolve(null),
    agency && canMoney ? loadMonthCard(supabase, current.id, ctx.weekStartsOn, ctx.today).catch(() => null) : Promise.resolve(null),
  ]);
  if (mc && minis) minis.pnl = { revenue: mc.income, profit: mc.net, margin: mc.margin, lossJobs: 0 };
  return <><TimeTabs tab="overview" canPay={canPay} canMoney={canMoney} />{tr && <TradeReport data={tr} />}<ReportsOverview ov={ov} minis={minis} canMoney={canMoney} canPay={canPay} spent={mc ? mc.expenses : null} /></>;
}

// El mes actual, con la medianoche de la zona horaria de la compañía
async function loadMonthRaw(sb: Awaited<ReturnType<typeof getSession>>["supabase"], companyId: string): Promise<{ from: string; to: string; raw: RawReport } | null> {
  const { today, tz } = await financeContext();
  const [y, m] = today.split("-").map(Number);
  const first = `${today.slice(0, 7)}-01`, next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const from = tzMidnight(first, tz).toISOString(), to = tzMidnight(next, tz).toISOString();
  const { data, error } = await sb.rpc("job_reports", { p_company: companyId, p_from: from, p_to: to });
  if (error || !data) return null;
  return { from, to, raw: await withTypePay(sb, companyId, data as RawReport).catch(() => data as RawReport) };
}

// Paso 10i: los mini reportes de las tarjetas del Resumen (este mes), con la misma cuenta que cada reporte
async function loadMinis(raw: RawReport | null, companyId: string, userId: string, canPay: boolean): Promise<Minis | null> {
  if (!raw) return null;
  const basics = await jobBasics(companyId);
  const team = buildTeam(raw, basics.team);
  const parts = buildParts(raw, basics.team).totals;
  const pnl = canPay && raw.labor ? buildPnl(raw, basics.team).totals : null;
  return {
    pnl: pnl ? { revenue: pnl.revenue, profit: pnl.profit, margin: pnl.margin, lossJobs: pnl.lossJobs } : null,
    team: { jobsDone: team.totals.jobsDone, onTimePct: team.totals.onTimePct, people: team.rows.length },
    parts: { units: parts.units, value: parts.value },
    hours: { shiftMin: team.totals.shiftMin, siteMin: team.totals.siteMin },
    labor: canPay ? team.totals.labor : null,
    mine: { shiftMin: team.rows.find((r) => r.user_id === userId)?.shiftMin ?? 0 },
  };
}
