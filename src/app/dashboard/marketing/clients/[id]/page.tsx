import { notFound } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import SeoClient from "@/components/seo/SeoClient";
import { speedReady } from "@/lib/seo-audit-server";
import { getSession } from "@/lib/session";
import { loadSeoTeam, seoRpc, seoSession } from "@/lib/seo-server";
import { SeoClientFull, SeoNow, SeoPlanData, isUuid } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string } }) {
  const { supabase, current, ok, boss } = await seoSession();
  if (!ok) return <NoAccess />;
  if (!isUuid(params.id)) notFound();
  const [{ user }, first, firstPlan, firstNow, team, packages] = await Promise.all([getSession(), seoRpc<SeoClientFull | null>(supabase, "seo_client_get", { p_id: params.id }), seoRpc<SeoPlanData>(supabase, "seo_plan_get", { p_client: params.id }).catch((e: Error) => { if (e.message.includes("NO_ACCESS")) return null; throw e; }), seoRpc<SeoNow>(supabase, "seo_now", { p_company: current.id }), loadSeoTeam(supabase, current.id),
    supabase.from("seo_packages").select("id, name").eq("company_id", current.id).order("created_at")]);
  // De otra de mis compañías (o que ya no existe): aquí no se abre
  if (!first || !firstPlan || first.client.company_id !== current.id) notFound();
  return <SeoClient key={params.id} first={first} firstPlan={firstPlan} firstNow={firstNow} packages={packages.data ?? []} team={team} boss={boss} email={user.email} tab={searchParams.tab} speed={speedReady()} />;
}
