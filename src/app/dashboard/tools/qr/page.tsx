import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { QR_SELECT, QrRecord } from "@/lib/qr-codes";
import QrList from "@/components/tools/QrList";

// Paso QR.1 · Mis códigos QR (inicio del QR Studio): todo lo que se ha creado queda aquí
export default async function QrHome({ searchParams }: { searchParams?: { deleted?: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  const showDeleted = searchParams?.deleted === "1";
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  let q = supabase.from("qr_codes").select(QR_SELECT).eq("company_id", current.id).order("updated_at", { ascending: false }).limit(500);
  q = showDeleted ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const [{ data, error }, { count }, { data: lg }] = await Promise.all([
    q,
    supabase.from("qr_scans").select("id", { count: "exact", head: true }).eq("company_id", current.id).neq("device", "bot").gte("scanned_at", since),
    supabase.from("sales_prefs").select("logo_url").eq("company_id", current.id).maybeSingle(),
  ]);
  return <QrList codes={(data ?? []) as unknown as QrRecord[]} needsSql={Boolean(error)} scans30={count ?? 0} showDeleted={showDeleted} companyLogo={(lg?.logo_url as string | null) ?? null} companyId={current.id} company={current.name} />;
}
