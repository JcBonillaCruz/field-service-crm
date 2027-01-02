"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import type { PdfDoc } from "@/lib/report-pdf";
import { SavedPay, grossPaid } from "@/lib/payroll-settings";
import { detailPdf } from "@/lib/payroll-pdf";
import { money2 } from "@/lib/payroll-net";
import type { TeamMember } from "@/lib/jobs";
import PdfViewer from "@/components/ui/PdfViewer";
import { card, ghostBtn, tealBtn } from "@/components/finances/FinBits";
import { Row, White } from "@/components/team/payroll/PayWindow";
import { Who, sendReceipts } from "@/components/team/payroll/RunWizard";
import ReceiptButtons from "@/components/team/payroll/ReceiptButtons";
import { usePayTx } from "@/components/team/payroll/usePayTx";
import { CoInfo, useDocL } from "@/components/team/payroll/useDocL";

// Paso N.1b · Una nómina ya pagada, tal como se guardó: totales, cada persona con su cuenta y su recibo, enviar y deshacer
export default function RunDetail({ co, pays, team, partial }: { co: CoInfo; pays: SavedPay[]; team: TeamMember[]; partial: boolean }) {
  const t = useTranslations("payHome"), L = useDocL(co), router = useRouter();
  const { t: tp, tl, fx, money, err } = usePayTx();
  const [open, setOpen] = useState<string | null>(pays.length === 1 ? pays[0].id : null);
  const [msg, setMsg] = useState(""), [fail, setFail] = useState(""), [busy, setBusy] = useState(false), [doc, setDoc] = useState<PdfDoc | null>(null);
  const p0 = pays[0], sub = (p: SavedPay) => p.worker_type === "subcontractor";
  const emp = pays.filter((p) => !sub(p)), subs = pays.filter(sub);
  const s = (f: (p: SavedPay) => number, l = pays) => money2(l.reduce((a, p) => a + f(p), 0));
  const who = (p: SavedPay) => ({ name: p.person_name, member: team.find((m) => m.user_id === p.user_id) ?? null });
  const label = `${t(`k_${p0.kind}`)} · ${t("paidOnX", { d: fx.fmtD(p0.paid_on) })}${p0.payment_mode ? ` · ${fx.pay(p0.payment_mode)}` : ""}`;

  async function undo(list: SavedPay[]) {
    const one = list.length === 1 && pays.length > 1;
    if (!(await askConfirm({ title: one ? tp("undoTitle", { amt: money(list[0].amount), name: list[0].person_name }) : t("undoRunQ"), message: one ? tp("undoMsgDed") : t("undoRunMsg"), confirmLabel: tp("undo"), tone: "danger" }))) return;
    setBusy(true); setFail("");
    const { error } = await createClient().rpc("payroll_undo", { p_company: co.id, p_payments: list.map((p) => p.id) });
    setBusy(false);
    if (error) return setFail(err(error));
    if (one) { setMsg(tp("removed")); router.refresh(); } else { router.push("/dashboard/team/payroll"); router.refresh(); }
  }
  async function mail() { setBusy(true); setMsg(await sendReceipts(pays.map((p) => p.id), t as never)); setBusy(false); }
  const person = (p: SavedPay) => {
    const on = open === p.id, less = money2(grossPaid(p) - p.amount);
    return (
      <li key={p.id} className="border-t border-slate-100 first:border-t-0">
        <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : p.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[#f6fbfa] lg:px-5">
          <Who r={who(p)} size={34} /><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{p.person_name}</b><span className="block text-[12.5px] text-slate-600">{sub(p) ? tl("subcontractor") : less > 0 ? t("grossLess", { g: money(grossPaid(p)), d: money(less) }) : tl("employee")}</span></span>
          <b className="font-bold tabular-nums">{money(p.amount)}</b>
          <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${on ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7.5 5l5 5-5 5" /></svg>
        </button>
        {on && (
          <div className="bg-[#f8fafb] px-4 pb-3 pt-1 lg:px-5"><div className="max-w-[30rem]">
            <Row a={tp("gross")} v={money(grossPaid(p))} sub={[p.hours > 0 ? `${p.hours} h` : "", p.jobs > 0 ? t("nJobs", { n: p.jobs }) : "", p.bonus > 0 ? t("withBonus", { amt: money(p.bonus) }) : ""].filter(Boolean).join(" · ")} />
            {(p.deductions ?? []).map((d, i) => <Row key={i} a={`${d.name}${d.kind === "percent" ? ` ${d.rate}%` : ""}`} v={`−${money(d.amount)}`} neg />)}
            {(p.damage_lines ?? []).map((d, i) => <Row key={`d${i}`} a={tp("damage", { name: d.name })} v={`−${money(d.amount)}`} neg />)}
            <Row a={tp("net")} v={money(p.amount)} big />
            {(p.employer_items ?? []).map((d, i) => <Row key={`e${i}`} a={t("coPays", { name: d.name })} v={money(d.amount)} />)}
            {p.notes && <p className="py-1 text-[13px] text-slate-600">{p.notes}</p>}
          </div>
            <div className="mt-1 flex flex-wrap items-center gap-1"><ReceiptButtons co={co} pay={p} onMsg={setMsg} />{pays.length > 1 && <button type="button" disabled={busy} onClick={() => undo([p])} className="h-11 rounded-lg px-2 text-[13.5px] font-semibold text-[#be123c] hover:bg-[#fff1f2]">{tp("undo")}</button>}</div>
          </div>
        )}
      </li>
    );
  };
  const big = (k: string, v: number, neg = false) => <div><b className={`block text-[17px] font-semibold tabular-nums ${neg && v > 0 ? "text-[#be123c]" : "text-[#0b1f3a]"}`}>{neg && v > 0 ? "−" : ""}{money(v)}</b><span className="text-[12.5px] text-slate-600">{k}</span></div>;
  return (
    <div className="min-h-[calc(100dvh-4rem)] space-y-4 bg-[#f4f6f8] px-3 pb-24 pt-4 text-[14px] text-[#0b1f3a] lg:px-6 lg:pb-8 lg:pt-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="mr-auto min-w-0"><Link prefetch={false} href="/dashboard/team/payroll" className="inline-flex min-h-[32px] items-center text-[13px] font-semibold text-[#0f766e] hover:underline">‹ {tl("title")}</Link>
          <h1 className="text-[19px] font-semibold tracking-tight lg:text-[21px]">{t("runOf", { span: fx.span(p0.period_from, p0.period_to) })}</h1>
          <p className="text-[13px] text-slate-600">{label} · <b className={`font-semibold ${partial ? "text-[#b45309]" : "text-[#15803d]"}`}>{partial ? t("partial") : t("paidRun")}</b></p></div>
        <button type="button" disabled={busy} onClick={() => undo(pays)} className={`${ghostBtn} !h-11`}>{tp("undo")}</button>
        <button type="button" disabled={busy} onClick={mail} className={`${ghostBtn} !h-11 whitespace-nowrap`}>{busy ? t("sending") : t("sendAll")}</button>
        <button type="button" onClick={() => setDoc(detailPdf(pays, L.t("period", { a: L.date(p0.period_from), b: L.date(p0.period_to) }), L))} className={`${tealBtn} !h-11 whitespace-nowrap`}>{t("printReport")}</button>
      </div>
      {msg && <p role="status" className="rounded-xl border border-[#b7e4c7] bg-[#f0fbf4] px-4 py-2.5 text-[13.5px] font-medium text-[#15803d]">{msg}</p>}
      {fail && <p role="alert" className="rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-2.5 text-[13.5px] text-[#be123c]">{fail}</p>}
      <White className="grid grid-cols-2 gap-4 lg:grid-cols-5">{big(t("teamGot"), s((p) => p.amount))}{big(tl("withheld"), s((p) => p.withheld), true)}{big(t("employer"), s((p) => p.employer))}{big(t("dmgCharged"), s((p) => p.damages))}{big(t("totalCost"), s((p) => grossPaid(p) - p.damages + p.employer))}</White>
      {emp.length > 0 && <section className={`${card} overflow-hidden`}><h2 className="px-4 pb-1 pt-3 text-[15px] font-semibold lg:px-5">{tp("directEmployees")}</h2><ul>{emp.map(person)}</ul></section>}
      {subs.length > 0 && <section className={`${card} overflow-hidden`}><h2 className="px-4 pb-1 pt-3 text-[15px] font-semibold lg:px-5">{t("subs1099")}</h2><ul>{subs.map(person)}</ul></section>}
      <p className="text-[12.5px] text-slate-600">{t("frozen")} {t("disclaimer")}</p>
      {doc && <PdfViewer doc={doc} onClose={() => setDoc(null)} />}
    </div>
  );
}
