import { loadCustomerOptions } from "@/lib/jobs-server";
import NoAccess from "@/components/customers/NoAccess";
import PoolForm from "@/components/pools/PoolForm";
import { loadFormulas, poolSession } from "@/lib/pools-server";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: { customer?: string } }) {
  const { supabase, current, ok } = await poolSession();
  if (!ok) return <NoAccess />;
  const [d, customers] = await Promise.all([loadFormulas(supabase, current.id), loadCustomerOptions(supabase, current.id)]);
  return <PoolForm companyId={current.id} customers={customers} settings={d.settings} presetCustomer={searchParams.customer} />;
}
