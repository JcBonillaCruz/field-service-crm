import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { PROJECT_COLS, normalizeProject } from "@/lib/construction-projects";
import { normalizeCo } from "@/lib/change-orders";
import NoAccess from "@/components/customers/NoAccess";
import ConstructionDashboard from "@/components/construction/ConstructionDashboard";
import type { DashCheck, DashShop, DashCo, DashInvoice, DashPayment, DashPunch, DashSub } from "@/lib/construction-dashboard";
import { isCabinetShop } from "@/lib/cabinet-shop";
import { SUB_COLS, effectiveCost, normalizeSub, r2 } from "@/lib/construction-costs";

export const dynamic = "force-dynamic";

// Paso C.6 · Tablero de Construcción (pantalla 1 del diseño aprobado)
export default async function ConstructionDashboardPage() {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction") notFound();
  if (!["owner", "manager", "office"].includes(current.role)) return <NoAccess />;
  const canCost = ["owner", "manager"].includes(current.role);

  const cab = isCabinetShop(current.industry);
  const [{ data: pr, error }, invs, cos, seen, costs, tpl, subsQ, expQ, punchQ, photoQ, diaryQ, checkQ, shopQ, payQ] = await Promise.all([
    supabase.from("construction_projects").select(PROJECT_COLS).eq("company_id", current.id).in("status", ["active", "paused"]).order("created_at", { ascending: false }).limit(500),
    supabase.from("sales_docs").select("id, number, status, total, amount_paid, written_off, doc_date, due_date, construction_project_id, construction_payment_id")
      .eq("company_id", current.id).eq("kind", "invoice").not("construction_project_id", "is", null).neq("status", "void").limit(5000),
    supabase.from("sales_docs").select("id, number, status, total, change_order, construction_project_id, created_at, updated_at")
      .eq("company_id", current.id).eq("kind", "quote").not("change_order", "is", null).not("construction_project_id", "is", null).in("status", ["sent", "viewed", "declined"]).limit(1000),
    supabase.from("construction_alert_seen").select("key").eq("company_id", current.id).eq("user_id", user.id).limit(5000),
    canCost ? supabase.from("construction_project_costs").select("project_id, est_cost").eq("company_id", current.id).limit(2000) : Promise.resolve({ data: null }),
    supabase.from("construction_templates").select("id", { count: "exact", head: true }).eq("company_id", current.id),
    // Paso C.7: subcontratistas y gastos ligados a obras (solo dueño/manager)
    canCost ? supabase.from("construction_subcontracts").select(SUB_COLS).eq("company_id", current.id).limit(3000) : Promise.resolve({ data: null, error: null }),
    canCost ? supabase.from("expenses").select("project_id, subcontract_id, amount").eq("company_id", current.id).not("project_id", "is", null).limit(20000) : Promise.resolve({ data: null, error: null }),
    // Paso C.8: quejas / punch list (abiertos + resueltos para el avance), sus fotos y el diario de hoy
    supabase.from("construction_punch").select("id, project_id, kind, title, status, responsible, reported_on").eq("company_id", current.id).limit(5000),
    supabase.from("construction_photos").select("punch_id").eq("company_id", current.id).not("punch_id", "is", null).limit(10000),
    supabase.from("construction_logs").select("project_id, log_date").eq("company_id", current.id).gte("log_date", new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10)).limit(3000),
    // Paso C.9: órdenes del taller sin terminar (atrasos y entregas de la semana)
    // Paso C.10: visitas terminadas de etapas que la oficina no ha confirmado
    supabase.from("jobs").select("id, number, construction_project_id, construction_stage_id").eq("company_id", current.id).eq("status", "completed")
      .not("construction_project_id", "is", null).is("stage_check_at", null).is("cancelled_at", null).limit(500),
    cab ? supabase.from("cabinet_orders").select("id, number, code, title, promised_date, station, fulfillment, customer_id").eq("company_id", current.id).neq("station", "done").limit(2000) : Promise.resolve({ data: null, error: null }),
    // Velocidad (10 dic): los cobros de las facturas de obra en esta MISMA tanda (antes: después, en grupos de 300 uno tras otro)
    supabase.from("sales_payments").select("amount, paid_on, invoice_id, inv:sales_docs!sales_payments_invoice_id_fkey!inner(construction_project_id, status)")
      .eq("company_id", current.id).eq("kind", "payment").not("inv.construction_project_id", "is", null).neq("inv.status", "void").limit(20000),
  ]);
  const photoN = new Map<string, number>();
  if (!photoQ.error) ((photoQ.data ?? []) as { punch_id: string }[]).forEach((x) => photoN.set(x.punch_id, (photoN.get(x.punch_id) ?? 0) + 1));
  const punch: DashPunch[] = punchQ.error ? [] : ((punchQ.data ?? []) as Record<string, unknown>[]).map((x) => ({
    id: String(x.id), project_id: String(x.project_id), kind: x.kind === "complaint" ? "complaint" : "punch", title: String(x.title ?? ""),
    status: (["open", "fixing", "done"].includes(String(x.status)) ? x.status : "open") as DashPunch["status"], responsible: String(x.responsible ?? ""),
    reported_on: String(x.reported_on ?? "").slice(0, 10), photos: photoN.get(String(x.id)) ?? 0,
  }));
  // Gastado por obra y pagado por sub → costo real proyectado (gastado + lo que falta pagarle a los subs)
  const spentBy = new Map<string, number>(); const paidBy = new Map<string, number>();
  if (!expQ.error) ((expQ.data ?? []) as { project_id: string; subcontract_id: string | null; amount: number }[]).forEach((e) => {
    spentBy.set(e.project_id, r2((spentBy.get(e.project_id) ?? 0) + Number(e.amount)));
    if (e.subcontract_id) paidBy.set(e.subcontract_id, r2((paidBy.get(e.subcontract_id) ?? 0) + Number(e.amount)));
  });
  const subs: DashSub[] = subsQ.error ? [] : (subsQ.data ?? []).map((r) => { const x = normalizeSub(r as Record<string, unknown>); return { ...x, paid: paidBy.get(x.id) ?? 0 }; });
  const owedBy = new Map<string, number>();
  subs.forEach((x) => owedBy.set(x.project_id, r2((owedBy.get(x.project_id) ?? 0) + Math.max(0, x.cost - x.paid))));

  const projects = (pr ?? []).map((r) => normalizeProject(r as Record<string, unknown>));
  const shopRows = (shopQ.error ? [] : shopQ.data ?? []) as { id: string; number: number; title: string; promised_date: string | null; station: string; fulfillment: string; customer_id: string | null }[];
  const custIds = Array.from(new Set([...projects.map((p) => p.customer_id), ...shopRows.map((x) => x.customer_id)].filter(Boolean))) as string[];
  const names = new Map<string, string>();
  if (custIds.length) {
    const { data: cs } = await supabase.from("customers").select("id, display_name").in("id", custIds);
    (cs ?? []).forEach((c) => names.set(c.id as string, c.display_name as string));
  }
  const invoices = (invs.error ? [] : invs.data ?? []) as DashInvoice[];
  const invIds = new Set(invoices.filter((x) => x.status !== "draft").map((x) => x.id));
  let payments: DashPayment[] = payQ.error ? [] : ((payQ.data ?? []) as unknown as DashPayment[]).filter((x) => invIds.has(x.invoice_id)).map((x) => ({ amount: x.amount, paid_on: x.paid_on, invoice_id: x.invoice_id }));
  // Si la consulta unida falla (versión vieja de la base), se cae al camino de antes, en paralelo
  if (payQ.error && invIds.size) {
    const ids = Array.from(invIds); const parts: Promise<{ data: unknown }>[] = [];
    for (let i = 0; i < ids.length; i += 300) parts.push(supabase.from("sales_payments").select("amount, paid_on, invoice_id").eq("company_id", current.id).eq("kind", "payment").in("invoice_id", ids.slice(i, i + 300)) as unknown as Promise<{ data: unknown }>);
    payments = (await Promise.all(parts)).flatMap((r) => (r.data ?? []) as DashPayment[]);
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
      costs={canCost ? (() => {
        // Ganancia: costo estimado, o lo real proyectado si ya se pasó
        const est = new Map(((costs.data ?? []) as { project_id: string; est_cost: number }[]).map((c) => [c.project_id, Number(c.est_cost) || 0]));
        return projects.map((p) => [p.id, effectiveCost(est.get(p.id) ?? 0, r2((spentBy.get(p.id) ?? 0) + (owedBy.get(p.id) ?? 0)))] as [string, number]).filter((x) => x[1] > 0);
      })() : null}
      subs={canCost ? subs : []}
      punch={punch} hasSite={!punchQ.error && !diaryQ.error}
      shop={cab && !shopQ.error ? shopRows.map((x): DashShop => ({ id: x.id, number: Number(x.number) || 0, code: (x as { code?: string }).code, title: x.title, customer_name: x.customer_id ? names.get(x.customer_id) ?? "" : "",
        promised_date: x.promised_date ? String(x.promised_date).slice(0, 10) : null, station: x.station, fulfillment: x.fulfillment })) : null}
      checks={checkQ.error ? [] : ((checkQ.data ?? []) as Record<string, unknown>[]).map((x): DashCheck => ({ job_id: String(x.id), number: String(x.number ?? ""), project_id: String(x.construction_project_id), stage_id: String(x.construction_stage_id ?? "") }))}
      diaryLogs={diaryQ.error ? [] : ((diaryQ.data ?? []) as { project_id: string; log_date: string }[]).map((x) => `${x.project_id}|${String(x.log_date).slice(0, 10)}`)}
    />
  );
}
