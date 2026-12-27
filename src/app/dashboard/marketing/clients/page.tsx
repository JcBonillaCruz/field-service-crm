import NoAccess from "@/components/customers/NoAccess";
import SeoClients from "@/components/seo/SeoClients";
import { getSession } from "@/lib/session";
import { loadSeoTeam, seoRpc, seoSession } from "@/lib/seo-server";
import type { SeoClientRow } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: { new?: string } }) {
  const { supabase, current, ok, boss } = await seoSession();
  if (!ok) return <NoAccess />;
  const [{ user }, first, team] = await Promise.all([getSession(), seoRpc<{ today: string; clients: SeoClientRow[] }>(supabase, "seo_clients_page", { p_company: current.id }), loadSeoTeam(supabase, current.id)]);
  return <SeoClients companyId={current.id} first={first} team={team} boss={boss} me={user.id} openNew={searchParams.new === "1"} />;
}
