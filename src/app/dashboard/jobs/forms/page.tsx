import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { JobType, canManageJobs } from "@/lib/jobs";
import NoAccess from "@/components/customers/NoAccess";
import FormsPage from "@/components/jobs/forms/FormsPage";

export const dynamic = "force-dynamic";

// Paso M.1b · Trabajos → Formularios: lo que el equipo llena en cada trabajo
export default async function Page() {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) return <NoAccess />;
  const { data } = await supabase.from("job_types").select("id, name, color, default_duration_min, form_kind, form_def_id, permit, permit_kind, position, is_active").eq("company_id", current.id).order("position").order("name");
  return <FormsPage companyId={current.id} types={(data ?? []) as JobType[]} />;
}
