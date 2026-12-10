import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import NoAccess from "@/components/customers/NoAccess";
import SubsList, { type SubRow } from "@/components/construction/SubsList";
import { SUB_COLS, VENDOR_COLS, normalizeSub, normalizeVendor, r2 } from "@/lib/construction-costs";

export const dynamic = "force-dynamic";

// Paso C.7 · Subcontratistas de todas las obras (solo dueño y manager)
export default async function SubcontractorsPage() {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction") notFound();
  if (!["owner", "manager"].includes(current.role)) return <NoAccess />;
  const [subsQ, expQ, prQ, venQ] = await Promise.all([
    supabase.from("construction_subcontracts").select(SUB_COLS).eq("company_id", current.id).order("created_at", { ascending: false }).limit(3000),
    supabase.from("expenses").select("subcontract_id, amount").eq("company_id", current.id).not("subcontract_id", "is", null).limit(20000),
    supabase.from("construction_projects").select("id, name, number, status").eq("company_id", current.id).limit(3000),
    supabase.from("construction_vendors").select(VENDOR_COLS).eq("company_id", current.id).order("name").limit(2000),
  ]);
  const paid = new Map<string, number>();
  ((expQ.data ?? []) as { subcontract_id: string; amount: number }[]).forEach((e) => paid.set(e.subcontract_id, r2((paid.get(e.subcontract_id) ?? 0) + Number(e.amount))));
  const projects = new Map(((prQ.data ?? []) as { id: string; name: string; number: number; status: string }[]).map((p) => [p.id, p]));
  const rows: SubRow[] = (subsQ.data ?? []).map((r) => {
    const s = normalizeSub(r as Record<string, unknown>);
    const p = projects.get(s.project_id);
    return { ...s, paid: paid.get(s.id) ?? 0, projectName: p?.name ?? "", projectNumber: p?.number ?? 0, projectStatus: p?.status ?? "" };
  });
  const vendors = venQ.error ? [] : (venQ.data ?? []).map((r) => normalizeVendor(r as Record<string, unknown>));
  return <SubsList rows={rows} vendors={vendors} companyId={current.id} needsSql={Boolean(subsQ.error)} />;
}
