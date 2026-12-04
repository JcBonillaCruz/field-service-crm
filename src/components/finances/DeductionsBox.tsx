"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { DED_PRESETS, Deduction, dedAmount, dedTotal } from "@/lib/deductions";

// =====================================================================
// Paso 7.6b · Descuentos de un empleado dentro de Pagos (bruto − descuentos = neto que recibe).
// Dueño y manager. Se guardan para esa persona y se aplican en todos los periodos.
// =====================================================================
export default function DeductionsBox({ companyId, userId, gross, items, money, onSaved }: {
  companyId: string; userId: string; gross: number; items: Deduction[]; money: (v: number) => string; onSaved: (list: Deduction[]) => void;
}) {
  const t = useTranslations("deductions");
  const [edit, setEdit] = useState<Deduction[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const list = edit ?? items;
  const sum = dedTotal(list, gross);

  async function save() {
    if (!edit) return;
    setBusy(true); setErr("");
    const clean = edit.filter((d) => d.name.trim());
    const { error } = await createClient().rpc("deductions_save", { p_company: companyId, p_user: userId, p_items: clean });
    setBusy(false);
    if (error) return setErr(/BAD_RATE/.test(`${error.message} ${error.hint}`) ? t("eRate") : /does not exist|Could not find/.test(error.message) ? t("eSql") : t("eSave"));
    onSaved(clean); setEdit(null);
  }
  const patch = (i: number, p: Partial<Deduction>) => setEdit((l) => (l ?? items).map((d, k) => (k === i ? { ...d, ...p } : d)));
  const inp = "h-8 rounded-md border border-slate-200 bg-white px-2 text-[13px] text-[#0b1f3a] outline-none focus:border-[#0f766e]";

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2">
        <p className="text-[12.5px] font-semibold text-[#0b1f3a]">{t("title")}</p>
        {!edit && <button type="button" onClick={() => setEdit(items.length ? items : [])} className="text-[12.5px] font-semibold text-[#0f766e] hover:underline">{items.length ? t("edit") : t("add")}</button>}
      </div>
      <div className="px-3.5 py-2">
        {!edit && items.length === 0 && <p className="text-[12.5px] text-slate-500">{t("none")}</p>}
        {!edit && items.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {items.map((d, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
                <span className="min-w-0 truncate text-slate-600">{d.name}{d.kind === "percent" ? ` · ${d.amount}%` : ""}</span>
                <span className="shrink-0 font-semibold tabular-nums text-[#be123c]">−{money(dedAmount(d, gross))}</span>
              </li>
            ))}
          </ul>
        )}
        {edit && (
          <div className="space-y-2">
            {edit.map((d, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <input value={d.name} onChange={(e) => patch(i, { name: e.target.value })} placeholder={t("name")} className={`${inp} min-w-0 flex-1`} />
                <select value={d.kind} onChange={(e) => patch(i, { kind: e.target.value as Deduction["kind"] })} className={`${inp} w-[70px]`} aria-label={t("kind")}>
                  <option value="percent">%</option><option value="fixed">$</option>
                </select>
                <input value={String(d.amount)} onChange={(e) => patch(i, { amount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })} inputMode="decimal" className={`${inp} w-[70px] text-right`} aria-label={t("amount")} />
                <button type="button" onClick={() => setEdit((l) => (l ?? []).filter((_, k) => k !== i))} aria-label={t("remove")}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#fff1f2] text-[#be123c] transition-transform hover:rotate-90">
                  <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
                </button>
              </div>
            ))}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {DED_PRESETS.map((p) => (
                <button key={p.key} type="button" onClick={() => setEdit((l) => [...(l ?? []), { name: t(`preset.${p.key}`), kind: p.kind, amount: p.amount }])}
                  className="h-7 whitespace-nowrap rounded-full border border-slate-200 px-2.5 text-[12px] font-medium text-slate-600 hover:border-[#0f766e] hover:text-[#0f766e]">+ {t(`preset.${p.key}`)}</button>
              ))}
            </div>
            <p className="text-[11.5px] text-slate-400">{t("hint")}</p>
            {err && <p className="text-[12.5px] text-[#be123c]">{err}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setEdit(null); setErr(""); }} className="h-8 whitespace-nowrap rounded-lg px-3 text-[12.5px] font-semibold text-slate-500 hover:bg-slate-100">{t("cancel")}</button>
              <button type="button" onClick={save} disabled={busy} className="h-8 whitespace-nowrap rounded-lg bg-[#0f766e] px-3 text-[12.5px] font-semibold text-white disabled:opacity-60">{t("save")}</button>
            </div>
          </div>
        )}
      </div>
      <div className="space-y-0.5 border-t border-slate-100 bg-[#f8fafb] px-3.5 py-2 text-[13px]">
        <p className="flex justify-between"><span className="text-slate-500">{t("gross")}</span><span className="font-semibold tabular-nums text-[#0b1f3a]">{money(gross)}</span></p>
        {sum.total > 0 && <p className="flex justify-between"><span className="text-slate-500">{t("withheld")}</span><span className="font-semibold tabular-nums text-[#be123c]">−{money(sum.total)}</span></p>}
        <p className="flex justify-between text-[14px]"><span className="font-semibold text-[#0b1f3a]">{t("net")}</span><span className="font-semibold tabular-nums text-[#15803d]">{money(sum.net)}</span></p>
      </div>
    </div>
  );
}
