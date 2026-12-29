import type { SupabaseClient } from "@supabase/supabase-js";
import { brandRow } from "@/lib/white-label";
import type { PortalBrand } from "@/lib/seo-portal";

// Solo servidor: la marca de la agencia en el enlace del cliente y en su PDF
export async function portalBrand(db: SupabaseClient, company: string): Promise<{ brand: PortalBrand; email: string | null }> {
  const [{ data: co }, { data: prefs }, plan] = await Promise.all([
    db.from("companies").select("name").eq("id", company).maybeSingle(),
    db.from("sales_prefs").select("logo_url, org_info").eq("company_id", company).maybeSingle(),
    brandRow(db, company),
  ]);
  const org = (prefs?.org_info ?? {}) as { phone?: string; email?: string };
  return { brand: { company: (co?.name as string) ?? "", logo: (prefs?.logo_url as string | null) ?? null, phone: org.phone ?? null, powered: !plan.data?.white_label }, email: org.email ?? null };
}
