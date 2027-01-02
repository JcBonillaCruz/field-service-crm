import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { jobBasics } from "@/lib/jobs-basics";
import JobsNeedSql from "@/components/jobs/JobsNeedSql";
import TeamTimesheets from "@/components/jobs/time/TeamTimesheets";
import TimeTabs from "@/components/jobs/time/TimeTabs";
import PayrollWorkspace from "@/components/finances/PayrollWorkspace";
import { PAYROLL_PERIODS, finRange, pickPeriod } from "@/lib/finance-period";
import { canSeeCompanyMoney, financeContext, loadPayroll } from "@/lib/payroll-server";

export const dynamic = "force-dynamic";

// Timesheets de la oficina (Paso 5.7): horas de todo el equipo, correcciones y exportar a Excel.
// Paso 7.6b: pestaña "Pagos" (dueño y manager) con lo que se le debe a cada quien — por hora con horas extra,
// por trabajo (trabajo por trabajo y su pago), por porcentaje — descuentos, neto y "Marcar pagado" (crea el gasto).
export default async function TimesheetsPage({ searchParams }: { searchParams?: { tab?: string; p?: string; d?: string; u?: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) redirect("/dashboard/jobs/my-timesheet");
  const canPay = canSeeCompanyMoney(current.role);
  if (searchParams?.tab === "pay" && canPay) {
    const ctx = await financeContext();
    const range = finRange(pickPeriod(searchParams?.p, PAYROLL_PERIODS, "week"), searchParams?.d ?? ctx.today, ctx.weekStartsOn, ctx.today);
    const r = await loadPayroll(supabase, current.id, range, ctx.tz, ctx.weekStartsOn, { liabilities: true });
    return (
      <>
        <TimeTabs tab="pay" canPay />
        <PayrollWorkspace companyId={current.id} isOwner={current.role === "owner"} range={range} today={ctx.today} payroll={r.payroll} needsSql={r.needsSql} error={r.error}
          timeReady={r.timeReady} companyName={current.name} preparedBy={user.fullName || user.email || ""} deductions={r.deductions} charges={r.charges} liabilities={r.liabilities} basePath="/dashboard/jobs/timesheets?tab=pay" embedded />
      </>
    );
  }
  const data = await jobBasics(current.id);
  if (data.needsSql) return <JobsNeedSql />;
  return (
    <>
      <TimeTabs tab="hours" canPay={canPay} />
      <TeamTimesheets companyId={current.id} team={data.team} weekStartsOn={data.settings.week_starts_on}
        canDelete={current.role === "owner" || current.role === "manager"} openUser={searchParams?.u ?? null} openDay={searchParams?.u ? searchParams?.d ?? null : null} />
    </>
  );
}
