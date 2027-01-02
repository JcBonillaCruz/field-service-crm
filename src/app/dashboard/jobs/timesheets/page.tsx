import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { jobBasics } from "@/lib/jobs-basics";
import JobsNeedSql from "@/components/jobs/JobsNeedSql";
import TeamTimesheets from "@/components/jobs/time/TeamTimesheets";
import TimeTabs from "@/components/jobs/time/TimeTabs";
import { canSeeCompanyMoney } from "@/lib/payroll-server";

export const dynamic = "force-dynamic";

// Timesheets de la oficina (Paso 5.7): horas de todo el equipo, correcciones y exportar a Excel.
export default async function TimesheetsPage({ searchParams }: { searchParams?: { tab?: string; d?: string; u?: string } }) {
  const { current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) redirect("/dashboard/jobs/my-timesheet");
  const canPay = canSeeCompanyMoney(current.role);
  if (searchParams?.tab === "pay" && canPay) redirect("/dashboard/team/payroll"); // Paso N.1b: Nómina vive en Equipo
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
