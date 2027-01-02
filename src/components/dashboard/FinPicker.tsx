"use client";

import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import PeriodPick from "@/components/ui/PeriodPick";
import { finRange } from "@/lib/finance-period";
import { last12, type FinSel } from "@/lib/finance-view";

// El nombre del periodo escogido: "Octubre de 2026", "Oct – Dic 2026", "2026" o "Últimos 12 meses"
export function useSelLabel(s: FinSel) {
  const t = useTranslations("periodPick"), td = useTranslations("dashFin");
  const tag = intlTag(useLocale());
  if (s.period === "last12") return td("dp.Last12Months");
  const y = s.from.slice(0, 4);
  if (s.period === "year") return y;
  if (s.period === "quarter") return `${t(`q${Math.floor((Number(s.from.slice(5, 7)) - 1) / 3) + 1}` as never)} ${y}`;
  const m = new Date(`${s.from}T12:00:00`).toLocaleDateString(tag, { month: "long", year: "numeric" });
  return m.charAt(0).toUpperCase() + m.slice(1);
}

const arrow = "flex h-10 w-9 shrink-0 items-center justify-center text-slate-500 transition-colors hover:bg-slate-50 hover:text-[#0b1f3a]";

// Un solo calendario para toda la pantalla de Finanzas; las flechas pasan al mes, trimestre o año de al lado
export default function FinPicker({ sel, label, today, onChange }: { sel: FinSel; label: string; today: string; onChange: (s: FinSel) => void }) {
  const t = useTranslations("periodPick"), td = useTranslations("dashFin");
  const all = sel.period === "last12";
  const go = (p: "month" | "quarter" | "year", day: string) => { const r = finRange(p, day, 0, today); onChange({ period: p, from: r.from, to: r.to }); };
  const near = all ? null : finRange(sel.period as "year", sel.from, 0, today);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex max-w-full items-center rounded-xl border border-slate-200 bg-white">
        {near && <button type="button" onClick={() => go(sel.period as "year", near.prev)} aria-label={t("prev")} className={`${arrow} rounded-l-xl border-r border-slate-200`}>
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15 7 10l5-5" /></svg></button>}
        <div className="px-1"><PeriodPick period={all ? "year" : sel.period as "year"} none={all} from={sel.from} to={sel.to} today={today} label={label} periods={["month", "quarter", "year"]} onPick={(p, d) => go(p as "year", d)} className="h-10 text-[15px]" /></div>
        {near && <button type="button" onClick={() => go(sel.period as "year", near.next)} aria-label={t("next")} className={`${arrow} rounded-r-xl border-l border-slate-200`}>
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg></button>}
      </div>
      {!all && <button type="button" onClick={() => onChange(last12(today))} className="h-10 rounded-xl px-3 text-[14px] font-semibold text-[#0f766e] transition-colors hover:bg-[#e9f7f4]">{td("dp.Last12Months")}</button>}
    </div>
  );
}
