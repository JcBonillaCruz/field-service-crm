"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { db, logActivity, nextNumber, saveLines } from "@/lib/sales-client";
import { AddressSnap, SalesDoc, SalesLine, SalesPrefs, previewNumber, today } from "@/lib/sales";
import type { CustomerOption } from "@/lib/sales-server";
import type { TaxRate } from "@/lib/tax";
import { docLangOf } from "@/lib/doc-lang";
import { askConfirm } from "@/lib/confirm";
import { StageTemplate, TemplatePayment, Who, evenSplit, newId, payTotal } from "@/lib/construction";
import { addDays } from "@/lib/construction-projects";
import {
  QStage, QuoteCosts, ScopeRow, StageCost, Staged, blankQStage, emptyCost, payPlan, pruneCosts, quoteCostTotals, releaseMap, round2,
  stageCostTotals, stagePrice, stagesFromTemplate, stagesToLines, subToClient, unpriced, withWeights,
} from "@/lib/staged-quote";
import { money } from "@/lib/finance-period";
import { DraftGate, ResumeBar, SavedMark } from "@/components/sales/DraftBits";
import { FormDraft, useFormDraft } from "@/lib/form-drafts";
import CustomerSelect from "@/components/sales/CustomerSelect";
import { LEAD_ADDR, LeadOption, leadIdOf, leadSnap, partyOf, partyRow } from "@/lib/prospects";
import SelectMenu from "@/components/ui/SelectMenu";
import SearchSelect from "@/components/ui/SearchSelect";
import MoneyInput from "@/components/ui/MoneyInput";
import DatePicker from "@/components/ui/DatePicker";
import { Toast } from "@/components/sales/SalesBits";
import { Icon, NumInput, WhoLabel, WhoPicker, btn, btnPri, card, fld, lbl } from "@/components/construction/TemplatesWorkspace";
import { OutlineTag } from "@/components/AppIcons";
import { QuoteTypePicker } from "@/components/construction/QuoteTypePicker";
import AutoTextarea from "@/components/ui/AutoTextarea";
import { NumberModal } from "@/components/sales/DocForm";
import NewJobSite from "@/components/sales/NewJobSite";
import { withBack } from "@/lib/back-to";

// =====================================================================
// Paso C.4 · Nueva cotización POR ETAPAS (pantalla 3 del diseño aprobado)
// Izquierda: tipo (Sencilla / Por etapas) · datos · etapas (cada una se abre abajo para editarla).
// Derecha: calendario de pagos (suma 100%) · lo que paga el cliente · tu ganancia (solo tú) · notas.
// Al firmar el cliente → se crea el proyecto con sus etapas y pagos + la factura del Pago 1.
// =====================================================================

export type InvItem = { id: string; name: string; sku: string | null; cost_price: number | null; unit: string | null };
type Addr = { id: string; label: string | null; street: string | null; unit: string | null; city: string | null; state: string | null; zip: string | null; country: string | null; is_primary: boolean | null };
const snap = (a?: Addr | null): AddressSnap => (a ? { label: a.label, street: a.street, unit: a.unit, city: a.city, state: a.state, zip: a.zip, country: a.country } : null);
const addrText = (a: Addr) => [a.street, a.unit, a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter((x) => x && String(x).trim()).join(", ");
const DOC_I = "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h4";
const X_I = "M6 6l12 12M18 6 6 18";
const UP_I = "m6 15 6-6 6 6", DOWN_I = "m6 9 6 6 6-6";
const CHECK_I = "M5 12.5 10 17 19 7.5";

type Props = Parameters<typeof StagedInner>[0];
export default function StagedQuoteForm({ draft = null, fresh = false, ...p }: Omit<Props, "resume"> & { draft?: FormDraft | null; fresh?: boolean }) {
  const editing = Boolean(p.doc && !p.clone);
  return (
    <DraftGate companyId={p.companyId} kind="staged" docId={editing ? p.doc!.id : null} draft={draft} fresh={fresh}>
      {(d) => {
        if (!d) return <StagedInner {...p} />;
        const x = d.data as { row: Partial<SalesDoc>; costs: QuoteCosts | null; number?: string };
        return <StagedInner {...p} resume={d} doc={{ ...(editing ? p.doc : {}), ...x.row, number: x.number ?? p.doc?.number ?? "" } as SalesDoc} staged={(x.row.staged ?? null) as Staged | null} costs={p.canCost ? x.costs ?? p.costs : null} clone={!editing} />;
      }}
    </DraftGate>
  );
}
function StagedInner({ resume, companyId, actor, customers: customersIn, templates, items, prefs, taxRates, canCost, doc, staged: stagedIn, costs: costsIn, clone, presetCustomer, prospects: prospectsIn }: {
  prospects?: LeadOption[]; // Paso P.2
  resume?: FormDraft;
  companyId: string; actor: string; customers: CustomerOption[]; templates: StageTemplate[]; items: InvItem[]; prefs: SalesPrefs; taxRates: TaxRate[];
  canCost: boolean; doc?: SalesDoc | null; staged?: Staged | null; costs?: QuoteCosts | null; clone?: boolean; presetCustomer?: string;
}) {
  const [customers, setCustomers] = useState(customersIn);
  const [prospects, setProspects] = useState<LeadOption[]>(prospectsIn ?? []);
  const t = useTranslations("cquote");
  const tcm = useTranslations("common");
  const tc = useTranslations("construction");
  const router = useRouter();
  const editing = Boolean(doc && !clone);
  const src = doc ?? null;
  const base = "/dashboard/quotes";

  const [customerId, setCustomerId] = useState(partyOf(src) ?? presetCustomer ?? "");
  const leadSel = leadIdOf(customerId);
  const [addresses, setAddresses] = useState<Addr[]>([]);
  const [addressId, setAddressId] = useState(src?.address_id ?? "");
  const [emails, setEmails] = useState<string[]>(src?.emails ?? []);
  const [lang, setLang] = useState<"en" | "es">("en");
  const [number, setNumber] = useState(editing || resume ? src!.number : "");
  // C.4e: el engranito del número (igual que en la cotización y la factura normales)
  const [livePrefs, setLivePrefs] = useState(prefs);
  const [auto, setAuto] = useState(prefs.quote_auto);
  const [numModal, setNumModal] = useState(false);
  const [newSite, setNewSite] = useState(false);
  const [reference, setReference] = useState(src?.reference ?? "");
  const [date, setDate] = useState(editing || resume ? src!.doc_date : today());
  const [expiry, setExpiry] = useState(src?.expiry_date ?? addDays(today(), 30));
  const [title, setTitle] = useState(src?.project_name ?? src?.subject ?? "");
  const firstTpl = templates[0] ?? null;
  const [tplId, setTplId] = useState(stagedIn?.template_id ?? (stagedIn ? "" : firstTpl?.id ?? ""));
  const initial = useMemo(() => stagedIn ?? (firstTpl ? { ...stagesFromTemplate(firstTpl.stages, firstTpl.payments) } : { stages: [], payments: [] }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [stages, setStages] = useState<QStage[]>(initial.stages);
  const [payments, setPayments] = useState<TemplatePayment[]>(initial.payments);
  const [start, setStart] = useState(stagedIn?.start_date ?? addDays(today(), 7));
  const [autoProject, setAutoProject] = useState(stagedIn?.auto_project ?? true);
  const [costs, setCosts] = useState<QuoteCosts>(costsIn ?? { stages: {} });
  const [open, setOpen] = useState<string | null>(null);
  const [notes, setNotes] = useState(src ? src.notes ?? "" : prefs.quote_settings.default_notes ?? "");
  const [terms, setTerms] = useState(src ? src.terms ?? "" : prefs.quote_settings.default_terms ?? "");
  const rates = taxRates.filter((r) => r.is_active);
  const defRate = rates.find((r) => r.is_default) ?? rates[0] ?? null;
  const [charge, setCharge] = useState(src ? src.tax_mode === "rate" && Number(src.tax_rate) > 0 : false);
  const [rateId, setRateId] = useState(src?.tax_rate_id ?? defRate?.id ?? "");
  const [saving, setSaving] = useState<"" | "draft" | "send" | "pdf">("");
  const [toast, setToast] = useState("");
  const dirty = useRef(Boolean(resume));
  const dragFrom = useRef<number | null>(null);
  const [dragging, setDragging] = useState<string | null>(null); // C.4d: etapa que se va arrastrando
  const keepAddr = useRef<string | null>(null); // C.4b: dirección que se recupera al regresar de Editar plantillas
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 3000); return () => clearTimeout(tm); } }, [toast]);

  // Cliente → sus direcciones (escoges dónde es el trabajo), correo e idioma del documento
  useEffect(() => {
    if (!customerId) { setAddresses([]); return; }
    if (leadIdOf(customerId)) {
      const p = prospects.find((x) => x.id === customerId), at = leadSnap(p?.lead.address ?? null);
      setAddresses(at ? [{ ...at, id: LEAD_ADDR, is_primary: true } as unknown as Addr] : []);
      setLang(p?.lead.lang === "es" ? "es" : "en");
      setAddressId(at ? LEAD_ADDR : ""); keepAddr.current = null;
      if (partyOf(src) !== customerId) setEmails(p?.email ? [p.email] : []);
      return;
    }
    let alive = true;
    (async () => {
      const s = db();
      const [{ data: a }, { data: e }, { data: c }] = await Promise.all([
        s.from("customer_addresses").select("id, label, street, unit, city, state, zip, country, is_primary").eq("customer_id", customerId).order("is_primary", { ascending: false }).order("created_at"),
        s.from("customer_emails").select("email, is_primary").eq("customer_id", customerId).order("position"),
        s.from("customers").select("email, language").eq("id", customerId).maybeSingle(),
      ]);
      if (!alive) return;
      const list = (a ?? []) as Addr[];
      setAddresses(list);
      setLang(docLangOf((c as { language?: string | null } | null)?.language) === "es" ? "es" : "en");
      if (partyOf(src) !== customerId) {
        const mails = Array.from(new Set([...(e ?? []).map((x) => x.email as string), ...((c as { email?: string } | null)?.email ? [(c as { email: string }).email] : [])].filter(Boolean)));
        if (keepAddr.current !== null && list.some((x) => x.id === keepAddr.current)) { setAddressId(keepAddr.current); keepAddr.current = null; return; }
        keepAddr.current = null;
        setEmails(mails.slice(0, 1));
        setAddressId(list.length > 1 ? list[1].id : list[0]?.id ?? "");
      }
    })();
    return () => { alive = false; };
  }, [customerId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- C.4b: "Editar plantillas" y regresar aquí con todo lo que ya llevabas ----------
  const stashKey = `bp-staged-quote:${editing ? src!.id : clone ? `clone-${src!.id}` : "new"}`;
  const hereUrl = resume && !editing ? `${base}/new?draft=${resume.id}&restore=1` : editing ? `${base}/${src!.id}/edit?restore=1` : clone ? `${base}/new?clone=${src!.id}&restore=1` : `${base}/new?staged=1&restore=1`;
  function stash() {
    try {
      sessionStorage.setItem(stashKey, JSON.stringify({ customerId, addressId, emails, reference, date, expiry, title, tplId, stages, payments, start, autoProject, costs, notes, terms, charge, rateId, dirty: dirty.current }));
    } catch { /* sin espacio: no pasa nada */ }
  }
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).get("restore")) return;
    let x: Record<string, unknown> | null = null;
    try { x = JSON.parse(sessionStorage.getItem(stashKey) || "null"); sessionStorage.removeItem(stashKey); } catch { x = null; }
    if (!x) return;
    keepAddr.current = String(x.addressId ?? "");
    setAddressId(keepAddr.current);
    setCustomerId(String(x.customerId ?? "")); setEmails((x.emails as string[]) ?? []); setReference(String(x.reference ?? ""));
    setDate(String(x.date ?? today())); setExpiry(String(x.expiry ?? "")); setTitle(String(x.title ?? "")); setStart(String(x.start ?? ""));
    setAutoProject(x.autoProject !== false); setNotes(String(x.notes ?? "")); setTerms(String(x.terms ?? "")); setCharge(Boolean(x.charge)); setRateId(String(x.rateId ?? ""));
    const id = String(x.tplId ?? ""); setTplId(id);
    const fresh = templates.find((y) => y.id === id);
    if (!x.dirty && fresh) {
      // No habías cambiado las etapas: se cargan de la plantilla recién guardada
      const st = stagesFromTemplate(fresh.stages, fresh.payments); setStages(st.stages); setPayments(st.payments); setCosts({ stages: {} });
    } else {
      setStages((x.stages as QStage[]) ?? []); setPayments((x.payments as TemplatePayment[]) ?? []); setCosts((x.costs as QuoteCosts) ?? { stages: {} });
      dirty.current = Boolean(x.dirty);
    }
    window.history.replaceState(null, "", window.location.pathname + window.location.search.replace(/[?&]restore=1/, "").replace(/^&/, "?"));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tplHref = withBack(`/dashboard/construction/templates${tplId ? `?t=${tplId}` : ""}`, hereUrl);

  const tpl = templates.find((x) => x.id === tplId) ?? null;
  const cust: CustomerOption | undefined = customers.find((c) => c.id === customerId) ?? prospects.find((c) => c.id === customerId);
  async function pickTemplate(id: string) {
    const next = templates.find((x) => x.id === id);
    if (!next) return;
    if (dirty.current && stages.length) {
      const ok = await askConfirm({ title: t("replaceQ"), message: t("replaceText", { name: next.name }), confirmLabel: t("replace"), tone: "teal" });
      if (!ok) return;
    }
    const s = stagesFromTemplate(next.stages, next.payments);
    setTplId(id); setStages(s.stages); setPayments(s.payments); setCosts({ stages: {} }); setOpen(null);
    dirty.current = false;
  }

  // ---------- Etapas ----------
  const upd = (id: string, patch: Partial<QStage>) => { dirty.current = true; setStages((l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s))); };
  function addStage(from?: { name: string; includes: string; excludes: string; who: Who; days: number }) {
    dirty.current = true;
    const s = { ...blankQStage(), ...(from ?? {}) };
    setStages((l) => [...l, s]); setOpen(s.id);
  }
  function removeStage(id: string) {
    dirty.current = true;
    setStages((l) => l.filter((s) => s.id !== id));
    // el pago que se liberaba con esa etapa pasa a la etapa anterior (o al firmar)
    setPayments((ps) => ps.map((p) => {
      if (p.stage_id !== id) return p;
      const i = stages.findIndex((s) => s.id === id);
      const prev = stages[i - 1];
      return prev ? { ...p, stage_id: prev.id } : { ...p, trigger: "sign", stage_id: null };
    }));
    if (open === id) setOpen(null);
  }
  function move(from: number, to: number) {
    if (to < 0 || to >= stages.length || from === to) return;
    dirty.current = true;
    setStages((l) => { const c = [...l]; const [x] = c.splice(from, 1); c.splice(to, 0, x); return c; });
  }
  const cost = (id: string) => costs.stages[id] ?? emptyCost();
  const setCost = (id: string, patch: Partial<StageCost>) => { dirty.current = true; setCosts((c) => ({ stages: { ...c.stages, [id]: { ...(c.stages[id] ?? emptyCost()), ...patch } } })); };

  // ---------- Totales ----------
  const subtotal = round2(stages.reduce((a, s) => a + stagePrice(s), 0));
  const allowances = round2(stages.filter((s) => s.who === "allowance").reduce((a, s) => a + stagePrice(s), 0));
  const rate = rates.find((r) => r.id === rateId) ?? defRate;
  const taxPct = charge && rate ? Number(rate.rate) || 0 : 0;
  const tax = round2((subtotal * taxPct) / 100);
  const total = round2(subtotal + tax);
  const plan = useMemo(() => payPlan(stages, payments, total), [stages, payments, total]);
  const release = useMemo(() => releaseMap(stages, payments), [stages, payments]);
  const pSum = payTotal(payments);
  const pOk = Math.abs(pSum - 100) < 0.01;
  const ct = quoteCostTotals(stages, costs);
  const profit = round2(subtotal - ct.total);
  const margin = subtotal > 0 ? Math.round((profit / subtotal) * 100) : 0;

  // ---------- Pagos ----------
  const updPay = (id: string, patch: Partial<TemplatePayment>) => { dirty.current = true; setPayments((l) => l.map((p) => (p.id === id ? { ...p, ...patch } : p))); };
  function addPayment() {
    dirty.current = true;
    const last = stages[stages.length - 1];
    setPayments((l) => [...l, { id: newId(), percent: Math.max(0, round2(100 - payTotal(l))), trigger: last ? "stage" : "sign", stage_id: last?.id ?? null }]);
  }
  function splitEven() { dirty.current = true; const v = evenSplit(payments.length); setPayments((l) => l.map((p, i) => ({ ...p, percent: v[i] }))); }
  const whenOpts = [{ value: "sign", label: t("whenSign") }, ...stages.map((s, i) => ({ value: s.id, label: t("whenStage", { n: i + 1, name: s.name || t("noName") }) }))];

  const buildRow = (now: string) => {
    const st = withWeights(stages);
    const staged: Staged = { v: 1, template_id: tpl?.id ?? null, kind: tpl?.kind ?? "remodeling", start_date: start || null, auto_project: autoProject, stages: st, payments };
    const site = addresses.find((a) => a.id === addressId) ?? null;
    const billing = addresses.find((a) => a.is_primary) ?? addresses[0] ?? null;
    return {
      ...partyRow(customerId, src?.lead_id), customer_name: cust?.display_name ?? src?.customer_name ?? "", emails,
      billing_address: snap(billing), site_address: snap(site), address_id: site && site.id !== LEAD_ADDR ? site.id : null,
      reference: reference.trim() || null, doc_date: date, expiry_date: expiry || null, due_date: null, payment_terms: null,
      project_name: title.trim() || null, subject: title.trim() || null,
      discount_value: 0, discount_type: "flat", coupon_code: null,
      tax_mode: taxPct > 0 ? "rate" : "none", tax_rate_id: taxPct > 0 ? rate?.id ?? null : null, tax_source: "manual",
      tax_name: taxPct > 0 ? rate?.name ?? "Tax" : null, tax_rate: taxPct, tax_amount: tax,
      tax_breakdown: taxPct > 0 ? [{ name: rate?.name ?? "Tax", rate: taxPct, amount: tax }] : [],
      shipping: 0, adjustment: 0, subtotal, total, notes: notes.trim() || null, terms: terms.trim() || null,
      deposit_type: null, deposit_value: 0, staged, updated_at: now,
    };
  };
  // Paso G.1: se guarda sola mientras se hace
  const auto1 = useFormDraft({ companyId, kind: "staged", docId: editing ? src!.id : null, startId: resume?.id, title: cust?.display_name ?? title, total, data: { row: { ...buildRow(""), updated_at: undefined }, costs: canCost ? costs : null, number }, worth: editing || Boolean(customerId) || dirty.current });

  // ---------- Guardar ----------
  async function save(mode: "draft" | "send" | "pdf") {
    if (saving) return;
    if (!customerId) return setToast(t("e.customer"));
    const real = stages.filter((s) => s.name.trim());
    if (!real.length) return setToast(t("e.stages"));
    if (real.length !== stages.length) return setToast(t("e.stageName"));
    if (mode === "send" && !(total > 0)) return setToast(t("e.total"));
    if (mode === "send" && !pOk) return setToast(t("e.pay", { n: pSum }));
    if (expiry && expiry < date) return setToast(t("e.expiry"));
    setSaving(mode);
    const sb = db();
    let num = number.trim();
    if (!editing && auto) { const n = await nextNumber(companyId, "quote"); if (!n) { setSaving(""); return setToast(t("e.save")); } num = n; }
    if (!num) { setSaving(""); return setToast(t("e.number")); }
    const st = withWeights(stages);
    const lines: SalesLine[] = stagesToLines(st, lang).map((l) => (taxPct > 0
      ? { ...l, tax_rate_id: rate?.id ?? null, tax_name: rate?.name ?? "Tax", tax_rate: taxPct, tax_amount: round2((l.amount * taxPct) / 100) }
      : { ...l, tax_rate_id: null, tax_name: null, tax_rate: 0, tax_amount: 0 }));
    const now = new Date().toISOString();
    const row = buildRow(now);
    let id = editing ? src!.id : "";
    if (editing) {
      const { error } = await sb.from("sales_docs").update({ ...row, number: num }).eq("id", id);
      if (error) { setSaving(""); return setToast(/staged/.test(error.message) ? t("e.sql") : t("e.save")); }
    } else {
      const { data, error } = await sb.from("sales_docs").insert({ ...row, company_id: companyId, kind: "quote", number: num, status: "draft", created_by_name: actor }).select("id").single();
      if (error || !data) { setSaving(""); return setToast(error && /staged/.test(error.message) ? t("e.sql") : t("e.save")); }
      id = data.id as string;
    }
    if (await saveLines(companyId, { doc_id: id }, lines)) { setSaving(""); return setToast(t("e.save")); }
    if (canCost) {
      const { error: ce } = await sb.from("construction_quote_costs").upsert({ quote_id: id, company_id: companyId, data: pruneCosts(st, costs), total_cost: ct.total, updated_at: now });
      // Antes fallaba callado y el proyecto nacía sin costos
      if (ce && ct.total > 0) await askConfirm({ title: t("e.costs"), message: t("e.costsMsg"), confirmLabel: tcm("ok") });
    }
    await logActivity(companyId, "quote", id, editing ? "Quote updated" : clone && !resume ? `Quote created (cloned from ${src!.number})` : `Staged quote created for ${money(total)}`, actor);
    dirty.current = false;
    await auto1.clear();
    router.push(`${base}/${id}${mode === "send" ? "?send=1" : ""}`);
    router.refresh();
  }

  const closeHref = editing ? `${base}/${src!.id}` : base;
  const head = (
    <div className={`z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#e3e9ec] bg-white px-4 py-3 sm:px-6 ${editing ? "sticky top-0" : "max-lg:sticky max-lg:top-0"}`}>
      <div className="min-w-0">
        <Link prefetch={false} href={base} className="text-[12px] font-bold text-[#0f766e] hover:underline">← {t("quotes")}</Link>
        <h1 className="flex flex-wrap items-center gap-2 text-[19px] font-extrabold tracking-tight text-[#0b1f3a]">
          {editing ? t("editTitle") : t("newTitle")}
          <OutlineTag tone="gray">{editing ? src!.number : t("draft")}</OutlineTag>
        </h1>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SavedMark at={auto1.savedAt} />
        <button type="button" className={btn} disabled={Boolean(saving)} onClick={() => save("pdf")}><Icon d={DOC_I} />{saving === "pdf" ? t("saving") : t("viewPdf")}</button>
        <button type="button" className={btn} disabled={Boolean(saving)} onClick={() => save("draft")}>{saving === "draft" ? t("saving") : t("saveDraft")}</button>
        <button type="button" className={btnPri} disabled={Boolean(saving)} onClick={() => save("send")}><Icon d="m22 2-7 20-4-9-9-4zM22 2 11 13" />{saving === "send" ? t("saving") : t("sendSign")}</button>
        <Link prefetch={false} href={closeHref} aria-label={t("close")} className="group/x flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-red-50 hover:text-red-600">
          <Icon d={X_I} className="h-5 w-5 transition-transform duration-300 group-hover/x:rotate-90" />
        </Link>
      </div>
    </div>
  );

  return (
    // Igual que la cotización normal: al crear en computadora, ventana flotante sobre la lista
    <div className={!editing ? "lg:fixed lg:inset-0 lg:z-[50] lg:flex lg:items-stretch lg:justify-center lg:bg-[#0b1f3a]/45 lg:px-4 lg:py-5" : ""}>
      {/* C.4c: la ventana respeta sus esquinas redondas; el encabezado queda fijo arriba de lado a lado
          y la barra de scroll empieza debajo de él */}
      <div className={`min-h-[calc(100vh-4rem)] bg-[#f4f7f8] ${!editing ? "lg:flex lg:min-h-0 lg:w-full lg:max-w-[1840px] lg:flex-col lg:overflow-hidden lg:rounded-2xl lg:shadow-[0_24px_60px_rgba(11,31,58,0.25)] lg:animate-[bp-pop-in_0.2s_ease-out]" : ""}`}>
        {head}
        {resume && <ResumeBar editing={editing} onDiscard={async () => { await auto1.clear(); window.location.href = editing ? `${base}/${src!.id}/edit` : `${base}/new?staged=1`; }} />}
        <div className={!editing ? "bp-scroll lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain" : ""}>
        <div className="flex flex-wrap items-start gap-4 px-4 pb-16 pt-4 sm:px-6">
          {/* ===================== Izquierda ===================== */}
          <div className="flex min-w-0 flex-[999_1_640px] flex-col gap-4">
            {!editing && <QuoteTypePicker value="staged" sencillaHref={`${base}/new${customerId ? `?customer=${customerId}` : ""}`} stagedHref="#" />}

            <section className={`${card} grid gap-3 p-4 sm:grid-cols-4 sm:p-5`}>
              <div className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("customer")}</span>
                <CustomerSelect value={customerId} customers={customers} companyId={companyId} onCreated={(c) => setCustomers((l) => [c, ...l])} onChange={(v) => { dirty.current = true; setCustomerId(v); }}
                  prospects={prospects} onProspect={(p) => setProspects((l) => [p, ...l.filter((x) => x.id !== p.id)])} /></div>
              <div className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("where")}</span>
                {customerId && !leadSel && addresses.length === 0 && !newSite
                  ? <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2.5 text-[13px] text-[#5b6b80]">{t("noAddress")} <button type="button" onClick={() => setNewSite(true)} className="font-bold text-[#0f766e] hover:underline">+ {t("newSite")}</button></p>
                  : <SelectMenu value={addressId} ariaLabel={t("where")} placeholder={t("pickCustomer")}
                      onChange={(v) => { if (v === "__new") { if (customerId) setNewSite(true); return; } setAddressId(v); }}
                      options={[
                        ...addresses.map((a) => ({ value: a.id, label: `${a.is_primary ? `${t("homeAddr")} · ` : a.label ? `${a.label} · ` : ""}${addrText(a)}` })),
                        ...(customerId && !leadSel ? [{ value: "__new", label: `+ ${t("newSite")}`, divider: true }] : []),
                      ]} />}
                {newSite && customerId && (
                  <NewJobSite companyId={companyId} customerId={customerId} onCancel={() => setNewSite(false)}
                    onSaved={(a) => { setAddresses((l) => [...l, a as Addr]); setAddressId(a.id); setNewSite(false); setToast(t("siteSaved")); }} />
                )}
                {addresses.length > 1 && <span className="mt-1 block text-[11.5px] text-[#7a8899]">{t("nAddresses", { n: addresses.length })}</span>}
              </div>
              <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("number")}</span>
                <div className="relative">
                  <input className={`${fld} pr-10 ${!editing && auto ? "text-slate-500" : ""}`} value={editing || !auto ? number : previewNumber(livePrefs, "quote")} readOnly={!editing && auto}
                    placeholder={!auto ? t("numberPh") : undefined} onChange={(e) => setNumber(e.target.value)} />
                  <button type="button" onClick={() => setNumModal(true)} aria-label={t("numPrefs")} title={t("numPrefs")}
                    className="group/g absolute inset-y-0 right-0 flex w-10 items-center justify-center text-[#0f766e]">
                    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] transition-transform duration-500 group-hover/g:rotate-90" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
                  </button>
                </div>
              </div>
              <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("reference")}</span>
                <input className={fld} value={reference} placeholder={t("referencePh")} onChange={(e) => setReference(e.target.value)} /></label>
              <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("date")}</span><DatePicker value={date} onChange={setDate} /></div>
              <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("expires")}</span><DatePicker value={expiry} onChange={setExpiry} minDate={date} /></div>
              <label className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("title")}</span>
                <input className={fld} value={title} placeholder={t("titlePh")} onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))} /></label>
              <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("template")}</span>
                {templates.length
                  ? <SelectMenu value={tplId} onChange={pickTemplate} ariaLabel={t("template")} placeholder={t("noTemplate")} options={templates.map((x) => ({ value: x.id, label: `${x.name} · ${tc("stagesCount", { n: x.stages.length })}` }))} />
                  : <p className="text-[12.5px] text-[#5b6b80]">{t("noTemplates")}</p>}
                <Link prefetch={false} href={tplHref} onClick={stash} className="mt-1 inline-block text-[11.5px] font-bold text-[#0f766e] hover:underline">{t("editTemplates")}</Link>
              </div>
              <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("start")}</span><DatePicker value={start} onChange={setStart} /></div>
              <p className="text-[12px] text-[#5b6b80] sm:col-span-4">{t("whereHint")}</p>
            </section>

            <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
              <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("stagesTitle")}</h2>
              <span className={lbl}>{t("stagesHint")}</span>
            </div>

            <section className={`${card} px-3 py-1 sm:px-4`}>
              {stages.length === 0 && <p className="py-6 text-center text-[13px] text-[#5b6b80]">{t("noStages")}</p>}
              {stages.map((s, i) => {
                const isOpen = open === s.id;
                const rel = release.get(s.id);
                const ctot = stageCostTotals(costs.stages[s.id]);
                return (
                  <div key={s.id} className="border-t border-[#eef2f4] first:border-t-0"
                    // C.4d: arrastrar con el mouse — la etapa se acomoda en vivo mientras la mueves
                    onDragOver={(e) => {
                      if (dragFrom.current == null) return;
                      e.preventDefault(); e.dataTransfer.dropEffect = "move";
                      if (dragFrom.current !== i) { move(dragFrom.current, i); dragFrom.current = i; }
                    }}
                    onDrop={(e) => { e.preventDefault(); dragFrom.current = null; setDragging(null); }}>
                    <div draggable={!isOpen} title={isOpen ? undefined : t("drag")}
                      onDragStart={(e) => { dragFrom.current = i; setDragging(s.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", s.id); }}
                      onDragEnd={() => { dragFrom.current = null; setDragging(null); }}
                      className={`grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl px-1 py-2.5 transition-[background-color,box-shadow,transform] duration-150 hover:bg-[#f3fbf8] sm:grid-cols-[auto_auto_minmax(0,1fr)_10rem_5.5rem_7.5rem] ${isOpen ? "cursor-pointer bg-[#f3fbf8]" : "cursor-grab active:cursor-grabbing"} ${dragging === s.id ? "scale-[1.01] bg-white opacity-90 shadow-[0_8px_22px_rgba(15,40,60,0.14)] ring-1 ring-[#14a39a]" : ""}`}
                      onClick={() => setOpen(isOpen ? null : s.id)}>
                      <span className="select-none px-0.5 text-[15px] leading-none tracking-[-0.15em] text-[#cbd5e1] group-hover:text-[#94a3b8]">⋮⋮</span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg text-[12.5px] font-extrabold" style={{ background: s.who === "sub" ? "#eef2ff" : "#e9f7f4", color: s.who === "sub" ? "#4338ca" : "#0f766e" }}>{i + 1}</span>
                      <span className="min-w-0 truncate text-[14.5px] font-bold text-[#0b1f3a]">{s.name || <span className="font-medium text-[#94a3b8]">{t("noName")}</span>}</span>
                      <span className="hidden sm:block"><WhoLabel who={s.who} label={tc(`who.${s.who}`)} /></span>
                      <span className="hidden text-[11.5px] font-semibold text-[#5b6b80] sm:block">{unpriced(s.who) ? "—" : rel ? t("payN", { n: rel }) : "—"}</span>
                      <span className="text-right text-[14px] font-extrabold tabular-nums text-[#0b1f3a]">{unpriced(s.who) ? <span className="text-[12px] font-bold text-[#7a8899]">{tc(`who.${s.who}`)}</span> : money(stagePrice(s))}</span>
                    </div>
                    {isOpen && (
                      <div className="mb-3 flex flex-col gap-3 rounded-xl border border-[#14a39a] bg-white p-3 sm:p-4 animate-[bp-fade_0.15s_ease-out]">
                        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_13rem_6rem_9rem]">
                          <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("stageName")}</span>
                            <input className={fld} value={s.name} autoFocus={!s.name} placeholder={t("stageNamePh")} onChange={(e) => upd(s.id, { name: e.target.value })} /></label>
                          <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("who")}</span>
                            <WhoPicker boxed value={s.who} onChange={(w) => upd(s.id, { who: w })} label={(w) => tc(`who.${w}`)} />
                          </div>
                          <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("days")}</span><NumInput value={s.days} ariaLabel={t("days")} onChange={(n) => upd(s.id, { days: Math.max(1, Math.round(n)) })} /></div>
                          <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("price")}</span>
                            {unpriced(s.who)
                              ? <p className="flex h-10 items-center text-[12px] text-[#5b6b80]">{t("noPrice")}</p>
                              : <MoneyInput value={s.price} onChange={(n) => upd(s.id, { price: n })} ariaLabel={t("price")} />}
                          </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="rounded-xl border border-dashed border-[#dbe3e8] p-3">
                            <span className={lbl}>{t("includes")}</span>
                            <div className="mt-1"><AutoTextarea minRows={2} value={s.includes} placeholder={t("includesPh")} ariaLabel={t("includes")} onChange={(v) => upd(s.id, { includes: v })} /></div>
                            <span className={`${lbl} mt-2 block`}>{t("qty")}</span>
                            {s.scope.map((x, k) => (
                              <div key={k} className="mt-1.5 grid grid-cols-[minmax(0,1fr)_4.5rem_auto] items-center gap-1.5">
                                <input className={fld} value={x.t} placeholder={t("qtyPh")} onChange={(e) => upd(s.id, { scope: s.scope.map((y, j) => (j === k ? { ...y, t: e.target.value } : y)) })} />
                                <input className={`${fld} text-center font-bold`} value={x.q} placeholder="1" onChange={(e) => upd(s.id, { scope: s.scope.map((y, j) => (j === k ? { ...y, q: e.target.value.slice(0, 12) } : y)) })} />
                                <button type="button" aria-label={t("remove")} onClick={() => upd(s.id, { scope: s.scope.filter((_, j) => j !== k) })} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Icon d={X_I} /></button>
                              </div>
                            ))}
                            <button type="button" onClick={() => upd(s.id, { scope: [...s.scope, { t: "", q: "1" } as ScopeRow] })} className="mt-2 text-[12px] font-bold text-[#0f766e] hover:underline">+ {t("addPoint")}</button>
                          </div>
                          <div className="rounded-xl border border-dashed border-[#dbe3e8] p-3">
                            <span className={lbl}>{t("excludes")}</span>
                            <div className="mt-1"><AutoTextarea minRows={2} value={s.excludes} placeholder={t("excludesPh")} ariaLabel={t("excludes")} onChange={(v) => upd(s.id, { excludes: v })} /></div>
                            <p className="mt-2 text-[12px] text-[#5b6b80]">{unpriced(s.who) ? t("unpricedHint") : rel ? t("releases", { n: rel }) : t("releasesNone")}</p>
                          </div>
                        </div>

                        {/* Solo tú: mano de obra, materiales y subcontratistas */}
                        {canCost && !unpriced(s.who) && (
                          <div className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <OutlineTag tone="orange">{t("onlyYou")}</OutlineTag>
                              <span className="text-[12.5px] text-[#334155]">{t("stageProfit")} <b className={stagePrice(s) - ctot.total >= 0 ? "text-[#047857]" : "text-[#be123c]"}>{money(stagePrice(s) - ctot.total)}{stagePrice(s) > 0 ? ` · ${Math.round(((stagePrice(s) - ctot.total) / stagePrice(s)) * 100)}%` : ""}</b></span>
                            </div>
                            <div className="mt-2 grid gap-3 lg:grid-cols-[11rem_minmax(0,1fr)]">
                              <div><span className={`${lbl} mb-1 block`}>{t("labor")}</span><MoneyInput value={cost(s.id).labor} onChange={(n) => setCost(s.id, { labor: n })} ariaLabel={t("labor")} /></div>
                              <div className="min-w-0">
                                <span className={`${lbl} mb-1 block`}>{t("materials")}</span>
                                {cost(s.id).materials.map((m) => (
                                  <div key={m.id} className="mb-1.5 grid grid-cols-[minmax(0,1fr)_4.5rem_7rem_auto] items-center gap-1.5">
                                    <input className={fld} value={m.name} placeholder={t("materialPh")} onChange={(e) => setCost(s.id, { materials: cost(s.id).materials.map((y) => (y.id === m.id ? { ...y, name: e.target.value } : y)) })} />
                                    <NumInput value={m.qty} ariaLabel={t("qtyShort")} onChange={(n) => setCost(s.id, { materials: cost(s.id).materials.map((y) => (y.id === m.id ? { ...y, qty: n } : y)) })} />
                                    <MoneyInput value={m.cost} ariaLabel={t("unitCost")} onChange={(n) => setCost(s.id, { materials: cost(s.id).materials.map((y) => (y.id === m.id ? { ...y, cost: n } : y)) })} />
                                    <button type="button" aria-label={t("remove")} onClick={() => setCost(s.id, { materials: cost(s.id).materials.filter((y) => y.id !== m.id) })} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Icon d={X_I} /></button>
                                  </div>
                                ))}
                                <div className="flex flex-wrap items-center gap-3">
                                  {items.length > 0 && (
                                    <div className="w-full max-w-[18rem]">
                                      <SearchSelect compact value="" placeholder={t("fromInventory")} ariaLabel={t("fromInventory")}
                                        options={items.map((it) => ({ value: it.id, label: it.name, hint: it.sku ?? undefined, search: it.sku ?? undefined }))}
                                        onChange={(v) => { const it = items.find((x) => x.id === v); if (it) setCost(s.id, { materials: [...cost(s.id).materials, { id: newId(), item_id: it.id, name: it.name, qty: 1, cost: Number(it.cost_price) || 0 }] }); }} />
                                    </div>
                                  )}
                                  <button type="button" onClick={() => setCost(s.id, { materials: [...cost(s.id).materials, { id: newId(), item_id: null, name: "", qty: 1, cost: 0 }] })} className="text-[12px] font-bold text-[#0f766e] hover:underline">+ {t("addMaterial")}</button>
                                  {ctot.materials > 0 && <span className="text-[12px] text-[#334155]">{t("materials")} <b className="text-[#be123c]">{money(ctot.materials)}</b></span>}
                                </div>
                              </div>
                            </div>
                            {(s.who === "sub" || cost(s.id).subs.length > 0) && (
                              <div className="mt-3">
                                <div className="flex items-center justify-between"><span className={lbl}>{t("subs")}</span><span className="text-[11.5px] text-[#7a8899]">{t("subsHint")}</span></div>
                                <div className="bp-scroll overflow-x-auto">
                                  <div className="min-w-[640px]">
                                    <div className={`${lbl} mt-1 grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_6rem_7.5rem_4.5rem_6.5rem_auto] gap-1.5`}>
                                      <span>{t("subCo")}</span><span>{t("subTrade")}</span><span>{t("subQuote")}</span><span className="text-right">{t("subCost")}</span><span className="text-right">+ %</span><span className="text-right">{t("subClient")}</span><span />
                                    </div>
                                    {cost(s.id).subs.map((x) => {
                                      const set = (p: Partial<typeof x>) => setCost(s.id, { subs: cost(s.id).subs.map((y) => (y.id === x.id ? { ...y, ...p } : y)) });
                                      return (
                                        <div key={x.id} className="mt-1.5 grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_6rem_7.5rem_4.5rem_6.5rem_auto] items-center gap-1.5">
                                          <input className={fld} value={x.name} placeholder={t("subCoPh")} onChange={(e) => set({ name: e.target.value })} />
                                          <input className={fld} value={x.trade} placeholder={t("subTradePh")} onChange={(e) => set({ trade: e.target.value })} />
                                          <input className={fld} value={x.quote_no} placeholder="#" onChange={(e) => set({ quote_no: e.target.value })} />
                                          <MoneyInput value={x.cost} ariaLabel={t("subCost")} onChange={(n) => set({ cost: n })} />
                                          <NumInput value={x.markup} ariaLabel="%" suffix="%" onChange={(n) => set({ markup: n })} />
                                          <b className="text-right text-[13px] tabular-nums text-[#0b1f3a]">{money(subToClient(x))}</b>
                                          <button type="button" aria-label={t("remove")} onClick={() => setCost(s.id, { subs: cost(s.id).subs.filter((y) => y.id !== x.id) })} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Icon d={X_I} /></button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-3">
                                  <button type="button" onClick={() => setCost(s.id, { subs: [...cost(s.id).subs, { id: newId(), name: "", trade: "", quote_no: "", cost: 0, markup: 20 }] })} className="text-[12px] font-bold text-[#0f766e] hover:underline">+ {t("addSub")}</button>
                                  {ctot.subsClient > 0 && Math.abs(ctot.subsClient - stagePrice(s)) > 0.004 && (
                                    <button type="button" onClick={() => upd(s.id, { price: ctot.subsClient })} className={btn}>{t("useSubsPrice", { amount: money(ctot.subsClient) })}</button>
                                  )}
                                </div>
                              </div>
                            )}
                            {s.who !== "sub" && cost(s.id).subs.length === 0 && (
                              <button type="button" onClick={() => setCost(s.id, { subs: [{ id: newId(), name: "", trade: "", quote_no: "", cost: 0, markup: 20 }] })} className="mt-2 text-[12px] font-bold text-[#0f766e] hover:underline">+ {t("addSub")}</button>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex gap-1.5">
                            <button type="button" className={btn} disabled={i === 0} onClick={() => move(i, i - 1)}><Icon d={UP_I} />{t("up")}</button>
                            <button type="button" className={btn} disabled={i === stages.length - 1} onClick={() => move(i, i + 1)}><Icon d={DOWN_I} />{t("down")}</button>
                          </div>
                          <div className="flex gap-1.5">
                            <button type="button" className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-[13px] font-bold text-[#be123c] hover:bg-red-50" onClick={() => removeStage(s.id)}>{t("removeStage")}</button>
                            <button type="button" className={btnPri} onClick={() => setOpen(null)}><Icon d={CHECK_I} />{t("done")}</button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              <div className="flex flex-wrap items-center gap-4 border-t border-[#eef2f4] py-3 text-[12.5px] font-bold">
                <button type="button" onClick={() => addStage()} className="text-[#0f766e] hover:underline">+ {t("addStage")}</button>
                {templates.some((x) => x.stages.length) && (
                  <div className="w-full max-w-[20rem]">
                    <SearchSelect compact value="" placeholder={t("fromTemplate")} ariaLabel={t("fromTemplate")}
                      options={templates.flatMap((x) => x.stages.map((s) => ({ value: `${x.id}:${s.id}`, label: s.name, group: x.name, search: x.name })))}
                      onChange={(v) => { const [a, b] = v.split(":"); const s = templates.find((x) => x.id === a)?.stages.find((y) => y.id === b); if (s) addStage({ name: s.name, includes: s.includes, excludes: s.excludes, who: s.who, days: s.days }); }} />
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* ===================== Derecha ===================== */}
          <aside className={`flex min-w-0 flex-[1_1_600px] flex-col gap-4 lg:sticky ${editing ? "lg:top-[4.5rem]" : "lg:top-4"}`}>
            <section className={`${card} p-4 sm:p-5`}>
              <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("payTitle")}</h2>
              <p className="mt-0.5 text-[12px] text-[#5b6b80]">{t("payHint")}</p>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {plan.map((r) => {
                  const p = payments.find((x) => x.id === r.id)!;
                  const covered = r.stageIdx == null ? [] : stages.slice(r.from, r.to + 1);
                  return (
                    <div key={r.id} className="rounded-xl border border-[#e3e9ec] px-3 py-2.5 transition-colors hover:border-[#cfe3de]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-bold text-[#0b1f3a]">{t("payN", { n: r.n })} <span className="font-semibold text-[#7a8899]">· {+p.percent}%</span></span>
                        <span className="flex items-center gap-1">
                          <b className="text-[13.5px] tabular-nums text-[#0b1f3a]">{money(r.amount)}</b>
                          <button type="button" aria-label={t("remove")} onClick={() => { dirty.current = true; setPayments((l) => l.filter((x) => x.id !== p.id)); }} className="rounded-md p-1 text-slate-300 hover:bg-red-50 hover:text-red-600"><Icon d={X_I} className="h-3.5 w-3.5" /></button>
                        </span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2">
                        <NumInput small value={p.percent} suffix="%" ariaLabel={t("payN", { n: r.n })} onChange={(n) => updPay(p.id, { percent: Math.min(100, n) })} />
                        <SelectMenu size="sm" value={p.trigger === "sign" ? "sign" : p.stage_id ?? "sign"} ariaLabel={t("when")} options={whenOpts}
                          onChange={(v) => updPay(p.id, v === "sign" ? { trigger: "sign", stage_id: null } : { trigger: "stage", stage_id: v })} />
                      </div>
                      {/* Qué etapas cubre este pago: con su nombre, en gris y fácil de leer */}
                      <div className="mt-2 border-t border-[#eef2f4] pt-2 text-[12px] text-[#7a8899]">
                        {r.stageIdx == null
                          ? <p>{t("depositLine")}</p>
                          : <ul className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px]">
                              {covered.map((s, k) => (
                                <li key={s.id} className="grid min-w-0 grid-cols-[1.1rem_minmax(0,1fr)] items-baseline" title={s.name}>
                                  <span className="text-right font-semibold tabular-nums text-[#a3b0bf]">{r.from + k + 1}</span>
                                  <span className="truncate pl-1.5">{s.name || t("noName")}</span>
                                </li>
                              ))}
                            </ul>}
                      </div>
                    </div>
                  );
                })}
                {payments.length === 0 && <p className="text-[12.5px] text-[#5b6b80]">{t("noPayments")}</p>}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                <div className="flex gap-3">
                  <button type="button" onClick={addPayment} className="font-bold text-[#0f766e] hover:underline">+ {t("addPayment")}</button>
                  {payments.length > 1 && <button type="button" onClick={splitEven} className="font-bold text-[#0f766e] hover:underline">{tc("evenSplit")}</button>}
                </div>
                {pOk
                  ? <OutlineTag tone="green"><Icon d={CHECK_I} className="h-3.5 w-3.5" />{t("payOk")}</OutlineTag>
                  : <OutlineTag tone="red">{t("payBad", { n: pSum })}</OutlineTag>}
              </div>
            </section>

            <section className={`${card} flex flex-col gap-2 p-4 text-[13px] sm:p-5`}>
              <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("clientPays")}</h2>
              <div className="flex justify-between"><span>{t("stagesLine")}</span><span className="tabular-nums">{money(subtotal - allowances)}</span></div>
              {allowances > 0 && <div className="flex justify-between"><span>{t("allowances")}</span><span className="tabular-nums">{money(allowances)}</span></div>}
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => { if (!rates.length) return setToast(t("noRates")); setCharge(!charge); }} className="flex items-center gap-2">
                  <span className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border-[1.5px] transition-colors ${charge ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#9fb0bf]"}`}>{charge && <Icon d={CHECK_I} className="h-3 w-3" />}</span>
                  {t("chargeTax")}
                </button>
                {charge && rates.length > 1
                  ? <div className="w-44"><SelectMenu value={rate?.id ?? ""} onChange={setRateId} ariaLabel={t("chargeTax")} options={rates.map((r) => ({ value: r.id, label: `${r.name} (${+r.rate}%)` }))} /></div>
                  : <span className="text-[12px] text-[#5b6b80]">{charge ? `${rate?.name ?? ""} ${taxPct}%` : t("no")}</span>}
              </div>
              {tax > 0 && <div className="flex justify-between"><span>{t("tax")}</span><span className="tabular-nums">{money(tax)}</span></div>}
              <div className="mt-1 flex justify-between border-t border-[#e3e9ec] pt-2.5 text-[17px] font-extrabold text-[#0b1f3a]"><span>{t("contractTotal")}</span><span className="tabular-nums">{money(total)}</span></div>
            </section>

            {canCost && (
              <section className={`${card} flex flex-col gap-2 bg-[#f8fafc] p-4 text-[13px] sm:p-5`}>
                <div className="flex items-center justify-between"><h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("yourProfit")}</h2><OutlineTag tone="orange">{t("onlyYouShort")}</OutlineTag></div>
                <div className="flex justify-between"><span>{t("subs")}</span><b className="tabular-nums text-[#be123c]">{money(ct.subs)}</b></div>
                <div className="flex justify-between"><span>{t("materials")}</span><b className="tabular-nums text-[#be123c]">{money(ct.materials)}</b></div>
                <div className="flex justify-between"><span>{t("labor")}</span><b className="tabular-nums text-[#be123c]">{money(ct.labor)}</b></div>
                <div className="mt-1 flex justify-between border-t border-[#e3e9ec] pt-2.5 text-[16px] font-extrabold"><span className="text-[#0b1f3a]">{t("estProfit")}</span><span className={`tabular-nums ${profit >= 0 ? "text-[#047857]" : "text-[#be123c]"}`}>{money(profit)} · {margin}%</span></div>
                {ct.total === 0 && <p className="text-[11.5px] text-[#7a8899]">{t("profitHint")}</p>}
              </section>
            )}

            <section className={`${card} flex flex-col gap-2 p-4 sm:p-5`}>
              <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("notesTitle")}</h2>
              <label><span className={`${lbl} mb-1 block`}>{t("notes")}</span><AutoTextarea minRows={3} value={notes} placeholder={t("notesPh")} ariaLabel={t("notes")} onChange={setNotes} /></label>
              <label><span className={`${lbl} mb-1 block`}>{t("terms")}</span><AutoTextarea minRows={2} value={terms} placeholder={t("termsPh")} ariaLabel={t("terms")} onChange={setTerms} /></label>
              <button type="button" onClick={() => setAutoProject(!autoProject)} className="mt-1 flex items-start gap-2 text-left text-[13px] text-[#0b1f3a]">
                <span className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors ${autoProject ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#9fb0bf]"}`}>{autoProject && <Icon d={CHECK_I} className="h-3 w-3" />}</span>
                <span>{t("autoProject")}<span className="block text-[11.5px] text-[#5b6b80]">{t("autoProjectHint")}</span></span>
              </button>
            </section>
          </aside>
        </div>
        </div>
      </div>
      <Toast text={toast} />
      <NumberModal open={numModal} onClose={() => setNumModal(false)} kind="quote" companyId={companyId} prefs={livePrefs}
        onSaved={(p, isAuto) => { setLivePrefs(p); setAuto(isAuto); if (!isAuto && !editing) setNumber(""); }} />
    </div>
  );
}
