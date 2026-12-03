import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import NoAccess from "@/components/customers/NoAccess";
import WalkthroughList from "@/components/jobs/walkthrough/WalkthroughList";
import { WALK_SELECT, Walkthrough } from "@/lib/walkthrough";
import { walkBasics } from "@/lib/walkthrough-server";

export const dynamic = "force-dynamic";

// Paso 7.2 · Jobs → Revisiones de casa (solo limpieza)
export default async function WalkthroughsPage({ searchParams }: { searchParams: { saved?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) return <NoAccess />;
  const [basics, res] = await Promise.all([
    walkBasics(supabase, current.id),
    supabase.from("cleaning_walkthroughs").select(WALK_SELECT).eq("company_id", current.id).order("created_at", { ascending: false }).limit(1000),
  ]);
  if (!basics.cleaning) notFound();
  return <WalkthroughList rows={(res.data ?? []) as Walkthrough[]} needsSql={Boolean(res.error)} saved={Boolean(searchParams.saved)} serviceNames={basics.serviceNames} />;
}
