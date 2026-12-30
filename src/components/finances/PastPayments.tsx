"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { r2 } from "@/lib/finance-period";
import { useFinTx } from "@/i18n/useFinTx";
import { hourText, type FinPayment, type Financed } from "@/lib/financing";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import DatePicker from "@/components/ui/DatePicker";
import SelectMenu from "@/components/ui/SelectMenu";
import MoneyInput from "@/components/ui/MoneyInput";
import { ghostBtn, tealBtn } from "@/components/finances/FinBits";

// =====================================================================
// Paso F.2 · Pagos anteriores de una compra a pagos: cada uno con su fecha, monto y a quién se le dio.
//   · Los que ya se habían anotado en Gastos se marcan y se ligan (no se repiten).
//   · Paso F.3: el lápiz corrige cualquiera (día, hora, monto, a quién, número de transferencia) antes de ligarlo.
//   · Los que faltan se agregan ahí mismo.
// Abajo siempre se ve cómo van a quedar lo pagado y lo que se debe, ANTES de guardar. La cuenta es la misma de financing_add_past.
// =====================================================================
type Exp = { id: string; expense_date: string; vendor: string | null; category: string; amount: number; notes: string | null; payment_mode: string | null; reference: string | null; receipt_time: string | null };
type Data = { date: string; time: string; amount: number; vendor: string; mode: string; reference: string };
type Row = Data & { k: number };
const words = (s: string | null) => (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^\d+$/.test(w));

// Paso F.4: lo que se necesita de la compra. En "Nueva compra" todavía no existe: se arma con lo que se va escribiendo.
export type PastOf = Pick<Financed, "name" | "vendor" | "purchased_on" | "total" | "down_payment" | "opening_paid" | "paid"> & { payments: Pick<FinPayment, "kind" | "amount" | "paid_on" | "expense_id" | "notes">[] };

// La lista y las cuentas: la usan la ventana "Pagos anteriores" y el formulario de nueva compra (fresh)
export function usePastPayments({ companyId, purchase: f, today, fresh = false, enabled = true }: { companyId: string; purchase: PastOf; today: string; fresh?: boolean; enabled?: boolean }) {
  const t = useTranslations("pastPay");
  const fx = useFinTx();
  const [list, setList] = useState<Exp[] | null>(null);
  const [all, setAll] = useState(false);
  const [pick, setPick] = useState<string[]>([]);
  const [edits, setEdits] = useState<Record<string, Data>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [absorb, setAbsorb] = useState(!fresh);

  // Gastos que todavía no son de ningún financiamiento
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const sb = createClient();
    Promise.all([
      sb.from("expenses").select("id, expense_date, vendor, category, amount, notes, payment_mode, reference, receipt_time").eq("company_id", companyId).gt("amount", 0).order("expense_date", { ascending: false }).limit(1000),
      sb.from("financing_payments").select("expense_id").eq("company_id", companyId).not("expense_id", "is", null).limit(5000),
    ]).then(([e, p]) => {
      if (!alive) return;
      const used = new Set((p.data ?? []).map((x) => x.expense_id as string));
      setList(((e.data ?? []) as Exp[]).filter((x) => !used.has(x.id)).map((x) => ({ ...x, amount: Number(x.amount) })));
    });
    return () => { alive = false; };
  }, [companyId, enabled]);
  const similar = useMemo(() => {
    const w = new Set([...words(f.name), ...words(f.vendor)]);
    return (list ?? []).filter((x) => words(`${x.vendor ?? ""} ${x.category} ${x.notes ?? ""}`).some((y) => w.has(y)));
  }, [list, f.name, f.vendor]);
  const shown = all ? list ?? [] : (list ?? []).filter((x) => pick.includes(x.id) || similar.includes(x));

  // La misma cuenta que hace la base al guardar
  const now = (x: Exp): Exp => { const d = edits[x.id]; return d ? { ...x, expense_date: d.date, amount: d.amount, vendor: d.vendor.trim() || x.vendor, payment_mode: d.mode, reference: d.reference, receipt_time: d.time } : x; };
  const chosen = (list ?? []).filter((x) => pick.includes(x.id)).map(now);
  const down = f.payments.find((p) => p.kind === "down");
  const isDown = (x: Exp) => Number(f.down_payment) > 0 && r2(x.amount) === r2(Number(f.down_payment)) && x.expense_date === (down ? down.paid_on.slice(0, 10) : f.purchased_on);
  const autoDown = Boolean(down?.expense_id && down.notes === "Down payment");
  const merged = !down || autoDown ? chosen.find(isDown) : undefined;
  const sum = r2(chosen.reduce((a, x) => a + (x === merged ? 0 : x.amount), 0) + rows.reduce((a, x) => a + x.amount, 0));
  const opening = Number(f.opening_paid) || 0;
  const paid = r2(Number(f.paid) + sum - (absorb ? Math.min(opening, sum) : 0)), owed = r2(Number(f.total) - paid);
  const count = pick.length + rows.length;

  const setRow = (k: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.k === k ? { ...r, ...p } : r)));
  const toggle = (id: string) => { setPick((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); };

  const edit = (x: Exp) => {
    setOpen(open === x.id ? null : x.id); if (open === x.id) return;
    setEdits((m) => (m[x.id] ? m : { ...m, [x.id]: { date: x.expense_date, time: x.receipt_time ?? "", amount: x.amount, vendor: x.vendor ?? "", mode: x.payment_mode ?? "", reference: x.reference ?? "" } }));
    setPick((l) => (l.includes(x.id) ? l : [...l, x.id]));
  };
  // Revisa antes de guardar; devuelve el error o null
  const check = () => {
    const fixed = pick.filter((id) => edits[id]);
    if ([...rows, ...fixed.map((id) => edits[id])].some((r) => !r.date || !r.amount || r.date > today)) return t("eRow");
    return owed < -0.004 ? t("eMuch") : null;
  };
  const errorOf = (m: string) => (/TOO_MUCH/.test(m) ? t("eMuch") : /NOT_FREE/.test(m) ? t("eFree") : /NO_ACCESS/.test(m) ? t("eAccess") : /BAD_(DATE|AMOUNT|REQUEST)/.test(m) ? t("eRow") : t("eGeneric"));
  const args = () => ({ p_expenses: pick, p_rows: [...pick.filter((id) => edits[id]).map((id) => ({ expense_id: id, ...edits[id] })), ...rows.map(({ k: _k, ...r }) => r)] });

  const found = (
      <>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[14px] font-semibold text-[#0b1f3a]">{fresh ? t("foundNew") : t("found")}</h3>
          {(list?.length ?? 0) > similar.length && <button type="button" onClick={() => setAll(!all)} className="shrink-0 text-[12.5px] font-semibold text-[#0f766e] hover:underline">{all ? t("some") : t("all")}</button>}
        </div>
        <p className="text-[12.5px] text-slate-500">{fresh && !shown.length ? t("foundNewHint") : t("foundHint")}</p>
        {list === null ? <p className="py-4 text-[13px] text-slate-500">{t("loading")}</p> : !shown.length ? (fresh ? null : <p className="py-4 text-[13px] text-slate-500">{t("none")}</p>) : (
          <ul className="mt-1.5 divide-y divide-slate-100">
            {shown.map((o) => { const x = now(o); return (
              <li key={x.id}>
                <div className="flex items-center gap-1">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
                    <input type="checkbox" checked={pick.includes(x.id)} onChange={() => toggle(x.id)} className="h-[18px] w-[18px] shrink-0 accent-[#0b1f3a]" />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-[13.5px] font-medium text-[#0b1f3a]">{x.expense_date ? fx.fmtD(x.expense_date) : "—"}{x.receipt_time ? `, ${hourText(x.receipt_time)}` : ""} · {x.vendor || fx.cat(x.category)}</span>
                      <span className="block truncate text-[12.5px] text-slate-500">{[x.payment_mode ? fx.pay(x.payment_mode) : "", x.reference || t("noRef")].filter(Boolean).join(" · ")}</span>
                    </span>
                    <b className="shrink-0 text-[13.5px] font-semibold tabular-nums text-[#0b1f3a]">{fx.money(x.amount)}</b>
                  </label>
                  <button type="button" onClick={() => edit(o)} aria-expanded={open === x.id} aria-label={t("edit")} title={t("edit")} className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[#e9f7f4] hover:text-[#0f766e] ${open === x.id ? "bg-[#e9f7f4] text-[#0f766e]" : "text-slate-400"}`}>
                    <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg></button>
                </div>
                {open === x.id && edits[x.id] && <div className="pb-3 pt-1"><Fields d={edits[x.id]} set={(p) => setEdits((m) => ({ ...m, [o.id]: { ...m[o.id], ...p } }))} /></div>}
              </li>
            ); })}
          </ul>
        )}
      </>
  );
  const added = (
      <>
        {!fresh && <h3 className="mt-4 text-[14px] font-semibold text-[#0b1f3a]">{t("new")}</h3>}
        {rows.map((r) => {
          const twin = r.date && r.amount ? (list ?? []).some((x) => !pick.includes(x.id) && x.expense_date === r.date && x.amount === r.amount) || f.payments.some((p) => p.paid_on.slice(0, 10) === r.date && Number(p.amount) === r.amount) : false;
          return (
            <div key={r.k} className="mt-2 border-b border-slate-100 pb-3">
              <Fields d={r} set={(p) => setRow(r.k, p)} />
              <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.k !== r.k))} className="mt-1.5 text-[12.5px] font-semibold text-[#be123c] hover:underline">{t("remove")}</button>
              {twin && <p className="mt-1.5 text-[12.5px] font-medium text-[#b45309]">{f.payments.some((p) => p.kind === "down" && p.paid_on.slice(0, 10) === r.date && Number(p.amount) === r.amount) ? t("twinDown") : t("twin")}</p>}
            </div>
          );
        })}
        <button type="button" onClick={() => { setRows((rs) => [...rs, { k: Date.now() + rs.length, date: "", time: "", amount: 0, vendor: rs[rs.length - 1]?.vendor ?? f.vendor ?? "", mode: rs[rs.length - 1]?.mode ?? "Zelle", reference: "" }]); }} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-[#0b1f3a] hover:bg-slate-50">
          <span className="text-[16px] leading-none">+</span>{fresh && !rows.length ? t("addFirst") : t("add")}</button>
      </>
  );
  const extra = (
      <>
        {!fresh && opening > 0 && count > 0 && (
          <label className="mt-4 flex cursor-pointer items-start gap-2.5">
            <input type="checkbox" checked={absorb} onChange={(e) => setAbsorb(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#0b1f3a]" />
            <span className="text-[13.5px] text-[#0b1f3a]">{t("absorb", { amt: fx.money(opening) })}<span className="block text-[12.5px] text-slate-500">{t("absorbHint")}</span></span>
          </label>
        )}
        {merged && autoDown && <p className="mt-3 text-[13px] font-medium text-[#b45309]">{t(fresh ? "useDown" : "dupDown", { amt: fx.money(f.down_payment) })}</p>}
      </>
  );
  return { found, added, extra, count, sum, paid, owed, absorb, check, errorOf, args };
}

export default function PastPayments({ companyId, purchase: f, today, onClose, onDone }: { companyId: string; purchase: Financed; today: string; onClose: () => void; onDone: (msg: string) => void }) {
  const t = useTranslations("pastPay");
  const fx = useFinTx();
  const { found, added, extra, count, paid, owed, absorb, check, errorOf, args } = usePastPayments({ companyId, purchase: f, today });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    const bad = count ? check() : t("ePick");
    if (bad) return setError(bad);
    setBusy(true); setError("");
    const { error: e } = await createClient().rpc("financing_add_past", { p_purchase: f.id, ...args(), p_absorb: absorb });
    if (e) { setBusy(false); return setError(errorOf(e.message)); }
    onDone(t("done", { n: count }));
  }
  const close = () => { if (!busy) onClose(); };

  return (
    <FloatModal open onClose={close} label={t("title")} width={600}>
      <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-5">
        <div className="min-w-0"><h2 className="text-[17px] font-semibold text-[#0b1f3a]">{t("title")}</h2><p className="truncate text-[13px] text-slate-500">{f.name}</p></div>
        <FloatClose onClick={close} label={t("cancel")} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        {found}
        {added}
        {extra}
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

// Los datos de un pago: los mismos para corregir uno que ya estaba y para agregar uno nuevo
function Fields({ d, set }: { d: Data; set: (p: Partial<Data>) => void }) {
  const t = useTranslations("pastPay");
  const fx = useFinTx();
  const lab = "mb-1 block text-[12px] font-medium text-slate-500";
  const inp = "h-[46px] w-full min-w-0 appearance-none rounded-lg border border-slate-200 bg-slate-50 px-3 text-[15px] focus:border-[#0b1f3a] focus:bg-white focus:outline-none";
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-2.5 sm:grid-cols-3">
      <div className="min-w-0"><span className={lab}>{t("date")}</span><DatePicker value={d.date} onChange={(v) => set({ date: v })} /></div>
      <div className="min-w-0"><span className={lab}>{t("time")}</span><input type="time" value={d.time} onChange={(e) => set({ time: e.target.value })} aria-label={t("time")} className={inp} /></div>
      <div className="min-w-0"><span className={lab}>{t("amount")}</span><MoneyInput left value={d.amount} onChange={(n) => set({ amount: n })} ariaLabel={t("amount")} className="!h-[46px] !bg-slate-50 !text-[15px]" /></div>
      <div className="min-w-0"><span className={lab}>{t("who")}</span><input value={d.vendor} onChange={(e) => set({ vendor: e.target.value })} aria-label={t("who")} className={inp} /></div>
      <div className="min-w-0"><span className={lab}>{t("mode")}</span><SelectMenu ariaLabel={t("mode")} value={d.mode} onChange={(v) => set({ mode: v })} options={fx.payModes} /></div>
      <div className="min-w-0"><span className={lab}>{t("ref")}</span><input value={d.reference} onChange={(e) => set({ reference: e.target.value })} aria-label={t("ref")} autoCapitalize="characters" className={inp} /></div>
    </div>
  );
}
