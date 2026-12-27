import type { SupabaseClient } from "@supabase/supabase-js";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageSales } from "@/lib/sales";
import { subsOn } from "@/lib/admin-data";
import type { SeoMember, SeoPackage } from "@/lib/seo";

// Paso M.5a · Solo servidor: quién entra (empresas de marketing / SEO / diseño web) y los datos que llegan con la página
export async function seoSession() {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (!subsOn(current.industry)) notFound();
  return { supabase, current, ok: canManageSales(current.role), boss: current.role === "owner" || current.role === "manager" };
}
export async function seoRpc<T>(supabase: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
// A quién se le puede dar una tarea: quien entra a Marketing (el técnico no lo ve)
export async function loadSeoTeam(supabase: SupabaseClient, companyId: string): Promise<SeoMember[]> {
  const { data } = await supabase.rpc("job_team", { p_company: companyId });
  return ((data ?? []) as SeoMember[]).filter((m) => m.role !== "technician").map(({ user_id, full_name, initials, color, avatar_url, role }) => ({ user_id, full_name, initials, color, avatar_url, role }));
}
export async function loadPackages(supabase: SupabaseClient, companyId: string): Promise<SeoPackage[]> {
  const [p, c] = await Promise.all([
    supabase.from("seo_packages").select("id, name, price, tasks").eq("company_id", companyId).order("created_at"),
    supabase.from("seo_clients").select("package_id").eq("company_id", companyId).neq("status", "ended").limit(5000),
  ]);
  if (p.error) throw new Error(p.error.message);
  const n = new Map<string, number>();
  for (const x of c.data ?? []) if (x.package_id) n.set(x.package_id, (n.get(x.package_id) ?? 0) + 1);
  return (p.data as Omit<SeoPackage, "clients">[]).map((x) => ({ ...x, price: Number(x.price), clients: n.get(x.id) ?? 0 }));
}
export const loadClientNames = async (supabase: SupabaseClient, companyId: string) => {
  const { data } = await supabase.from("seo_clients").select("id, status, customers ( display_name )").eq("company_id", companyId).neq("status", "ended").limit(3000);
  return ((data ?? []) as unknown as { id: string; status: string; customers: { display_name: string | null } | null }[])
    .map((c) => ({ id: c.id, name: c.customers?.display_name ?? "", active: c.status === "active" })).sort((a, b) => a.name.localeCompare(b.name));
};
