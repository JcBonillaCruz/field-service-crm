import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { getJobSettings } from "@/lib/session";
import { safeTz } from "@/lib/finance-period";
import { nowIn } from "@/lib/sales";

// Solo servidor: fecha y hora de la compañía ("2026-12-26T20:41"). Los ajustes ya los leyó el menú: no es otra consulta.
export async function companyNow(companyId: string): Promise<string> {
  const { data } = await getJobSettings(companyId);
  return nowIn(safeTz((data as { timezone?: string | null } | null)?.timezone, headers().get("x-vercel-ip-timezone")));
}
// La zona de la compañía, con cualquier conexión (también desde el enlace público y los correos)
export async function companyTz(sb: SupabaseClient | null, companyId: string): Promise<string> {
  const { data } = sb ? await sb.from("job_settings").select("timezone").eq("company_id", companyId).maybeSingle() : { data: null };
  return safeTz((data as { timezone?: string | null } | null)?.timezone);
}
export const companyToday = async (companyId: string) => (await companyNow(companyId)).slice(0, 10);
