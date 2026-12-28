import NoAccess from "@/components/customers/NoAccess";
import SeoReport from "@/components/seo/SeoReport";
import { seoRpc, seoSession } from "@/lib/seo-server";
import { googleReady } from "@/lib/seo-connect-server";
import { speedReady } from "@/lib/seo-audit-server";
import type { ReportData } from "@/lib/seo-audit";

export const dynamic = "force-dynamic";

// Paso M.5d4 · Marketing → Reportes: el reporte SEO en vivo de un cliente. Sin cliente en la dirección, el último que se escaneó.
export default async function Page({ searchParams: q }: { searchParams: { client?: string } }) {
  const { supabase, current, ok } = await seoSession();
  if (!ok) return <NoAccess />;
  const clients = await seoRpc<{ id: string; name: string; last: string | null }[]>(supabase, "seo_report_clients", { p_company: current.id });
  const pick = clients.find((c) => c.id === q.client) ?? [...clients].sort((a, b) => (b.last ?? "").localeCompare(a.last ?? ""))[0] ?? null;
  const first = pick ? await seoRpc<ReportData>(supabase, "seo_report_get", { p_client: pick.id }) : null;
  return <SeoReport key={current.id} companyId={current.id} clients={clients} first={first} google={googleReady()} speed={speedReady()} />;
}
