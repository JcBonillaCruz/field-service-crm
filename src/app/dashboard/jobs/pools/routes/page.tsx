import NoAccess from "@/components/customers/NoAccess";
import PoolRoutes from "@/components/pools/PoolRoutes";
import { addDaysIso, dayKeyIn, isIsoDay, safeTz, weekStartIso } from "@/lib/finance-period";
import { jobBasics } from "@/lib/jobs-basics";
import type { RoutesData } from "@/lib/pool-routes";
import { poolSession } from "@/lib/pools-server";

export const dynamic = "force-dynamic";

// Paso M.3c · Rutas del día por técnico
export default async function Page({ searchParams }: { searchParams: { day?: string; move?: string } }) {
  const { supabase, current, ok } = await poolSession();
  if (!ok) return <NoAccess />;
  const { settings: s, team } = await jobBasics(current.id);
  const tz = safeTz(s.timezone), today = dayKeyIn(tz)(new Date()), day = isIsoDay(searchParams.day) ? searchParams.day : today, from = weekStartIso(day, s.week_starts_on);
  const { data, error } = await supabase.rpc("pool_routes_page", { p_company: current.id, p_day: day, p_from: from, p_to: addDaysIso(day, 16) });
  if (error) throw new Error(error.message);
  return <PoolRoutes key={day} companyId={current.id} company={current.name} day={day} today={today} weekFrom={from} tz={tz} job={s} team={team} data={data as RoutesData} openMove={searchParams.move === "1"} />;
}
