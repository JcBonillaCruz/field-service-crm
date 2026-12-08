import { redirect } from "next/navigation";
import { SalesLayout } from "@/components/sales/SalesPages";
import { getSession } from "@/lib/session";
import { subsOn } from "@/lib/admin-data";

// Paso C.0m: Suscripciones solo para empresas de marketing / SEO / diseño web.
// HVAC, limpieza y construcción usan planes de mantenimiento / limpiezas recurrentes (se cobra cada visita).
export default async function Layout({ children }: { children: React.ReactNode }) {
  const { current } = await getSession();
  if (current && !subsOn(current.industry)) redirect("/dashboard/quotes");
  return <SalesLayout module="subscriptions">{children}</SalesLayout>;
}
