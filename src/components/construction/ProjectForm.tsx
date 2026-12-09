"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import type { CustomerOption } from "@/lib/sales-server";
import { WHO_STYLE, type StageTemplate } from "@/lib/construction";
import { AddressOpt, addrText, fromTemplate, lastDay, paymentRows, normalizeProject, shortDay, tinyDay, todayStr } from "@/lib/construction-projects";
import { money } from "@/lib/finance-period";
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

export default function ProjectForm({ companyId, canCost, customers, templates, initialCustomer }: {
  companyId: string; canCost: boolean; customers: CustomerOption[]; templates: StageTemplate[]; initialCustomer: string;
}) {
  const t = useTranslations("cproj");
  const tc = useTranslations("construction");
  const router = useRouter();
  const [customerId, setCustomerId] = useState(initialCustomer);
  const [addresses, setAddresses] = useState<AddressOpt[]>([]);
  const [addressId, setAddressId] = useState("");
  const [tplId, setTplId] = useState(templates[0]?.id ?? "");
  const [name, setName] = useState("");
  const [start, setStart] = useState(todayStr());
  const [contract, setContract] = useState(0);
  const [cost, setCost] = useState(0);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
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

  // Vista previa: etapas con fechas y pagos con montos
  const preview = useMemo(() => {
    if (!tpl) return null;
    const { stages, payments } = fromTemplate(tpl.stages, tpl.payments, start || todayStr());
    const p = normalizeProject({ id: "x", company_id: companyId, name: "x", start_date: start, contract_amount: contract, stages, payments });
    return { stages: p.stages, pays: paymentRows(p), end: lastDay(p.stages, start) };
  }, [tpl, start, contract, companyId]);

  async function save() {
    if (busy) return;
    if (!customerId) { setToast(t("err.customer")); return; }
    if (!tpl) { setToast(t("err.template")); return; }
    if (!(contract > 0)) { setToast(t("err.contract")); return; }
    setBusy(true);
    const sb = createClient();
    const { stages, payments } = fromTemplate(tpl.stages, tpl.payments, start);
    const { data, error } = await sb.from("construction_projects").insert({
      company_id: companyId, name: (name.trim() || autoName).slice(0, 200), customer_id: customerId, address_id: addressId || null,
      template_id: tpl.id, kind: tpl.kind, start_date: start, end_date: lastDay(stages, start), contract_amount: Math.round(contract * 100) / 100,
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

      <div className="mt-5 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={`${card} grid gap-4 p-4 sm:grid-cols-2 sm:p-5`}>
          <div className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("customer")}</span>
            <CustomerSelect value={customerId} customers={customers} onChange={setCustomerId} /></div>
          <div className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("jobAddress")}</span>
            {customerId && addresses.length === 0
              ? <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2.5 text-[13px] text-[#5b6b80]">{t("noAddress")} <Link prefetch={false} href={`/dashboard/customers/${customerId}/edit`} className="font-bold text-[#0f766e] hover:underline">{t("addAddress")}</Link></p>
              : <SelectMenu value={addressId} onChange={setAddressId} ariaLabel={t("jobAddress")} placeholder={t("pickCustomerFirst")}
                  options={addresses.map((a) => ({ value: a.id, label: `${a.label ? `${a.label} · ` : ""}${addrText(a)}` }))} />}
          </div>
          <div className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("template")}</span>
            <SelectMenu value={tplId} onChange={setTplId} ariaLabel={t("template")}
              options={templates.map((x) => ({ value: x.id, label: `${x.name} · ${tc("stagesCount", { n: x.stages.length })}` }))} />
            <Link prefetch={false} href={withBack(`/dashboard/construction/templates${tplId ? `?t=${tplId}` : ""}`, `/dashboard/construction/projects/new${customerId ? `?customer=${customerId}` : ""}`)} className="mt-1 inline-block text-[11.5px] font-semibold text-[#0f766e] hover:underline">{t("editTemplates")}</Link>
          </div>
          <label className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("name")}</span>
            <input className={fld} value={name} placeholder={autoName || t("namePh")} onChange={(e) => setName(e.target.value)} /></label>
          <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("start")}</span><DatePicker value={start} onChange={setStart} /></div>
          <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("reference")}</span>
            <input className={fld} value={reference} placeholder={t("referencePh")} onChange={(e) => setReference(e.target.value)} /></label>
          <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("contract")}</span><MoneyInput value={contract} onChange={setContract} ariaLabel={t("contract")} /></div>
          {canCost && <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("estCost")} <span className="font-medium text-[#94a3b8]">· {t("onlyYou")}</span></span><MoneyInput value={cost} onChange={setCost} ariaLabel={t("estCost")} /></div>}
          <label className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("notes")}</span>
            <textarea rows={3} className={`${fld} h-auto py-2`} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        </div>

        {/* Vista previa de etapas y pagos */}
        {preview && (
          <div className={`${card} p-4 sm:p-5`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("previewTitle")}</h2>
              <span className="text-[12.5px] text-[#5b6b80]">{shortDay(start)} → {shortDay(preview.end)}</span>
            </div>
            <div className="bp-scroll mt-3 max-h-[26rem] overflow-y-auto pr-1">
              {preview.stages.map((s, i) => (
                <div key={s.id} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-2 border-t border-[#eef2f4] py-2 text-[13px] first:border-t-0">
                  <span className="text-[11.5px] font-bold text-[#94a3b8]">{i + 1}</span>
                  <span className="min-w-0"><span className="block truncate text-[14.5px] font-bold text-[#0b1f3a]">{s.name}</span><span className="block truncate text-[11.5px] font-semibold opacity-70" style={{ color: WHO_STYLE[s.who].color }}>{tc(`who.${s.who}`)}</span></span>
                  <span className="text-right text-[12px] text-[#5b6b80]">{tinyDay(s.start)} → {tinyDay(s.end)}</span>
                </div>
              ))}
            </div>
            <h3 className="mt-4 text-[13px] font-bold text-[#0b1f3a]">{t("payments")}</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {preview.pays.map((p) => (
                <div key={p.id} className="rounded-xl border border-[#e3e9ec] px-3 py-2">
                  <div className="flex justify-between text-[12px] font-bold text-[#5b6b80]"><span>{t("payN", { n: p.n })} · {p.percent}%</span><span className="text-[#0b1f3a]">{money(p.amount)}</span></div>
                  <div className="mt-0.5 truncate text-[11.5px] text-[#5b6b80]">{p.stageIdx == null ? tc("paySign") : tc("payAfter", { n: p.stageIdx + 1, name: preview.stages[p.stageIdx]?.name ?? "" })}</div>
                </div>
              ))}
            </div>
            {/* C.2g: total de los pagos = contrato (para que se vea que cuadra) */}
            <div className="mt-2.5 flex items-center justify-between rounded-xl bg-[#f6f9fa] px-3 py-2 text-[12.5px]">
              <span className="font-semibold text-[#5b6b80]">{t("payTotal", { pct: Math.round(preview.pays.reduce((a, p) => a + p.percent, 0) * 100) / 100 })}</span>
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
