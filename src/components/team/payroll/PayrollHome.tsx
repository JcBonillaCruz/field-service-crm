"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { addDaysIso, daysBetweenIso } from "@/lib/finance-period";
import type { DeductionMap } from "@/lib/deductions";
import { money2 } from "@/lib/payroll-net";
import type { Liability } from "@/lib/payroll-liabilities";
import { PayRow, Payroll, PayrollPayment, basisText, flagText, hoursOf, hoursText, howText, payrollPdf, rateText } from "@/lib/payroll";
import { PayYear, PayrollSettings, capFor, payDayAt } from "@/lib/payroll-settings";
import type { SupplyCharge } from "@/lib/crew-supplies";
import type { PdfDoc } from "@/lib/report-pdf";
import ExportModal from "@/components/customers/ExportModal";
import PdfViewer from "@/components/ui/PdfViewer";
import SelectMenu from "@/components/ui/SelectMenu";
import { Chevron, card, ghostBtn, tealBtn } from "@/components/finances/FinBits";
import SupplyChargesBox from "@/components/finances/SupplyChargesBox";
import LiabilitiesCard from "@/components/team/payroll/LiabilitiesCard";
import PayDialog from "@/components/team/payroll/PayDialog";
import PayrollReports from "@/components/team/payroll/PayrollReports";
import PayrollSettingsWindow from "@/components/team/payroll/PayrollSettingsWindow";
import RunWizard, { Who } from "@/components/team/payroll/RunWizard";
import type { CoInfo } from "@/components/team/payroll/useDocL";
import { usePayTx } from "@/components/team/payroll/usePayTx";

export type OffSoon = { user_id: string; name: string; day: string };
// Paso N.1b · Equipo → Nómina. Próximo día de pago, acumulado del año, quién cobra cuánto, historial y lo que falta entregar.
export default function PayrollHome({ co, by, today, payDay, range, settings, payroll, error, timeReady, deductions, charges, liabilities, year, history, historyYear, offs }: {
  co: CoInfo; by: string; today: string; payDay: string; range: { from: string; to: string }; settings: PayrollSettings; payroll: Payroll | null; error: string; timeReady: boolean;
  deductions: DeductionMap; charges: Record<string, SupplyCharge[]>; liabilities: Liability[]; year: PayYear | null; history: PayYear | null; historyYear: number; offs: OffSoon[];
}) {
  const t = useTranslations("payHome");
  const { t: tt, tl, fx, L, money, dayText, shortDate, err } = usePayTx();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null);
  const [pay, setPay] = useState<PayRow | "all" | null>(null);
  const [win, setWin] = useState<"run" | "settings" | "reports" | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [pdf, setPdf] = useState<PdfDoc | null>(null);
  const [person, setPerson] = useState("all");
  const [note, setNote] = useState(""), [fail, setFail] = useState("");
  // El aviso se guarda un momento: al guardar, la pantalla puede volver a cargarse completa y se perdía
  useEffect(() => { try { const m = sessionStorage.getItem("bp-pay-note"); if (m) setNote(m); } catch { /* sin almacenamiento */ } }, []);
  useEffect(() => { if (!note) return; const x = setTimeout(() => { setNote(""); try { sessionStorage.removeItem("bp-pay-note"); } catch { /* sin almacenamiento */ } }, 6000); return () => clearTimeout(x); }, [note]);
  const refresh = (m: string) => { setPay(null); setWin(null); setNote(m); try { if (m) sessionStorage.setItem("bp-pay-note", m); } catch { /* sin almacenamiento */ } setFail(""); start(() => router.refresh()); };

  const rows = payroll?.rows ?? [], emp = rows.filter((r) => r.workerType === "employee"), subs = rows.filter((r) => r.workerType === "subcontractor");
  // Ya se pagó dentro de un periodo que se cruza con este (por ejemplo la nómina de 2 semanas): no es deuda ni entra en "Marcar todos"
  const crossed = (r: PayRow) => !r.payments.length && r.otherPayments.some((p) => p.kind !== "bonus");
  const unpaid = rows.filter((r) => r.due.gross > 0.005 && !crossed(r)), tot = payroll?.totals, thisYear = Number(today.slice(0, 4));
  const yearOf = (uid: string) => year?.people.find((p) => p.user_id === uid)?.gross ?? 0;
  const ssOf = (uid: string) => { const cap = capFor(settings, thisYear); return cap ? { cap, ytd: year?.people.find((p) => p.user_id === uid)?.wages ?? 0 } : null; };
  const set = settings.saved && Boolean(settings.first_pay_date), left = daysBetweenIso(today, payDay);
  const step = (k: number) => (set ? payDayAt(settings, payDay, k) : addDaysIso(payDay, 7 * k));
  const go = (q: Record<string, string>) => start(() => router.push(`/dashboard/team/payroll?${new URLSearchParams(q)}`, { scroll: false }));
  const bigDay = (() => { const s = new Date(`${payDay}T12:00:00Z`).toLocaleDateString(fx.tag, { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }).replace(",", ""); return s[0].toUpperCase() + s.slice(1); })();
  const span = fx.spanShort(range.from, range.to);
  const profile = (r: PayRow, tab: string) => (r.crew ? `/dashboard/team/crew/${r.user_id}?tab=${tab}&back=payroll` : `/dashboard/team/${r.user_id}/edit?tab=${tab}&back=payroll`);

  async function undo(p: PayrollPayment) {
    if (!(await askConfirm({ title: tt("undoTitle", { amt: money(p.amount), name: p.person_name }), message: (p.withheld ?? 0) + (p.employer ?? 0) > 0 ? tt("undoMsgDed") : tt("undoMsg"), confirmLabel: tt("undoPayment"), tone: "danger" }))) return;
    const { error: e } = await createClient().rpc("payroll_undo", { p_company: co.id, p_payments: [p.id] });
    if (e) return setFail(err(e));
    refresh(tt("removed"));
  }

  const state = (r: PayRow) => r.status === "paid" ? <span className="text-[13.5px] font-semibold text-[#15803d]">{tt("paid")}</span>
    : r.status === "none" ? <span className={`text-[13px] ${r.payType ? "text-slate-600" : "font-semibold text-[#b45309]"}`}>{r.payType ? tt("nothingToPay") : tl("rNone")}</span>
    : crossed(r) ? <span className="text-[13px] font-semibold text-[#15803d]">{t("paidOther")}</span>
      : <button type="button" onClick={(e) => { e.stopPropagation(); setPay(r); }} className="h-11 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 text-[13px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a] lg:h-9">{r.status === "partial" ? tt("payAmt", { amt: money(r.balance) }) : tt("markPaid")}</button>;

  const box = (title: React.ReactNode, children: React.ReactNode) => <div className="rounded-xl border border-slate-200 bg-white"><p className="flex items-center justify-between gap-3 border-b border-slate-100 px-3.5 py-2 text-[13px] font-semibold text-[#0b1f3a]">{title}</p>{children}</div>;
  const link = "inline-flex min-h-[44px] items-center text-[13.5px] font-semibold text-[#0f766e] hover:underline";
  const detail = (r: PayRow) => (
    <div className="space-y-3 bg-[#f8fafb] px-4 py-3.5 lg:px-5">
      <p className="text-[13.5px] text-slate-700"><b className="font-semibold text-[#0b1f3a]">{tt("howCalc")}</b> {basisText(r, L)}{r.calculated > 0 ? ` = ${money(r.calculated)}` : ""}</p>
      {r.flagSpecs.map((x) => flagText(x, L)).map((f) => <p key={f} className="rounded-lg border border-[#fcd38d] bg-[#fffbf3] px-3 py-1.5 text-[13px] text-[#92400e]">{f}</p>)}
      <div className="flex flex-wrap gap-x-5">
        <Link prefetch={false} href={profile(r, "pay")} className={link}>{!r.payType ? t("setRate") : t("tabPay")}</Link>
        {r.workerType === "employee" && <Link prefetch={false} href={profile(r, "ded")} className={link}>{t("tabDed")}</Link>}
        <Link prefetch={false} href={profile(r, "hist")} className={link}>{t("tabHist")}</Link>
      </div>
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        {r.days.length > 0 && box(<>{tt("hoursByDay")}<Link prefetch={false} href="/dashboard/jobs/timesheets" className="text-[#0f766e] hover:underline">{tt("timesheets")}</Link></>,
          <ul className="divide-y divide-slate-100">{r.days.map((d) => <li key={d.key} className="flex justify-between px-3.5 py-1.5 text-[13.5px]"><span className="text-slate-600">{dayText(d.key)}</span><span className="font-semibold tabular-nums">{hoursText(d.minutes)}</span></li>)}</ul>)}
        {r.jobs.length > 0 && box(tt("jobsFinished"), <ul className="divide-y divide-slate-100">{r.jobs.map((j) => (
          <li key={j.job_id}><Link prefetch={false} href={`/dashboard/jobs/${j.job_id}`} className="flex items-center justify-between gap-3 px-3.5 py-2 text-[13.5px] hover:bg-[#f6fbfa]">
            <span className="min-w-0"><span className="block truncate text-slate-700">{shortDate(j.when)} · {j.number} · {j.customer || tt("noCustomer")}{j.estimated ? ` · ${tt("noInvoiceYet")}` : ""}</span>
              {j.how && <span className="block truncate text-[12.5px] text-slate-600">{j.type ?? tt("noJobType")} · {howText(j.howSpec, L) || j.how}{j.byType ? "" : ` ${tt("generalRate")}`}{j.crew ? ` · ${tt("inCrew")}` : ""}</span>}</span>
            {(r.payType === "per_job" || r.payType === "percent") && <span className="shrink-0 font-semibold tabular-nums">{money(j.cost)}</span>}</Link></li>))}</ul>)}
        {r.withheld + r.damages > 0 && r.due.gross > 0 && box(t("leftToPayNow"), <div className="px-3.5 py-1 text-[13.5px]">
          {([[tt("gross"), r.due.gross, false], ...r.due.items.map((i) => [`${i.name}${i.kind === "percent" ? ` ${i.rate}%` : ""}`, i.amount, true]), ...r.due.damageLines.map((i) => [tt("damage", { name: i.name }), i.amount, true]), [tt("net"), r.due.net, false]] as [string, number, boolean][])
            .map(([a, v, neg], i) => <div key={i} className="flex justify-between gap-3 border-t border-slate-100 py-1.5 first:border-t-0"><span className="min-w-0 truncate text-slate-700">{a}</span><b className={`font-semibold tabular-nums ${neg ? "text-[#be123c]" : ""}`}>{neg ? "−" : ""}{money(v)}</b></div>)}</div>)}
      </div>
      {(charges[r.user_id] ?? []).length > 0 && <SupplyChargesBox list={charges[r.user_id]} money={money} />}
      {r.payments.length > 0 && box(tt("paymentsPeriod"), <ul className="divide-y divide-slate-100">{r.payments.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-x-3 px-3.5 py-1 text-[13.5px]"><b className="font-semibold tabular-nums text-[#15803d]">{money(p.amount)}</b>
          {p.gross != null && Number(p.gross) > Number(p.amount) + 0.004 && <span className="tabular-nums text-slate-600">{tt("payLine", { gross: money(p.gross), kept: money(money2(Number(p.gross) - Number(p.amount))) })}</span>}
          <span className="min-w-0 flex-1 truncate text-slate-600">{dayText(String(p.paid_on).slice(0, 10))}{p.payment_mode ? ` · ${fx.pay(p.payment_mode)}` : ""}{p.reference ? ` · ${p.reference}` : ""}{p.created_by_name ? ` · ${tt("by", { name: p.created_by_name })}` : ""}{p.period_from !== range.from || p.period_to !== range.to ? ` · ${tt("forSpan", { span: fx.span(p.period_from, p.period_to) })}` : ""}</span>
          <button type="button" onClick={() => undo(p)} className="h-11 rounded-lg px-2 text-[13px] font-semibold text-[#be123c] hover:bg-[#fff1f2]">{tt("undo")}</button></li>))}</ul>)}
      {(r.status === "paid" || r.status === "none" || crossed(r)) && <button type="button" onClick={() => setPay(r)} className={link}>{r.status === "paid" || crossed(r) ? tt("addAnother") : tt("byHand")}</button>}
    </div>
  );

  const th = "px-3 py-2.5 text-[12.5px] font-semibold text-slate-600 first:pl-5 last:pr-5", td = "px-3 py-2 first:pl-5 last:pr-5";
  const people = (title: string, hint: string, list: PayRow[], sub: boolean) => list.length > 0 && (
    <section className={`${card} overflow-hidden`}>
      <h2 className="px-4 pb-2.5 pt-4 text-[15px] font-semibold lg:px-5">{title} <span className="block pt-0.5 text-[13px] font-normal text-slate-600 lg:inline lg:pl-1.5 lg:pt-0">{hint}</span></h2>
      <table className="hidden w-full table-fixed text-[14px] tabular-nums lg:table">
        <thead><tr className="bg-[#fafbfc]"><th className={`${th} w-[23%] text-left`}>{tl("person")}</th><th className={`${th} text-left`}>{t("howPaid")}</th>{!sub && <><th className={`${th} w-[11%] text-right`}>{tl("gross")}</th><th className={`${th} w-[11%] text-right`}>{tl("withheld")}</th></>}<th className={`${th} w-[11%] text-right`}>{sub ? t("subPay") : tl("net")}</th><th className={`${th} w-[11.5%] text-right`}>{t(sub ? "paidY" : "grossY", { y: String(thisYear) })}</th><th className={`${th} w-[13.5rem] text-right`}>{tt("status")}</th></tr></thead>
        {list.map((r) => { const on = openId === r.user_id; return (
          <tbody key={r.user_id}>
            <tr onClick={() => setOpenId(on ? null : r.user_id)} className={`h-[52px] cursor-pointer border-t border-slate-100 transition-colors hover:bg-[#f6fbfa] ${on ? "bg-[#f8fafb]" : ""}`}>
              <td className={td}><button type="button" aria-expanded={on} className="flex w-full min-w-0 items-center gap-2.5 text-left"><Who r={r} size={30} /><span className="min-w-0"><b className="block truncate font-semibold">{r.name}</b>{r.crew && <span className="block truncate text-[12.5px] text-slate-600">{t("noApp", { crew: r.crew })}</span>}</span></button></td>
              <td className={`${td} leading-snug text-slate-700`}>{r.calculated > 0 ? basisText(r, L) : rateText(r, L)}{r.flagSpecs.length > 0 && <span className="text-[#b45309]"> · {tt("notes", { n: r.flagSpecs.length })}</span>}</td>
              {!sub && <><td className={`${td} text-right`}>{money(money2(r.net + r.withheld + r.damages))}</td><td className={`${td} text-right ${r.withheld + r.damages > 0 ? "text-[#be123c]" : "text-slate-600"}`}>{r.withheld + r.damages > 0 ? `−${money(money2(r.withheld + r.damages))}` : "—"}</td></>}
              <td className={`${td} text-right font-bold`}>{money(r.net)}</td><td className={`${td} text-right text-slate-600`}>{money(yearOf(r.user_id))}</td>
              <td className={td}><span className="flex items-center justify-end gap-3">{state(r)}<Chevron open={on} /></span></td></tr>
            {on && <tr><td colSpan={sub ? 5 : 7} className="p-0">{detail(r)}</td></tr>}
          </tbody>); })}
      </table>
      <ul className="lg:hidden">{list.map((r) => { const on = openId === r.user_id; return (
        <li key={r.user_id} className="border-t border-slate-100">
          <button type="button" aria-expanded={on} onClick={() => setOpenId(on ? null : r.user_id)} className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left"><Who r={r} size={36} />
            <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{r.name}</b><span className="block text-[12.5px] text-slate-600">{r.minutes > 0 && r.payType === "hourly" ? `${hoursOf(r.minutes)} h` : r.jobCount && r.payType !== "salary" ? t("nJobs", { n: r.jobCount }) : rateText(r, L)}{r.flagSpecs.length > 0 && <span className="text-[#b45309]"> · {tt("notes", { n: r.flagSpecs.length })}</span>}</span></span>
            <span className="text-right tabular-nums"><b className="block font-bold">{money(r.net)}</b>{r.withheld + r.damages > 0 ? <span className="block text-[12.5px] text-slate-600">{tt("ofGross", { amt: money(money2(r.net + r.withheld + r.damages)) })}</span> : null}{r.status === "paid" && <span className="block text-[12.5px] font-semibold text-[#15803d]">{tt("paid")}</span>}</span></button>
          {on && <>{r.status !== "paid" && <div className="bg-[#f8fafb] px-4 pt-3">{state(r)}</div>}{detail(r)}</>}
        </li>); })}</ul>
    </section>
  );
  const runs = (history?.runs ?? []).filter((r) => person === "all" || r.who.some((w) => w.u === person));
  const runAmt = (r: PayYear["runs"][number]) => (person === "all" ? money2(r.net + r.subs) : money2(r.who.filter((w) => w.u === person).reduce((a, w) => a + w.net, 0)));
  const years = Array.from(new Set([thisYear, historyYear, ...(history?.years ?? [])])).sort((a, b) => b - a);
  const runState = (r: PayYear["runs"][number]) => <b className={`font-semibold ${r.partial ? "text-[#b45309]" : "text-[#15803d]"}`}>{r.partial ? t("partial") : t("paidRun")}</b>;
  const kpi = (k: string, v: React.ReactNode, h: string) => <div className="hidden lg:block"><span className="text-[13px] text-slate-600">{k}</span><b className="block text-[19px] font-semibold tabular-nums">{v}</b><span className="text-[13px] text-slate-600">{h}</span></div>;
  const line = (k: string, v: React.ReactNode, strong = false) => <div className={`flex justify-between border-t border-slate-100 py-2 lg:hidden ${strong ? "font-semibold" : ""}`}><span>{k}</span><b className="font-semibold tabular-nums">{v}</b></div>;
  const yr = (k: string, v: number, neg = false) => <div><b className={`block text-[16.5px] font-semibold tabular-nums ${neg && v > 0 ? "text-[#be123c]" : ""}`}>{neg && v > 0 ? "−" : ""}{money(v)}</b><span className="text-[13px] text-slate-600">{k}</span></div>;
  const arrow = (k: -1 | 1) => <button type="button" aria-label={t(k < 0 ? "prev" : "nextP")} disabled={pending} onClick={() => go({ pay: step(k) })} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-[#e9f7f4] hover:text-[#0f766e]"><svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={k < 0 ? "M12.5 5l-5 5 5 5" : "M7.5 5l5 5-5 5"} /></svg></button>;
  const owed = money2(unpaid.reduce((a, r) => a + r.balance, 0));

  return (
    <div className={`min-h-[calc(100dvh-4rem)] space-y-3 bg-[#f4f6f8] px-3 pb-24 pt-3.5 text-[14px] text-[#0b1f3a] transition-opacity lg:space-y-4 lg:px-6 lg:pb-8 lg:pt-5 ${pending ? "opacity-60" : ""}`}>
      <div className="hidden flex-wrap items-center gap-2.5 lg:flex">
        <div className="mr-auto"><h1 className="text-[21px] font-semibold tracking-tight">{tl("title")}</h1><p className="text-[13px] text-slate-600">{t("onlyYou")}</p></div>
        <button type="button" onClick={() => setWin("reports")} className={`${ghostBtn} !h-11`}>{t("reports")}</button>
        <button type="button" onClick={() => setWin("settings")} className={`${ghostBtn} !h-11`}>{t("settings")}</button>
        <button type="button" onClick={() => setWin("run")} className={`${tealBtn} !h-11 !px-5`}>{t("runTitle")}</button>
      </div>
      {note && <p role="status" className="rounded-xl border border-[#b7e4c7] bg-[#f0fbf4] px-4 py-2.5 text-[13.5px] font-medium text-[#15803d]">{note}</p>}
      {fail && <p role="alert" className="rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-2.5 text-[13.5px] text-[#be123c]">{fail}</p>}
      {error && <p role="alert" className="rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-2.5 text-[13.5px] text-[#be123c]">{tt("cantLoad")}</p>}
      {!set && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#fcd38d] bg-[#fffbf3] px-4 py-2.5 text-[13.5px] text-[#92400e]"><span className="min-w-[14rem] flex-1">{t("setupMsg")}</span><button type="button" onClick={() => setWin("settings")} className={`${ghostBtn} !h-11`}>{t("setupBtn")}</button></div>}

      <section className={`${card} px-4 py-3.5 lg:grid lg:grid-cols-[1.9fr_1.4fr_repeat(3,1fr)] lg:gap-4 lg:px-5 lg:py-4`}>
        <div className="flex items-center gap-1"><div className="min-w-0 flex-1"><span className="text-[13px] text-slate-600">{set ? t(left < 0 ? "payDay" : "nextPay") : t("lastPeriod")}</span>
          <b className="block text-[19px] font-semibold leading-snug">{set ? bigDay : span}</b>
          {set && <span className="block text-[13px] text-slate-600">{t("periodIs", { span })} · {left > 0 ? t("inDays", { n: left }) : left === 0 ? t("isToday") : t("wasDays", { n: -left })}</span>}</div>{arrow(-1)}{arrow(1)}</div>
        {kpi(t("owedTeam"), money(owed), t("afterDed"))}{kpi(tt("directEmployees"), emp.length, t("direct"))}{kpi(tt("subcontractors"), subs.length, "1099")}{kpi(t("offs"), offs.length, offs[0] ? `${offs[0].name.split(" ")[0]}, ${fx.fmtD(offs[0].day)}` : t("none"))}
        <div className="mt-2.5 lg:hidden">{line(t("owedTeam"), money(owed), true)}{line(tt("directEmployees"), emp.length)}{line(tt("subcontractors"), subs.length)}{line(t("offs"), offs.length)}
          <button type="button" onClick={() => setWin("run")} className={`${tealBtn} mt-2 !h-12 w-full justify-center`}>{t("runTitle")}</button>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5"><button type="button" onClick={() => setWin("reports")} className={`${ghostBtn} !h-11 justify-center`}>{t("reports")}</button><button type="button" onClick={() => setWin("settings")} className={`${ghostBtn} !h-11 justify-center`}>{t("settings")}</button></div></div>
      </section>

      {year && <section className={`${card} px-4 py-3.5 lg:px-5`}><h2 className="mb-2 text-[15px] font-semibold">{t("yearTotal", { y: String(year.year) })}</h2>
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">{yr(t("yGross"), year.totals.gross)}{yr(tl("withheld"), money2(year.totals.withheld + year.totals.damages), true)}{yr(t("yNet"), year.totals.net)}{yr(t("employer"), year.totals.employer)}{yr(t("ySubs"), year.totals.subs)}</div></section>}

      {!timeReady && <p className="rounded-xl border border-[#fcd38d] bg-[#fffbf3] px-4 py-2.5 text-[13.5px] text-[#92400e]">{t("noTime")}</p>}
      {(tot?.noRate ?? 0) > 0 && rows.some((r) => !r.payType && (r.minutes > 0 || r.jobCount > 0)) && <p className="rounded-xl border border-[#fcd38d] bg-[#fffbf3] px-4 py-2.5 text-[13.5px] text-[#92400e]">{tt("noRateWarn", { n: rows.filter((r) => !r.payType && (r.minutes > 0 || r.jobCount > 0)).length })}</p>}
      {unpaid.length > 1 && <div className="flex lg:justify-end"><button type="button" onClick={() => setPay("all")} className={`${ghostBtn} !h-11 w-full justify-center lg:w-auto`}>{tt("markAll", { amt: money(owed) })}</button></div>}
      {people(tt("directEmployees"), span, emp, false)}
      {people(t("subs1099"), t("subsHint"), subs, true)}
      {payroll && !rows.length && <section className={`${card} px-5 py-9 text-center`}><p className="font-semibold">{t("nobodyYet")}</p><p className="mx-auto mt-1 max-w-md text-[13.5px] text-slate-600">{tt("emptyText")}</p></section>}

      <div className={`flex flex-col gap-3 lg:grid lg:items-start lg:gap-4 ${liabilities.length ? "lg:grid-cols-[minmax(0,1fr)_370px]" : ""}`}>
        <section className={`${card} order-2 overflow-hidden lg:order-none`}>
          <div className="flex flex-wrap items-center gap-2.5 px-4 pb-3 pt-3.5 lg:px-5"><h2 className="mr-auto w-full text-[15px] font-semibold sm:w-auto">{t("history")}</h2>
            <div className="min-w-0 flex-1 sm:w-[13rem] sm:flex-none"><SelectMenu ariaLabel={t("person")} value={person} onChange={setPerson} options={[{ value: "all", label: t("allPeople") }, ...(history?.people ?? []).map((p) => ({ value: p.user_id, label: p.name })).sort((a, b) => a.label.localeCompare(b.label))]} /></div>
            <div className="w-[6.5rem]"><SelectMenu ariaLabel={t("year")} value={String(historyYear)} onChange={(y) => { setPerson("all"); go({ pay: payDay, y }); }} options={years.map((y) => ({ value: String(y), label: String(y) }))} /></div></div>
          {!runs.length ? <p className="border-t border-slate-100 px-5 py-7 text-center text-[13.5px] text-slate-600">{t("noHistory", { y: String(historyYear) })}</p> : <>
            <table className="hidden w-full text-[14px] tabular-nums lg:table"><thead><tr className="bg-[#fafbfc]"><th className={`${th} text-left`}>{t("period")}</th><th className={`${th} text-left`}>{tt("datePaid")}</th><th className={`${th} text-left`}>{t("type")}</th><th className={`${th} text-right`}>{t("totalPaid")}</th><th className={`${th} text-left`}>{tt("status")}</th></tr></thead>
              <tbody>{runs.map((r) => <tr key={r.key} onClick={() => router.push(`/dashboard/team/payroll/${encodeURIComponent(r.key)}`)} className="h-[46px] cursor-pointer border-t border-slate-100 transition-colors hover:bg-[#f6fbfa]">
                <td className={td}><Link prefetch={false} href={`/dashboard/team/payroll/${encodeURIComponent(r.key)}`} className="font-semibold">{fx.spanShort(r.from, r.to)}</Link></td><td className={td}>{fx.fmtD(r.paid_on)}</td><td className={`${td} text-slate-700`}>{t(`k_${r.kind}`)}</td><td className={`${td} text-right font-bold`}>{money(runAmt(r))}</td><td className={td}>{runState(r)}</td></tr>)}</tbody></table>
            <ul className="lg:hidden">{runs.map((r) => <li key={r.key} className="border-t border-slate-100"><Link prefetch={false} href={`/dashboard/team/payroll/${encodeURIComponent(r.key)}`} className="flex items-center justify-between gap-3 px-4 py-2.5"><span><b className="block font-semibold">{fx.spanShort(r.from, r.to)}</b><span className="block text-[12.5px] text-slate-600">{t(`k_${r.kind}`)} · {fx.fmtD(r.paid_on)}</span></span><span className="text-right"><b className="block font-semibold tabular-nums">{money(runAmt(r))}</b><span className="block text-[12.5px]">{runState(r)}</span></span></Link></li>)}</ul></>}
        </section>
        <LiabilitiesCard companyId={co.id} list={liabilities} today={today} onDone={refresh} className="order-1 lg:order-none" />
      </div>
      <p className="text-[13px] text-slate-600">{t("disclaimer")}</p>

      {win === "run" && <RunWizard companyId={co.id} settings={settings} start={{ from: range.from, to: range.to, paidOn: set ? payDay : today }} onClose={() => setWin(null)} onDone={(_, sent) => refresh([t("runDone"), sent].filter(Boolean).join(" "))} />}
      {win === "settings" && <PayrollSettingsWindow companyId={co.id} settings={settings} today={today} onClose={() => setWin(null)} onDone={(m) => { refresh(m); go({}); }} />}
      {win === "reports" && <PayrollReports co={co} today={today} people={(history?.people ?? []).map((p) => ({ id: p.user_id, name: p.name }))} onClose={() => setWin(null)} onExport={() => { setWin(null); setExportOpen(true); }}
        onSheet={payroll ? () => { setWin(null); setPdf(payrollPdf(payroll, { company: co.name, range: fx.span(range.from, range.to), by: by || tt("theManager") }, L, fx.pay)); } : undefined} />}
      {pay && <PayDialog companyId={co.id} range={range} payDay={today} target={pay === "all" ? unpaid : [pay]} all={pay === "all"} deductions={deductions} ssOf={ssOf} onClose={() => setPay(null)} onDone={refresh} />}
      {pdf && <PdfViewer doc={pdf} onClose={() => setPdf(null)} />}
      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} initialModule="Payroll" defaultScope="view" view={{ module: "Payroll", label: fx.span(range.from, range.to), ids: rows.map((r) => r.user_id), columns: [], range }} />
    </div>
  );
}
