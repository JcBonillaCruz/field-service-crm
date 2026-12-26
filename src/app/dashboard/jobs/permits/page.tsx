import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { moduleOf } from "@/lib/admin-data";
import NoAccess from "@/components/customers/NoAccess";
import PermitsPage from "@/components/permits/PermitsPage";

export const dynamic = "force-dynamic";
const MODULES = ["hvac", "plumbing", "electrical", "construction", "restoration"]; // igual que PERMIT_MODULES (lib/permits es del navegador)

// Paso M.0b · Permisos e inspecciones de la ciudad
export default async function Page() {
  const { current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) return <NoAccess />;
  if (!MODULES.includes(moduleOf(current.industry))) notFound();
  return <PermitsPage companyId={current.id} />;
}
