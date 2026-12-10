import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { qrStudioProps } from "@/lib/qr-server";
import { newShortCode } from "@/lib/qr-codes";
import QrStudio from "@/components/tools/QrStudio";

export default async function NewQrPage() {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  return <QrStudio {...await qrStudioProps(supabase, current)} newCode={newShortCode()} />;
}
