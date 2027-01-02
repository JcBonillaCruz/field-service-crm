import { redirect } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import { TeamTabs } from "@/components/ui/MergedTabs";
import RunDetail from "@/components/team/payroll/RunDetail";
import { canSeeCompanyMoney, companyInfo, financeContext } from "@/lib/payroll-server";
import { loadPayrollYear, loadSavedPays } from "@/lib/payroll-settings";
import type { TeamMember } from "@/lib/jobs";

export const dynamic = "force-dynamic";

// Equipo → Nómina → una nómina (Paso N.1b). run = su id, o p_desde_hasta_pagado para pagos sueltos de antes
export default async function PayrollRunPage({ params }: { params: { run: string } }) {
  const { supabase, current } = await financeContext();
  if (!current) redirect("/dashboard");
  if (!canSeeCompanyMoney(current.role)) return <NoAccess />;
  const run = decodeURIComponent(params.run);
  if (!/^([0-9a-f-]{36}|p_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2})$/i.test(run)) redirect("/dashboard/team/payroll");
  const pays = await loadSavedPays(supabase, current.id, { run }).catch(() => []);
  if (!pays.length) redirect("/dashboard/team/payroll");
  const [team, co, year] = await Promise.all([supabase.rpc("job_team", { p_company: current.id }), companyInfo(supabase, current), loadPayrollYear(supabase, current.id, Number(pays[0].paid_on.slice(0, 4)))]);
  return <><TeamTabs active="payroll" canPay /><RunDetail co={co} pays={pays} team={(team.data ?? []) as TeamMember[]} partial={Boolean(year?.runs.find((r) => r.key === run)?.partial)} /></>;
}
