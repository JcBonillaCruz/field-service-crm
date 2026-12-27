import { notFound } from "next/navigation";
import { loadCustomerOptions } from "@/lib/jobs-server";
import NoAccess from "@/components/customers/NoAccess";
import PoolForm from "@/components/pools/PoolForm";
import { loadPoolPage, poolSession } from "@/lib/pools-server";
import { isUuid } from "@/lib/pools";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: { id: string } }) {
  const { supabase, current, ok } = await poolSession();
  if (!ok) return <NoAccess />;
  if (!isUuid(params.id)) notFound();
  const [d, customers] = await Promise.all([loadPoolPage(supabase, current.id, params.id), loadCustomerOptions(supabase, current.id)]);
  if (!d.pool) notFound();
  return <PoolForm companyId={current.id} customers={customers} settings={d.settings} pool={d.pool} urls={d.urls} />;
}
