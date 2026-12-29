import { notFound, redirect } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import SeoPdf from "@/components/seo/SeoPdf";
import { seoRpc, seoSession } from "@/lib/seo-server";
import { portalBrand } from "@/lib/seo-portal-brand";
import { both } from "@/lib/seo-portal-server";
import { isUuid } from "@/lib/seo";
import type { RepData } from "@/lib/seo-pdf";

export const dynamic = "force-dynamic";

// Paso M.5e · Marketing → Reportes → Reporte PDF: el reporte del mes que se le manda al cliente.
export default async function Page({ searchParams: q }: { searchParams: { client?: string } }) {
  const { supabase, current, ok } = await seoSession();
  if (!ok) return <NoAccess />;
  const clients = await seoRpc<{ id: string; name: string }[]>(supabase, "seo_report_clients", { p_company: current.id });
  if (!q.client && clients[0]) redirect(`/dashboard/marketing/reports/pdf?client=${clients[0].id}`);
  // Solo clientes de la empresa abierta
  if (!isUuid(q.client) || !clients.some((c) => c.id === q.client)) notFound();
  const [d, brand, prefs, link] = await Promise.all([
    seoRpc<RepData>(supabase, "seo_pdf_get", { p_client: q.client }), portalBrand(supabase, current.id),
    supabase.from("sales_prefs").select("org_info").eq("company_id", current.id).maybeSingle(),
    supabase.from("seo_links").select("token, is_on").eq("client_id", q.client).maybeSingle(),
  ]);
  [...d.rep.did, ...d.rep.doing].forEach(both); // las tareas de ejemplo, en los dos idiomas
  const site = ((prefs.data?.org_info as { website?: string } | null)?.website ?? "").replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
  return <SeoPdf key={q.client} companyId={current.id} clients={clients.map(({ id, name }) => ({ id, name }))} d={d} link={link.data?.is_on === false ? null : link.data?.token ?? ""} brand={{ ...brand.brand, site: site || null }} />;
}
