import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { PROJECT_COLS, normalizeProject } from "@/lib/construction-projects";
import { normalizeCo } from "@/lib/change-orders";
import NoAccess from "@/components/customers/NoAccess";
import ProjectView from "@/components/construction/ProjectView";
import type { AddressOpt } from "@/lib/construction-projects";
import type { ProjInvoice } from "@/components/construction/ProjectView";
import { LOG_COLS, PHOTO_COLS, PUNCH_COLS, normalizeLog, normalizePhoto, normalizePunch } from "@/lib/construction-site";
import { loadLinkedJobs } from "@/lib/construction-jobs";
import { SMAT_COLS, invCostByStage, normalizeStageMat } from "@/lib/stage-materials";
import { SCREW_COLS, normalizeHours, normalizeStageCrew, type CrewOption } from "@/lib/stage-crew";
import { COST_EXP_COLS, SUB_COLS, VENDOR_COLS, normalizeExp, normalizeSub, normalizeVendor, stageCosts } from "@/lib/construction-costs";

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
  const none = Promise.resolve({ data: null, error: null });
  const [cust, addrs, cost, invs, quote, cos, subs, exps, vens, photos, punch, logs, visits, smats, itemsQ, whQ, screw, shours, teamQ, ratesQ, cmemQ, cpayQ, crewsQ] = await Promise.all([
    p.customer_id ? supabase.from("customers").select("id, display_name").eq("id", p.customer_id).maybeSingle() : Promise.resolve({ data: null }),
    p.customer_id ? supabase.from("customer_addresses").select("id, label, street, unit, city, state, zip, is_primary").eq("customer_id", p.customer_id).order("is_primary", { ascending: false }).order("created_at") : Promise.resolve({ data: [] }),
    canCost ? supabase.from("construction_project_costs").select("*").eq("project_id", p.id).maybeSingle() : Promise.resolve({ data: null }),
    // Paso C.3: facturas de avance de este proyecto (si el SQL de C.3 no se ha corrido, simplemente no hay)
    supabase.from("sales_docs").select("id, number, status, total, amount_paid, written_off, due_date, construction_payment_id")
      .eq("company_id", current.id).eq("construction_project_id", p.id).eq("kind", "invoice").neq("status", "void").order("created_at"),
    // Paso C.4: cotización por etapas de donde salió
    p.quote_id ? supabase.from("sales_docs").select("id, number").eq("id", p.quote_id).eq("kind", "quote").maybeSingle() : Promise.resolve({ data: null }),
    // Paso C.5: órdenes de cambio de este proyecto (todas; solo las firmadas suman)
    supabase.from("sales_docs").select("id, number, status, total, change_order, created_at").eq("company_id", current.id).eq("construction_project_id", p.id).eq("kind", "quote").not("change_order", "is", null).order("created_at"),
    // Paso C.7: subcontratistas y gastos ligados a la obra (solo dueño/manager)
    canCost ? supabase.from("construction_subcontracts").select(SUB_COLS).eq("project_id", p.id).order("created_at") : Promise.resolve({ data: null, error: null }),
    canCost ? supabase.from("expenses").select(COST_EXP_COLS).eq("company_id", current.id).eq("project_id", p.id).order("expense_date", { ascending: false }).limit(3000) : Promise.resolve({ data: null, error: null }),
    // Paso C.7b: tu lista de subcontratistas (para escogerlos con un selector)
    canCost ? supabase.from("construction_vendors").select(VENDOR_COLS).eq("company_id", current.id).order("name").limit(2000) : Promise.resolve({ data: null, error: null }),
    // Paso C.8: fotos, quejas / punch list y lo último del diario de obra
    supabase.from("construction_photos").select(PHOTO_COLS).eq("project_id", p.id).order("created_at", { ascending: false }).limit(3000),
    supabase.from("construction_punch").select(PUNCH_COLS).eq("project_id", p.id).order("created_at", { ascending: false }).limit(1000),
    supabase.from("construction_logs").select(LOG_COLS, { count: "exact" }).eq("project_id", p.id).order("log_date", { ascending: false }).limit(5),
    // Paso C.10: visitas (trabajos) ligadas a las etapas
    loadLinkedJobs(supabase, { project: p.id }),
    // Paso C.11b: material por etapa + inventario y bodegas (solo dueño/manager)
    canCost ? supabase.from("construction_stage_materials").select(SMAT_COLS).eq("project_id", p.id).order("position").order("created_at") : Promise.resolve({ data: null, error: null }),
    canCost ? supabase.from("items").select("id, name, sku, unit, cost_price").eq("company_id", current.id).eq("track_inventory", true).eq("is_active", true).order("name").limit(3000) : Promise.resolve({ data: null, error: null }),
    canCost ? supabase.from("inventory_locations").select("id, name, is_default").eq("company_id", current.id).eq("kind", "warehouse").eq("is_active", true).order("is_default", { ascending: false }).order("name") : Promise.resolve({ data: null, error: null }),
    // Paso C.11c: gente por etapa, horas del reloj por etapa, tu equipo con app y la gente sin app de tus cuadrillas (con su tarifa)
    canCost ? supabase.from("construction_stage_crew").select(SCREW_COLS).eq("project_id", p.id).order("position").order("created_at") : none,
    canCost ? supabase.rpc("construction_stage_hours", { p_project: p.id }) : none,
    canCost ? supabase.rpc("job_team", { p_company: current.id }) : none,
    canCost ? supabase.from("member_pay_rates").select("user_id, pay_type, rate").eq("company_id", current.id) : none,
    canCost ? supabase.from("crew_members").select("id, crew_id, name, is_active").eq("company_id", current.id).is("user_id", null).eq("is_active", true) : none,
    canCost ? supabase.from("crew_member_pay").select("member_id, pay_type, pay_rate").eq("company_id", current.id) : none,
    canCost ? supabase.from("crews").select("id, name").eq("company_id", current.id) : none,
  ]);
  // Si el SQL de C.11c no se ha corrido, la sección de gente no sale
  const crewData = canCost && !screw.error && screw.data != null ? (() => {
    const rates = new Map(((ratesQ.data ?? []) as { user_id: string; pay_type: string; rate: number | null }[]).map((r) => [r.user_id, r]));
    const cpay = new Map(((cpayQ.data ?? []) as { member_id: string; pay_type: string | null; pay_rate: number | null }[]).map((r) => [r.member_id, r]));
    const crewName = new Map(((crewsQ.data ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
    const payOf = (pt: string | null | undefined, rate: number | null | undefined) => ({ pay_type: (pt === "per_job" ? "per_job" : "hourly") as "hourly" | "per_job", rate: pt === "hourly" || pt === "per_job" ? Number(rate) || 0 : 0 });
    const options: CrewOption[] = [
      ...((teamQ.data ?? []) as { user_id: string; full_name: string; job_title?: string | null; role: string }[]).map((m) => {
        const r = rates.get(m.user_id);
        return { key: `u:${m.user_id}`, user_id: m.user_id, crew_member_id: null, name: m.full_name, hint: m.job_title || m.role, ...payOf(r?.pay_type, r?.rate) };
      }),
      ...((cmemQ.data ?? []) as { id: string; crew_id: string; name: string | null }[]).filter((m) => m.name).map((m) => {
        const r = cpay.get(m.id);
        return { key: `c:${m.id}`, user_id: null, crew_member_id: m.id, name: String(m.name), hint: crewName.get(m.crew_id) ?? "", ...payOf(r?.pay_type, r?.pay_rate) };
      }),
    ].sort((a, b) => a.name.localeCompare(b.name));
    return {
      crew: (screw.data as Record<string, unknown>[]).map(normalizeStageCrew),
      hours: shours.error ? [] : ((shours.data ?? []) as Record<string, unknown>[]).map(normalizeHours),
      options,
    };
  })() : null;
  // Si el SQL de C.11b no se ha corrido, la sección de material no sale
  const matData = canCost && !smats.error && smats.data != null ? {
    mats: (smats.data as Record<string, unknown>[]).map(normalizeStageMat),
    items: ((itemsQ.data ?? []) as Record<string, unknown>[]).map((x) => ({ id: String(x.id), name: String(x.name ?? ""), sku: x.sku ? String(x.sku) : null, unit: x.unit ? String(x.unit) : null, cost_price: Number(x.cost_price) || 0 })),
    warehouses: ((whQ.data ?? []) as { id: string; name: string }[]).map((w) => ({ id: w.id, name: w.name })),
  } : null;
  // Si el SQL de C.8 no se ha corrido, las secciones no salen
  const site = photos.error || punch.error || logs.error ? null : {
    me: user.id,
    photos: (photos.data ?? []).map((r) => normalizePhoto(r as Record<string, unknown>)),
    punch: (punch.data ?? []).map((r) => normalizePunch(r as Record<string, unknown>)),
    logs: (logs.data ?? []).map((r) => normalizeLog(r as Record<string, unknown>)),
    logCount: logs.count ?? 0,
  };
  const estCost = Number((cost.data as { est_cost?: number } | null)?.est_cost ?? 0);
  const rawB = (cost.data as { stage_budgets?: Record<string, number> } | null)?.stage_budgets;
  // Si el SQL de C.7 no se ha corrido (falla subcontratistas o gastos), la sección no sale
  const c7 = canCost && !subs.error && !exps.error && subs.data != null;
  const costData = c7 ? (() => {
    const s = (subs.data ?? []).map((r) => normalizeSub(r as Record<string, unknown>));
    const e = (exps.data ?? []).map((r) => normalizeExp(r as Record<string, unknown>));
    const b = rawB && typeof rawB === "object" ? rawB : {};
    const tot = stageCosts(p, estCost, b, e, s, invCostByStage(matData?.mats ?? [])).total;
    return { budgets: b, subs: s, expenses: e, spent: tot.spent, projected: tot.projected, vendors: vens.error ? [] : (vens.data ?? []).map((r) => normalizeVendor(r as Record<string, unknown>)) };
  })() : null;
  return (
    <ProjectView project={{ ...p, customer_name: (cust.data as { display_name?: string } | null)?.display_name ?? null }}
      addresses={(addrs.data ?? []) as AddressOpt[]} canCost={canCost} canDelete={canCost}
      estCost={canCost ? estCost : null} costData={costData}
      invoices={(invs.error ? [] : invs.data ?? []) as ProjInvoice[]} actor={user.fullName || user.email}
      quote={(quote.data as { id: string; number: string } | null) ?? null} site={site} visits={visits} matData={matData} crewData={crewData}
      changeOrders={(cos.error ? [] : (cos.data ?? []) as { id: string; number: string; status: string; total: number; change_order: unknown; created_at: string }[])
        .map((x) => ({ id: x.id, number: x.number, status: x.status, total: Number(x.total) || 0, title: normalizeCo(x.change_order)?.title ?? "", created_at: x.created_at }))} />
  );
}
