import NoAccess from "@/components/customers/NoAccess";
import SeoMessages from "@/components/seo/SeoMessages";
import { loadClientNames, loadSeoTeam, seoRpc, seoSession } from "@/lib/seo-server";
import type { InboxRow, SeoThreadData } from "@/lib/seo-portal";

export const dynamic = "force-dynamic";

// Paso M.5b · Marketing → Mensajes: lo que se habla con cada cliente por su enlace. ?client= abre su conversación, ?ask= pide aprobar esa tarea, ?send= manda su enlace.
export default async function Page({ searchParams: q }: { searchParams: { client?: string; ask?: string; send?: string } }) {
  const { supabase, current, ok } = await seoSession();
  if (!ok) return <NoAccess />;
  const [clients, inbox, team] = await Promise.all([loadClientNames(supabase, current.id), seoRpc<InboxRow[]>(supabase, "seo_inbox", { p_company: current.id }), loadSeoTeam(supabase, current.id)]);
  // Solo clientes de esta compañía
  const id = clients.find((c) => c.id === q.client)?.id;
  const thread = id ? await seoRpc<SeoThreadData>(supabase, "seo_thread", { p_client: id, p_read: false }) : null;
  return <SeoMessages companyId={current.id} company={current.name} inbox={inbox} first={thread} clients={clients} team={team} ask={q.ask} send={q.send === "1"} />;
}
