import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { LOG_COLS, normalizeLog } from "@/lib/construction-site";
import { todayStr } from "@/lib/construction-projects";
import SiteDiary, { type DiaryProject } from "@/components/construction/SiteDiary";

export const dynamic = "force-dynamic";

// Paso C.8 · Diario de obra (todos: dueño, manager, oficina y técnico desde el celular)
export default async function DiaryPage({ searchParams }: { searchParams: { project?: string; date?: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction") notFound();
  const canManage = ["owner", "manager", "office"].includes(current.role);
  const [pr, logs] = await Promise.all([
    supabase.rpc("construction_diary_projects", { p_company: current.id }),
    supabase.from("construction_logs").select(LOG_COLS).eq("company_id", current.id).order("log_date", { ascending: false }).order("updated_at", { ascending: false }).limit(40),
  ]);
  const projects: DiaryProject[] = ((pr.data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id), number: Number(r.number) || 0, name: String(r.name ?? ""), status: String(r.status ?? ""),
    stages: (Array.isArray(r.stages) ? r.stages as Record<string, unknown>[] : []).map((s) => ({ id: String(s.id ?? ""), name: String(s.name ?? ""), status: String(s.status ?? "wait") })),
  }));
  const day = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.date ?? "") ? String(searchParams.date) : todayStr();
  return (
    <SiteDiary companyId={current.id} actor={user.fullName || user.email} me={user.id} canManage={canManage}
      projects={projects} recent={(logs.error ? [] : logs.data ?? []).map((r) => normalizeLog(r as Record<string, unknown>))}
      today={todayStr()} initialProject={searchParams.project ?? ""} initialDate={day} />
  );
}
