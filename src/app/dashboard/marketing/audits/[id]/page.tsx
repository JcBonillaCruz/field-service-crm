import { notFound } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import ExamView from "@/components/seo/ExamView";
import { loadClientNames, loadSeoTeam, seoRpc, seoSession } from "@/lib/seo-server";
import type { ExamFull } from "@/lib/seo-exam";
import { isUuid } from "@/lib/seo";

export const dynamic = "force-dynamic";

// Paso M.5f · Resultado de una auditoría. La de otra compañía mía no se abre aquí.
export default async function Page({ params, searchParams: q }: { params: { id: string }; searchParams: { tab?: string } }) {
  const { supabase, current, ok } = await seoSession();
  if (!ok) return <NoAccess />;
  if (!isUuid(params.id)) notFound();
  const [first, clients, team] = await Promise.all([seoRpc<ExamFull>(supabase, "seo_exam_get", { p_id: params.id }).catch((e: Error) => { if (e.message.includes("NO_ACCESS")) return null; throw e; }), loadClientNames(supabase, current.id), loadSeoTeam(supabase, current.id)]);
  if (!first || first.exam.company_id !== current.id) notFound();
  return <ExamView key={params.id} companyId={current.id} first={first} clients={clients} team={team} tab={q.tab} />;
}
