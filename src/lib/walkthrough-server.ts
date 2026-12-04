import type { SupabaseClient } from "@supabase/supabase-js";
import { getLocale, getTranslations } from "next-intl/server";
import { moduleOf } from "@/lib/admin-data";
import { isBuiltIn, loadCleaningPrices, serviceIds } from "@/lib/cleaning-prices";

// Paso 7.2 · datos del servidor para Revisiones (solo empresas de limpieza)
export async function walkBasics(supabase: SupabaseClient, companyId: string) {
  const { data: c } = await supabase.from("companies").select("industry").eq("id", companyId).maybeSingle();
  const cleaning = moduleOf((c as { industry: string | null } | null)?.industry ?? null) === "cleaning";
  const es = (await getLocale()).startsWith("es");
  const prices = await loadCleaningPrices(supabase, companyId, es);
  const t = await getTranslations("cleanCalc");
  const serviceNames = Object.fromEntries(serviceIds(prices).map((id) => [id, isBuiltIn(id) ? t(`svc.${id}`) : prices.custom.find((x) => x.id === id)?.name ?? id]));
  return { cleaning, prices, serviceNames };
}
