import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs, TeamMember } from "@/lib/jobs";
import { moduleOf } from "@/lib/admin-data";
import { loadCrews, CrewPay } from "@/lib/crews";
import NoAccess from "@/components/customers/NoAccess";
import CrewsWorkspace from "@/components/jobs/crews/CrewsWorkspace";

export const dynamic = "force-dynamic";

// Paso 7.4 · Jobs → Cuadrillas (solo limpieza)
export default async function CrewsPage({ searchParams }: { searchParams: { new?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) return <NoAccess />;
  if (moduleOf(current.industry) !== "cleaning") notFound();
  const money = current.role === "owner" || current.role === "manager";
  const [crews, team, pay] = await Promise.all([
    loadCrews(supabase, current.id),
    supabase.rpc("job_team", { p_company: current.id }),
    money ? supabase.from("crew_member_pay").select("member_id, worker_type, pay_type, pay_rate").eq("company_id", current.id) : Promise.resolve({ data: [] }),
  ]);
  return (
    <CrewsWorkspace companyId={current.id} crews={crews.crews} needsSql={crews.needsSql} team={(team.data ?? []) as TeamMember[]}
      pays={((pay.data ?? []) as CrewPay[]).map((p) => ({ ...p, pay_rate: p.pay_rate == null ? null : Number(p.pay_rate) }))}
      canSeePay={money} openNew={Boolean(searchParams.new)} />
  );
}
