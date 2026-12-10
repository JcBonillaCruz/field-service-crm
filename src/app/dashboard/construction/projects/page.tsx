import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { PROJECT_COLS, normalizeProject } from "@/lib/construction-projects";
import NoAccess from "@/components/customers/NoAccess";
import ProjectsList from "@/components/construction/ProjectsList";

export const dynamic = "force-dynamic";

// Paso C.2 · Construcción → Proyectos (lista)
export default async function ProjectsPage({ searchParams }: { searchParams: { filter?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction") notFound();
  if (!["owner", "manager", "office"].includes(current.role)) return <NoAccess />;
  const [{ data, error }, { count }] = await Promise.all([
    supabase.from("construction_projects").select(PROJECT_COLS).eq("company_id", current.id).order("created_at", { ascending: false }).limit(1000),
    supabase.from("construction_templates").select("id", { count: "exact", head: true }).eq("company_id", current.id),
  ]);
  const rows = (data ?? []).map((r) => normalizeProject(r as Record<string, unknown>));
  const custIds = Array.from(new Set(rows.map((r) => r.customer_id).filter(Boolean))) as string[];
  const names = new Map<string, string>();
  if (custIds.length) {
    const { data: cs } = await supabase.from("customers").select("id, display_name").in("id", custIds);
    (cs ?? []).forEach((c) => names.set(c.id as string, c.display_name as string));
  }
  return <ProjectsList projects={rows.map((r) => ({ ...r, customer_name: r.customer_id ? names.get(r.customer_id) ?? null : null }))} needsSql={Boolean(error)} hasTemplates={(count ?? 0) > 0} initialFilter={searchParams.filter} />;
}
