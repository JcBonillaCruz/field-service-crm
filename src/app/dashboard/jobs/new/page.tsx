import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { loadCustomerOptions } from "@/lib/jobs-server";
import { jobBasics } from "@/lib/jobs-basics";
import { normalizeProject, projectCode } from "@/lib/construction-projects";
import { orderCode } from "@/lib/cabinet-shop";
import type { JobLink } from "@/components/construction/JobConstructionLink";
import NoAccess from "@/components/customers/NoAccess";
import JobForm from "@/components/jobs/JobForm";
import JobsNeedSql from "@/components/jobs/JobsNeedSql";

export const dynamic = "force-dynamic";

type SP = { start?: string; end?: string; tech?: string; unscheduled?: string; customer?: string; lead?: string; title?: string; description?: string; site?: string;
  project?: string; stage?: string; cabinet?: string; visit?: string };

export default async function NewJobPage({ searchParams }: { searchParams: SP }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageJobs(current.role)) return <NoAccess />;
  const [data, customers] = await Promise.all([jobBasics(current.id), loadCustomerOptions(supabase, current.id)]);
  if (data.needsSql) return <JobsNeedSql />;

  // Paso C.10: "Agendar" desde la etapa de un proyecto o desde una orden del taller → trabajo ya lleno y ligado
  const es = /^es/i.test(await getLocale());
  let link: JobLink | null = null;
  let pre: { customer?: string; site?: string; title?: string; start?: string } = {};
  if (searchParams.project && searchParams.stage) {
    const { data: r } = await supabase.from("construction_projects").select("id, company_id, number, name, customer_id, address_id, start_date, stages, payments, contract_amount")
      .eq("id", searchParams.project).eq("company_id", current.id).maybeSingle();
    if (r) {
      const p = normalizeProject(r as Record<string, unknown>);
      const i = p.stages.findIndex((s) => s.id === searchParams.stage);
      if (i >= 0) {
        const st = p.stages[i];
        const stageTxt = `${es ? "Etapa" : "Stage"} ${i + 1} · ${st.name}`;
        link = { kind: "project", project_id: p.id, stage_id: st.id, label: `${projectCode(p.number)} · ${p.name} · ${stageTxt}` };
        const today = new Date().toISOString().slice(0, 10);
        pre = { customer: p.customer_id ?? undefined, site: p.address_id ?? undefined, title: `${stageTxt} — ${p.name}`.slice(0, 120), start: st.start && st.start > today ? `${st.start}T08:00` : undefined };
      }
    }
  } else if (searchParams.cabinet) {
    const { data: o } = await supabase.from("cabinet_orders").select("id, number, code, title, customer_id").eq("id", searchParams.cabinet).eq("company_id", current.id).maybeSingle();
    if (o) {
      const v = searchParams.visit === "install" ? "install" : "measure";
      const kind = v === "measure" ? (es ? "Medición" : "Measure") : (es ? "Instalación / entrega" : "Install / delivery");
      link = { kind: "cabinet", order_id: String(o.id), visit: v, label: `${String(o.code ?? "") || orderCode(Number(o.number))} · ${String(o.title)} · ${kind}` };
      pre = { customer: o.customer_id ? String(o.customer_id) : undefined, title: `${kind} — ${String(o.title)}`.slice(0, 120) };
    }
  }

  return (
    <JobForm companyId={current.id} settings={data.settings} types={data.types} tags={data.tags} team={data.team} templates={data.templates} customers={customers}
      defaults={{ start: searchParams.start ?? pre.start, end: searchParams.end, tech: searchParams.tech, unscheduled: searchParams.unscheduled === "1", customer: searchParams.customer ?? pre.customer,
        lead: searchParams.lead, title: (searchParams.title ?? pre.title)?.slice(0, 120), description: searchParams.description?.slice(0, 2000), site: searchParams.site ?? pre.site, link }} />
  );
}
