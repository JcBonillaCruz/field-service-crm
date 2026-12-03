import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { loadCustomerOptions } from "@/lib/jobs-server";
import NoAccess from "@/components/customers/NoAccess";
import WalkthroughForm from "@/components/jobs/walkthrough/WalkthroughForm";
import { walkBasics } from "@/lib/walkthrough-server";

export const dynamic = "force-dynamic";

export default async function NewWalkthroughPage({ searchParams }: { searchParams: { customer?: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) return <NoAccess />;
  const [basics, customers] = await Promise.all([walkBasics(supabase, current.id), loadCustomerOptions(supabase, current.id)]);
  if (!basics.cleaning) notFound();
  return <WalkthroughForm companyId={current.id} actor={user.fullName || user.email || ""} customers={customers} prices={basics.prices} presetCustomer={searchParams.customer} />;
}
