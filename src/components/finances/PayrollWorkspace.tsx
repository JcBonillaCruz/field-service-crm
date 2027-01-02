"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { FinPeriod, FinRange, PAYROLL_PERIODS } from "@/lib/finance-period";
import { PayGroup, PayRow, Payroll, PayrollPayment, basisText, flagText, hoursOf, hoursText, howText, payrollPdf, rateText } from "@/lib/payroll";
import ExportModal from "@/components/customers/ExportModal";
import { TechDot } from "@/components/jobs/EventBar";
import PdfViewer from "@/components/ui/PdfViewer";
import type { PdfDoc } from "@/lib/report-pdf";
import { Chevron, ExportIcon, Kpi, PeriodBar, PrintIcon, card, ghostBtn, tealBtn } from "@/components/finances/FinBits";
import DeductionsBox from "@/components/finances/DeductionsBox";
import SupplyChargesBox from "@/components/finances/SupplyChargesBox";
import type { SupplyCharge } from "@/lib/crew-supplies";
import type { DeductionMap } from "@/lib/deductions";
import { usePayTx } from "@/components/finances/usePayTx";
import PayDialog from "@/components/finances/PayDialog";
import LiabilitiesCard from "@/components/finances/LiabilitiesCard";
import type { Liability } from "@/lib/payroll-liabilities";

const COLS = "lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,0.7fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)_1.25rem]";
// Finances → Payroll (Paso 5.10c): una fila por persona con lo que ganó en el periodo y lo que ya se le pagó.
// "Mark as paid" guarda el pago y crea solo el gasto en Expenses. Dueño y manager.
export default function PayrollWorkspace({ companyId, range, today, payroll, needsSql, error, timeReady, companyName = "", preparedBy = "", deductions: initialDed = {}, charges = {}, liabilities = [], basePath = "/dashboard/payroll", embedded = false }: {
  companyName?: string; preparedBy?: string; companyId: string; isOwner: boolean; range: FinRange; today: string; payroll: Payroll | null; needsSql: boolean; error: string; timeReady: boolean;
  deductions?: DeductionMap; // Paso 7.6b: descuentos de cada empleado
  charges?: Record<string, SupplyCharge[]>; // Paso 7.6: daños de suministros que se descuentan del pago
  liabilities?: Liability[]; // Paso N.1a: impuestos y descuentos por pagar
  basePath?: string;         // Paso 7.6b: también vive dentro de Trabajos → Hojas de tiempo (pestaña Pagos)
  embedded?: boolean;
}) {
  const { t: tt, tl, fx, L, money, dayText, shortDate, err } = usePayTx();
  const rangeLabel = fx.span(range.from, range.to);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [pay, setPay] = useState<PayRow | "all" | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [pdf, setPdf] = useState<PdfDoc | null>(null);
  const [note, setNote] = useState("");
  const [fail, setFail] = useState("");

  const [ded, setDed] = useState<DeductionMap>(initialDed);
  const go = (p: FinPeriod, d: string) => start(() => router.push(`${basePath}${basePath.includes("?") ? "&" : "?"}p=${p}&d=${d}`));
  const refresh = (msg: string) => { setPay(null); setNote(msg); setFail(""); start(() => router.refresh()); };
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 4000); return () => clearTimeout(t); }, [note]);
  const toggle = (id: string) => setOpenIds((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));

  const t = payroll?.totals;
  const rows = payroll?.rows ?? [];
  const unpaid = rows.filter((r) => r.due.gross > 0.005);

  async function undo(p: PayrollPayment) {
    if (!(await askConfirm({ title: tt("undoTitle", { amt: money(p.amount), name: p.person_name }), message: tt(Number(p.withheld) > 0 ? "undoMsgDed" : "undoMsg"), confirmLabel: tt("undoPayment"), tone: "danger" }))) return;
    const { error: e } = await createClient().rpc("payroll_unpay", { p_payment: p.id });
    if (e) return setFail(err(e));
    refresh(tt("removed"));
  }

  const cell = (label: string, value: React.ReactNode, cls = "") => (
    <span className={`min-w-0 ${cls}`}>
      <span className="block text-[11px] font-medium text-slate-400 lg:hidden">{label}</span>
      <span className="block truncate text-[13.5px] font-semibold tabular-nums text-[#0b1f3a]">{value}</span>
    </span>
  );
  const pill = (r: PayRow) =>
    r.status === "paid" ? <span className="inline-flex items-center gap-1 rounded-full bg-[#e7f8ee] px-2.5 py-1 text-[12px] font-semibold text-[#15803d]"><svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 10.5 8.5 14 15 6.5" /></svg>{tt("paid")}</span>
      : r.status === "none" && !r.payType ? <span className="rounded-full bg-[#fff6e6] px-2.5 py-1 text-[12px] font-semibold text-[#b45309]">{tl("rNone")}</span>
        : r.status === "none" ? <span className="text-[12.5px] text-slate-400">{tt("nothingToPay")}</span> : null;

  const line = (r: PayRow) => {
    const open = openIds.includes(r.user_id);
    return (
      <li key={r.user_id}>
        <div onClick={() => toggle(r.user_id)}
          className={`grid cursor-pointer grid-cols-3 items-center gap-x-3 gap-y-2.5 px-3.5 py-3 transition-colors hover:bg-[#f6fbfa] lg:px-5 ${COLS}`}>
          <span className="col-span-3 flex min-w-0 items-center gap-2.5 lg:col-span-1">
            {r.member ? <TechDot t={{ initials: r.member.initials, color: r.member.color, avatar_url: r.member.avatar_url, name: r.member.full_name }} size={32} ring={false} />
              : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-500">—</span>}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{r.name}</span>
              <span className="block truncate text-[12px] text-slate-400">{r.crew ? tl("crewOf", { crew: r.crew }) : r.member?.job_title || tl(r.workerType)}{r.flagSpecs.length ? <span className="text-[#b45309]"> · {tt("notes", { n: r.flagSpecs.length })}</span> : null}</span>
            </span>
            <span className="lg:hidden"><Chevron open={open} /></span>
          </span>
          {cell(tt("payRate"), <span className={r.payType ? "font-medium text-slate-600" : "font-medium text-[#b45309]"}>{rateText(r, L)}</span>, "col-span-3 lg:col-span-1")}
          {cell(tl("hours"), r.minutes > 0 ? hoursOf(r.minutes) : "—")}
          {cell(tl("jobs"), r.jobCount || "—")}
          {cell(tl("earned"), <>{money(r.calculated)}{r.withheld + r.damages > 0 && <span className="block text-[11.5px] font-medium text-slate-500">{tt("netShort", { amt: money(r.net) })}</span>}</>)}
          {cell(tl("paid"), <span className={r.paid > 0 ? "text-[#15803d]" : "text-slate-400"}>{money(r.paid)}</span>)}
          <span className="col-span-2 flex min-w-0 items-center gap-2 lg:col-span-1">
            {pill(r)}
            {(r.status === "unpaid" || r.status === "partial") && (
              <button type="button" onClick={(e) => { e.stopPropagation(); setPay(r); }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0b1f3a] px-3 text-[13px] font-semibold text-white transition-all duration-150 hover:-translate-y-px hover:bg-[#152b4d] hover:shadow-md">
                {r.status === "partial" ? tt("payAmt", { amt: money(r.balance) }) : tt("markPaid")}
              </button>
            )}
          </span>
          <button type="button" aria-expanded={open} aria-label={open ? tt("hideDetails", { name: r.name }) : tt("showDetails", { name: r.name })} onClick={(e) => { e.stopPropagation(); toggle(r.user_id); }}
            className="hidden h-7 w-7 items-center justify-center justify-self-end rounded-md hover:bg-slate-100 lg:flex"><Chevron open={open} /></button>
        </div>

        {open && (
          <div className="animate-[bp-fade_0.2s_ease-out] bg-[#f8fafb] px-3.5 py-3.5 lg:px-5">
            <p className="text-[13px] text-slate-600"><span className="font-semibold text-[#0b1f3a]">{tt("howCalc")}</span> {basisText(r, L)}{r.calculated > 0 ? ` = ${money(r.calculated)}` : ""}</p>
            {r.flagSpecs.map((x) => flagText(x, L)).map((f) => <p key={f} className="mt-1.5 rounded-lg border border-[#fcd38d] bg-[#fffbf3] px-3 py-1.5 text-[12.5px] text-[#92400e]">{f}</p>)}
            {/* Paso 5.10f: dueño y manager guardan las tarifas (y el pago por tipo de trabajo) en Team → Edit */}
            <Link prefetch={false} href={r.crew ? "/dashboard/jobs/crews" : `/dashboard/team/${r.user_id}/edit`} className="mt-2 inline-block text-[13px] font-semibold text-[#0f766e] hover:underline">
              {!r.payType ? tt("setRate") : r.payType === "per_job" || r.payType === "percent" ? tt("changeRateType") : tt("changeRate")}</Link>

            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              {r.days.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white">
                  <p className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2 text-[12.5px] font-semibold text-[#0b1f3a]">{tt("hoursByDay")}
                    <Link prefetch={false} href="/dashboard/jobs/timesheets" className="font-semibold text-[#0f766e] hover:underline">{tt("timesheets")}</Link></p>
                  <ul className="divide-y divide-slate-100">
                    {r.days.map((d) => <li key={d.key} className="flex items-center justify-between px-3.5 py-1.5 text-[13px]"><span className="text-slate-600">{dayText(d.key)}</span><span className="font-semibold tabular-nums text-[#0b1f3a]">{hoursText(d.minutes)}</span></li>)}
                  </ul>
                </div>
              )}
              {r.jobs.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white">
                  <p className="border-b border-slate-100 px-3.5 py-2 text-[12.5px] font-semibold text-[#0b1f3a]">{tt("jobsFinished")}</p>
                  <ul className="divide-y divide-slate-100">
                    {r.jobs.map((j) => (
                      <li key={j.job_id}>
                        <Link prefetch={false} href={`/dashboard/jobs/${j.job_id}`} className="flex items-center justify-between gap-3 px-3.5 py-1.5 text-[13px] hover:bg-[#f6fbfa]">
                          <span className="min-w-0">
                            <span className="block truncate text-slate-600">{shortDate(j.when)} · {j.number} · {j.customer || tt("noCustomer")}{j.estimated ? ` · ${tt("noInvoiceYet")}` : ""}</span>
                            {/* Paso 5.10f: tipo de trabajo y cómo se pagó (fijo, % o su tarifa general) */}
                            {j.how && <span className="block truncate text-[11.5px] text-slate-400">{j.type ?? tt("noJobType")} · {howText(j.howSpec, L) || j.how}{j.byType ? "" : ` ${tt("generalRate")}`}{j.crew && <span className="ml-1 rounded-full bg-[#eef2ff] px-1.5 py-px text-[10.5px] font-semibold text-[#4f46e5]">{tt("inCrew")}</span>}</span>}
                          </span>
                          {(r.payType === "per_job" || r.payType === "percent") && <span className="shrink-0 font-semibold tabular-nums text-[#0b1f3a]">{money(j.cost)}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Paso 7.6b: descuentos y neto (empleados) · subcontratistas sin descuentos */}
            {r.workerType === "employee" && !r.crew ? (
              <div className="mt-3 lg:max-w-[calc(50%-0.375rem)]">
                <DeductionsBox companyId={companyId} userId={r.user_id} gross={r.calculated} items={ded[r.user_id] ?? []} money={(v) => money(v)}
                  onSaved={(list) => { setDed((m) => ({ ...m, [r.user_id]: list })); start(() => router.refresh()); }} />
              </div>
            ) : r.workerType === "subcontractor" ? (
              <p className="mt-3 rounded-lg bg-white px-3 py-2 text-[12.5px] text-slate-500 ring-1 ring-slate-200">{tt("subNoDed")}</p>
            ) : null}

            {(charges[r.user_id] ?? []).length > 0 && <SupplyChargesBox list={charges[r.user_id]} money={money} />}

            {r.payments.length > 0 && (
              <div className="mt-3 rounded-xl border border-slate-200 bg-white">
                <p className="border-b border-slate-100 px-3.5 py-2 text-[12.5px] font-semibold text-[#0b1f3a]">{tt("paymentsPeriod")}</p>
                <ul className="divide-y divide-slate-100">
                  {r.payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2 text-[13px]">
                      <span className="font-semibold tabular-nums text-[#15803d]">{money(p.amount)}</span>
                      {p.gross != null && Number(p.gross) > Number(p.amount) + 0.004 && <span className="tabular-nums text-slate-600">{tt("payLine", { gross: money(p.gross), kept: money(Number(p.gross) - Number(p.amount)) })}</span>}
                      <span className="min-w-0 flex-1 truncate text-slate-500">{dayText(String(p.paid_on).slice(0, 10))}{p.payment_mode ? ` · ${fx.pay(p.payment_mode)}` : ""}{p.reference ? ` · ${p.reference}` : ""}{p.created_by_name ? ` · ${tt("by", { name: p.created_by_name })}` : ""}{p.period_from !== range.from || p.period_to !== range.to ? ` · ${tt("forSpan", { span: fx.span(p.period_from, p.period_to) })}` : ""}</span>
                      <button type="button" onClick={() => undo(p)} className="rounded-lg px-2 py-1 text-[12.5px] font-semibold text-[#be123c] hover:bg-[#fff1f2]">{tt("undo")}</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {r.status === "paid" && r.payType && <button type="button" onClick={() => setPay(r)} className="mt-2.5 text-[12.5px] font-semibold text-[#0f766e] hover:underline">{tt("addAnother")}</button>}
            {r.status === "none" && <button type="button" onClick={() => setPay(r)} className="mt-2.5 text-[12.5px] font-semibold text-[#0f766e] hover:underline">{tt("byHand")}</button>}
          </div>
        )}
      </li>
    );
  };

  const section = (title: string, hint: string, list: PayRow[], g: PayGroup | undefined) => list.length > 0 && (
    <section className={`${card} mt-4 overflow-hidden`}>
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-100 px-3.5 py-3 lg:px-5">
        <div><p className="text-[15px] font-semibold text-[#0b1f3a]">{title} <span className="font-normal text-slate-400">· {list.length}</span></p><p className="text-[12.5px] text-slate-500">{hint}</p></div>
        {g && <p className="text-[13px] tabular-nums text-slate-500">{tl("earned")} <b className="text-[#0b1f3a]">{money(g.calculated)}</b> {g.withheld > 0 && <> · {tl("withheld")} <b className="text-[#be123c]">−{money(g.withheld)}</b></>} · {tl("paid")} <b className="text-[#15803d]">{money(g.paid)}</b>{g.balance > 0.005 ? <> · {tt("owed")} <b className="text-[#be123c]">{money(g.balance)}</b></> : null}</p>}
      </div>
      <div className={`hidden items-center gap-x-3 px-5 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400 lg:grid ${COLS}`}>
        <span>{tl("person")}</span><span>{tt("payRate")}</span><span>{tl("hours")}</span><span>{tl("jobs")}</span><span>{tl("earned")}</span><span>{tl("paid")}</span><span>{tt("status")}</span><span />
      </div>
      <ul className="divide-y divide-slate-100">{list.map(line)}</ul>
    </section>
  );

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#f4f6f8] px-3 pb-24 pt-4 lg:px-6 lg:pb-8 lg:pt-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0">
          <h1 className="text-[19px] lg:text-[21px] font-semibold tracking-tight text-[#0b1f3a]">{tl("title")}</h1>
          <p className="text-[13px] text-slate-500">{tt("subtitle")}</p>
        </div>
        <button type="button" onClick={() => setExportOpen(true)} className={ghostBtn}><ExportIcon />{tt("export")}</button>
        <button type="button" disabled={!payroll} onClick={() => payroll && setPdf(payrollPdf(payroll, { company: companyName, range: rangeLabel, by: preparedBy || tt("theManager") }, L, fx.pay))} className={ghostBtn}><PrintIcon />{tt("printPdf")}</button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <PeriodBar periods={PAYROLL_PERIODS} range={range} today={today} onGo={go} />
        {unpaid.length > 1 && <button type="button" onClick={() => setPay("all")} className={`${tealBtn} sm:ml-auto`}>{tt("markAll", { amt: money(t?.balance) })}</button>}
      </div>
      {note && <p role="status" className="mt-3 animate-[bp-fade_0.2s_ease-out] rounded-xl border border-[#b7e4c7] bg-[#f0fbf4] px-4 py-2.5 text-[13.5px] font-medium text-[#15803d]">{note}</p>}
      {fail && <p role="alert" className="mt-3 rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-2.5 text-[13.5px] text-[#be123c]">{fail}</p>}

      {needsSql ? (
        <div className={`${card} mt-5 px-5 py-10 text-center`}>
          <p className="text-[15px] font-semibold text-[#0b1f3a]">{tt("oneStep")}</p>
          <p className="mx-auto mt-1 max-w-md text-[13.5px] text-slate-500">{tt.rich("runSql", { b: (c) => <b>{c}</b> })}</p>
        </div>
      ) : error || !payroll || !t ? (
        <div className={`${card} mt-5 px-5 py-8 text-center`}><p role="alert" className="text-[14px] text-[#be123c]">{err(error) || tt("cantLoad")}</p></div>
      ) : (
        <div className={`transition-opacity duration-200 ${pending ? "opacity-60" : ""}`}>
          <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Kpi art="revenue" title={tl("earnedPeriod")} value={money(t.calculated)} hint={tt("kPeople", { n: t.people })} />
            <Kpi art="done" title={tl("alreadyPaid")} value={money(t.paid)} hint={tt("kInExpenses")} tone="text-[#15803d]" />
            <Kpi art={t.balance > 0.005 ? "value" : "profit"} title={tl("stillToPay")} value={money(t.balance)} hint={t.balance > 0.005 ? tt("kNotPaid", { n: t.unpaidPeople }) : tt("kAllPaid")} tone={t.balance > 0.005 ? "text-[#be123c]" : "text-[#0b1f3a]"} />
            <Kpi art="site" title={tl("hoursClocked")} value={`${hoursOf(t.minutes)} h`} hint={tt("kMix", { d: t.employees.people, s: t.subs.people })} />
          </div>
          {!timeReady && <p className="mt-4 rounded-xl border border-[#fcd38d] bg-[#fffbf3] px-4 py-3 text-[13px] text-[#92400e]">{tt.rich("noTime", { b: (c) => <b>{c}</b> })}</p>}
          {!payroll.jobsReady && <p className="mt-4 rounded-xl border border-[#fcd38d] bg-[#fffbf3] px-4 py-3 text-[13px] text-[#92400e]">{tt.rich("noJobs", { b: (c) => <b>{c}</b> })}</p>}
          {t.noRate > 0 && <p className="mt-4 rounded-xl border border-[#fcd38d] bg-[#fffbf3] px-4 py-3 text-[13px] text-[#92400e]">{tt("noRateWarn", { n: t.noRate })}</p>}

          {rows.length === 0 ? (
            <div className={`${card} mt-4 px-5 py-12 text-center`}>
              <p className="text-[15px] font-semibold text-[#0b1f3a]">{tl("nothing")}</p>
              <p className="mx-auto mt-1 max-w-md text-[13.5px] text-slate-500">{tt("emptyText")}</p>
            </div>
          ) : <>
            {section(tt("directEmployees"), tt("directHint"), rows.filter((r) => r.workerType === "employee"), t.employees)}
            {section(tt("subcontractors"), tt("subsHint"), rows.filter((r) => r.workerType === "subcontractor"), t.subs)}
          </>}
          <LiabilitiesCard companyId={companyId} list={liabilities} today={today} onDone={refresh} className="mt-4 max-w-[26rem]" />
          <p className="mt-4 text-[12.5px] leading-relaxed text-slate-500">
            {tt.rich("footer", {
              ts: (c) => <Link prefetch={false} href="/dashboard/jobs/timesheets" className="font-semibold text-[#0f766e] hover:underline">{c}</Link>,
              ex: (c) => <Link prefetch={false} href="/dashboard/expenses" className="font-semibold text-[#0f766e] hover:underline">{c}</Link>,
              rp: (c) => <Link prefetch={false} href="/dashboard/reports" className="font-semibold text-[#0f766e] hover:underline">{c}</Link>,
            })}
          </p>
        </div>
      )}

      {pay && <PayDialog companyId={companyId} range={range} today={today} target={pay === "all" ? unpaid : [pay]} all={pay === "all"} deductions={ded} onClose={() => setPay(null)} onDone={refresh} />}
      {pdf && <PdfViewer doc={pdf} onClose={() => setPdf(null)} />}
      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} initialModule="Payroll" defaultScope="view"
        view={{ module: "Payroll", label: fx.finTitle(range), ids: rows.map((r) => r.user_id), columns: [], range: { from: range.from, to: range.to } }} />
    </div>
  );
}
