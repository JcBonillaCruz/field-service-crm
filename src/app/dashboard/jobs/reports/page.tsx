import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { loadJobBasics } from "@/lib/jobs-server";
import JobsNeedSql from "@/components/jobs/JobsNeedSql";
import JobReports from "@/components/jobs/reports/JobReports";
import TimeTabs from "@/components/jobs/time/TimeTabs";
import ReportsOverview from "@/components/reports/ReportsOverview";
import PaymentsReport from "@/components/reports/PaymentsReport";
import { REPORT_PERIODS, finRange, pickPeriod } from "@/lib/finance-period";
import { canSeeCompanyMoney, financeContext } from "@/lib/payroll-server";
import { loadOverview, loadReceived } from "@/lib/payments-report-server";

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
  if (tab === "team" || tab === "parts" || (tab === "pnl" && canPay)) {
    const data = await loadJobBasics(supabase, current.id);
    if (data.needsSql) return <JobsNeedSql />;
    return <><TimeTabs tab={tab} canPay={canPay} canMoney={canMoney} /><JobReports key={tab} hideTabs companyId={current.id} team={data.team} weekStartsOn={data.settings.week_starts_on} initialTab={tab}
      companyName={current.name} preparedBy={data.team.find((m) => m.user_id === user.id)?.full_name ?? user.email ?? ""} /></>;
  }
  const ctx = await financeContext();
  const ov = canMoney ? await loadOverview(supabase, current.id, ctx.today, ctx.weekStartsOn).catch(() => null) : null;
  return <><TimeTabs tab="overview" canPay={canPay} canMoney={canMoney} /><ReportsOverview ov={ov} canMoney={canMoney} canPay={canPay} /></>;
}
