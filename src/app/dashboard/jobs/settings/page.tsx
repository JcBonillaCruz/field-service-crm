import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { jobBasics } from "@/lib/jobs-basics";
import { moduleOf } from "@/lib/admin-data";
import { PoolSettings, poolSettings } from "@/lib/pools";
import NoAccess from "@/components/customers/NoAccess";
import JobSettingsForm from "@/components/jobs/JobSettingsForm";
import JobsNeedSql from "@/components/jobs/JobsNeedSql";

export const dynamic = "force-dynamic";

export default async function JobSettingsPage({ searchParams }: { searchParams?: { sec?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (current.role !== "owner" && current.role !== "manager") return <NoAccess />;
  const isPool = moduleOf(current.industry) === "pool";
  const [data, pools] = await Promise.all([jobBasics(current.id),
    isPool ? supabase.from("pool_settings").select("chem_billing, ranges, old_years, old_alert, formula_mode, tasks, photo_required").eq("company_id", current.id).maybeSingle() : null]);
  if (data.needsSql) return <JobsNeedSql />;
  return <JobSettingsForm companyId={current.id} settings={data.settings} types={data.types} tags={data.tags} team={data.team} templates={data.templates} initialSec={searchParams?.sec} pools={isPool ? poolSettings(pools?.data as Partial<PoolSettings> | null) : undefined} />;
}
