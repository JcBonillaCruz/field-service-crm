import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { todayStr } from "@/lib/construction-projects";
import { isCabinetShop, normalizeOrder } from "@/lib/cabinet-shop";
import ShopBoard from "@/components/construction/ShopBoard";

export const dynamic = "force-dynamic";

// Paso C.9 · Taller de la fábrica de gabinetes (todos; el técnico del taller ve el tablero sin dinero)
export default async function ShopPage() {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction" || !isCabinetShop(current.industry)) notFound();
  const { data } = await supabase.rpc("cabinet_shop_board", { p_company: current.id });
  const orders = ((data ?? []) as Record<string, unknown>[]).map((r) => normalizeOrder(r));
  return <ShopBoard orders={orders} canManage={["owner", "manager", "office"].includes(current.role)} actor={user.fullName || user.email} today={todayStr()} />;
}
