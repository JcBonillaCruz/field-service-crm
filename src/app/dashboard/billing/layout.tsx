import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import BillingShell from "@/components/billing/BillingShell";

// Paso 10.4b · Facturación del plan de BrightPro: solo dueño y gerente
export default async function BillingLayout({ children }: { children: React.ReactNode }) {
  const { current } = await getSession();
  if (!current || (current.role !== "owner" && current.role !== "manager")) redirect("/dashboard");
  return <BillingShell>{children}</BillingShell>;
}
