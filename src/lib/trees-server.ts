import type { SupabaseClient } from "@supabase/supabase-js";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { moduleOf } from "@/lib/admin-data";
import { TREE_VISIT_COLS, TreeVisit, TreeVisitRow, isTreeState, treePrices } from "@/lib/trees";

// Paso M.4a · Solo servidor: quién entra (módulo Jardinería) y los datos de cada pantalla, que llegan con la página
export async function treeSession() {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "landscaping") notFound();
  return { supabase, current, ok: canManageJobs(current.role), boss: current.role === "owner" || current.role === "manager" };
}
export type TreePage = { rows: TreeVisitRow[]; more: boolean };
export async function loadTreeVisits(supabase: SupabaseClient, companyId: string, state?: string): Promise<TreePage> {
  const { data, error } = await supabase.rpc("tree_visits_page", { p_company: companyId, p_state: isTreeState(state) ? state : null });
  if (error) throw new Error(error.message);
  return data as TreePage;
}
export async function loadTreePrices(supabase: SupabaseClient, companyId: string) {
  const { data, error } = await supabase.from("tree_settings").select("prices").eq("company_id", companyId).maybeSingle();
  if (error) throw new Error(error.message);
  return { prices: treePrices(data?.prices), own: Boolean(data) };
}
export async function loadTreeVisit(supabase: SupabaseClient, companyId: string, id: string) {
  const { data, error } = await supabase.from("tree_visits").select(TREE_VISIT_COLS).eq("company_id", companyId).eq("id", id).maybeSingle();
  if (error || !data) return null;
  const visit = data as unknown as TreeVisit, urls: Record<string, string> = {};
  const paths = Array.from(new Set(visit.trees.flatMap((t) => [t.photo, t.orig]).filter(Boolean))) as string[];
  if (paths.length) {
    const { data: s } = await supabase.storage.from("job-photos").createSignedUrls(paths, 3600);
    for (const x of s ?? []) if (x.path && x.signedUrl) urls[x.path] = x.signedUrl;
  }
  return { visit: { ...visit, days: Number(visit.days), job_price: visit.job_price === null ? null : Number(visit.job_price) }, urls };
}
