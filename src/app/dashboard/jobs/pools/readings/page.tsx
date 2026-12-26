import NoAccess from "@/components/customers/NoAccess";
import PoolReadings, { type ReadingRow } from "@/components/pools/PoolReadings";
import { poolSession } from "@/lib/pools-server";
import { poolSettings } from "@/lib/pools";

export const dynamic = "force-dynamic";

// Paso M.3b · Lecturas de todas las albercas
export default async function Page() {
  const { supabase, current, ok } = await poolSession();
  if (!ok) return <NoAccess />;
  const { data, error } = await supabase.rpc("pool_readings_page", { p_company: current.id });
  if (error) throw new Error(error.message);
  const d = data as { settings: Parameters<typeof poolSettings>[0]; rows: ReadingRow[] };
  return <PoolReadings companyId={current.id} settings={poolSettings(d.settings)} rows={d.rows} />;
}
