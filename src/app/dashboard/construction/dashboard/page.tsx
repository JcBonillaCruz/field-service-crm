import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { PROJECT_COLS, normalizeProject } from "@/lib/construction-projects";
import { normalizeCo } from "@/lib/change-orders";
import NoAccess from "@/components/customers/NoAccess";
import ConstructionDashboard from "@/components/construction/ConstructionDashboard";
import type { DashCo, DashInvoice, DashPayment } from "@/lib/construction-dashboard";

export const dynamic = "force-dynamic";

// Paso C.6 · Tablero de Construcción (pantalla 1 del diseño aprobado)
export default async function ConstructionDashboardPage() {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction") notFound();
  if (!["owner", "manager", "office"].includes(current.role)) return <NoAccess />;
  const canCost = ["owner", "manager"].includes(current.role);

  const [{ data: pr, error }, invs, cos, seen, costs, tpl] = await Promise.all([
    supabase.from("construction_projects").select(PROJECT_COLS).eq("company_id", current.id).in("status", ["active", "paused"]).order("created_at", { ascending: false }).limit(500),
    supabase.from("sales_docs").select("id, number, status, total, amount_paid, written_off, doc_date, due_date, construction_project_id, construction_payment_id")
      .eq("company_id", current.id).eq("kind", "invoice").not("construction_project_id", "is", null).neq("status", "void").limit(5000),
    supabase.from("sales_docs").select("id, number, status, total, change_order, construction_project_id, created_at, updated_at")
      .eq("company_id", current.id).eq("kind", "quote").not("change_order", "is", null).not("construction_project_id", "is", null).in("status", ["sent", "viewed", "declined"]).limit(1000),
    supabase.from("construction_alert_seen").select("key").eq("company_id", current.id).eq("user_id", user.id).limit(5000),
    canCost ? supabase.from("construction_project_costs").select("project_id, est_cost").eq("company_id", current.id).limit(2000) : Promise.resolve({ data: null }),
    supabase.from("construction_templates").select("id", { count: "exact", head: true }).eq("company_id", current.id),
  ]);

  const projects = (pr ?? []).map((r) => normalizeProject(r as Record<string, unknown>));
  const custIds = Array.from(new Set(projects.map((p) => p.customer_id).filter(Boolean))) as string[];
  const names = new Map<string, string>();
  if (custIds.length) {
    const { data: cs } = await supabase.from("customers").select("id, display_name").in("id", custIds);
    (cs ?? []).forEach((c) => names.set(c.id as string, c.display_name as string));
  }
  const invoices = (invs.error ? [] : invs.data ?? []) as DashInvoice[];
  const ids = invoices.filter((x) => x.status !== "draft").map((x) => x.id);
  let payments: DashPayment[] = [];
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await supabase.from("sales_payments").select("amount, paid_on, invoice_id").eq("company_id", current.id).eq("kind", "payment").in("invoice_id", ids.slice(i, i + 300));
    payments = payments.concat((data ?? []) as DashPayment[]);
  }
  const changeOrders: DashCo[] = (cos.error ? [] : cos.data ?? []).map((x) => ({
    id: x.id as string, number: x.number as string, status: x.status as string, total: Number(x.total) || 0,
    title: normalizeCo(x.change_order)?.title ?? "", project_id: x.construction_project_id as string,
    created_at: x.created_at as string, updated_at: (x.updated_at as string) || (x.created_at as string),
  }));

  return (
    <ConstructionDashboard
      companyId={current.id} companyName={current.name} actor={user.fullName || user.email} canCost={canCost} needsSql={Boolean(error)}
      hasTemplates={(tpl.count ?? 0) > 0}
      projects={projects.map((p) => ({ ...p, customer_name: p.customer_id ? names.get(p.customer_id) ?? null : null }))}
      invoices={invoices} payments={payments} changeOrders={changeOrders}
      seen={(seen.error ? [] : seen.data ?? []).map((s) => s.key as string)}
      costs={canCost ? ((costs.data ?? []) as { project_id: string; est_cost: number }[]).map((c) => [c.project_id, Number(c.est_cost) || 0] as [string, number]) : null}
    />
  );
}
