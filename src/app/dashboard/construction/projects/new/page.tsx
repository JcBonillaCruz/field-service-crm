import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { normalizeTemplate } from "@/lib/construction";
import type { CustomerOption } from "@/lib/sales-server";
import NoAccess from "@/components/customers/NoAccess";
import ProjectForm from "@/components/construction/ProjectForm";

export const dynamic = "force-dynamic";

// Paso C.2 · Nuevo proyecto (pantalla completa: menú lateral + formulario)
export default async function NewProjectPage({ searchParams }: { searchParams: { customer?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction") notFound();
  if (!["owner", "manager", "office"].includes(current.role)) return <NoAccess />;
  const [{ data: customers }, { data: tpls }] = await Promise.all([
    supabase.from("customers").select("id, display_name, nickname, email, company_name, payment_terms, currency").eq("company_id", current.id).order("display_name").limit(5000),
    supabase.from("construction_templates").select("id, company_id, name, kind, normal_days, stages, payments, position, updated_at").eq("company_id", current.id).order("position").order("created_at"),
  ]);
  return (
    <ProjectForm companyId={current.id} canCost={["owner", "manager"].includes(current.role)}
      customers={(customers ?? []) as CustomerOption[]} templates={(tpls ?? []).map((r) => normalizeTemplate(r as Record<string, unknown>))}
      initialCustomer={searchParams.customer ?? ""} />
  );
}
