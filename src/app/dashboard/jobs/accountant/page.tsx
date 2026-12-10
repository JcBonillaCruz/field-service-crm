import AccountantScreen, { type AccParams } from "@/components/finances/AccountantScreen";

export const dynamic = "force-dynamic";

// Paso 10.5 · Trabajos → Reportes → Contador (la misma pantalla que Finanzas → Contador)
export default function JobsAccountantPage({ searchParams }: { searchParams?: AccParams }) {
  return <AccountantScreen searchParams={searchParams} base="/dashboard/jobs/accountant" />;
}
