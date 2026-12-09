import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { todayStr } from "@/lib/construction-projects";
import type { CustomerOption } from "@/lib/sales-server";
import { MAT_COLS, ORDER_COLS, isCabinetShop, normalizeMaterial, normalizeOrder } from "@/lib/cabinet-shop";
import { loadLinkedJobs } from "@/lib/construction-jobs";
import { ORDER_EXP_COLS, normalizeOrderExp } from "@/lib/order-expenses";
import NoAccess from "@/components/customers/NoAccess";
import ShopOrderForm, { type InvOption } from "@/components/construction/ShopOrderForm";

export const dynamic = "force-dynamic";

// Paso C.9 · Orden de gabinetes (nueva o existente) — dueño, manager y oficina
export default async function ShopOrderPage({ params, searchParams }: { params: { id: string }; searchParams: { customer?: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction" || !isCabinetShop(current.industry)) notFound();
  if (!["owner", "manager", "office"].includes(current.role)) return <NoAccess />;
  const isNew = params.id === "new";
  const [orderQ, matsQ, custQ, projQ, itemsQ, whQ] = await Promise.all([
    isNew ? Promise.resolve({ data: null, error: null }) : supabase.from("cabinet_orders").select(ORDER_COLS).eq("id", params.id).eq("company_id", current.id).maybeSingle(),
    isNew ? Promise.resolve({ data: [], error: null }) : supabase.from("cabinet_order_materials").select(MAT_COLS).eq("order_id", params.id).order("position").order("created_at"),
    supabase.from("customers").select("id, display_name, nickname, email, company_name, payment_terms, currency").eq("company_id", current.id).order("display_name").limit(5000),
    supabase.from("construction_projects").select("id, name, number").eq("company_id", current.id).in("status", ["active", "paused"]).order("created_at", { ascending: false }).limit(300),
    supabase.from("items").select("id, name, sku, unit, cost_price").eq("company_id", current.id).eq("track_inventory", true).eq("is_active", true).order("name").limit(3000),
    supabase.from("inventory_locations").select("id, name, is_default").eq("company_id", current.id).eq("kind", "warehouse").eq("is_active", true).order("is_default", { ascending: false }).order("name"),
  ]);
  if (!isNew && !orderQ.data) notFound();
  const [visits, expQ] = isNew ? [null, { data: [] }] : await Promise.all([
    loadLinkedJobs(supabase, { order: params.id }),
    supabase.from("expenses").select(ORDER_EXP_COLS).eq("company_id", current.id).eq("cabinet_order_id", params.id).order("expense_date", { ascending: false }).limit(1000),
  ]);
  const customers = (custQ.data ?? []) as CustomerOption[];
  const order = orderQ.data ? normalizeOrder(orderQ.data as Record<string, unknown>, customers.find((c) => c.id === (orderQ.data as { customer_id: string | null }).customer_id)?.display_name ?? "") : null;
  return (
    <ShopOrderForm expenses={((expQ.data ?? []) as Record<string, unknown>[]).map(normalizeOrderExp)} visits={visits} key={order?.id ?? "new"} companyId={current.id} companyName={current.name} order={order} customers={customers}
      projects={((projQ.data ?? []) as { id: string; name: string; number: number }[]).map((p) => ({ id: p.id, name: p.name }))}
      items={((itemsQ.data ?? []) as Record<string, unknown>[]).map((x) => ({ id: String(x.id), name: String(x.name ?? ""), sku: x.sku ? String(x.sku) : null, unit: x.unit ? String(x.unit) : null, cost_price: Number(x.cost_price) || 0 } as InvOption))}
      warehouses={((whQ.data ?? []) as { id: string; name: string }[]).map((w) => ({ id: w.id, name: w.name }))}
      materials={((matsQ.data ?? []) as Record<string, unknown>[]).map(normalizeMaterial)}
      canCost={["owner", "manager"].includes(current.role)} actor={user.fullName || user.email} me={user.id} today={todayStr()} initialCustomer={searchParams.customer ?? ""} />
  );
}
