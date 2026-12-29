import NoAccess from "@/components/customers/NoAccess";
import TreeVisits from "@/components/trees/TreeVisits";
import { loadTreeVisits, treeSession } from "@/lib/trees-server";

export const dynamic = "force-dynamic";

// Paso M.4a · Trabajos → Visitas para cotizar (solo el módulo Jardinería)
export default async function Page() {
  const { supabase, current, ok } = await treeSession();
  if (!ok) return <NoAccess />;
  return <TreeVisits companyId={current.id} first={await loadTreeVisits(supabase, current.id)} />;
}
