import { notFound } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import PoolsWorkspace from "@/components/pools/PoolsWorkspace";
import { loadPoolPage, poolSession } from "@/lib/pools-server";
import { isUuid } from "@/lib/pools";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: { id: string } }) {
  const { supabase, current, ok, boss } = await poolSession();
  if (!ok) return <NoAccess />;
  if (!isUuid(params.id)) notFound();
  const d = await loadPoolPage(supabase, current.id, params.id, boss);
  if (!d.pool) notFound();
  return <PoolsWorkspace companyId={current.id} boss={boss} {...d} opened />;
}
