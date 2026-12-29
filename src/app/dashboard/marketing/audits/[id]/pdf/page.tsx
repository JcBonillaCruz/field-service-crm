import { notFound } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import ExamPdf, { ExamPdfInfo } from "@/components/seo/ExamPdf";
import { seoRpc, seoSession } from "@/lib/seo-server";
import { portalBrand } from "@/lib/seo-portal-brand";
import type { ExamFull } from "@/lib/seo-exam";
import type { LocalData } from "@/lib/seo-data";
import { isUuid } from "@/lib/seo";

export const dynamic = "force-dynamic";

// Paso M.5f3 · La auditoría en PDF, para bajarla, imprimirla o mandársela al cliente
export default async function Page({ params }: { params: { id: string } }) {
  const { supabase, current, ok } = await seoSession();
  if (!ok) return <NoAccess />;
  if (!isUuid(params.id)) notFound();
  const x = await seoRpc<ExamFull>(supabase, "seo_exam_get", { p_id: params.id }).catch((e: Error) => { if (e.message.includes("NO_ACCESS")) return null; throw e; });
  if (!x || x.exam.company_id !== current.id) notFound(); // la de otra compañía mía no se abre aquí
  const [info, local, brand, prefs, link] = await Promise.all([
    seoRpc<ExamPdfInfo>(supabase, "seo_exam_pdf_get", { p_id: params.id }), seoRpc<LocalData>(supabase, "seo_local_get", { p_client: x.exam.client_id }), portalBrand(supabase, current.id),
    supabase.from("sales_prefs").select("org_info").eq("company_id", current.id).maybeSingle(), supabase.from("seo_links").select("token, is_on").eq("client_id", x.exam.client_id).maybeSingle(),
  ]);
  const site = ((prefs.data?.org_info as { website?: string } | null)?.website ?? "").replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
  return <ExamPdf key={params.id} companyId={current.id} x={x} info={info} scans={local.scans.filter((s) => s.d <= x.exam.day)} link={link.data?.is_on === false ? null : link.data?.token ?? ""} brand={{ ...brand.brand, site: site || null }} />;
}
