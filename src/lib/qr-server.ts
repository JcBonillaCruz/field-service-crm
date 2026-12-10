import type { SupabaseClient } from "@supabase/supabase-js";
import type { BrandColor } from "@/lib/qr-codes";

// Paso QR.1 · Datos de la empresa para el QR Studio (logo, teléfono, web y colores de marca)
export async function qrStudioProps(supabase: SupabaseClient, current: { id: string; name: string }) {
  const [{ data: p }, { data: bc }] = await Promise.all([
    supabase.from("sales_prefs").select("logo_url, org_info, pdf_settings").eq("company_id", current.id).maybeSingle(),
    supabase.from("brand_colors").select("id, name, hex, cmyk").eq("company_id", current.id).order("position").order("created_at"),
  ]);
  const org = (p?.org_info ?? {}) as Record<string, string>;
  const pdf = (p?.pdf_settings ?? {}) as Record<string, unknown>;
  const brand = Array.from(new Set(Object.values(pdf).filter((x): x is string => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x)).map((x) => x.toLowerCase()))).slice(0, 8);
  return { brandColors: (bc ?? []) as BrandColor[], companyId: current.id, company: current.name, logoUrl: (p?.logo_url as string | null) ?? null, phone: org.phone ?? "", website: org.website ?? "", brand };
}
