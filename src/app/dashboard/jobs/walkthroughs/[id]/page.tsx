import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { loadCustomerOptions } from "@/lib/jobs-server";
import NoAccess from "@/components/customers/NoAccess";
import WalkthroughForm from "@/components/jobs/walkthrough/WalkthroughForm";
import { WALK_SELECT, Walkthrough } from "@/lib/walkthrough";
import { walkBasics } from "@/lib/walkthrough-server";

export const dynamic = "force-dynamic";

export default async function EditWalkthroughPage({ params }: { params: { id: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) return <NoAccess />;
  const [basics, customers, res] = await Promise.all([
    walkBasics(supabase, current.id), loadCustomerOptions(supabase, current.id),
    supabase.from("cleaning_walkthroughs").select(WALK_SELECT).eq("company_id", current.id).eq("id", params.id).maybeSingle(),
  ]);
  if (!basics.cleaning || !res.data) notFound();
  return <WalkthroughForm companyId={current.id} actor={user.fullName || user.email || ""} customers={customers} prices={basics.prices} initial={res.data as Walkthrough} />;
}
