import { notFound, redirect } from "next/navigation";
import { financeContext } from "@/lib/payroll-server";
import { canManageInventory } from "@/lib/inventory";
import { moduleOf } from "@/lib/admin-data";
import { loadSupplies } from "@/lib/crew-supplies";
import NoAccess from "@/components/customers/NoAccess";
import SuppliesWorkspace from "@/components/inventory/supplies/SuppliesWorkspace";

export const dynamic = "force-dynamic";

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const TABS = ["today", "supplies", "damages", "history"] as const;

// Paso 7.6 · Inventario → Suministros del equipo de trabajo (solo limpieza; dueño, manager y oficina)
export default async function SuppliesPage({ searchParams }: { searchParams: { day?: string; tab?: string } }) {
  const { supabase, current, today } = await financeContext();
  if (!current) redirect("/dashboard");
  if (!canManageInventory(current.role)) return <NoAccess />;
  if (moduleOf(current.industry) !== "cleaning") notFound();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.day ?? "") ? (searchParams.day as string) : today;
  // Hojas de 60 días para el historial (y siempre la del día elegido)
  const from = [addDays(today, -60), day].sort()[0];
  const to = [addDays(today, 7), day].sort()[1];
  const data = await loadSupplies(supabase, current.id, from, to);
  const tab = (TABS as readonly string[]).includes(searchParams.tab ?? "") ? (searchParams.tab as (typeof TABS)[number]) : "today";
  return (
    <SuppliesWorkspace companyId={current.id} data={data} day={day} today={today}
      canPay={current.role === "owner" || current.role === "manager"} initialTab={tab} />
  );
}
