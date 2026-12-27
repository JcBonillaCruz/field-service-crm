import { headers } from "next/headers";
import { getJobSettings } from "@/lib/session";
import { safeTz } from "@/lib/finance-period";
import { nowIn } from "@/lib/sales";

// Solo servidor: fecha y hora de la compañía ("2026-12-26T20:41"). Los ajustes ya los leyó el menú: no es otra consulta.
export async function companyNow(companyId: string): Promise<string> {
  const { data } = await getJobSettings(companyId);
  return nowIn(safeTz((data as { timezone?: string | null } | null)?.timezone, headers().get("x-vercel-ip-timezone")));
}
export const companyToday = async (companyId: string) => (await companyNow(companyId)).slice(0, 10);
