import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { PROJECT_COLS, normalizeProject } from "@/lib/construction-projects";
import { normalizeCo } from "@/lib/change-orders";
import NoAccess from "@/components/customers/NoAccess";
import ProjectView from "@/components/construction/ProjectView";
import type { AddressOpt } from "@/lib/construction-projects";
import type { ProjInvoice } from "@/components/construction/ProjectView";

export const dynamic = "force-dynamic";

// Paso C.2 · Proyecto (pantalla 2 del diseño aprobado)
export default async function ProjectPage({ params }: { params: { id: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction") notFound();
  if (!["owner", "manager", "office"].includes(current.role)) return <NoAccess />;
  const { data } = await supabase.from("construction_projects").select(PROJECT_COLS).eq("company_id", current.id).eq("id", params.id).maybeSingle();
  if (!data) notFound();
  const p = normalizeProject(data as Record<string, unknown>);
  const canCost = ["owner", "manager"].includes(current.role);
  const [cust, addrs, cost, invs, quote, cos] = await Promise.all([
    p.customer_id ? supabase.from("customers").select("id, display_name").eq("id", p.customer_id).maybeSingle() : Promise.resolve({ data: null }),
    p.customer_id ? supabase.from("customer_addresses").select("id, label, street, unit, city, state, zip, is_primary").eq("customer_id", p.customer_id).order("is_primary", { ascending: false }).order("created_at") : Promise.resolve({ data: [] }),
    canCost ? supabase.from("construction_project_costs").select("est_cost").eq("project_id", p.id).maybeSingle() : Promise.resolve({ data: null }),
    // Paso C.3: facturas de avance de este proyecto (si el SQL de C.3 no se ha corrido, simplemente no hay)
    supabase.from("sales_docs").select("id, number, status, total, amount_paid, written_off, due_date, construction_payment_id")
      .eq("company_id", current.id).eq("construction_project_id", p.id).eq("kind", "invoice").neq("status", "void").order("created_at"),
    // Paso C.4: cotización por etapas de donde salió
    p.quote_id ? supabase.from("sales_docs").select("id, number").eq("id", p.quote_id).eq("kind", "quote").maybeSingle() : Promise.resolve({ data: null }),
    // Paso C.5: órdenes de cambio de este proyecto (todas; solo las firmadas suman)
    supabase.from("sales_docs").select("id, number, status, total, change_order, created_at").eq("company_id", current.id).eq("construction_project_id", p.id).eq("kind", "quote").not("change_order", "is", null).order("created_at"),
  ]);
  return (
    <ProjectView project={{ ...p, customer_name: (cust.data as { display_name?: string } | null)?.display_name ?? null }}
      addresses={(addrs.data ?? []) as AddressOpt[]} canCost={canCost} canDelete={canCost}
      estCost={canCost ? Number((cost.data as { est_cost?: number } | null)?.est_cost ?? 0) : null}
      invoices={(invs.error ? [] : invs.data ?? []) as ProjInvoice[]} actor={user.fullName || user.email}
      quote={(quote.data as { id: string; number: string } | null) ?? null}
      changeOrders={(cos.error ? [] : (cos.data ?? []) as { id: string; number: string; status: string; total: number; change_order: unknown; created_at: string }[])
        .map((x) => ({ id: x.id, number: x.number, status: x.status, total: Number(x.total) || 0, title: normalizeCo(x.change_order)?.title ?? "", created_at: x.created_at }))} />
  );
}
