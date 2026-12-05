import type { SupabaseClient } from "@supabase/supabase-js";
import { admin } from "@/lib/push";
import { DEFAULT_PRICES, PlatformSettings } from "@/lib/billing";

// Paso 6.25: ¿este correo es superusuario de BrightPro? (tabla platform_admins, solo la lee el servidor)
export async function isPlatformAdmin(email: string | null | undefined) {
  if (!email) return false;
  const db = admin(); if (!db) return false;
  const { data } = await db.from("platform_admins").select("email").eq("email", email.toLowerCase()).maybeSingle();
  return Boolean(data);
}

// Paso 6.27: el panel puede pasar la base de datos que está viendo (producción o beta)
export async function platformSettings(from?: SupabaseClient | null): Promise<PlatformSettings> {
  const db = from ?? admin();
  const fallback: PlatformSettings = { trial_days: 14, prices: DEFAULT_PRICES, pay_phone: "469-349-2651", pay_methods: "Zelle / Cel · Efectivo · Cheque", maintenance: false, maintenance_msg: null, summary_emails: ["admin@brightproapp.com"], scan_enabled: true, scan_monthly_cap: 950, scan_company_cap: 100 };
  if (!db) return fallback;
  const { data } = await db.from("platform_settings").select("*").eq("id", 1).maybeSingle();
  return data ? { ...fallback, ...(data as PlatformSettings), prices: { ...DEFAULT_PRICES, ...((data as PlatformSettings).prices || {}) } } : fallback;
}
