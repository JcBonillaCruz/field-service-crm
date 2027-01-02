"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { FinRange } from "@/lib/finance-period";
import type { Deduction } from "@/lib/deductions";
import { Due, dueFor, money2, partOf } from "@/lib/payroll-net";
import { PayRow, basisText, hoursOf } from "@/lib/payroll";
import FloatModal from "@/components/ui/FloatModal";
import { WinHead } from "@/components/ui/WindowKit";
import MoneyInput from "@/components/ui/MoneyInput";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import { usePayTx } from "@/components/finances/usePayTx";
import { ghostBtn, tealBtn } from "@/components/finances/FinBits";

// Lo que se guarda de un pago. La base revisa que bruto − descuentos − daños = neto.
export const payBody = (r: PayRow, due: Due, range: Pick<FinRange, "from" | "to">, x: { date: string; mode: string; ref: string; notes: string }) => ({
  user_id: r.user_id, name: r.name, from: range.from, to: range.to, pay_type: r.payType ?? "", rate: r.rate,
  hours: hoursOf(r.minutes), overtime_hours: hoursOf(r.otMinutes), jobs: r.jobCount, calculated: r.calculated, covered: r.covered,
  gross: due.gross, amount: due.net, deductions: due.items, damages: due.damageLines, paid_on: x.date, mode: x.mode, reference: x.ref, notes: x.notes,
});

// Paso N.1a · Marcar como pagado: propone el NETO (bruto − descuentos − daños) y queda Pagado sin deuda.
// Si se paga menos, queda Parcial y todo va en proporción. Una persona o todas las que faltan.
export default function PayDialog({ companyId, range, today, target, all, deductions, onClose, onDone }: {
  companyId: string; range: FinRange; today: string; target: PayRow[]; all: boolean; deductions: Record<string, Deduction[]>; onClose: () => void; onDone: (msg: string) => void;
}) {
  const { t, fx, L, money, err } = usePayTx();
  const one = target[0];
  const byHand = !all && one.due.gross <= 0; // sin tarifa, o ya pagado: se escribe el bruto a mano
  const total = money2(target.reduce((a, r) => a + r.due.net, 0));
  const [gross, setGross] = useState(0);
  const full: Due = byHand
    ? dueFor({ calculated: money2(one.covered + gross), deductions: one.workerType === "employee" ? deductions[one.user_id] ?? [] : [], charges: [], paid: one.payments })
    : one.due;
  const [amount, setAmount] = useState(one.due.net);
  const due = all ? full : byHand ? full : partOf(full, amount);
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState("Check");
  const [ref, setRef] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!all && byHand && gross <= 0) return setError(t("eAmount"));
    if (!all && !byHand && full.net > 0 && amount <= 0) return setError(t("eAmount"));
    if (!all && !byHand && amount > full.net + 0.004) return setError(t("eOver", { amt: money(full.net) }));
    if (!date) return setError(t("eDate"));
    setBusy(true); setError("");
    const x = { date, mode, ref, notes };
    const { error: e } = await createClient().rpc("payroll_pay_many", { p_company: companyId, p_people: all ? target.map((r) => payBody(r, r.due, range, x)) : [payBody(one, due, range, x)] });
    setBusy(false);
    if (e) return setError(err(e));
    onDone(all ? t("allDone", { n: target.length }) : t("oneDone", { name: one.name }));
  }

  const lbl = "mb-1 block text-[12.5px] text-slate-600";
  const inp = "h-11 w-full rounded-lg border border-[#cbd5df] bg-white px-3 text-[14px] text-[#0b1f3a] outline-none placeholder:text-slate-400 focus:border-[#0f766e]";
  const line = (k: string, a: string, v: number, minus = false) => (
    <div key={k} className="flex justify-between gap-3 border-t border-slate-100 py-2 first:border-t-0"><span className="min-w-0 truncate text-slate-700">{a}</span>
      <b className={`shrink-0 font-semibold tabular-nums ${minus ? "text-[#be123c]" : "text-[#0b1f3a]"}`}>{minus ? "−" : ""}{money(v)}</b></div>
  );
  const keep = money2(due.withheld);
  const partial = !all && !byHand && amount < full.net - 0.004;
  return (
    <FloatModal open onClose={() => { if (!busy) onClose(); }} label={t("markPaid")} width={560}>
      <WinHead title={all ? t("markN", { n: target.length }) : t("payName", { name: one.name })} onClose={() => { if (!busy) onClose(); }} />
      <div className="bp-scroll min-h-0 flex-1 space-y-3.5 overflow-y-auto bg-[#f6f7f9] px-5 py-4 text-[14px] md:px-7">
        <p className="text-[13px] text-slate-600">{fx.span(range.from, range.to)}{!all && ` · ${basisText(one, L)}`}</p>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2">
          {all ? target.map((r) => (
            <div key={r.user_id} className="flex items-center justify-between gap-3 border-t border-slate-100 py-2 first:border-t-0">
              <span className="min-w-0"><span className="block truncate font-semibold text-[#0b1f3a]">{r.name}</span>{r.due.gross > r.due.net + 0.004 && <span className="block text-[12.5px] text-slate-600">{t("ofGross", { amt: money(r.due.gross) })}</span>}</span>
              <b className="font-semibold tabular-nums text-[#0b1f3a]">{money(r.due.net)}</b></div>
          )) : <>
            {byHand ? <div className="flex items-center justify-between gap-3 py-1.5"><span>{t("gross")}</span><MoneyInput value={gross} onChange={setGross} ariaLabel={t("gross")} left className="!h-11 font-bold" wrapClassName="w-[9rem]" /></div>
              : line("g", one.payments.length ? t("grossLeft") : t("gross"), full.gross)}
            {full.items.map((i) => line(i.code + i.name, `${i.name}${i.kind === "percent" ? ` ${i.rate}%` : ""}`, i.amount, true))}
            {full.damageLines.map((i, k) => line(`d${k}`, t("damage", { name: i.name }), i.amount, true))}
          </>}
          <div className="flex justify-between gap-3 border-t border-slate-100 py-2.5 text-[17px] font-bold text-[#0b1f3a]"><span>{all ? t("totalNet") : t("net")}</span><span className="tabular-nums">{money(all ? total : full.net)}</span></div>
        </div>
        <div className="flex flex-wrap gap-3">
          {!all && !byHand && <div><span className={lbl}>{t("youPay")}</span><MoneyInput value={amount} onChange={setAmount} ariaLabel={t("youPay")} left className="!h-11 !text-[15px] font-bold" wrapClassName="w-[9rem]" /></div>}
          <div className="w-[9.5rem]"><span className={lbl}>{t("datePaid")}</span><DatePicker value={date} onChange={setDate} /></div>
          <div className="w-[11rem]"><span className={lbl}>{t("paidWith")}</span><SelectMenu ariaLabel={t("paidWith")} value={mode} onChange={setMode} options={fx.payModes} /></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className={lbl}>{t("reference")}</span><input value={ref} onChange={(e) => setRef(e.target.value)} placeholder={t("refPh")} className={inp} /></label>
          <label><span className={lbl}>{t("note")}</span><input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("optional")} className={inp} /></label>
        </div>
        <p className="text-[13px] leading-relaxed text-slate-700">
          {all ? t("explainAll") : partial ? t("explainPart", { left: money(money2(full.net - amount)) }) : due.gross > 0 ? t("explain", { kept: keep > 0 ? money(keep) : "none", cost: money(money2(due.gross - due.damages)) }) : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5 border-t border-[#dfe6ed] bg-white px-5 py-3 md:px-7">
        {error && <p role="alert" className="w-full text-[13.5px] font-medium text-[#b91c30]">{error}</p>}
        <span className="hidden flex-1 sm:block" />
        <button type="button" onClick={onClose} disabled={busy} className={`${ghostBtn} !h-11 flex-1 justify-center sm:flex-none`}>{t("cancel")}</button>
        <button type="button" onClick={save} disabled={busy} className={`${tealBtn} !h-11 flex-[1.6] justify-center whitespace-nowrap sm:flex-none`}>{busy ? t("saving") : t("markBtn", { amt: money(all ? total : due.net) })}</button>
      </div>
    </FloatModal>
  );
}
