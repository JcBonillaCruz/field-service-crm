import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageSales } from "@/lib/sales";
import NoAccess from "@/components/customers/NoAccess";
import { PROSPECT_QUOTE_SELECT, PROSPECT_SELECT, Prospect, ProspectQuote } from "@/lib/prospects";
import ProspectsBoard from "@/components/prospects/ProspectsBoard";

export const dynamic = "force-dynamic";

// Paso P.2 · Prospect Leads: todos los leads (reserva en línea y escritos a mano) con su estado, cotizaciones y seguimiento
export default async function ProspectsPage({ searchParams }: { searchParams?: { new?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageSales(current.role)) return <NoAccess />;
  const [leads, quotes] = await Promise.all([
    supabase.from("leads").select(PROSPECT_SELECT).eq("company_id", current.id).order("last_activity_at", { ascending: false }).limit(2000),
    supabase.from("sales_docs").select(PROSPECT_QUOTE_SELECT).eq("company_id", current.id).eq("kind", "quote").not("lead_id", "is", null).order("created_at", { ascending: false }).limit(4000),
  ]);
  return <ProspectsBoard companyId={current.id} initial={(leads.data ?? []) as Prospect[]} initialQuotes={(quotes.data ?? []) as ProspectQuote[]} openNew={searchParams?.new === "1"} />;
}
