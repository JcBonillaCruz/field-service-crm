import { notFound } from "next/navigation";
import NoAccess from "@/components/customers/NoAccess";
import SeoConnectSteps from "@/components/seo/SeoConnectSteps";
import { getSession } from "@/lib/session";
import { seoRpc, seoSession } from "@/lib/seo-server";
import { googleReady } from "@/lib/seo-connect-server";
import type { ConnectData } from "@/lib/seo-data";

export const dynamic = "force-dynamic";

// Paso M.5c · Paso a paso de las conexiones con Google
export default async function Page() {
  const { supabase, current, ok, boss } = await seoSession();
  if (!ok) return <NoAccess />;
  if (!googleReady()) notFound();
  const [{ user }, d] = await Promise.all([getSession(), seoRpc<ConnectData>(supabase, "seo_connect_get", { p_company: current.id })]);
  // El cliente debe agregar la cuenta de Google que está conectada
  return <SeoConnectSteps email={d.tools.google?.account ?? user.email} boss={boss} />;
}
