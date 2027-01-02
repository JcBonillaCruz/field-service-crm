"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { useTranslations } from "next-intl";
import { LiabGroup, LiabLine, Liability, groupLiabilities } from "@/lib/payroll-liabilities";
import FloatModal from "@/components/ui/FloatModal";
import { WinHead } from "@/components/ui/WindowKit";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import { usePayTx } from "@/components/team/payroll/usePayTx";
import { card, ghostBtn, tealBtn } from "@/components/finances/FinBits";

const KNOWN = ["ss", "medicare", "federal", "state"];
const sum = (l: { amount: number }[]) => Math.round(l.reduce((a, x) => a + x.amount, 0) * 100) / 100;

// Paso N.1a · "Impuestos y descuentos por pagar": lo retenido que todavía no se entrega, por nómina. Se marca cuando se pagó.
// No crea gasto: ese dinero ya está en el costo de la nómina.
export default function LiabilitiesCard({ companyId, list, today, onDone, className = "" }: { companyId: string; list: Liability[]; today: string; onDone: (msg: string) => void; className?: string }) {
  const t = useTranslations("payLiab");
  const { fx, money } = usePayTx();
  const [open, setOpen] = useState(false);
  const owed = useMemo(() => groupLiabilities(list.filter((x) => !x.settled_on)), [list]);
  const byLine = useMemo(() => {
    const m = new Map<string, LiabLine>();
    for (const g of owed) for (const l of g.lines) { const k = l.key.split("|")[0], x = m.get(k); m.set(k, x ? { ...x, amount: Math.round((x.amount + l.amount) * 100) / 100 } : { ...l }); }
    return Array.from(m.values());
  }, [owed]);
  if (!list.length) return null;
  const total = sum(owed);
  return (
    <section className={`${card} px-4 py-3.5 lg:px-5 ${className}`}>
      <h2 className="text-[15px] font-semibold text-[#0b1f3a]">{t("title")}</h2>
      <p className={`mt-0.5 text-[20px] font-bold tabular-nums ${total > 0 ? "text-[#be123c]" : "text-[#0b1f3a]"}`}>{money(total)}</p>
      <p className="mb-2 text-[12.5px] text-slate-600">{!owed.length ? t("allPaid") : owed.length === 1 ? t("from", { span: fx.span(owed[0].from, owed[0].to) }) : t("fromN", { n: owed.length })}</p>
      {byLine.map((l) => (
        <div key={l.key} className="flex justify-between gap-3 border-t border-slate-100 py-2 text-[14px] text-[#0b1f3a]"><span className="min-w-0 truncate">{KNOWN.includes(l.code) ? t(l.code as never) : l.name}</span><b className="font-semibold tabular-nums">{money(l.amount)}</b></div>
      ))}
      <button type="button" onClick={() => setOpen(true)} className={`${ghostBtn} mt-2 !h-11 w-full justify-center`}>{owed.length ? t("see") : t("seePaid")}</button>
      {open && <SettleWindow companyId={companyId} owed={owed} paid={groupLiabilities(list.filter((x) => x.settled_on))} today={today} onClose={() => setOpen(false)} onDone={(m) => { setOpen(false); onDone(m); }} />}
    </section>
  );
}

function SettleWindow({ companyId, owed, paid, today, onClose, onDone }: { companyId: string; owed: LiabGroup[]; paid: LiabGroup[]; today: string; onClose: () => void; onDone: (m: string) => void }) {
  const t = useTranslations("payLiab");
  const { t: tp, fx, money, err } = usePayTx();
  const [tab, setTab] = useState<"owed" | "paid">(owed.length ? "owed" : "paid");
  const [on, setOn] = useState<string[]>([]);
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState("Bank Transfer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = (g: LiabGroup, l: LiabLine) => `${g.key}/${l.key}`;
  const picked = owed.flatMap((g) => g.lines.filter((l) => on.includes(id(g, l))));
  const name = (l: LiabLine) => (KNOWN.includes(l.code) ? t(l.code as never) : l.name);
  const hint = (l: LiabLine) => (l.employer > 0 && l.employee > 0 ? t("both", { a: money(l.employee), b: money(l.employer) }) : l.employer > 0 ? t("employer") : t("employee"));
  async function settle(ids: string[], when: string | null) {
    setBusy(true); setError("");
    const { error: e } = await createClient().rpc("payroll_liabilities_settle", { p_company: companyId, p_ids: ids, p_on: when, p_mode: mode });
    setBusy(false);
    if (e) return setError(err(e));
    onDone(when ? t("done") : t("undone"));
  }
  async function undo(l: LiabLine) {
    if (await askConfirm({ title: t("undoQ", { name: name(l), amt: money(l.amount) }), message: t("undoMsg"), confirmLabel: tp("undo"), tone: "danger" })) settle(l.ids, null);
  }
  const groups = tab === "owed" ? owed : paid;
  return (
    <FloatModal open onClose={() => { if (!busy) onClose(); }} label={t("title")} width={600}>
      <WinHead title={t("title")} onClose={onClose} tabs={owed.length && paid.length ? [{ id: "owed" as const, label: t("tabOwed") }, { id: "paid" as const, label: t("tabPaid") }] : undefined} tab={tab} onTab={setTab} />
      <div className="bp-scroll min-h-0 flex-1 space-y-3.5 overflow-y-auto bg-[#f6f7f9] px-5 py-4 text-[14px] text-[#0b1f3a] md:px-7">
        {groups.map((g) => (
          <section key={g.key} className={`${card} px-4 py-3`}>
            <h3 className="font-semibold">{t("payrollOf", { span: fx.span(g.from, g.to) })}</h3>
            {g.lines.map((l) => tab === "owed" ? (
              <label key={l.key} className="mt-1 flex min-h-[48px] cursor-pointer items-center gap-3 border-t border-slate-100 py-1.5">
                <input type="checkbox" checked={on.includes(id(g, l))} onChange={() => setOn((o) => (o.includes(id(g, l)) ? o.filter((x) => x !== id(g, l)) : [...o, id(g, l)]))} className="h-5 w-5 shrink-0 accent-[#0f766e]" />
                <span className="min-w-0 flex-1"><b className="block font-semibold">{name(l)}</b><span className="block text-[12.5px] text-slate-600">{hint(l)}</span></span>
                <b className="font-semibold tabular-nums">{money(l.amount)}</b>
              </label>
            ) : (
              <div key={l.key} className="mt-1 flex min-h-[48px] items-center gap-3 border-t border-slate-100 py-1.5">
                <span className="min-w-0 flex-1"><b className="block font-semibold">{name(l)}</b><span className="block text-[12.5px] text-slate-600">{t("paidOn", { d: fx.fmtD(l.settled_on) })}{l.settled_mode ? ` · ${fx.pay(l.settled_mode)}` : ""}</span></span>
                <b className="font-semibold tabular-nums">{money(l.amount)}</b>
                <button type="button" disabled={busy} onClick={() => undo(l)} className="h-11 rounded-lg px-2 text-[13px] font-semibold text-[#be123c] hover:bg-[#fff1f2]">{tp("undo")}</button>
              </div>
            ))}
          </section>
        ))}
        {tab === "owed" && <>
          <div className="flex flex-wrap gap-3">
            <div className="w-[9.5rem]"><span className="mb-1 block text-[12.5px] text-slate-600">{tp("datePaid")}</span><DatePicker value={date} onChange={setDate} /></div>
            <div className="w-[12rem]"><span className="mb-1 block text-[12.5px] text-slate-600">{tp("paidWith")}</span><SelectMenu ariaLabel={tp("paidWith")} value={mode} onChange={setMode} options={fx.payModes} /></div>
          </div>
          <p className="text-[13px] text-slate-700">{t("noExpense")}</p>
        </>}
      </div>
      <div className="flex flex-wrap items-center gap-2.5 border-t border-[#dfe6ed] bg-white px-5 py-3 md:px-7">
        {error && <p role="alert" className="w-full text-[13.5px] font-medium text-[#b91c30]">{error}</p>}
        <span className="hidden flex-1 sm:block" />
        <button type="button" onClick={onClose} className={`${ghostBtn} !h-11 flex-1 justify-center sm:flex-none`}>{tab === "owed" ? tp("cancel") : t("close")}</button>
        {tab === "owed" && <button type="button" disabled={busy || !picked.length || !date} onClick={() => settle(picked.flatMap((l) => l.ids), date)} className={`${tealBtn} !h-11 flex-[1.6] justify-center whitespace-nowrap sm:flex-none`}>{busy ? tp("saving") : tp("markBtn", { amt: money(sum(picked)) })}</button>}
      </div>
    </FloatModal>
  );
}
