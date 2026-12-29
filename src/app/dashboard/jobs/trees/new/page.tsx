import NoAccess from "@/components/customers/NoAccess";
import TreeVisits from "@/components/trees/TreeVisits";
import TreeVisitForm from "@/components/trees/TreeVisitForm";
import { loadCustomerOptions } from "@/lib/jobs-server";
import { loadTreePrices, loadTreeVisits, treeSession } from "@/lib/trees-server";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: { customer?: string } }) {
  const { supabase, current, ok, boss } = await treeSession();
  if (!ok) return <NoAccess />;
  const [first, customers, p] = await Promise.all([loadTreeVisits(supabase, current.id), loadCustomerOptions(supabase, current.id), loadTreePrices(supabase, current.id)]);
  return <><TreeVisits companyId={current.id} first={first} /><TreeVisitForm key="new" companyId={current.id} customers={customers} prices={p.prices} own={p.own} boss={boss} presetCustomer={searchParams.customer} /></>;
}
