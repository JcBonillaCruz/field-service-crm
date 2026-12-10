import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { QR_SELECT, QrRecord } from "@/lib/qr-codes";
import QrStats, { ScanRow } from "@/components/tools/QrStats";

// Paso QR.1 · Estadísticas de escaneo de todos los códigos de la empresa
export default async function QrStatsPage() {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  const [{ data }, { data: scans }, { data: lg }] = await Promise.all([
    supabase.from("qr_codes").select(QR_SELECT).eq("company_id", current.id).order("scan_count", { ascending: false }).limit(500),
    supabase.from("qr_scans").select("id, qr_id, scanned_at, city, region, country, lat, lng, device, os, browser, ip_hash").eq("company_id", current.id).neq("device", "bot").order("scanned_at", { ascending: false }).limit(3000),
    supabase.from("sales_prefs").select("logo_url").eq("company_id", current.id).maybeSingle(),
  ]);
  return <QrStats codes={(data ?? []) as unknown as QrRecord[]} scans={(scans ?? []) as ScanRow[]} companyLogo={(lg?.logo_url as string | null) ?? null} />;
}
