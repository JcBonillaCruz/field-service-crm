import { notFound } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import TreeVisits from "@/components/trees/TreeVisits";
import TreeVisitForm from "@/components/trees/TreeVisitForm";
import { loadCustomerOptions } from "@/lib/jobs-server";
import { isUuid } from "@/lib/pools";
import { loadTreePrices, loadTreeVisit, loadTreeVisits, treeSession } from "@/lib/trees-server";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: { id: string } }) {
  const { supabase, current, ok, boss } = await treeSession();
  if (!ok) return <NoAccess />;
  if (!isUuid(params.id)) notFound();
  const [first, customers, p, d] = await Promise.all([loadTreeVisits(supabase, current.id), loadCustomerOptions(supabase, current.id), loadTreePrices(supabase, current.id), loadTreeVisit(supabase, current.id, params.id)]);
  if (!d) notFound();
  return <><TreeVisits companyId={current.id} first={first} /><TreeVisitForm key={params.id} companyId={current.id} customers={customers} prices={p.prices} own={p.own} boss={boss} visit={d.visit} urls={d.urls} /></>;
}
