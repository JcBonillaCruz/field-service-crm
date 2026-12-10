import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { QR_SELECT, QrRecord } from "@/lib/qr-codes";
import QrStats, { ScanRow } from "@/components/tools/QrStats";

export default async function QrDetailPage({ params }: { params: { id: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  const [{ data }, { data: scans }, { data: lg }] = await Promise.all([
    supabase.from("qr_codes").select(QR_SELECT).eq("id", params.id).eq("company_id", current.id).maybeSingle(),
    supabase.from("qr_scans").select("id, qr_id, scanned_at, city, region, country, lat, lng, device, os, browser, ip_hash").eq("qr_id", params.id).neq("device", "bot").order("scanned_at", { ascending: false }).limit(2000),
    supabase.from("sales_prefs").select("logo_url").eq("company_id", current.id).maybeSingle(),
  ]);
  if (!data) notFound();
  return <QrStats codes={[data as unknown as QrRecord]} scans={(scans ?? []) as ScanRow[]} single companyLogo={(lg?.logo_url as string | null) ?? null} />;
}
