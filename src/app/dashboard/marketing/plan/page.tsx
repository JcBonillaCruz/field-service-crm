import NoAccess from "@/components/customers/NoAccess";
import SeoPlan from "@/components/seo/SeoPlan";
import { loadClientNames, loadSeoTeam, seoRpc, seoSession } from "@/lib/seo-server";
import { KINDS, STATUSES, SeoBoard, SeoKind, SeoStatus } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams: q }: { searchParams: { client?: string; status?: string; kind?: string; new?: string } }) {
  const { supabase, current, ok } = await seoSession();
  if (!ok) return <NoAccess />;
  const [first, clients, team] = await Promise.all([seoRpc<SeoBoard>(supabase, "seo_board", { p_company: current.id }), loadClientNames(supabase, current.id), loadSeoTeam(supabase, current.id)]);
  const start = { client: clients.some((c) => c.id === q.client) ? q.client! : "all", status: STATUSES.includes(q.status as SeoStatus) ? (q.status as SeoStatus) : undefined, kind: KINDS.includes(q.kind as SeoKind) ? (q.kind as SeoKind) : ("all" as const), fresh: q.new === "1" && clients.some((c) => c.active) };
  return <SeoPlan key={JSON.stringify(q)} companyId={current.id} first={first} clients={clients} team={team} start={start} />;
}
