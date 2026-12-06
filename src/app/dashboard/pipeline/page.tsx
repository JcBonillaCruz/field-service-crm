import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { LEAD_SELECT, Lead } from "@/lib/booking";
import { loadPrefs } from "@/lib/sales-server";
import { PIPE_QUOTE_SELECT, PipeQuote } from "@/lib/pipeline";
import PipelineBoard from "@/components/pipeline/PipelineBoard";

export const dynamic = "force-dynamic";

// Paso 11.6 · Pipeline de ventas (todos los módulos). Dueño, gerente y oficina.
// Trae todo lo abierto y lo cerrado del último año (el filtro de periodo se aplica en la pantalla).
export default async function PipelinePage() {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) redirect("/dashboard/jobs/mine");
  const since = new Date(Date.now() - 400 * 86400000).toISOString();
  const [leads, quotes, prefs] = await Promise.all([
    supabase.from("leads").select(LEAD_SELECT).eq("company_id", current.id).or(`status.in.(new,contacted),created_at.gte.${since}`).order("created_at", { ascending: false }).limit(1500),
    supabase.from("sales_docs").select(PIPE_QUOTE_SELECT).eq("company_id", current.id).eq("kind", "quote").or(`status.in.(draft,sent,viewed),updated_at.gte.${since}`).order("updated_at", { ascending: false }).limit(2000),
    loadPrefs(supabase, current.id),
  ]);
  return (
    <PipelineBoard companyId={current.id} actor={user.fullName || user.email} initialLeads={(leads.data ?? []) as Lead[]} initialQuotes={(quotes.data ?? []) as PipeQuote[]}
      settings={prefs.quote_settings} canSetup={current.role === "owner" || current.role === "manager"} />
  );
}
