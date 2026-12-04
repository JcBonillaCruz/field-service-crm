import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { leadSuppliesBadge } from "@/lib/crew-supplies";
import { financeContext } from "@/lib/payroll-server";
import MyJobs from "@/components/jobs/tech/MyJobs";

export const dynamic = "force-dynamic";

// Técnico (y cualquiera que tenga trabajos asignados): sus trabajos del día
// Paso 7.6f: si es encargada de un equipo de trabajo (limpieza), sale el atajo "Suministros" con las hojas pendientes
export default async function MyJobsPage() {
  const { current, user, firstName } = await getSession();
  if (!current) redirect("/dashboard");
  let supplies: number | null = null;
  if (moduleOf(current.industry) === "cleaning") {
    const { supabase, today } = await financeContext();
    supplies = await leadSuppliesBadge(supabase, current.id, today).catch(() => null);
  }
  return <MyJobs companyId={current.id} userId={user.id} firstName={firstName} supplies={supplies} />;
}
