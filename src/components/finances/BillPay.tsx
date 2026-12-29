"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { r2 } from "@/lib/finance-period";
import { useFinTx } from "@/i18n/useFinTx";
import type { Bill } from "@/lib/financing";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import { ghostBtn, tealBtn } from "@/components/finances/FinBits";

// Paso F.1 · Anotar un pago (cuota de financiamiento o gasto fijo manual) sin salir de Gastos
export default function BillPay({ bill, today, onClose, onDone }: { bill: Bill; today: string; onClose: () => void; onDone: (msg: string, date: string) => void }) {
  const t = useTranslations("bills");
  const fx = useFinTx();
  const [amount, setAmount] = useState(Number(bill.amount).toFixed(2));
  const [date, setDate] = useState(bill.due < today ? bill.due : today);
  const [who, setWho] = useState(bill.vendor ?? "");
  const [ref, setRef] = useState(""); // Paso F.3: número de la transferencia
  const [mode, setMode] = useState(bill.mode || "Bank Transfer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    const a = r2(Number(amount.replace(/[^0-9.]/g, "")));
    if (!a) return setError(t("eAmount"));
    if (!date) return setError(t("eDate"));
    if (bill.owed != null && a > bill.owed + 0.004) return setError(t("eOwed", { amt: fx.money(bill.owed) }));
    setBusy(true); setError("");
    const sb = createClient();
    const { error: e } = bill.kind === "fin"
      ? await sb.rpc("financing_pay", { p_purchase: bill.id, p_amount: a, p_paid_on: date, p_mode: mode, p_reference: ref, p_notes: "", p_vendor: who })
      : await sb.rpc("recurring_pay", { p_id: bill.id, p_due: bill.due, p_amount: a, p_paid_on: date, p_mode: mode });
    if (e) { setBusy(false); return setError(/ALREADY_PAID|PAID_OFF/.test(e.message) ? t("eAlready") : /NO_ACCESS/.test(e.message) ? t("eAccess") : t("eGeneric")); }
    onDone(t("paid", { amt: fx.money(a), name: bill.name }), date);
  }
  const lab = "mb-1 text-[12.5px] font-medium text-slate-500";
  return (
    <FloatModal open onClose={() => { if (!busy) onClose(); }} label={t("record")} width={420}>
      <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-5">
        <div className="min-w-0"><h2 className="truncate text-[17px] font-semibold text-[#0b1f3a]">{bill.name}</h2>
          <p className="text-[13px] text-slate-500">{t("dueOn", { date: fx.fmtD(bill.due) })}{bill.owed != null ? ` · ${t("owed", { amt: fx.money(bill.owed) })}` : ""}</p></div>
        <FloatClose onClick={() => { if (!busy) onClose(); }} label={t("cancel")} />
      </div>
      <div className="space-y-3 overflow-y-auto px-5 pb-3 pt-1">
        <div><p className={lab}>{t("amount")}</p>
          <div className="flex w-40 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 focus-within:border-[#0b1f3a] focus-within:bg-white">
            <span className="font-bold text-slate-400">$</span>
            <input inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} onFocus={(e) => e.target.select()} aria-label={t("amount")} className="min-w-0 flex-1 bg-transparent text-[15px] font-bold tabular-nums text-[#0b1f3a] focus:outline-none" />
          </div></div>
        <div className="grid grid-cols-2 gap-3">
          <div><p className={lab}>{t("date")}</p><DatePicker value={date} onChange={setDate} /></div>
          <div className="min-w-0"><p className={lab}>{t("mode")}</p><SelectMenu ariaLabel={t("mode")} value={mode} onChange={setMode} options={fx.payModes} /></div>
        </div>
        {bill.kind === "fin" && <div><p className={lab}>{t("who")}</p><input value={who} onChange={(e) => setWho(e.target.value)} aria-label={t("who")} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[15px] focus:border-[#0b1f3a] focus:bg-white focus:outline-none" /></div>}
        {bill.kind === "fin" && <div><p className={lab}>{t("ref")}</p><input value={ref} onChange={(e) => setRef(e.target.value)} aria-label={t("ref")} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[15px] focus:border-[#0b1f3a] focus:bg-white focus:outline-none" /></div>}
        <p className="text-[12.5px] text-slate-500">{t("goesTo", { cat: fx.cat(bill.category) })}</p>
        {error && <p role="alert" className="text-[13px] text-[#be123c]">{error}</p>}
      </div>
      <div className="flex justify-end gap-2 px-5 pb-5 pt-1">
        <button type="button" onClick={onClose} disabled={busy} className={ghostBtn}>{t("cancel")}</button>
        <button type="button" onClick={save} disabled={busy} className={tealBtn}>{busy ? t("saving") : t("record")}</button>
      </div>
    </FloatModal>
  );
}
