import MoneyTabs from "@/components/expenses/MoneyTabs";
import { redirect } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import FinancingWorkspace from "@/components/finances/FinancingWorkspace";
import { Financed, financingError, moveTargets, needsFinancingSql } from "@/lib/financing";
import { canSeeCompanyMoney, financeContext } from "@/lib/payroll-server";

export const dynamic = "force-dynamic";

// Finances → Financing (Paso 5.10d): compras a pagos (troca, herramientas, material). Dueño y manager.
export default async function FinancingPage() {
  const { supabase, current, today, companies } = await financeContext();
  if (!current) redirect("/dashboard");
  if (!canSeeCompanyMoney(current.role)) return <NoAccess />;
  // 8 dic 2026: los pagos son SOLO manuales (Juan): ya no se anotan solos
  const { data, error } = await supabase.rpc("financing_list", { p_company: current.id });
  return <><MoneyTabs active="financing" canMoney /><FinancingWorkspace companyId={current.id} companyName={current.name} today={today} list={(error ? [] : data ?? []) as Financed[]} needsSql={needsFinancingSql(error)} moveTo={moveTargets(companies, current)} error={error && !needsFinancingSql(error) ? financingError(error) : ""} /></>;
}
