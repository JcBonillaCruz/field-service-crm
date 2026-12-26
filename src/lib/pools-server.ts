import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageJobs } from "@/lib/jobs";
import { moduleOf } from "@/lib/admin-data";
import type { PoolFormula } from "@/lib/pool-chem";
import { Pool, PoolCost, PoolRow, PoolSettings, poolSettings } from "@/lib/pools";

// Paso M.3a · Solo servidor: quién puede entrar y los datos de cada pantalla en UNA llamada a la base
export async function poolSession() {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "pool") notFound();
  return { supabase, current, ok: canManageJobs(current.role), boss: current.role === "owner" || current.role === "manager" };
}
type Sb = Awaited<ReturnType<typeof poolSession>>["supabase"];
export async function loadPoolPage(supabase: Sb, companyId: string, id?: string, boss = false) {
  const { data, error } = await supabase.rpc("pool_page", { p_company: companyId, p_pool: id ?? null });
  if (error) throw new Error(error.message);
  const d = data as { list: PoolRow[]; pool: Pool | null; settings: Partial<PoolSettings> | null };
  const paths = Object.values(d.pool?.photos ?? {}).filter(Boolean) as string[];
  const urls: Record<string, string> = {};
  if (paths.length) {
    const { data: s } = await supabase.storage.from("job-photos").createSignedUrls(paths, 3600);
    for (const x of s ?? []) if (x.path && x.signedUrl) urls[x.path] = x.signedUrl;
  }
  // Costo por alberca: últimos 3 meses. Solo dueño y gerente, y solo con una alberca abierta.
  let cost: PoolCost | null = null;
  if (boss && d.pool) {
    const since = new Date(); since.setMonth(since.getMonth() - 3);
    const { data: c } = await supabase.rpc("pool_cost", { p_company: companyId, p_pool: d.pool.id, p_since: since.toISOString().slice(0, 10) });
    cost = (c as PoolCost | null) ?? null;
  }
  return { list: d.list, pool: d.pool, settings: poolSettings(d.settings), urls, cost };
}
export async function loadFormulas(supabase: Sb, companyId: string) {
  const { data, error } = await supabase.rpc("pool_formulas_page", { p_company: companyId });
  if (error) throw new Error(error.message);
  const d = data as { settings: Partial<PoolSettings> | null; formulas: PoolFormula[]; products?: { key: string; item_id: string; per_unit: number }[]; items?: { id: string; name: string; unit: string | null }[] };
  return { settings: poolSettings(d.settings), formulas: d.formulas, products: d.products ?? [], items: d.items ?? [] };
}
