import { notFound } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import SeoClient from "@/components/seo/SeoClient";
import { getSession } from "@/lib/session";
import { loadSeoTeam, seoRpc, seoSession } from "@/lib/seo-server";
import { SeoClientFull, isUuid } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string } }) {
  const { supabase, current, ok, boss } = await seoSession();
  if (!ok) return <NoAccess />;
  if (!isUuid(params.id)) notFound();
  const [{ user }, first, team, packages] = await Promise.all([getSession(), seoRpc<SeoClientFull | null>(supabase, "seo_client_get", { p_id: params.id }), loadSeoTeam(supabase, current.id),
    supabase.from("seo_packages").select("id, name").eq("company_id", current.id).order("created_at")]);
  // De otra de mis compañías: aquí no se abre
  if (!first || first.client.company_id !== current.id) notFound();
  return <SeoClient key={params.id} first={first} packages={packages.data ?? []} team={team} boss={boss} email={user.email} tab={searchParams.tab} />;
}
