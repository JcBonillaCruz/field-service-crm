import type { FormDraft } from "@/lib/form-drafts";
import { isUuid } from "@/lib/pools";
import { TreeLine, TreePermit, Wood, quoteNotes } from "@/lib/trees";
import { docLangOf } from "@/lib/doc-lang";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { DocKind, SalesDoc, SalesLine, SalesModule, Subscription, canManageSales } from "@/lib/sales";
import { findView, loadViews } from "@/lib/catalog-server";
import { loadDoc, loadFormData, loadPrefs, loadProspects, loadSubscription } from "@/lib/sales-server";
import { leadKey } from "@/lib/prospects";
import { Row } from "@/lib/catalog-views";
import NoAccess from "@/components/customers/NoAccess";
import ViewForm from "@/components/catalog/ViewForm";
import SalesWorkspace from "@/components/sales/SalesWorkspace";
import DocForm from "@/components/sales/DocForm";
import DocDetail from "@/components/sales/DocDetail";
import SubscriptionForm from "@/components/sales/SubscriptionForm";
import SubscriptionDetail from "@/components/sales/SubscriptionDetail";
import StagedQuoteForm, { InvItem } from "@/components/construction/StagedQuoteForm";
import { moduleOf } from "@/lib/admin-data";
import { normalizeTemplate } from "@/lib/construction";
import { normalizeCosts, normalizeStaged } from "@/lib/staged-quote";
import type { SupabaseClient } from "@supabase/supabase-js";

async function guard() {
  const s = await getSession();
  if (!s.current) redirect("/dashboard");
  return s as typeof s & { current: NonNullable<typeof s.current> };
}
const DOC_LIST_COLS = [
  "id", "company_id", "kind", "number", "customer_id", "customer_name", "emails", "billing_address", "site_address", "address_id",
  "reference", "order_number", "doc_date", "expiry_date", "due_date", "payment_terms", "salesperson", "project_name", "subject", "status",
  "discount_value", "discount_type", "coupon_code", "tax_name", "tax_rate", "tax_amount", "shipping", "adjustment", "adjustment_label",
  "subtotal", "total", "amount_paid", "written_off", "notes", "terms", "quote_id", "subscription_id", "sent_at", "viewed_at", "accepted_at",
  "declined_at", "voided_at", "reminders_stopped", "expected_payment_date", "share_token", "share_expires_on", "created_by_name",
  "created_at", "updated_at", "signed_name", "signed_at", "last_email_at", "email_opened_at",
].join(", ");
const actorOf = (u: { fullName: string; email: string }) => u.fullName || u.email;

export async function SalesLayout({ module, children }: { module: SalesModule; children: React.ReactNode }) {
  const { supabase, current } = await guard();
  if (!canManageSales(current.role)) return <NoAccess />;
  // La lista NO trae la firma dibujada (signature_data, imagen pesada): solo se carga al abrir el documento.
  // Si a la base de datos le faltara alguna columna nueva, cae de vuelta a select=* para no romper nada.
  const kind = module === "quotes" ? "quote" : "invoice";
  const rowsQ = async () => {
    if (module === "subscriptions") return supabase.from("subscriptions").select("*").eq("company_id", current.id).order("created_at", { ascending: false }).limit(5000);
    const r = await supabase.from("sales_docs").select(DOC_LIST_COLS).eq("company_id", current.id).eq("kind", kind).order("created_at", { ascending: false }).limit(5000);
    if (!r.error) return r;
    return supabase.from("sales_docs").select("*").eq("company_id", current.id).eq("kind", kind).order("created_at", { ascending: false }).limit(5000);
  };
  const [{ data }, views, prefs] = await Promise.all([rowsQ(), loadViews(supabase, current.id, module), loadPrefs(supabase, current.id)]);
  return (
    <SalesWorkspace module={module} rows={(data ?? []) as Row[]} customViews={views} companyId={current.id} prefs={prefs}>
      {children}
    </SalesWorkspace>
  );
}

// Paso C.4: lo que necesita la cotización por etapas (plantillas, inventario para materiales y costos internos)
async function stagedData(supabase: SupabaseClient, companyId: string, role: string, quoteId?: string) {
  const canCost = role === "owner" || role === "manager";
  const [{ data: tpls }, items, costs] = await Promise.all([
    supabase.from("construction_templates").select("id, company_id, name, kind, normal_days, stages, payments, position, updated_at").eq("company_id", companyId).order("position").order("created_at"),
    canCost ? supabase.from("items").select("id, name, sku, cost_price, unit").eq("company_id", companyId).eq("is_active", true).eq("track_inventory", true).order("name").limit(3000).then((r) => (r.data ?? []) as InvItem[]) : Promise.resolve([] as InvItem[]),
    canCost && quoteId ? supabase.from("construction_quote_costs").select("data").eq("quote_id", quoteId).maybeSingle().then((r) => normalizeCosts((r.data as { data?: unknown } | null)?.data)) : Promise.resolve(null),
  ]);
  return { canCost, templates: (tpls ?? []).map((r) => normalizeTemplate(r as Record<string, unknown>)), items, costs };
}

// Paso G.1: lo que se quedó a medias. Al editar solo cuentan los cambios propios hechos después de la última vez que se guardó.
async function openDraft(supabase: SupabaseClient, companyId: string, w: { id?: string; docId?: string; userId?: string; after?: string }): Promise<FormDraft | null> {
  if (w.id && !isUuid(w.id)) return null;
  let q = supabase.from("form_drafts").select("id, kind, doc_id, title, total, data, updated_at").eq("company_id", companyId);
  q = w.id ? q.eq("id", w.id).is("doc_id", null) : q.eq("doc_id", w.docId!).eq("user_id", w.userId!).gt("updated_at", w.after!);
  const { data } = await q.order("updated_at", { ascending: false }).limit(1).maybeSingle();
  return data ? { id: data.id, at: data.updated_at, kind: data.kind, doc_id: data.doc_id, title: data.title ?? "", total: Number(data.total), data: data.data } : null;
}
export async function NewDocPage({ kind, searchParams }: { kind: DocKind; searchParams: { clone?: string; customer?: string; walkthrough?: string; trees?: string; coupon?: string; lead?: string; site?: string; staged?: string; draft?: string } }) {
  const { supabase, current, user } = await guard();
  if (!canManageSales(current.role)) return <NoAccess />;
  const [form, draft, prospects] = await Promise.all([loadFormData(supabase, current.id), searchParams.draft ? openDraft(supabase, current.id, { id: searchParams.draft }) : null,
    kind === "quote" ? loadProspects(supabase, current.id) : undefined]);
  // Paso P.2: ?lead=… sin cliente → la cotización es del prospecto
  const party = searchParams.customer ?? (kind === "quote" && searchParams.lead && isUuid(searchParams.lead) ? leadKey(searchParams.lead) : undefined);
  const fresh = !Object.keys(searchParams).some((k) => !["draft", "staged", "restore"].includes(k));
  let doc: SalesDoc | null = null; let lines: SalesLine[] = [];
  if (searchParams.clone) {
    const d = await loadDoc(supabase, current.id, kind, searchParams.clone);
    if (d) { doc = d.doc; lines = d.lines; }
  }
  // Paso C.4: cotización por etapas (solo módulo Construcción) — nueva o clonada de otra por etapas
  const cloneStaged = doc ? normalizeStaged(doc.staged) : null;
  if (kind === "quote" && moduleOf(current.industry) === "construction" && (searchParams.staged === "1" || cloneStaged || draft?.kind === "staged")) {
    const sd = await stagedData(supabase, current.id, current.role, cloneStaged ? doc!.id : undefined);
    return <StagedQuoteForm draft={draft?.kind === "staged" ? draft : null} fresh={fresh} companyId={current.id} actor={actorOf(user)} customers={form.customers} prefs={form.prefs} taxRates={form.taxRates}
      templates={sd.templates} items={sd.items} canCost={sd.canCost} costs={sd.costs} doc={doc} staged={cloneStaged} clone={Boolean(doc)} presetCustomer={party} prospects={prospects} />;
  }
  // Paso 7.2: cotización desde una revisión de casa (limpieza): cliente, dirección y renglones sugeridos
  type Walk = { id: string; customer_id: string | null; address_id: string | null };
  let walk: Walk | null = null;
  if (searchParams.walkthrough && kind === "quote" && !doc) {
    const { data } = await supabase.from("cleaning_walkthroughs").select("id, customer_id, address_id, suggested_lines").eq("company_id", current.id).eq("id", searchParams.walkthrough).maybeSingle();
    if (data) {
      walk = data as unknown as Walk;
      type WL = { name: string; description: string | null; quantity: number; rate: number; discount: number; discount_type: "percent" | "flat"; amount: number };
      lines = ((data.suggested_lines ?? []) as WL[]).map((l, i) => ({
        position: i, item_id: null, name: l.name, description: l.description ?? "", quantity: Number(l.quantity) || 1, unit: null,
        rate: Number(l.rate) || 0, discount: Number(l.discount) || 0, discount_type: l.discount_type === "flat" ? "flat" : "percent", amount: Number(l.amount) || 0, image_url: null,
      }));
    }
  }
  // Paso M.4a: cotización desde una visita de árboles (jardinería): cliente, dirección, un renglón por árbol y sus notas
  let tree: { id: string; customer_id: string | null; address_id: string | null; notes: string } | null = null;
  if (searchParams.trees && kind === "quote" && !doc && moduleOf(current.industry) === "landscaping") {
    const { data } = await supabase.from("tree_visits").select("id, customer_id, address_id, note, wood, permit, lines, quote_id, customers ( language )").eq("company_id", current.id).eq("id", searchParams.trees).maybeSingle();
    if (data?.quote_id) redirect(`/dashboard/quotes/${data.quote_id}`); // ya tiene la suya: no se hace otra
    if (data) {
      const lang = docLangOf((data.customers as unknown as { language: string | null } | null)?.language);
      tree = { id: data.id, customer_id: data.customer_id, address_id: data.address_id, notes: quoteNotes({ note: data.note, wood: data.wood as Wood, permit: data.permit as TreePermit }, lang) };
      lines = ((data.lines ?? []) as TreeLine[]).map((l, i) => ({ position: i, item_id: null, name: l.name, description: l.description ?? "", quantity: Number(l.quantity) || 1, unit: null, rate: Number(l.rate) || 0, discount: 0, discount_type: "percent", amount: Number(l.amount) || 0, image_url: null }));
    }
  }
  return <DocForm draft={draft?.kind === kind ? draft : null} fresh={fresh} kind={kind} companyId={current.id} actor={actorOf(user)} {...form} doc={doc} lines={lines} clone={Boolean(doc)}
    prospects={prospects} presetCustomer={walk?.customer_id ?? tree?.customer_id ?? party} presetSite={walk?.address_id ?? tree?.address_id ?? searchParams.site ?? undefined} treeVisitId={tree?.id} presetNotes={tree?.notes} walkthroughId={walk?.id} leadId={kind === "quote" && !doc ? searchParams.lead : undefined}
    presetCoupon={walk && searchParams.coupon ? form.coupons.find((c) => c.code === searchParams.coupon)?.code : undefined} />;
}

export async function EditDocPage({ kind, id }: { kind: DocKind; id: string }) {
  const { supabase, current, user } = await guard();
  if (!canManageSales(current.role)) return <NoAccess />;
  const [d, form, prospects] = await Promise.all([loadDoc(supabase, current.id, kind, id), loadFormData(supabase, current.id), kind === "quote" ? loadProspects(supabase, current.id) : undefined]);
  if (!d) notFound();
  // Paso C.5: una orden de cambio se edita en su pantalla, dentro del proyecto
  if (kind === "quote" && d.doc.change_order && d.doc.construction_project_id) redirect(`/dashboard/construction/projects/${d.doc.construction_project_id}/change-orders/${d.doc.id}`);
  const draft = await openDraft(supabase, current.id, { docId: d.doc.id, userId: user.id, after: d.doc.updated_at });
  // Paso C.4: una cotización por etapas se edita en su propia pantalla
  const staged = kind === "quote" ? normalizeStaged(d.doc.staged) : null;
  if (staged) {
    const sd = await stagedData(supabase, current.id, current.role, d.doc.id);
    return <StagedQuoteForm draft={draft?.kind === "staged" ? draft : null} companyId={current.id} actor={actorOf(user)} customers={form.customers} prefs={form.prefs} taxRates={form.taxRates}
      templates={sd.templates} items={sd.items} canCost={sd.canCost} costs={sd.costs} doc={d.doc} staged={staged} prospects={prospects} />;
  }
  return <DocForm draft={draft?.kind === kind ? draft : null} kind={kind} companyId={current.id} actor={actorOf(user)} {...form} doc={d.doc} lines={d.lines} prospects={prospects} />;
}

export async function DocPage({ kind, id }: { kind: DocKind; id: string }) {
  const { supabase, current, user } = await guard();
  if (!canManageSales(current.role)) return <NoAccess />;
  const d = await loadDoc(supabase, current.id, kind, id);
  if (!d) notFound();
  return <DocDetail data={d} actor={actorOf(user)} />;
}

export async function NewSubPage({ searchParams }: { searchParams: { clone?: string; customer?: string } }) {
  const { supabase, current, user } = await guard();
  if (!canManageSales(current.role)) return <NoAccess />;
  const form = await loadFormData(supabase, current.id);
  let sub: Subscription | null = null; let lines: SalesLine[] = [];
  if (searchParams.clone) {
    const d = await loadSubscription(supabase, current.id, searchParams.clone);
    if (d) { sub = d.sub; lines = d.lines; }
  }
  return <SubscriptionForm companyId={current.id} actor={actorOf(user)} {...form} sub={sub} lines={lines} clone={Boolean(sub)} presetCustomer={searchParams.customer} />;
}

export async function EditSubPage({ id }: { id: string }) {
  const { supabase, current, user } = await guard();
  if (!canManageSales(current.role)) return <NoAccess />;
  const [d, form] = await Promise.all([loadSubscription(supabase, current.id, id), loadFormData(supabase, current.id)]);
  if (!d) notFound();
  return <SubscriptionForm companyId={current.id} actor={actorOf(user)} {...form} sub={d.sub} lines={d.lines} />;
}

export async function SubPage({ id }: { id: string }) {
  const { supabase, current, user } = await guard();
  if (!canManageSales(current.role)) return <NoAccess />;
  const [d, prefs] = await Promise.all([loadSubscription(supabase, current.id, id), loadPrefs(supabase, current.id)]);
  if (!d) notFound();
  return <SubscriptionDetail data={d} prefs={prefs} actor={actorOf(user)} />;
}

export async function NewViewPage({ module, from }: { module: SalesModule; from?: string }) {
  const { supabase, current } = await guard();
  if (!canManageSales(current.role)) return <NoAccess />;
  const src = from ? await findView(supabase, current.id, module, from) : null;
  return <ViewForm module={module} companyId={current.id} from={src ?? undefined} />;
}

export async function EditViewPage({ module, viewId }: { module: SalesModule; viewId: string }) {
  const { supabase, current } = await guard();
  if (!canManageSales(current.role)) return <NoAccess />;
  const view = await findView(supabase, current.id, module, viewId);
  if (!view || view.builtin) notFound();
  return <ViewForm module={module} companyId={current.id} view={view} />;
}
