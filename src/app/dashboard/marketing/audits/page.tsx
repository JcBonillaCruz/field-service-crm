import NoAccess from "@/components/customers/NoAccess";
import ExamHome from "@/components/seo/ExamHome";
import { seoRpc, seoSession } from "@/lib/seo-server";
import type { ExamHomeData } from "@/lib/seo-exam";

export const dynamic = "force-dynamic";

// Paso M.5f · Marketing → Auditorías
export default async function Page({ searchParams: q }: { searchParams: { client?: string } }) {
  const { supabase, current, ok } = await seoSession();
  if (!ok) return <NoAccess />;
  const first = await seoRpc<ExamHomeData>(supabase, "seo_exam_home", { p_company: current.id });
  return <ExamHome key={`${current.id}${q.client ?? ""}`} companyId={current.id} first={first} start={q.client} />;
}
