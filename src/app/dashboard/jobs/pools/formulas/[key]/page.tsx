import { notFound } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import FormulaForm from "@/components/pools/FormulaForm";
import { loadFormulas, poolSession } from "@/lib/pools-server";
import { DOSE_KEYS, PoolFormula, brightproFormula } from "@/lib/pool-chem";

export const dynamic = "force-dynamic";
const BLANK: PoolFormula = { id: null, key: "custom", name: null, product: null, strength: null, unit: "fl_oz", method: "fixed", data: { per: 10000 }, when_at: null, target: null, max_day: null };

// Solo dueño y gerente cambian fórmulas
export default async function Page({ params }: { params: { key: string } }) {
  const { supabase, current, boss } = await poolSession();
  if (!boss) return <NoAccess />;
  const d = await loadFormulas(supabase, current.id), k = DOSE_KEYS.find((x) => x === params.key);
  const f = params.key === "new" ? BLANK : d.formulas.find((x) => (k ? x.key === k : x.id === params.key)) ?? (k ? brightproFormula(k) : null);
  if (!f) notFound();
  return <FormulaForm companyId={current.id} settings={d.settings} formula={f} />;
}
