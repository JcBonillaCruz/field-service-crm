"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import type { CustomerOption } from "@/lib/sales-server";
import { WHO_STYLE, newId, type StageTemplate } from "@/lib/construction";
import { AddressOpt, addrText, fromTemplate, lastDay, paymentRows, normalizeProject, shortDay, tinyDay, todayStr, type ProjectPayment, type ProjectStage } from "@/lib/construction-projects";
import { addDays, diffDays } from "@/lib/construction-projects";
import { money } from "@/lib/finance-period";
import NewJobSite from "@/components/sales/NewJobSite";
import CustomerSelect from "@/components/sales/CustomerSelect";
import SelectMenu from "@/components/ui/SelectMenu";
import MoneyInput from "@/components/ui/MoneyInput";
import DatePicker from "@/components/ui/DatePicker";
import { withBack } from "@/lib/back-to";
import { Toast } from "@/components/sales/SalesBits";
import { ConstructionArt } from "@/components/AppIcons";
import { Icon, btn, btnPri, card, fld, lbl } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.2 · Nuevo proyecto: cliente + dirección del trabajo + plantilla de etapas + inicio + contrato.
// Las etapas y los pagos se copian de la plantilla con sus fechas planeadas (se ven a la derecha).
// (En C.4 el proyecto también se crea solo al firmar una cotización por etapas.)
// =====================================================================

export default function ProjectForm({ companyId, canCost, customers: customersIn, templates, initialCustomer }: {
  companyId: string; canCost: boolean; customers: CustomerOption[]; templates: StageTemplate[]; initialCustomer: string;
}) {
  const [customers, setCustomers] = useState(customersIn);
  const t = useTranslations("cproj");
  const tc = useTranslations("construction");
  const router = useRouter();
  const [customerId, setCustomerId] = useState(initialCustomer);
  const [addresses, setAddresses] = useState<AddressOpt[]>([]);
  const [addressId, setAddressId] = useState("");
  const [newSite, setNewSite] = useState(false);
  const [tplId, setTplId] = useState(templates[0]?.id ?? "");
  const [name, setName] = useState("");
  const [start, setStart] = useState(todayStr());
  const [contract, setContract] = useState(0);
  const [cost, setCost] = useState(0);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [due, setDue] = useState(""); // C.11a: fecha de entrega (sigue al plan hasta que la cambies)
  const [dueTouched, setDueTouched] = useState(false);
  // C.11a: etapas y pagos de ESTE proyecto (salen de la plantilla y se pueden cambiar aquí sin tocar la plantilla)
  const [plan, setPlan] = useState<{ stages: ProjectStage[]; payments: ProjectPayment[] } | null>(null);
  const [edited, setEdited] = useState(false);
  const [editStages, setEditStages] = useState(false);
  const [payTouched, setPayTouched] = useState<string[]>([]); // pagos que cambiaste aquí (se pintan de otro color)
  const prevStart = useRef(start);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 2800); return () => clearTimeout(tm); } }, [toast]);

  // Direcciones del cliente: se escoge dónde es el trabajo (la principal va primero)
  useEffect(() => {
    if (!customerId) { setAddresses([]); setAddressId(""); return; }
    createClient().from("customer_addresses").select("id, label, street, unit, city, state, zip, is_primary").eq("customer_id", customerId)
      .order("is_primary", { ascending: false }).order("created_at")
      .then(({ data }) => { const a = (data ?? []) as AddressOpt[]; setAddresses(a); setAddressId(a[0]?.id ?? ""); });
  }, [customerId]);

  const tpl = templates.find((x) => x.id === tplId) ?? null;
  const cust = customers.find((c) => c.id === customerId);
  const autoName = tpl ? `${tpl.name}${cust ? ` · ${cust.display_name}` : ""}` : "";

  // Al cambiar de plantilla se vuelve a copiar; al cambiar el inicio se recalcula (o se recorre lo que ya cambiaste)
  useEffect(() => {
    if (!tpl) { setPlan(null); return; }
    setPlan(fromTemplate(tpl.stages, tpl.payments, start || todayStr())); setEdited(false); setPayTouched([]); setEditStages(false); prevStart.current = start;
  }, [tplId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const delta = diffDays(prevStart.current, start); prevStart.current = start;
    if (!tpl || !delta) return;
    if (!edited) { setPlan((pl) => (pl ? { stages: fromTemplate(tpl.stages, [], start).stages.map((x, i) => ({ ...x, id: pl.stages[i]?.id ?? x.id })), payments: pl.payments } : pl)); return; }
    setPlan((pl) => (pl ? { ...pl, stages: pl.stages.map((x) => ({ ...x, start: addDays(x.start, delta), end: addDays(x.end, delta) })) } : pl));
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vista: etapas con fechas y pagos con montos
  const preview = useMemo(() => {
    if (!plan) return null;
    const p = normalizeProject({ id: "x", company_id: companyId, name: "x", start_date: start, contract_amount: contract, stages: plan.stages, payments: plan.payments });
    return { stages: p.stages, pays: paymentRows(p), end: lastDay(p.stages, start) };
  }, [plan, start, contract, companyId]);
  const planEnd = preview?.end ?? start;
  const dueDate = dueTouched && due ? due : planEnd;
  const paySum = Math.round((plan?.payments.reduce((a, x) => a + x.percent, 0) ?? 0) * 100) / 100;

  function setStage(id: string, x: Partial<ProjectStage>) {
    setEdited(true);
    setPlan((pl) => (pl ? { ...pl, stages: pl.stages.map((y) => {
      if (y.id !== id) return y;
      const n = { ...y, ...x };
      if (n.end < n.start) n.end = n.start;
      return { ...n, days: Math.max(1, diffDays(n.start, n.end) + 1) };
    }) } : pl));
  }
  function setPay(id: string, x: Partial<ProjectPayment>) {
    setPayTouched((v) => (v.includes(id) ? v : [...v, id]));
    setPlan((pl) => (pl ? { ...pl, payments: pl.payments.map((y) => (y.id === id ? { ...y, ...x } : y)) } : pl));
  }
  function addPay() {
    const id = newId();
    setPayTouched((v) => [...v, id]);
    setPlan((pl) => (pl ? { ...pl, payments: [...pl.payments, { id, percent: Math.max(0, Math.round((100 - paySum) * 100) / 100), trigger: "stage", stage_id: pl.stages[pl.stages.length - 1]?.id ?? null, paid_at: null, paid_amount: 0, invoice_id: null, co_amount: 0, co: [] }] } : pl));
  }
  function delPay(id: string) { setPlan((pl) => (pl ? { ...pl, payments: pl.payments.filter((y) => y.id !== id) } : pl)); }

  async function save() {
    if (busy) return;
    if (!customerId) { setToast(t("err.customer")); return; }
    if (!tpl) { setToast(t("err.template")); return; }
    if (!(contract > 0)) { setToast(t("err.contract")); return; }
    if (!plan) return;
    if (Math.abs(paySum - 100) > 0.01) { setToast(t("err.paySum", { n: paySum })); return; }
    if (dueDate < start) { setToast(t("err.dueBefore")); return; }
    setBusy(true);
    const sb = createClient();
    const { stages, payments } = plan;
    const { data, error } = await sb.from("construction_projects").insert({
      company_id: companyId, name: (name.trim() || autoName).slice(0, 200), customer_id: customerId, address_id: addressId || null,
      template_id: tpl.id, kind: tpl.kind, start_date: start, end_date: lastDay(stages, start), due_date: dueDate, contract_amount: Math.round(contract * 100) / 100,
      reference: reference.trim() || null, notes: notes.trim() || null, stages, payments,
    }).select("id").single();
    if (error || !data) { setBusy(false); setToast(t("err.save")); return; }
    if (canCost && cost > 0) await sb.from("construction_project_costs").upsert({ project_id: data.id, company_id: companyId, est_cost: Math.round(cost * 100) / 100 });
    router.push(`/dashboard/construction/projects/${data.id}`);
    router.refresh();
  }

  if (!templates.length) {
    return (
      <section className="px-4 pb-10 pt-5 sm:px-6 lg:px-7">
        <div className={`${card} flex flex-col items-center px-6 py-12 text-center`}>
          <ConstructionArt size={72} />
          <h2 className="mt-3 text-[16px] font-bold text-[#0b1f3a]">{t("needTplTitle")}</h2>
          <p className="mt-1 max-w-md text-[13.5px] text-[#5b6b80]">{t("needTplText")}</p>
          <Link prefetch={false} href="/dashboard/construction/templates" className={`${btnPri} mt-5`}>{t("goTemplates")}</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="px-4 pb-28 pt-5 sm:px-6 lg:px-7">
      <Link prefetch={false} href="/dashboard/construction/projects" className="text-[12.5px] font-bold text-[#0f766e] hover:underline">← {t("title")}</Link>
      <h1 className="mt-1 text-[20px] font-extrabold tracking-tight text-[#0b1f3a]">{t("newTitle")}</h1>
      <p className="mt-0.5 text-[13px] text-[#5b6b80]">{t("newSub")}</p>

      {/* C.11a: tres columnas a la par — datos del proyecto (angosta) · etapas y fechas · pagos del contrato */}
      <div className="mt-5 grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className={`${card} grid gap-3.5 p-4 sm:p-5`}>
          <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("customer")}</span>
            <CustomerSelect value={customerId} customers={customers} companyId={companyId} onCreated={(c) => setCustomers((l) => [c, ...l])} onChange={setCustomerId} /></div>
          <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("jobAddress")}</span>
            {customerId && newSite ? <NewJobSite companyId={companyId} customerId={customerId} onCancel={() => setNewSite(false)} onSaved={(a) => { setAddresses((l) => [...l, a as AddressOpt]); setAddressId(a.id); setNewSite(false); }} /> : customerId && addresses.length === 0
              ? <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2.5 text-[13px] text-[#5b6b80]">{t("noAddress")} <button type="button" onClick={() => setNewSite(true)} className="font-bold text-[#0f766e] hover:underline">{t("addAddress")}</button></p>
              : <SelectMenu value={addressId} onChange={setAddressId} ariaLabel={t("jobAddress")} placeholder={t("pickCustomerFirst")}
                  options={addresses.map((a) => ({ value: a.id, label: `${a.label ? `${a.label} · ` : ""}${addrText(a)}` }))} />}
          </div>
          <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("template")}</span>
            <SelectMenu value={tplId} onChange={setTplId} ariaLabel={t("template")}
              options={templates.map((x) => ({ value: x.id, label: `${x.name} · ${tc("stagesCount", { n: x.stages.length })}` }))} />
            <Link prefetch={false} href={withBack(`/dashboard/construction/templates${tplId ? `?t=${tplId}` : ""}`, `/dashboard/construction/projects/new${customerId ? `?customer=${customerId}` : ""}`)} className="mt-1 inline-block text-[11.5px] font-semibold text-[#0f766e] hover:underline">{t("editTemplates")}</Link>
          </div>
          <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("name")}</span>
            <input className={fld} value={name} placeholder={autoName || t("namePh")} onChange={(e) => setName(e.target.value)} /></label>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("start")}</span><DatePicker value={start} onChange={setStart} /></div>
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("dueDate")}</span>
              <DatePicker value={dueDate} minDate={start} onChange={(v) => { setDue(v); setDueTouched(true); }} /></div>
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("contract")}</span>
              <MoneyInput value={contract} onChange={setContract} ariaLabel={t("contract")} left className="!text-[16px] !font-extrabold" /></div>
            {canCost && <div className="min-w-0"><span className={`${lbl} mb-1 block truncate`}>{t("estCostShort")} <span className="font-medium text-[#94a3b8]">· {t("onlyYou")}</span></span>
              <MoneyInput value={cost} onChange={setCost} ariaLabel={t("estCost")} left className="!text-[16px] !font-extrabold" /></div>}
          </div>
          {dueTouched && dueDate < planEnd && <p className="-mt-1 text-[11.5px] font-semibold text-[#c2410c]">{t("planEndsAfter", { d: shortDay(planEnd) })}</p>}
          <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("reference")}</span>
            <input className={fld} value={reference} placeholder={t("referencePh")} onChange={(e) => setReference(e.target.value)} /></label>
          <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("notes")}</span>
            <textarea rows={2} className={`${fld} h-auto py-2`} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        </div>

        {/* Etapas y fechas: se pueden cambiar aquí solo para este proyecto */}
        {preview && plan && (
          <div className={`${card} p-4 sm:p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("previewTitle")}</h2>
                <span className="text-[12.5px] text-[#5b6b80]">{shortDay(start)} → {shortDay(preview.end)}{edited ? ` · ${t("editedHere")}` : ""}</span></div>
              <div className="flex items-center gap-2">
                {edited && <button type="button" className="text-[12px] font-semibold text-slate-400 hover:text-[#0f766e]" onClick={() => { if (tpl) { setPlan((pl) => ({ stages: fromTemplate(tpl.stages, [], start).stages.map((x, i) => ({ ...x, id: pl?.stages[i]?.id ?? x.id })), payments: pl?.payments ?? [] })); setEdited(false); } }}>{t("resetDates")}</button>}
                <button type="button" className={editStages ? btnPri : btn} onClick={() => setEditStages(!editStages)}>
                  <Icon d={editStages ? "M5 12.5 10 17 19 7.5" : "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"} />{editStages ? t("doneEditing") : t("editStages")}</button>
              </div>
            </div>
            <div className="mt-3">
              {preview.stages.map((s, i) => (
                <div key={s.id} className="border-t border-[#eef2f4] py-2 text-[13px] first:border-t-0">
                  <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-2">
                    <span className="text-[11.5px] font-bold text-[#94a3b8]">{i + 1}</span>
                    <span className="min-w-0"><span className="block truncate text-[14px] font-bold text-[#0b1f3a]">{s.name}</span><span className="block truncate text-[11.5px] font-semibold opacity-70" style={{ color: WHO_STYLE[s.who].color }}>{tc(`who.${s.who}`)}</span></span>
                    {!editStages && <span className="text-right text-[12px] text-[#5b6b80]">{tinyDay(s.start)} → {tinyDay(s.end)} · {tc("daysN", { n: s.days })}</span>}
                  </div>
                  {editStages && (
                    <div className="mt-1.5 grid grid-cols-2 gap-2 pl-[2.25rem]">
                      <div className="min-w-0"><span className="mb-0.5 block text-[11px] font-semibold text-[#94a3b8]">{t("from")}</span><DatePicker value={s.start} minDate={start} onChange={(v) => setStage(s.id, { start: v })} /></div>
                      <div className="min-w-0"><span className="mb-0.5 block text-[11px] font-semibold text-[#94a3b8]">{t("to")}</span><DatePicker value={s.end} minDate={s.start} onChange={(v) => setStage(s.id, { end: v })} /></div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pagos del contrato: % y cuándo se cobra, solo para este proyecto */}
        {preview && plan && (
          <div className={`${card} p-4 sm:p-5 lg:col-span-2 2xl:col-span-1`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("payments")}</h2>
              <button type="button" className={btn} onClick={addPay}><Icon d="M12 5v14M5 12h14" />{t("addPay")}</button>
            </div>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {plan.payments.map((x, i) => {
                const row = preview.pays.find((r) => r.id === x.id);
                const mine = payTouched.includes(x.id);
                return (
                  <div key={x.id} className={`rounded-xl border p-3 transition-colors duration-300 ${mine ? "border-[#14a39a] bg-[#ecf8f5] shadow-[0_6px_16px_rgba(20,163,154,0.12)]" : "border-[#e3e9ec] bg-white"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <b className={`flex items-center gap-1.5 text-[12.5px] ${mine ? "text-[#0f766e]" : "text-[#5b6b80]"}`}>{t("payN", { n: i + 1 })}
                        {mine && <span className="rounded-full bg-[#0f766e] px-1.5 py-px text-[10px] font-bold text-white">{t("editedTag")}</span>}</b>
                      <div className="flex items-center gap-2">
                        <b className="text-[16px] font-extrabold text-[#0b1f3a]">{money(row?.amount ?? 0)}</b>
                        {plan.payments.length > 1 && <button type="button" aria-label={t("delete")} onClick={() => delPay(x.id)} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></button>}
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
                      <div className="relative">
                        <input type="number" min={0} max={100} step="any" inputMode="decimal" aria-label={t("percent")} className={`${fld} pr-7 text-right text-[15px] font-extrabold`}
                          value={x.percent || ""} placeholder="0" onChange={(e) => setPay(x.id, { percent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
                        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[13px] font-semibold text-slate-400">%</span>
                      </div>
                      <SelectMenu value={x.trigger === "sign" ? "sign" : x.stage_id ?? "sign"} ariaLabel={t("payWhen")}
                        onChange={(v) => setPay(x.id, v === "sign" ? { trigger: "sign", stage_id: null } : { trigger: "stage", stage_id: v })}
                        options={[{ value: "sign", label: tc("paySign") }, ...plan.stages.map((st, k) => ({ value: st.id, label: tc("payAfter", { n: k + 1, name: st.name }) }))]} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className={`mt-2.5 flex items-center justify-between rounded-xl px-3 py-2 text-[12.5px] ${Math.abs(paySum - 100) > 0.01 ? "bg-[#fff1f2]" : "bg-[#f6f9fa]"}`}>
              <span className={`font-semibold ${Math.abs(paySum - 100) > 0.01 ? "text-[#be123c]" : "text-[#5b6b80]"}`}>
                {t("payTotal", { pct: paySum })}{Math.abs(paySum - 100) > 0.01 ? ` · ${t("payMustBe100")}` : ""}</span>
              <b className="text-[#0b1f3a]">{money(preview.pays.reduce((a, p) => a + p.amount, 0))}</b>
            </div>
          </div>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#dfe7ee] bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(15,40,60,0.06)] backdrop-blur lg:left-64">
        <div className="flex items-center justify-end gap-2">
          <Link prefetch={false} href="/dashboard/construction/projects" className={btn}>{t("cancel")}</Link>
          <button type="button" className={btnPri} disabled={busy} onClick={save}><Icon d="M5 12.5 10 17 19 7.5" />{busy ? t("saving") : t("create")}</button>
        </div>
      </div>
      <Toast text={toast} />
    </section>
  );
}
