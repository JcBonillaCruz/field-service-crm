import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageInventory } from "@/lib/inventory";
import { loadTool, loadTools } from "@/lib/work-tools";
import ToolDetail from "@/components/inventory/tools/ToolDetail";

export const dynamic = "force-dynamic";

// Paso 7.6g · Ficha de una herramienta (dueño, manager y oficina). El colaborador ve las suyas en Mis herramientas.
export default async function ToolPage({ params }: { params: { id: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageInventory(current.role)) redirect("/dashboard/inventory/tools");
  const [one, all] = await Promise.all([loadTool(supabase, current.id, params.id), loadTools(supabase, current.id)]);
  if (!one.tool) notFound();
  const categories = Array.from(new Set(all.tools.map((x) => x.category).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b));
  return <ToolDetail companyId={current.id} userId={user.id} tool={one.tool} events={one.events} locations={all.locations} team={all.team} categories={categories} />;
}
