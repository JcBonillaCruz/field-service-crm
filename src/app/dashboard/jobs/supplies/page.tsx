import { notFound, redirect } from "next/navigation";
import { financeContext } from "@/lib/payroll-server";
import { moduleOf } from "@/lib/admin-data";
import { loadLeadSupplies } from "@/lib/crew-supplies";
import LeadSupplies from "@/components/inventory/supplies/LeadSupplies";

export const dynamic = "force-dynamic";

// Paso 7.6f · Trabajos → Suministros de mi equipo (la encargada, desde el celular). Solo limpieza.
export default async function LeadSuppliesPage() {
  const { supabase, current, today } = await financeContext();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "cleaning") notFound();
  const r = await loadLeadSupplies(supabase, current.id, today);
  return <LeadSupplies view={r.view} supplies={r.supplies} today={today} needsSql={r.needsSql} />;
}
