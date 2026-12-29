import NoAccess from "@/components/customers/NoAccess";
import SeoDesk from "@/components/seo/SeoDesk";
import { getSession } from "@/lib/session";
import { loadSeoTeam, seoRpc, seoSession } from "@/lib/seo-server";
import type { SeoDeskData, SeoNow } from "@/lib/seo";

export const dynamic = "force-dynamic";

// Paso M.5a · Marketing → Mesa de trabajo (solo empresas de marketing / SEO / diseño web)
export default async function Page() {
  const { supabase, current, ok, boss } = await seoSession();
  if (!ok) return <NoAccess />;
  const [{ user }, first, firstNow, team] = await Promise.all([getSession(), seoRpc<SeoDeskData>(supabase, "seo_desk", { p_company: current.id }), seoRpc<SeoNow>(supabase, "seo_now", { p_company: current.id }), loadSeoTeam(supabase, current.id)]);
  return <SeoDesk companyId={current.id} first={first} firstNow={firstNow} team={team} boss={boss} me={user.id} />;
}
