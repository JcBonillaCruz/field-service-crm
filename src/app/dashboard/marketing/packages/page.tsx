import NoAccess from "@/components/customers/NoAccess";
import SeoPackages from "@/components/seo/SeoPackages";
import { loadPackages, loadSeoTeam, seoSession } from "@/lib/seo-server";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: { new?: string } }) {
  const { supabase, current, ok, boss } = await seoSession();
  if (!ok) return <NoAccess />;
  const [packages, team] = await Promise.all([loadPackages(supabase, current.id), loadSeoTeam(supabase, current.id)]);
  return <SeoPackages companyId={current.id} packages={packages} team={team} boss={boss} openNew={searchParams.new === "1"} />;
}
