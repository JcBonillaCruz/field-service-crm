import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { todayStr } from "@/lib/construction-projects";
import { isCabinetShop, normalizeOrder } from "@/lib/cabinet-shop";
import ShopBoard, { type ShopMoney } from "@/components/construction/ShopBoard";

export const dynamic = "force-dynamic";

// Paso C.9 · Taller de la fábrica de gabinetes (todos; el técnico del taller ve el tablero sin dinero)
export default async function ShopPage() {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction" || !isCabinetShop(current.industry)) notFound();
  const { data } = await supabase.rpc("cabinet_shop_board", { p_company: current.id });
  const orders = ((data ?? []) as Record<string, unknown>[]).map((r) => normalizeOrder(r));
  // Paso C.10e: dinero de las órdenes abiertas (solo dueño / manager)
  let money: ShopMoney | null = null;
  if (["owner", "manager"].includes(current.role) && orders.length) {
    const ids = orders.filter((o) => o.station !== "done").map((o) => o.id);
    if (ids.length) {
      const [pr, ex, mt] = await Promise.all([
        supabase.from("cabinet_orders").select("id, price").in("id", ids),
        supabase.from("expenses").select("cabinet_order_id, amount").in("cabinet_order_id", ids).limit(20000),
        supabase.from("cabinet_order_materials").select("order_id, qty, unit_cost").in("order_id", ids).limit(20000),
      ]);
      money = {};
      ((pr.data ?? []) as { id: string; price: number }[]).forEach((x) => { money![x.id] = { price: Number(x.price) || 0, spent: 0 }; });
      ((ex.data ?? []) as { cabinet_order_id: string; amount: number }[]).forEach((x) => { const v = money![x.cabinet_order_id]; if (v) v.spent += Number(x.amount) || 0; });
      ((mt.data ?? []) as { order_id: string; qty: number; unit_cost: number }[]).forEach((x) => { const v = money![x.order_id]; if (v) v.spent += (Number(x.qty) || 0) * (Number(x.unit_cost) || 0); });
    }
  }
  return <ShopBoard orders={orders} canManage={["owner", "manager", "office"].includes(current.role)} actor={user.fullName || user.email} today={todayStr()} money={money} />;
}
