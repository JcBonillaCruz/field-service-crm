import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { moduleOf } from "@/lib/admin-data";
import { PROJECT_COLS, normalizeProject } from "@/lib/construction-projects";
import { blankChangeOrder, normalizeCo, type CoCost } from "@/lib/change-orders";
import type { AddressSnap } from "@/lib/sales";
import NoAccess from "@/components/customers/NoAccess";
import ChangeOrderForm, { type CoActivity, type CoCustomer, type CoDoc, type CoDocRow } from "@/components/construction/ChangeOrderForm";

export const dynamic = "force-dynamic";

type Addr = { id: string; label: string | null; street: string | null; unit: string | null; city: string | null; state: string | null; zip: string | null; country: string | null; is_primary: boolean | null };
const snap = (a?: Addr | null): AddressSnap => (a ? { label: a.label, street: a.street, unit: a.unit, city: a.city, state: a.state, zip: a.zip, country: a.country } : null);

// Paso C.5 · Orden de cambio del proyecto (nueva: /change-orders/new)
export default async function ChangeOrderPage({ params }: { params: { id: string; coId: string } }) {
  const { supabase, current, user } = await getSession();
  if (!current) redirect("/dashboard");
  if (moduleOf(current.industry) !== "construction") notFound();
  if (!["owner", "manager", "office"].includes(current.role)) return <NoAccess />;
  const { data: pr } = await supabase.from("construction_projects").select(PROJECT_COLS).eq("company_id", current.id).eq("id", params.id).maybeSingle();
  if (!pr) notFound();
  const project = normalizeProject(pr as Record<string, unknown>);
  const canCost = ["owner", "manager"].includes(current.role);
  const isNew = params.coId === "new";

  const [docRes, listRes, numsRes, invRes, cust, mails, addrs] = await Promise.all([
    isNew ? Promise.resolve({ data: null }) : supabase.from("sales_docs").select("id, number, status, total, signed_name, signed_at, signature_data, share_token, change_order, construction_project_id")
      .eq("company_id", current.id).eq("id", params.coId).eq("kind", "quote").maybeSingle(),
    supabase.from("sales_docs").select("id, number, status, total, change_order, created_at").eq("company_id", current.id).eq("construction_project_id", project.id).eq("kind", "quote").not("change_order", "is", null).order("created_at"),
    supabase.from("sales_docs").select("number").eq("company_id", current.id).eq("kind", "quote").like("number", "CO-%"),
    supabase.from("sales_docs").select("id, status").eq("company_id", current.id).eq("construction_project_id", project.id).eq("kind", "invoice"),
    project.customer_id ? supabase.from("customers").select("id, display_name, email").eq("id", project.customer_id).maybeSingle() : Promise.resolve({ data: null }),
    project.customer_id ? supabase.from("customer_emails").select("email, is_primary").eq("customer_id", project.customer_id).order("is_primary", { ascending: false }).limit(1) : Promise.resolve({ data: [] }),
    project.customer_id ? supabase.from("customer_addresses").select("id, label, street, unit, city, state, zip, country, is_primary").eq("customer_id", project.customer_id).order("is_primary", { ascending: false }).order("created_at") : Promise.resolve({ data: [] }),
  ]);
  const d = docRes.data as (CoDoc & { change_order: unknown; construction_project_id: string | null }) | null;
  if (!isNew && (!d || d.construction_project_id !== project.id || !d.change_order)) notFound();

  const [costRes, actRes] = d ? await Promise.all([
    canCost ? supabase.from("construction_co_costs").select("data").eq("doc_id", d.id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("sales_activity").select("message, detail, actor_name, created_at").eq("company_id", current.id).eq("entity", "quote").eq("entity_id", d.id).order("created_at", { ascending: false }).limit(30),
  ]) : [{ data: null }, { data: [] }];

  const c = cust.data as { id: string; display_name: string | null; email: string | null } | null;
  const addresses = (addrs.data ?? []) as Addr[];
  const email = ((mails.data ?? []) as { email: string | null }[])[0]?.email || c?.email || "";
  const customer: CoCustomer | null = c ? {
    id: c.id, name: c.display_name ?? "", emails: email ? [email] : [],
    billing: snap(addresses.find((a) => a.is_primary) ?? addresses[0]), site: snap(addresses.find((a) => a.id === project.address_id) ?? null), address_id: project.address_id,
  } : null;
  const costs = (Array.isArray((costRes.data as { data?: unknown } | null)?.data) ? (costRes.data as { data: CoCost[] }).data : []) as CoCost[];
  const invoiceStatus: Record<string, string> = {};
  for (const x of (invRes.data ?? []) as { id: string; status: string }[]) invoiceStatus[x.id] = x.status;
  const list: CoDocRow[] = ((listRes.data ?? []) as { id: string; number: string; status: string; total: number; change_order: unknown; created_at: string }[])
    .map((x) => ({ id: x.id, number: x.number, status: x.status, total: Number(x.total) || 0, title: normalizeCo(x.change_order)?.title ?? "", created_at: x.created_at }));

  return (
    <ChangeOrderForm key={d?.id ?? "new"} companyId={current.id} actor={user.fullName || user.email} me={user.id} project={{ ...project, customer_name: c?.display_name ?? null }}
      customer={customer} canCost={canCost} doc={d ? { id: d.id, number: d.number, status: d.status, total: Number(d.total) || 0, signed_name: d.signed_name, signed_at: d.signed_at, signature_data: d.signature_data, share_token: d.share_token } : null}
      co={(d ? normalizeCo(d.change_order) : null) ?? blankChangeOrder()} costs={costs} list={list}
      numbers={((numsRes.data ?? []) as { number: string }[]).map((x) => x.number)}
      activity={(actRes.data ?? []) as CoActivity[]} invoiceStatus={invoiceStatus} />
  );
}
