import { redirect } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import { TeamTabs } from "@/components/ui/MergedTabs";
import PayrollHome, { OffSoon } from "@/components/team/payroll/PayrollHome";
import { dayKeyIn, isIsoDay } from "@/lib/finance-period";
import { canSeeCompanyMoney, companyInfo, financeContext, loadPayroll } from "@/lib/payroll-server";
import { loadPayrollSettings, loadPayrollYear, nextPayDay, periodOf } from "@/lib/payroll-settings";

export const dynamic = "force-dynamic";

// Equipo → Nómina (Paso N.1b). Dueño y manager. ?pay=día de pago · ?y=año del historial
export default async function TeamPayrollPage({ searchParams }: { searchParams?: { pay?: string; y?: string } }) {
  const { supabase, current, user, tz, weekStartsOn, today } = await financeContext();
  if (!current) redirect("/dashboard");
  if (!canSeeCompanyMoney(current.role)) return <NoAccess />;
  const settings = await loadPayrollSettings(supabase, current.id);
  const payDay = isIsoDay(searchParams?.pay) ? searchParams!.pay! : nextPayDay(settings, today) ?? today;
  const range = periodOf(settings.frequency, payDay, weekStartsOn);
  const thisYear = Number(today.slice(0, 4)), y = Number(searchParams?.y), historyYear = y >= 2000 && y <= 2100 ? y : thisYear;
  const [r, co, other, off] = await Promise.all([
    loadPayroll(supabase, current.id, range, tz, weekStartsOn, { liabilities: true, settings, paidOn: today }),
    companyInfo(supabase, current),
    historyYear === thisYear ? Promise.resolve(null) : loadPayrollYear(supabase, current.id, historyYear),
    supabase.from("team_time_off").select("user_id, starts_at").eq("company_id", current.id).gt("ends_at", new Date().toISOString()).order("starts_at").limit(500),
  ]);
  const names = new Map(r.team.map((m) => [m.user_id, m.full_name])), key = dayKeyIn(tz);
  const offs: OffSoon[] = ((off.data ?? []) as { user_id: string; starts_at: string }[]).map((o) => ({ user_id: o.user_id, name: names.get(o.user_id) ?? "", day: key(new Date(o.starts_at)) }));
  return <><TeamTabs active="payroll" canPay /><PayrollHome co={co} by={user.fullName || user.email || ""} today={today} payDay={payDay} range={{ from: range.from, to: range.to }} settings={settings} payroll={r.payroll} error={r.error} timeReady={r.timeReady}
    deductions={r.deductions} charges={r.charges} liabilities={r.liabilities} year={r.year} history={historyYear === thisYear ? r.year : other} historyYear={historyYear} offs={offs} /></>;
}
