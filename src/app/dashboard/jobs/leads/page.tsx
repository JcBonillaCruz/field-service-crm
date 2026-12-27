import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { LEAD_SELECT, Lead } from "@/lib/booking";
import LeadsInbox from "@/components/jobs/leads/LeadsInbox";

export const dynamic = "force-dynamic";

// Paso 9.3 · Leads (solicitudes de los formularios de reserva en línea). Dueño, gerente y oficina.
export default async function LeadsPage({ searchParams }: { searchParams?: { lead?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) redirect("/dashboard/jobs/mine");
  const { data } = await supabase.from("leads").select(LEAD_SELECT).eq("company_id", current.id).neq("source", "manual").order("created_at", { ascending: false }).limit(500);
  return <LeadsInbox companyId={current.id} initial={(data ?? []) as Lead[]} openId={searchParams?.lead} canSetup={current.role === "owner" || current.role === "manager"} />;
}
