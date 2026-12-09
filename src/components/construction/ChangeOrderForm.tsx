"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { db, logActivity, saveLines } from "@/lib/sales-client";
import type { AddressSnap, SalesLine } from "@/lib/sales";
import { money } from "@/lib/finance-period";
import { newId } from "@/lib/construction";
import { Project, moneySummary, projectCode, shortDay } from "@/lib/construction-projects";
import {
  CO_BILLING, CO_KINDS, CO_KIND_STYLE, CO_STATE_TONE, ChangeOrder, CoBilling, CoCost, CoKind, blankLine, coState, lineAmount, linesTotal, nextCoNumber, r2,
} from "@/lib/change-orders";
import SelectMenu from "@/components/ui/SelectMenu";
import MoneyInput from "@/components/ui/MoneyInput";
import AutoTextarea from "@/components/ui/AutoTextarea";
import { Toast } from "@/components/sales/SalesBits";
import { OutlineTag } from "@/components/AppIcons";
import { Icon, NumInput, btn, btnPri, card, fld, lbl } from "@/components/construction/TemplatesWorkspace";
import { SitePhotoStrip } from "@/components/construction/SitePhotos";

// =====================================================================
// Paso C.5 · Orden de cambio (pantalla 7 del diseño aprobado 7 dic 2026)
// Izquierda: título, etapa afectada, descripción · detalles que escoge el cliente · opciones A/B/C ·
//   partidas (material / mano de obra / subcontratista) · cómo se cobra + efecto en el contrato y días.
// Derecha: tu ganancia (solo tú) · firma · historial · órdenes de este proyecto.
// Se guarda como cotización (misma plantilla PDF, mismo enlace para firmar). Solo la firmada se suma al contrato.
// =====================================================================

export type CoDocRow = { id: string; number: string; status: string; total: number; title: string; created_at: string };
export type CoActivity = { message: string; detail: string | null; actor_name: string | null; created_at: string };
export type CoCustomer = { id: string; name: string; emails: string[]; billing: AddressSnap; site: AddressSnap; address_id: string | null };
export type CoDoc = { id: string; number: string; status: string; total: number; signed_name: string | null; signed_at: string | null; signature_data: string | null; share_token: string | null };

const X = "M6 6l12 12M18 6 6 18", DOC = "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h4";
const dt = (s: string) => { const d = new Date(s); return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} · ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`; };

export default function ChangeOrderForm({ companyId, actor, me = "", project, customer, canCost, doc, co: coIn, costs: costsIn, list, numbers, activity, invoiceStatus }: {
  companyId: string; actor: string; me?: string; project: Project; customer: CoCustomer | null; canCost: boolean;
  doc: CoDoc | null; co: ChangeOrder; costs: CoCost[]; list: CoDocRow[]; numbers: string[]; activity: CoActivity[];
  invoiceStatus: Record<string, string>;
}) {
  const t = useTranslations("co");
  const ts = useTranslations("csite");
  const router = useRouter();
  const [co, setCo] = useState<ChangeOrder>(coIn);
  const [costs, setCosts] = useState<CoCost[]>(costsIn);
  const [saving, setSaving] = useState<"" | "draft" | "send" | "pdf">("");
  const [toast, setToast] = useState("");
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2800); };
  const state = doc ? coState(doc.status) : "draft";
  const locked = state === "signed" || state === "void";
  const set = (p: Partial<ChangeOrder>) => setCo((c) => ({ ...c, ...p }));
  const projHref = `/dashboard/construction/projects/${project.id}`;

  // ---------- Cuentas ----------
  const linesSum = linesTotal(co.lines);
  const pickOpt = co.options.find((o) => o.pick) ?? null;
  const chosenOpt = co.options.find((o) => o.id === co.chosen) ?? null;
  // Lo que vale la orden: la opción escogida (si el cliente ya escogió otra) o las partidas
  const total = chosenOpt && !chosenOpt.pick ? chosenOpt.price : linesSum;
  const m = useMemo(() => moneySummary(project), [project]);
  const nextPay = m.rows.find((r) => !r.paid_at && (!r.invoice_id || invoiceStatus[r.invoice_id] === "draft"));
  const costSum = r2(costs.reduce((a, c) => a + (Number(c.amount) || 0), 0));
  const profit = r2(total - costSum);
  const margin = total > 0 ? Math.round((profit / total) * 100) : 0;
  const stage = project.stages.find((s) => s.id === co.stage_id) ?? null;

  // ---------- Partidas / detalles / opciones / costos ----------
  const updLine = (id: string, p: Partial<ChangeOrder["lines"][number]>) => set({ lines: co.lines.map((l) => (l.id === id ? { ...l, ...p } : l)) });
  const updDetail = (id: string, p: Partial<ChangeOrder["details"][number]>) => set({ details: co.details.map((d) => (d.id === id ? { ...d, ...p } : d)) });
  const updOpt = (id: string, p: Partial<ChangeOrder["options"][number]>) => set({ options: co.options.map((o) => (o.id === id ? { ...o, ...p } : o)) });
  function addOption() {
    const first = co.options.length === 0;
    // La primera opción es la de las partidas (la recomendada); las demás tienen su propio precio
    set({ options: [...co.options, { id: newId(), title: first ? (co.title || t("optRecommended")) : "", desc: "", price: first ? linesSum : 0, pick: first }] });
  }
  function makePick(id: string) { set({ options: co.options.map((o) => ({ ...o, pick: o.id === id })), chosen: null }); }
  const updCost = (id: string, p: Partial<CoCost>) => setCosts((l) => l.map((c) => (c.id === id ? { ...c, ...p } : c)));

  // ---------- Guardar ----------
  async function save(mode: "draft" | "send" | "pdf") {
    if (saving || locked) return;
    if (!customer) return flash(t("e.customer"));
    if (!co.title.trim()) return flash(t("e.title"));
    const real = co.lines.filter((l) => l.name.trim());
    if (!real.length || linesSum <= 0) return flash(t("e.lines"));
    if (co.options.some((o) => !o.title.trim())) return flash(t("e.optTitle"));
    setSaving(mode);
    const sb = db();
    const now = new Date().toISOString();
    const options = co.options.map((o) => (o.pick ? { ...o, price: linesSum } : { ...o, price: r2(o.price) }));
    const clean: ChangeOrder = {
      ...co, title: co.title.trim(), description: co.description.trim(), stage_name: stage ? `${project.stages.indexOf(stage) + 1} · ${stage.name}` : "",
      details: co.details.filter((d) => d.label.trim() || d.value.trim()), options, chosen: null, lines: real, extra_days: Math.max(0, Math.round(co.extra_days)),
    };
    const lines: SalesLine[] = real.map((l, i) => ({
      position: i, item_id: null, name: l.name.trim(), description: null, quantity: Number(l.qty) || 0, unit: null, rate: r2(Number(l.rate) || 0),
      discount: 0, discount_type: "flat", amount: lineAmount(l), image_url: null, tax_rate_id: null, tax_name: null, tax_rate: 0, tax_amount: 0,
    }));
    const exp = new Date(); exp.setDate(exp.getDate() + 30);
    const row = {
      customer_id: customer.id, customer_name: customer.name, emails: customer.emails, billing_address: customer.billing, site_address: customer.site, address_id: customer.address_id,
      reference: projectCode(project.number), order_number: project.reference || null, project_name: project.name, subject: clean.title,
      discount_value: 0, discount_type: "flat", coupon_code: null, tax_mode: "none", tax_rate_id: null, tax_source: "manual", tax_name: null, tax_rate: 0, tax_amount: 0, tax_breakdown: [],
      shipping: 0, adjustment: 0, subtotal: linesSum, total: linesSum, deposit_type: null, deposit_value: 0,
      construction_project_id: project.id, change_order: clean, updated_at: now,
    };
    let id = doc?.id ?? "";
    let num = doc?.number ?? "";
    if (doc) {
      const { error } = await sb.from("sales_docs").update(row).eq("id", id);
      if (error) { setSaving(""); return flash(/change_order/.test(error.message) ? t("e.sql") : t("e.save")); }
    } else {
      num = nextCoNumber(numbers);
      const { data, error } = await sb.from("sales_docs").insert({ ...row, company_id: companyId, kind: "quote", number: num, status: "draft", doc_date: now.slice(0, 10), expiry_date: exp.toISOString().slice(0, 10), created_by_name: actor }).select("id").single();
      if (error || !data) { setSaving(""); return flash(error && /change_order/.test(error.message) ? t("e.sql") : t("e.save")); }
      id = data.id as string;
    }
    if (await saveLines(companyId, { doc_id: id }, lines)) { setSaving(""); return flash(t("e.save")); }
    if (canCost) await sb.from("construction_co_costs").upsert({ doc_id: id, company_id: companyId, data: costs.filter((c) => c.label.trim() || c.amount), total_cost: costSum, updated_at: now });
    await logActivity(companyId, "quote", id, doc ? "Change order updated" : `Change order ${num} created for ${money(linesSum)} (project ${projectCode(project.number)})`, actor);
    setSaving("");
    if (mode === "send") { router.push(`/dashboard/quotes/${id}?send=1`); return; }
    if (mode === "pdf") { router.push(`/dashboard/quotes/${id}`); return; }
    flash(t("saved"));
    if (!doc) router.replace(`${projHref}/change-orders/${id}`);
    router.refresh();
  }

  const billingText = (b: CoBilling) => b === "next" ? (nextPay ? t("bill.nextN", { n: nextPay.n }) : t("bill.nextNone")) : t(`bill.${b}`);
  const radio = (on: boolean) => (
    <span className={`h-4 w-4 shrink-0 rounded-full border-[1.5px] ${on ? "border-[#0f766e] bg-[#0f766e] shadow-[inset_0_0_0_3px_#fff]" : "border-[#9fb0bf] bg-white"}`} />
  );

  return (
    <section className="flex flex-col gap-4 px-4 pb-16 pt-5 sm:px-6 lg:px-7">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link prefetch={false} href={projHref} className="text-[12.5px] font-bold text-[#0f766e] hover:underline">← {project.name}</Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[20px] font-extrabold tracking-tight text-[#0b1f3a]">
            {doc ? t("titleN", { n: doc.number }) : t("newTitle")}
            <OutlineTag tone={CO_STATE_TONE[state]}>{t(`state.${state}`)}</OutlineTag>
          </h1>
          <p className="mt-0.5 text-[13px] text-[#5b6b80]">{[customer?.name, projectCode(project.number)].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {doc && locked ? (
            <Link prefetch={false} href={`/dashboard/quotes/${doc.id}`} className={btn}><Icon d={DOC} />{t("viewPdf")}</Link>
          ) : (
            <>
              <button type="button" className={btn} disabled={Boolean(saving)} onClick={() => save("pdf")}><Icon d={DOC} />{saving === "pdf" ? t("saving") : t("viewPdf")}</button>
              <button type="button" className={btn} disabled={Boolean(saving)} onClick={() => save("draft")}>{saving === "draft" ? t("saving") : t("save")}</button>
              <button type="button" className={btnPri} disabled={Boolean(saving)} onClick={() => save("send")}><Icon d="m22 2-7 20-4-9-9-4zM22 2 11 13" />{saving === "send" ? t("saving") : doc && state === "waiting" ? t("resend") : t("sendSign")}</button>
            </>
          )}
        </div>
      </div>

      {locked && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#bfe6d6] bg-[#f3fbf8] px-4 py-3 text-[13.5px] text-[#3b4c63]">
          <Icon d="m5 12 5 5 9-10" className="h-5 w-5 text-[#059669]" />
          <span className="min-w-0 flex-1">{state === "signed" ? t("lockedSigned") : t("lockedVoid")}</span>
          <Link prefetch={false} href={projHref} className={btn}>{t("openProject")}</Link>
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
        <fieldset disabled={locked} className="flex min-w-0 flex-col gap-4">
          {/* Qué cambia */}
          <div className={`${card} grid gap-3.5 p-4 sm:grid-cols-3 sm:p-5`}>
            <label className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("fTitle")}</span>
              <input className={fld} value={co.title} placeholder={t("fTitlePh")} onChange={(e) => set({ title: e.target.value })} /></label>
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("fStage")}</span>
              <SelectMenu value={co.stage_id ?? ""} onChange={(v) => set({ stage_id: v || null })} ariaLabel={t("fStage")} placeholder={t("noStage")}
                options={[{ value: "", label: t("noStage") }, ...project.stages.map((s, i) => ({ value: s.id, label: `${i + 1} · ${s.name}` }))]} /></div>
            <label className="min-w-0 sm:col-span-3"><span className={`${lbl} mb-1 block`}>{t("fDesc")}</span>
              <AutoTextarea className={`${fld} h-auto min-h-[64px] py-2 leading-relaxed`} value={co.description} placeholder={t("fDescPh")} onChange={(v: string) => set({ description: v })} /></label>
          </div>

          {/* Detalles que escoge el cliente */}
          <div className={`${card} p-4 sm:p-5`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("details")}</h2>
              <span className="text-[12px] text-[#5b6b80]">{t("detailsHint")}</span>
            </div>
            {co.details.length > 0 && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {co.details.map((d) => (
                  <div key={d.id} className="relative min-w-0 rounded-xl border border-[#e3e9ec] bg-[#fbfdfd] p-2.5">
                    <input className="w-full bg-transparent pr-6 text-[11.5px] font-semibold text-[#5b6b80] outline-none placeholder:text-[#94a3b8]" value={d.label} placeholder={t("detLabelPh")} onChange={(e) => updDetail(d.id, { label: e.target.value })} aria-label={t("detLabelPh")} />
                    <input className={`${fld} mt-1 h-9`} value={d.value} placeholder={t("detValuePh")} onChange={(e) => updDetail(d.id, { value: e.target.value })} aria-label={t("detValuePh")} />
                    {!locked && <button type="button" aria-label={t("remove")} onClick={() => set({ details: co.details.filter((x) => x.id !== d.id) })} className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full text-slate-400 hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d={X} className="h-3.5 w-3.5" /></button>}
                  </div>
                ))}
              </div>
            )}
            {!locked && (
              <div className="mt-3 flex flex-wrap gap-2">
                {t("detSuggest").split(" · ").map((s) => (
                  <button key={s} type="button" onClick={() => set({ details: [...co.details, { id: newId(), label: s, value: "" }] })} className="rounded-[10px] border-[1.5px] border-[#cbd5e1] px-2.5 py-1 text-[12px] font-semibold text-[#475569] hover:border-[#14a39a] hover:text-[#0f766e]">+ {s}</button>
                ))}
                <button type="button" onClick={() => set({ details: [...co.details, { id: newId(), label: "", value: "" }] })} className="text-[12.5px] font-bold text-[#0f766e] hover:underline">+ {t("addDetail")}</button>
              </div>
            )}
          </div>

          {/* Recotizar rápido: opciones */}
          <div className={`${card} p-4 sm:p-5`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("options")}</h2>
              {!locked && <button type="button" onClick={addOption} className="text-[12.5px] font-bold text-[#0f766e] hover:underline">+ {t("addOption")}</button>}
            </div>
            {co.options.length === 0 ? <p className="mt-1 text-[12.5px] text-[#5b6b80]">{t("optionsEmpty")}</p> : (
              <>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {co.options.map((o, i) => {
                    const on = co.chosen ? co.chosen === o.id : o.pick;
                    return (
                      <div key={o.id} className="flex min-w-0 flex-col gap-2 rounded-2xl border-2 p-3 transition" style={{ borderColor: on ? "#14a39a" : "#e3e9ec", background: on ? "#f3fbf8" : "#fff" }}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px] font-extrabold uppercase text-[#5b6b80]">{t("optN", { l: String.fromCharCode(65 + i) })}</span>
                          <span className="flex items-center gap-1.5">
                            {o.pick ? <OutlineTag tone="teal">{t("optLines")}</OutlineTag> : !locked && <button type="button" onClick={() => makePick(o.id)} className="text-[11.5px] font-bold text-[#0f766e] hover:underline">{t("optUseLines")}</button>}
                            {co.chosen === o.id && <OutlineTag tone="green">{t("optChosen")}</OutlineTag>}
                            {!locked && <button type="button" aria-label={t("remove")} onClick={() => { const rest = co.options.filter((x) => x.id !== o.id); set({ options: o.pick && rest.length ? rest.map((x, k) => ({ ...x, pick: k === 0 })) : rest }); }} className="flex h-6 w-6 items-center justify-center rounded-full text-slate-400 hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d={X} className="h-3.5 w-3.5" /></button>}
                          </span>
                        </div>
                        <input className={`${fld} h-9 font-semibold`} value={o.title} placeholder={t("optTitlePh")} onChange={(e) => updOpt(o.id, { title: e.target.value })} aria-label={t("optTitlePh")} />
                        <input className={`${fld} h-9 text-[13px]`} value={o.desc} placeholder={t("optDescPh")} onChange={(e) => updOpt(o.id, { desc: e.target.value })} aria-label={t("optDescPh")} />
                        {o.pick ? <div className="flex h-9 items-center justify-between rounded-lg bg-white px-3 text-[13px] ring-1 ring-[#e3e9ec]"><span className="text-[#5b6b80]">{t("optFromLines")}</span><b className="text-[#0b1f3a]">{money(linesSum)}</b></div>
                          : <MoneyInput value={o.price} onChange={(n) => updOpt(o.id, { price: n })} ariaLabel={t("optPrice")} />}
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-[12px] text-[#5b6b80]">{t("optionsHint")}</p>
              </>
            )}
          </div>

          {/* Partidas */}
          <div className={`${card} p-4 sm:p-5`}>
            <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("lines")}</h2>
            <div className="mt-2 hidden grid-cols-[minmax(0,2fr)_150px_80px_130px_110px_28px] gap-2.5 text-[11px] font-bold uppercase text-[#5b6b80] md:grid">
              <span>{t("colName")}</span><span>{t("colKind")}</span><span className="text-right">{t("colQty")}</span><span className="text-right">{t("colRate")}</span><span className="text-right">{t("colAmount")}</span><span />
            </div>
            <div className="flex flex-col">
              {co.lines.map((l) => (
                <div key={l.id} className="grid grid-cols-2 items-center gap-2.5 border-t border-[#eef2f4] py-2.5 md:grid-cols-[minmax(0,2fr)_150px_80px_130px_110px_28px]">
                  <input className={`${fld} col-span-2 md:col-span-1`} value={l.name} placeholder={t("linePh")} onChange={(e) => updLine(l.id, { name: e.target.value })} aria-label={t("colName")} />
                  <SelectMenu size="sm" value={l.kind} onChange={(v) => updLine(l.id, { kind: v as CoKind })} ariaLabel={t("colKind")}
                    options={CO_KINDS.map((k) => ({ value: k, label: t(`kind.${k}`) }))} />
                  <NumInput small value={l.qty} onChange={(n) => updLine(l.id, { qty: n })} ariaLabel={t("colQty")} />
                  <MoneyInput value={l.rate} onChange={(n) => updLine(l.id, { rate: n })} ariaLabel={t("colRate")} />
                  <span className="text-right text-[14px] font-bold tabular-nums text-[#0b1f3a]">
                    <span className="mr-2 inline-block md:hidden"><span className="rounded-[8px] border-[1.5px] px-1.5 py-px text-[10.5px] font-bold" style={{ borderColor: CO_KIND_STYLE[l.kind].bd, color: CO_KIND_STYLE[l.kind].fg }}>{t(`kind.${l.kind}`)}</span></span>
                    {money(lineAmount(l))}
                  </span>
                  {!locked && co.lines.length > 1
                    ? <button type="button" aria-label={t("remove")} onClick={() => set({ lines: co.lines.filter((x) => x.id !== l.id) })} className="flex h-7 w-7 items-center justify-center justify-self-end rounded-full text-slate-400 hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d={X} className="h-3.5 w-3.5" /></button>
                    : <span />}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e3e9ec] pt-3">
              {!locked ? (
                <span className="flex flex-wrap gap-3">
                  {CO_KINDS.map((k) => <button key={k} type="button" onClick={() => set({ lines: [...co.lines, blankLine(k)] })} className="text-[12.5px] font-bold text-[#0f766e] hover:underline">+ {t(`kind.${k}`)}</button>)}
                </span>
              ) : <span />}
              <span className="text-[17px] font-extrabold tabular-nums text-[#0b1f3a]">+{money(linesSum)}</span>
            </div>
          </div>

          {/* Cómo se cobra + efecto */}
          <div className={`${card} grid gap-5 p-4 sm:grid-cols-2 sm:p-5`}>
            <div>
              <h2 className="mb-2.5 text-[14px] font-bold text-[#0b1f3a]">{t("howBill")}</h2>
              <div role="radiogroup" aria-label={t("howBill")} className="flex flex-col gap-2.5">
                {CO_BILLING.map((b) => (
                  <button key={b} type="button" role="radio" aria-checked={co.billing === b} onClick={() => set({ billing: b })} className="flex items-center gap-2.5 text-left text-[13.5px] text-[#0b1f3a]">
                    {radio(co.billing === b)}{billingText(b)}
                  </button>
                ))}
              </div>
              <p className="mt-2.5 text-[11.5px] text-[#5b6b80]">{t("billHint")}</p>
            </div>
            <div>
              <h2 className="mb-2.5 text-[14px] font-bold text-[#0b1f3a]">{t("effect")}</h2>
              <div className="flex flex-col gap-1.5 text-[13px] text-[#3b4c63]">
                <span className="flex justify-between"><span>{t("contractNow")}</span><b className="tabular-nums text-[#0b1f3a]">{money(m.current)}</b></span>
                <span className="flex justify-between"><span>{t("thisOrder")}</span><b className="tabular-nums text-[#0b1f3a]">+{money(total)}</b></span>
                <span className="flex justify-between border-t border-[#e3e9ec] pt-1.5 font-bold text-[#0b1f3a]"><span>{t("contractNew")}</span><span className="tabular-nums">{money(r2(m.current + (state === "signed" ? 0 : total)))}</span></span>
                <span className="mt-1 flex items-center justify-between gap-3"><span>{t("extraDays")}</span><span className="w-28"><NumInput small value={co.extra_days} onChange={(n) => set({ extra_days: Math.max(0, Math.round(n)) })} suffix={t("daysSuffix")} ariaLabel={t("extraDays")} /></span></span>
                {co.extra_days > 0 && stage && <span className="text-[11.5px] text-[#5b6b80]">{t("daysHint", { n: co.extra_days, stage: stage.name, d: shortDay(stage.end) })}</span>}
              </div>
            </div>
          </div>
        </fieldset>
          {/* Paso C.8: fotos del lugar (se ven también en Fotos del proyecto) */}
          <div className={`${card} p-4 sm:p-5`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-bold text-[#0b1f3a]">{ts("coPhotos")}</h2>
              <span className="text-[12px] text-[#5b6b80]">{ts("coPhotosHint")}</span>
            </div>
            <div className="mt-3">
              {doc ? <SitePhotoStrip key={doc.id} ctx={{ companyId, projectId: project.id, actor, me, canManage: true, stages: project.stages.map((s) => ({ id: s.id, name: s.name })) }}
                filter={{ col: "co_doc_id", id: doc.id }} defaults={{ coDocId: doc.id, stageId: co.stage_id }} readOnly={locked} onToast={flash} />
                : <p className="rounded-xl bg-[#f8fafb] px-3 py-2.5 text-[12.5px] text-[#5b6b80]">{ts("saveForPhotos")}</p>}
            </div>
          </div>
        </div>

        {/* Derecha */}
        <aside className="flex min-w-0 flex-col gap-4">
          {canCost && (
            <div className={`${card} bg-[#f8fafc] p-4 sm:p-5`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("profitTitle")}</h2>
                <OutlineTag tone="gray">{t("onlyYou")}</OutlineTag>
              </div>
              <fieldset disabled={locked} className="mt-3 flex flex-col gap-2">
                {costs.map((c) => (
                  <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_110px_24px] items-center gap-2">
                    <input className={`${fld} h-9 text-[13px]`} value={c.label} placeholder={t("costPh")} onChange={(e) => updCost(c.id, { label: e.target.value })} aria-label={t("costPh")} />
                    <MoneyInput value={c.amount} onChange={(n) => updCost(c.id, { amount: n })} ariaLabel={t("costAmount")} />
                    {!locked ? <button type="button" aria-label={t("remove")} onClick={() => setCosts((l) => l.filter((x) => x.id !== c.id))} className="flex h-6 w-6 items-center justify-center rounded-full text-slate-400 hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d={X} className="h-3.5 w-3.5" /></button> : <span />}
                  </div>
                ))}
                {!locked && <button type="button" onClick={() => setCosts((l) => [...l, { id: newId(), label: "", amount: 0 }])} className="self-start text-[12.5px] font-bold text-[#0f766e] hover:underline">+ {t("addCost")}</button>}
              </fieldset>
              <div className="mt-3 flex flex-col gap-1.5 border-t border-[#e3e9ec] pt-2.5 text-[13px]">
                <span className="flex justify-between text-[#3b4c63]"><span>{t("charge")}</span><b className="tabular-nums text-[#0b1f3a]">{money(total)}</b></span>
                <span className="flex justify-between text-[#3b4c63]"><span>{t("costs")}</span><b className="tabular-nums text-[#be123c]">{money(costSum)}</b></span>
                <span className="flex justify-between font-extrabold"><span className="text-[#0b1f3a]">{t("profit")}</span><span className="tabular-nums" style={{ color: profit >= 0 ? "#047857" : "#be123c" }}>{money(profit)} · {margin}%</span></span>
              </div>
            </div>
          )}

          <div className={`${card} p-4 sm:p-5`}>
            <h2 className="mb-2 text-[15px] font-bold text-[#0b1f3a]">{t("signature")}</h2>
            {doc?.signature_data ? (
              <div className="rounded-xl border border-[#e3e9ec] bg-white p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={doc.signature_data} alt={t("signature")} className="mx-auto max-h-20" />
                <p className="mt-1 text-center text-[12px] text-[#5b6b80]">{doc.signed_name}{doc.signed_at ? ` · ${dt(doc.signed_at)}` : ""}</p>
              </div>
            ) : (
              <div className="flex h-[70px] items-center justify-center rounded-xl border-[1.5px] border-dashed border-[#cbd5e1] px-3 text-center text-[12px] text-[#94a3b8]">{state === "signed" ? t("signedOffice") : t("signHere")}</div>
            )}
            <p className="mt-2 text-[11.5px] text-[#5b6b80]">{t("signRule", { stage: stage ? `${project.stages.indexOf(stage) + 1}` : "—" })}</p>
            {doc && !locked && <Link prefetch={false} href={`/dashboard/quotes/${doc.id}`} className="mt-2 inline-block text-[12.5px] font-bold text-[#0f766e] hover:underline">{t("openDoc")}</Link>}
          </div>

          {activity.length > 0 && (
            <div className={`${card} p-4 sm:p-5`}>
              <h2 className="mb-2 text-[15px] font-bold text-[#0b1f3a]">{t("history")}</h2>
              <div className="flex flex-col">
                {activity.map((h, i) => (
                  <div key={i} className="flex gap-2.5 py-1.5 text-[13px]">
                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: /signed|accepted|applied/i.test(h.message) ? "#059669" : /declin/i.test(h.message) ? "#e11d48" : /sent|view|open/i.test(h.message) ? "#2563eb" : "#94a3b8" }} />
                    <span className="min-w-0 text-[#0b1f3a]">{h.message}{h.detail ? <span className="text-[#5b6b80]"> · {h.detail}</span> : null}
                      <span className="block text-[11.5px] text-[#5b6b80]">{[h.actor_name, dt(h.created_at)].filter(Boolean).join(" · ")}</span></span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className={`${card} p-4 sm:p-5`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("projectOrders")}</h2>
              <Link prefetch={false} href={`${projHref}/change-orders/new`} className="text-[12.5px] font-bold text-[#0f766e] hover:underline">+ {t("new")}</Link>
            </div>
            {list.length === 0 ? <p className="mt-2 text-[12.5px] text-[#5b6b80]">{t("noneYet")}</p> : (
              <div className="mt-2 flex flex-col">
                {list.map((x) => {
                  const st = coState(x.status);
                  return (
                    <Link prefetch={false} key={x.id} href={`${projHref}/change-orders/${x.id}`} className={`flex items-center justify-between gap-3 rounded-lg border-t border-[#eef2f4] px-1.5 py-2 text-[13px] hover:bg-[#e9f7f4] ${doc?.id === x.id ? "bg-[#f3fbf8]" : ""}`}>
                      <span className="min-w-0"><span className="block truncate font-semibold text-[#0b1f3a]">{x.number} · {x.title}</span><OutlineTag tone={CO_STATE_TONE[st]} className="mt-1">{t(`state.${st}`)}</OutlineTag></span>
                      <b className="shrink-0 tabular-nums text-[#0b1f3a]">{money(x.total)}</b>
                    </Link>
                  );
                })}
              </div>
            )}
            <p className="mt-2 text-[11.5px] text-[#5b6b80]">{t("onlySigned")}</p>
          </div>
        </aside>
      </div>
      <Toast text={toast} />
    </section>
  );
}

