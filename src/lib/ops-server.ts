import type { SupabaseClient } from "@supabase/supabase-js";
import type { OpsJob } from "@/lib/operations";
import { loadPhaseProgress, withPhases } from "@/lib/phases";

// Velocidad 5 (26 dic) · Los trabajos del tablero salen junto con la pantalla: el servidor está al lado de la base.
// Si falla, devuelve null y el tablero los pide como antes. Mismos permisos (la sesión de la persona).
export async function loadBoard(sb: SupabaseClient, companyId: string): Promise<{ jobs: OpsJob[]; at: number } | null> {
  const n = new Date();
  const since = new Date(Date.UTC(n.getUTCFullYear(), Math.min(n.getUTCMonth() - 1, 0), 1)); // igual que JobsDashboard
  const [{ data, error }, phases] = await Promise.all([
    sb.rpc("ops_board", { p_company: companyId, p_done_since: since.toISOString() }),
    loadPhaseProgress(sb, companyId),
  ]);
  return error ? null : { jobs: withPhases((data ?? []) as OpsJob[], phases), at: Date.now() };
}
