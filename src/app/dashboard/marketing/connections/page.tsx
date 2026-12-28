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
  return <SeoConnect companyId={current.id} first={await seoRpc<ConnectData>(supabase, "seo_connect_get", { p_company: current.id })} google={googleReady()} ok={q.ok} e={q.e} />;
}
