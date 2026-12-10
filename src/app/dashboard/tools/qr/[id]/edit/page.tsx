import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { qrStudioProps } from "@/lib/qr-server";
import { QR_SELECT, QrRecord } from "@/lib/qr-codes";
import QrStudio from "@/components/tools/QrStudio";

export default async function EditQrPage({ params }: { params: { id: string } }) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  const [{ data }, props] = await Promise.all([
    supabase.from("qr_codes").select(QR_SELECT).eq("id", params.id).eq("company_id", current.id).maybeSingle(),
    qrStudioProps(supabase, current),
  ]);
  if (!data) notFound();
  return <QrStudio key={data.id} {...props} record={data as unknown as QrRecord} />;
}
