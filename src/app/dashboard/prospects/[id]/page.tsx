import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canManageSales } from "@/lib/sales";
import type { Activity, Comment, SalesFile } from "@/lib/sales";
import { isUuid } from "@/lib/pools";
import NoAccess from "@/components/customers/NoAccess";
import { PROSPECT_QUOTE_SELECT, PROSPECT_SELECT, Prospect, ProspectQuote } from "@/lib/prospects";
import ProspectFile from "@/components/prospects/ProspectFile";

export const dynamic = "force-dynamic";

export default async function ProspectPage({ params }: { params: { id: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageSales(current.role)) return <NoAccess />;
  if (!isUuid(params.id)) notFound();
  const [lead, quotes, notes, files, activity] = await Promise.all([
    supabase.from("leads").select(PROSPECT_SELECT).eq("company_id", current.id).eq("id", params.id).maybeSingle(),
    supabase.from("sales_docs").select(PROSPECT_QUOTE_SELECT).eq("company_id", current.id).eq("kind", "quote").eq("lead_id", params.id).order("created_at", { ascending: false }),
    supabase.from("sales_comments").select("id, body, author_name, created_at").eq("company_id", current.id).eq("entity_id", params.id).order("created_at", { ascending: false }),
    supabase.from("sales_files").select("id, name, path, size, mime, created_at").eq("company_id", current.id).eq("entity_id", params.id).order("created_at"),
    supabase.from("sales_activity").select("id, message, detail, actor_name, created_at").eq("company_id", current.id).eq("entity_id", params.id).order("created_at", { ascending: false }).limit(200),
  ]);
  if (!lead.data) notFound();
  return <ProspectFile key={params.id} p={lead.data as unknown as Prospect} quotes={(quotes.data ?? []) as ProspectQuote[]} notes={(notes.data ?? []) as Comment[]} files={(files.data ?? []) as SalesFile[]} activity={(activity.data ?? []) as Activity[]}
    actor={user.fullName || user.email} canDelete={current.role === "owner" || current.role === "manager"} />;
}
