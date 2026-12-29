"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { r2 } from "@/lib/finance-period";
import { useFinTx } from "@/i18n/useFinTx";
import type { Financed } from "@/lib/financing";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import DatePicker from "@/components/ui/DatePicker";
import MoneyInput from "@/components/ui/MoneyInput";
import { ghostBtn, tealBtn } from "@/components/finances/FinBits";

// =====================================================================
// Paso F.2 · Pagos anteriores de una compra a pagos: cada uno con su fecha, monto y a quién se le dio.
//   · Los que ya se habían anotado en Gastos se marcan y se ligan (no se repiten).
//   · Los que faltan se agregan ahí mismo.
// Abajo siempre se ve cómo van a quedar lo pagado y lo que se debe, ANTES de guardar. La cuenta es la misma de financing_add_past.
// =====================================================================
type Exp = { id: string; expense_date: string; vendor: string | null; category: string; amount: number; notes: string | null };
type Row = { k: number; date: string; amount: number; vendor: string };
const words = (s: string | null) => (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^\d+$/.test(w));

export default function PastPayments({ companyId, purchase: f, today, onClose, onDone }: { companyId: string; purchase: Financed; today: string; onClose: () => void; onDone: (msg: string) => void }) {
  const t = useTranslations("pastPay");
  const fx = useFinTx();
  const [list, setList] = useState<Exp[] | null>(null);
  const [all, setAll] = useState(false);
  const [pick, setPick] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [absorb, setAbsorb] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Gastos que todavía no son de ningún financiamiento
  useEffect(() => {
    let alive = true;
    const sb = createClient();
    Promise.all([
      sb.from("expenses").select("id, expense_date, vendor, category, amount, notes").eq("company_id", companyId).gt("amount", 0).order("expense_date", { ascending: false }).limit(1000),
      sb.from("financing_payments").select("expense_id").eq("company_id", companyId).not("expense_id", "is", null).limit(5000),
    ]).then(([e, p]) => {
      if (!alive) return;
      const used = new Set((p.data ?? []).map((x) => x.expense_id as string));
      setList(((e.data ?? []) as Exp[]).filter((x) => !used.has(x.id)).map((x) => ({ ...x, amount: Number(x.amount) })));
    });
    return () => { alive = false; };
  }, [companyId]);
  const similar = useMemo(() => {
    const w = new Set([...words(f.name), ...words(f.vendor)]);
    return (list ?? []).filter((x) => words(`${x.vendor ?? ""} ${x.category} ${x.notes ?? ""}`).some((y) => w.has(y)));
  }, [list, f]);
  const shown = all ? list ?? [] : (list ?? []).filter((x) => pick.includes(x.id) || similar.includes(x));

  // La misma cuenta que hace la base al guardar
  const chosen = (list ?? []).filter((x) => pick.includes(x.id));
  const down = f.payments.find((p) => p.kind === "down");
  const isDown = (x: Exp) => Number(f.down_payment) > 0 && r2(x.amount) === r2(Number(f.down_payment)) && x.expense_date === (down ? down.paid_on.slice(0, 10) : f.purchased_on);
  const autoDown = Boolean(down?.expense_id && down.notes === "Down payment");
  const merged = !down || autoDown ? chosen.find(isDown) : undefined;
  const sum = r2(chosen.reduce((a, x) => a + (x === merged ? 0 : x.amount), 0) + rows.reduce((a, x) => a + x.amount, 0));
  const opening = Number(f.opening_paid) || 0;
  const paid = r2(Number(f.paid) + sum - (absorb ? Math.min(opening, sum) : 0)), owed = r2(Number(f.total) - paid);
  const count = pick.length + rows.length;

  const setRow = (k: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.k === k ? { ...r, ...p } : r)));
  const toggle = (id: string) => { setError(""); setPick((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); };

  async function save() {
    if (!count) return setError(t("ePick"));
    if (rows.some((r) => !r.date || !r.amount)) return setError(t("eRow"));
    if (owed < -0.004) return setError(t("eMuch"));
    setBusy(true); setError("");
    const { error: e } = await createClient().rpc("financing_add_past", { p_purchase: f.id, p_expenses: pick, p_rows: rows.map((r) => ({ date: r.date, amount: r.amount, vendor: r.vendor })), p_absorb: absorb });
    if (e) { setBusy(false); return setError(/TOO_MUCH/.test(e.message) ? t("eMuch") : /NOT_FREE/.test(e.message) ? t("eFree") : /NO_ACCESS/.test(e.message) ? t("eAccess") : /BAD_/.test(e.message) ? t("eRow") : t("eGeneric")); }
    onDone(t("done", { n: count }));
  }
  const close = () => { if (!busy) onClose(); };
  const lab = "mb-1 block text-[12px] font-medium text-slate-500";

  return (
    <FloatModal open onClose={close} label={t("title")} width={600}>
      <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-5">
        <div className="min-w-0"><h2 className="text-[17px] font-semibold text-[#0b1f3a]">{t("title")}</h2><p className="truncate text-[13px] text-slate-500">{f.name}</p></div>
        <FloatClose onClick={close} label={t("cancel")} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[14px] font-semibold text-[#0b1f3a]">{t("found")}</h3>
          {(list?.length ?? 0) > similar.length && <button type="button" onClick={() => setAll(!all)} className="shrink-0 text-[12.5px] font-semibold text-[#0f766e] hover:underline">{all ? t("some") : t("all")}</button>}
        </div>
        <p className="text-[12.5px] text-slate-500">{t("foundHint")}</p>
        {list === null ? <p className="py-4 text-[13px] text-slate-500">{t("loading")}</p> : !shown.length ? <p className="py-4 text-[13px] text-slate-500">{t("none")}</p> : (
          <ul className="mt-1.5 divide-y divide-slate-100">
            {shown.map((x) => (
              <li key={x.id}><label className="flex cursor-pointer items-center gap-3 py-2.5">
                <input type="checkbox" checked={pick.includes(x.id)} onChange={() => toggle(x.id)} className="h-[18px] w-[18px] shrink-0 accent-[#0b1f3a]" />
                <span className="w-[6.4rem] shrink-0 text-[13px] tabular-nums text-slate-600">{fx.fmtD(x.expense_date)}</span>
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-[#0b1f3a]">{x.vendor || fx.cat(x.category)}</span>
                <b className="shrink-0 text-[13.5px] font-semibold tabular-nums text-[#0b1f3a]">{fx.money(x.amount)}</b>
              </label></li>
            ))}
          </ul>
        )}

        <h3 className="mt-4 text-[14px] font-semibold text-[#0b1f3a]">{t("new")}</h3>
        {rows.map((r) => {
          const twin = r.date && r.amount ? (list ?? []).some((x) => !pick.includes(x.id) && x.expense_date === r.date && x.amount === r.amount) || f.payments.some((p) => p.paid_on.slice(0, 10) === r.date && Number(p.amount) === r.amount) : false;
          return (
            <div key={r.k} className="mt-2 border-b border-slate-100 pb-3">
              <div className="grid grid-cols-[minmax(0,1fr)_6.4rem_2rem] items-end gap-2 sm:grid-cols-[10.5rem_7.5rem_minmax(0,1fr)_2.25rem]">
                <div className="min-w-0"><span className={lab}>{t("date")}</span><DatePicker value={r.date} onChange={(v) => setRow(r.k, { date: v })} /></div>
                <div><span className={lab}>{t("amount")}</span><MoneyInput left value={r.amount} onChange={(n) => setRow(r.k, { amount: n })} ariaLabel={t("amount")} className="!h-[46px] !bg-slate-50 !text-[15px]" /></div>
                <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.k !== r.k))} aria-label={t("remove")} title={t("remove")} className="flex h-[46px] w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-[#fff1f2] hover:text-[#be123c] sm:order-last">
                  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg></button>
                <div className="col-span-3 min-w-0 sm:col-span-1"><span className={lab}>{t("who")}</span><input value={r.vendor} onChange={(e) => setRow(r.k, { vendor: e.target.value })} aria-label={t("who")} className="h-[46px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-[15px] focus:border-[#0b1f3a] focus:bg-white focus:outline-none" /></div>
              </div>
              {twin && <p className="mt-1.5 text-[12.5px] font-medium text-[#b45309]">{t("twin")}</p>}
            </div>
          );
        })}
        <button type="button" onClick={() => { setError(""); setRows((rs) => [...rs, { k: Date.now() + rs.length, date: "", amount: 0, vendor: rs[rs.length - 1]?.vendor ?? f.vendor ?? "" }]); }} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-[#0b1f3a] hover:bg-slate-50">
          <span className="text-[16px] leading-none">+</span>{t("add")}</button>

        {opening > 0 && count > 0 && (
          <label className="mt-4 flex cursor-pointer items-start gap-2.5">
            <input type="checkbox" checked={absorb} onChange={(e) => setAbsorb(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#0b1f3a]" />
            <span className="text-[13.5px] text-[#0b1f3a]">{t("absorb", { amt: fx.money(opening) })}<span className="block text-[12.5px] text-slate-500">{t("absorbHint")}</span></span>
          </label>
        )}
        {merged && autoDown && <p className="mt-3 text-[13px] font-medium text-[#b45309]">{t("dupDown", { amt: fx.money(f.down_payment) })}</p>}
      </div>

      <div className="border-t border-slate-200 px-5 pb-5 pt-3">
        <div className="flex gap-8">
          {([["paid", paid, f.paid, "text-[#0b1f3a]"], ["owed", owed, f.owed, "text-[#be123c]"]] as const).map(([k, v, old, c]) => (
            <div key={k}><p className="text-[12px] font-medium text-slate-500">{t(k)}</p><p className={`text-[19px] font-bold leading-tight tabular-nums ${c}`}>{fx.money(v)}</p>
              <p className="h-4 text-[12px] tabular-nums text-slate-500">{r2(Number(old)) !== v ? t("before", { amt: fx.money(old) }) : ""}</p></div>
          ))}
        </div>
        {error && <p role="alert" className="mt-1 text-[13px] text-[#be123c]">{error}</p>}
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={close} disabled={busy} className={ghostBtn}>{t("cancel")}</button>
          <button type="button" onClick={save} disabled={busy || !count} className={tealBtn}>{busy ? t("saving") : t("save")}</button>
        </div>
      </div>
    </FloatModal>
  );
}
