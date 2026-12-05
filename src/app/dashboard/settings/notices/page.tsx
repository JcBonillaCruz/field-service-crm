import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import NoAccess from "@/components/customers/NoAccess";
import NoticesForm from "@/components/settings/NoticesForm";
import type { JobSettings } from "@/lib/jobs";

export const dynamic = "force-dynamic";

// Paso 11.1 · Ajustes generales → Avisos al cliente (los mismos de Trabajos → Ajustes, para todos los módulos)
export default async function NoticesSettingsPage() {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (current.role !== "owner" && current.role !== "manager") return <NoAccess />;
  let row = await supabase.from("job_settings").select("*").eq("company_id", current.id).maybeSingle();
  if (!row.error && !row.data) {
    await supabase.rpc("job_ensure_setup", { p_company: current.id });
    row = await supabase.from("job_settings").select("*").eq("company_id", current.id).maybeSingle();
  }
  return <NoticesForm companyId={current.id} settings={(row.data ?? {}) as JobSettings} />;
}
