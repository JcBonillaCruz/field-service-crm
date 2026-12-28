import NoAccess from "@/components/customers/NoAccess";
import SeoConnect from "@/components/seo/SeoConnect";
import { seoRpc, seoSession } from "@/lib/seo-server";
import { googleReady } from "@/lib/seo-connect-server";
import type { ConnectData } from "@/lib/seo-data";

export const dynamic = "force-dynamic";

// Paso M.5c · Marketing → Conexiones. Google solo aparece cuando el servidor tiene sus llaves (nada de "Próximamente").
export default async function Page({ searchParams: q }: { searchParams: { ok?: string; e?: string } }) {
  const { supabase, current, ok } = await seoSession();
  if (!ok) return <NoAccess />;
  const [first, packages] = await Promise.all([seoRpc<ConnectData>(supabase, "seo_connect_get", { p_company: current.id }), supabase.from("seo_packages").select("id, name").eq("company_id", current.id).order("created_at")]);
  return <SeoConnect companyId={current.id} company={current.name} packages={packages.data ?? []} first={first} google={googleReady()} ok={q.ok} e={q.e} />;
}
