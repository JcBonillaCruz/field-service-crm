import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { normalizeTemplate } from "@/lib/construction";
import NoAccess from "@/components/customers/NoAccess";
import TemplatesWorkspace from "@/components/construction/TemplatesWorkspace";
import { safeBack } from "@/lib/back-to";

export const dynamic = "force-dynamic";

// Paso C.1 · Construcción → Plantillas de etapas (pantalla 4 del diseño aprobado)
export default async function StageTemplatesPage({ searchParams }: { searchParams: { new?: string; t?: string; back?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction") notFound();
  if (!["owner", "manager", "office"].includes(current.role)) return <NoAccess />;
  const { data, error } = await supabase.from("construction_templates")
    .select("id, company_id, name, kind, normal_days, stages, payments, position, updated_at")
    .eq("company_id", current.id).order("position").order("created_at");
  return (
    <TemplatesWorkspace companyId={current.id} templates={(data ?? []).map((r) => normalizeTemplate(r as Record<string, unknown>))}
      needsSql={Boolean(error)} openNew={Boolean(searchParams.new)} openId={searchParams.t ?? null} back={safeBack(searchParams.back)} />
  );
}
