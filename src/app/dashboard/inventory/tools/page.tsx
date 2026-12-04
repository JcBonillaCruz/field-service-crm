import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageInventory } from "@/lib/inventory";
import { loadMyTools, loadTools } from "@/lib/work-tools";
import ToolsWorkspace from "@/components/inventory/tools/ToolsWorkspace";
import MyTools from "@/components/inventory/tools/MyTools";

export const dynamic = "force-dynamic";

// Paso 7.6g · Inventario → Herramientas (todos los módulos)
// Dueño, manager y oficina: todas. Colaborador/técnico: solo las suyas (Mis herramientas).
export default async function ToolsPage({ searchParams }: { searchParams: { new?: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageInventory(current.role)) {
    const mine = await loadMyTools(supabase, current.id, user.id);
    return <MyTools companyId={current.id} userId={user.id} data={mine} />;
  }
  const data = await loadTools(supabase, current.id);
  return <ToolsWorkspace companyId={current.id} data={data} openNew={searchParams.new === "1"} />;
}
