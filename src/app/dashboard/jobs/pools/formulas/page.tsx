import NoAccess from "@/components/customers/NoAccess";
import FormulasPage from "@/components/pools/FormulasPage";
import { loadFormulas, poolSession } from "@/lib/pools-server";

export const dynamic = "force-dynamic";

export default async function Page() {
  const { supabase, current, ok, boss } = await poolSession();
  if (!ok) return <NoAccess />;
  const d = await loadFormulas(supabase, current.id);
  return <FormulasPage companyId={current.id} boss={boss} settings={d.settings} own={d.formulas} products={d.products} items={d.items} />;
}
