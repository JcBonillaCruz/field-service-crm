import NoAccess from "@/components/customers/NoAccess";
import PoolsWorkspace from "@/components/pools/PoolsWorkspace";
import { loadPoolPage, poolSession } from "@/lib/pools-server";

export const dynamic = "force-dynamic";

// Paso M.3a · Trabajos → Albercas (solo el módulo Pool)
export default async function Page() {
  const { supabase, current, ok, boss } = await poolSession();
  if (!ok) return <NoAccess />;
  const d = await loadPoolPage(supabase, current.id, undefined, boss);
  return <PoolsWorkspace companyId={current.id} boss={boss} {...d} opened={false} />;
}
