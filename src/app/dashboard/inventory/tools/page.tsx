import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageInventory } from "@/lib/inventory";
import { loadMyTools, loadTools } from "@/lib/work-tools";
import ToolsWorkspace from "@/components/inventory/tools/ToolsWorkspace";
import MyTools from "@/components/inventory/tools/MyTools";

export const dynamic = "force-dynamic";

// Paso 7.6g · Inventario → Herramientas (todos los módulos)
// Dueño, manager y oficina: todas. Colaborador/técnico: solo las suyas (Mis herramientas).
// Paso 7.6g2: ?mine=1 → Mis herramientas también para el dueño/manager/oficina (cuando se las entregan a ellos)
export default async function ToolsPage({ searchParams }: { searchParams: { new?: string; mine?: string; reports?: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  const manager = canManageInventory(current.role);
  if (!manager || searchParams.mine === "1") {
    const mine = await loadMyTools(supabase, current.id, user.id);
    return <MyTools companyId={current.id} userId={user.id} data={mine} manager={manager} />;
  }
  const data = await loadTools(supabase, current.id);
  return <ToolsWorkspace companyId={current.id} company={current.name} userId={user.id} data={data} openNew={searchParams.new === "1"} openReports={searchParams.reports === "1"} />;
}
