"use client";

import { useState } from "react";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { addDaysIso, weekStartIso, type FinPeriod } from "@/lib/finance-period";

// =====================================================================
// Paso F.1 · La fecha del periodo ES el botón: se toca y abre un calendario de verdad.
// Arriba, qué periodo (semana, mes, trimestre, año); abajo, cuál. Lo usan todos los reportes.
// =====================================================================
const pad = (n: number) => String(n).padStart(2, "0");
const arrowCls = "flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0b1f3a]";
const Arrow = ({ back }: { back?: boolean }) => (
  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={back ? "M12 15 7 10l5-5" : "m8 5 5 5-5 5"} /></svg>
);
const cell = (on: boolean, now: boolean) =>
  `rounded-lg py-2 text-[13px] font-semibold capitalize transition-colors ${on ? "bg-[#0b1f3a] text-white" : now ? "bg-[#eef2f6] text-[#0b1f3a] hover:bg-slate-200" : "text-slate-700 hover:bg-slate-100"}`;

// Los 12 meses de un año. value y onPick usan "2026-10"
export function MonthGrid({ value, today, onPick, at }: { at?: string; value: string; today: string; onPick: (ym: string) => void }) {
  const t = useTranslations("periodPick");
  const tag = intlTag(useLocale());
  const [year, setYear] = useState(Number((value || at || today).slice(0, 4)));
  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => setYear(year - 1)} aria-label={t("prev")} className={arrowCls}><Arrow back /></button>
        <b className="text-[14px] tabular-nums text-[#0b1f3a]">{year}</b>
        <button type="button" onClick={() => setYear(year + 1)} aria-label={t("next")} className={arrowCls}><Arrow /></button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {Array.from({ length: 12 }, (_, i) => {
          const ym = `${year}-${pad(i + 1)}`;
          return <button key={ym} type="button" onClick={() => onPick(ym)} aria-pressed={ym === value} className={cell(ym === value, ym === today.slice(0, 7))}>
            {new Date(Date.UTC(2026, i, 15)).toLocaleDateString(tag, { month: "short", timeZone: "UTC" }).replace(".", "")}</button>;
        })}
      </div>
    </>
  );
}

export default function PeriodPick({ period, from, to, today, label, periods, weekStartsOn = 0, onPick, className = "", none = false }: {
  none?: boolean; // todavía no hay un mes, trimestre o año escogido (ej. "Últimos 12 meses")
  period: FinPeriod; from: string; to: string; today: string; label: string; weekStartsOn?: number;
  periods: FinPeriod[]; // los que ofrece esa pantalla
  onPick: (p: FinPeriod, day: string) => void; className?: string;
}) {
  const t = useTranslations("periodPick");
  return (
    <Popover className="relative min-w-0">
      <PopoverButton aria-label={`${t("open")}: ${label}`}
        className={`group flex h-8 min-w-0 max-w-full items-center justify-center gap-1.5 rounded-lg px-2 text-[13.5px] font-semibold text-[#0b1f3a] transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0b1f3a] data-[open]:bg-slate-100 ${className}`}>
        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><rect x="3" y="4.5" width="14" height="12.5" rx="2" /><path d="M3 8.5h14M7 3v3M13 3v3" /></svg>
        <span className="truncate tabular-nums first-letter:uppercase">{label}</span>
        <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-data-[open]:rotate-180" fill="currentColor" aria-hidden="true"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
      </PopoverButton>
      <PopoverPanel anchor="bottom start" transition className="z-[80] mt-1.5 w-[19rem] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_16px_40px_rgba(15,40,60,0.18)] transition duration-150 data-[closed]:scale-95 data-[closed]:opacity-0">
        {({ close }) => <Panel {...{ period, from, to, today, periods, weekStartsOn, none }} onPick={(p, d) => { close(); onPick(p, d); }} />}
      </PopoverPanel>
    </Popover>
  );
}

function Panel({ period, from, to, today, periods, weekStartsOn, none, onPick }: { none: boolean; period: FinPeriod; from: string; to: string; today: string; periods: FinPeriod[]; weekStartsOn: number; onPick: (p: FinPeriod, day: string) => void }) {
  const t = useTranslations("periodPick");
  const [mode, setMode] = useState<FinPeriod>(period);
  const same = mode === period && !none; // solo se marca lo elegido si es el mismo tipo de periodo
  const start = from > today ? from : to < today ? from : today; // abre donde está; si incluye hoy, en hoy
  const [year, setYear] = useState(Number(start.slice(0, 4)));
  const [top, setTop] = useState(Number(start.slice(0, 4)) + 1); // el último año que se ve; las flechas pasan de 6 en 6
  return (
    <>
      {periods.length > 1 && (
        <div className="mb-2.5 flex gap-[3px] rounded-[10px] bg-[#f1f3f5] p-[3px] text-[12.5px] font-semibold">
          {periods.map((p) => <button key={p} type="button" onClick={() => setMode(p)} aria-pressed={mode === p}
            className={`flex-1 whitespace-nowrap rounded-lg px-1.5 py-1.5 transition-colors ${mode === p ? "bg-white text-[#0b1f3a] shadow-sm" : "text-slate-500 hover:text-[#0b1f3a]"}`}>{t(p)}</button>)}
        </div>
      )}
      {mode === "month" && <MonthGrid value={same ? from.slice(0, 7) : ""} at={start} today={today} onPick={(ym) => onPick("month", `${ym}-01`)} />}
      {mode === "quarter" && (<>
        <div className="mb-2 flex items-center justify-between">
          <button type="button" onClick={() => setYear(year - 1)} aria-label={t("prev")} className={arrowCls}><Arrow back /></button>
          <b className="text-[14px] tabular-nums text-[#0b1f3a]">{year}</b>
          <button type="button" onClick={() => setYear(year + 1)} aria-label={t("next")} className={arrowCls}><Arrow /></button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {[0, 1, 2, 3].map((q) => { const d = `${year}-${pad(q * 3 + 1)}-01`; return (
            <button key={q} type="button" onClick={() => onPick("quarter", d)} className={cell(same && from === d, false)}>{t(`q${q + 1}` as never)}</button>); })}
        </div>
      </>)}
      {mode === "year" && (<>
        <div className="mb-2 flex items-center justify-between">
          <button type="button" onClick={() => setTop(top - 6)} aria-label={t("prev")} className={arrowCls}><Arrow back /></button>
          <b className="text-[14px] tabular-nums text-[#0b1f3a]">{top - 5} – {top}</b>
          <button type="button" onClick={() => setTop(top + 6)} aria-label={t("next")} className={arrowCls}><Arrow /></button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {Array.from({ length: 6 }, (_, i) => top - 5 + i).map((y) => (
            <button key={y} type="button" onClick={() => onPick("year", `${y}-01-01`)} aria-pressed={same && from.slice(0, 4) === String(y)} className={`${cell(same && from.slice(0, 4) === String(y), String(y) === today.slice(0, 4))} tabular-nums`}>{y}</button>
          ))}
        </div>
      </>)}
      {(mode === "week" || mode === "2weeks") && <Weeks key={mode} from={same ? from : ""} to={same ? to : ""} start={start} today={today} weekStartsOn={weekStartsOn} onPick={(d) => onPick(mode, d)} />}
      <div className="mt-2 border-t border-slate-100 pt-2 text-right">
        <button type="button" onClick={() => onPick(mode, today)} className="rounded-lg px-2 py-1 text-[13px] font-semibold text-[#0f766e] hover:underline">{t("today")}</button>
      </div>
    </>
  );
}

// Un mes con sus días: al tocar un día se escoge la semana completa
function Weeks({ from, to, start, today, weekStartsOn, onPick }: { from: string; to: string; start: string; today: string; weekStartsOn: number; onPick: (day: string) => void }) {
  const t = useTranslations("periodPick");
  const tag = intlTag(useLocale());
  const [ym, setYm] = useState(start.slice(0, 7));
  const move = (k: number) => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); setYm(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`); };
  const first = weekStartIso(`${ym}-01`, weekStartsOn);
  const days = Array.from({ length: 42 }, (_, i) => addDaysIso(first, i));
  const rows = [0, 1, 2, 3, 4, 5].map((r) => days.slice(r * 7, r * 7 + 7)).filter((r) => r.some((d) => d.startsWith(ym)));
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString(tag, { timeZone: "UTC", ...o });
  return (
    <>
      <div className="mb-1 flex items-center justify-between">
        <button type="button" onClick={() => move(-1)} aria-label={t("prev")} className={arrowCls}><Arrow back /></button>
        <b className="text-[14px] text-[#0b1f3a] first-letter:uppercase">{fmt(`${ym}-15`, { month: "long", year: "numeric" })}</b>
        <button type="button" onClick={() => move(1)} aria-label={t("next")} className={arrowCls}><Arrow /></button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-medium text-slate-400">{days.slice(0, 7).map((d) => <span key={d} className="py-1 capitalize">{fmt(d, { weekday: "short" }).replace(".", "").slice(0, 2)}</span>)}</div>
      {rows.map((r) => (
        <div key={r[0]} className="group/w grid grid-cols-7 rounded-lg hover:bg-slate-100">
          {r.map((d) => { const on = Boolean(from) && d >= from && d <= to; return (
            <button key={d} type="button" onClick={() => onPick(d)} aria-label={fmt(d, { day: "numeric", month: "long", year: "numeric" })}
              className={`h-8 text-[13px] tabular-nums ${on ? "bg-[#0b1f3a] font-semibold text-white first:rounded-l-lg last:rounded-r-lg" : d === today ? "font-bold text-[#0f766e]" : d.startsWith(ym) ? "text-slate-700" : "text-slate-300"}`}>{Number(d.slice(8))}</button>); })}
        </div>
      ))}
    </>
  );
}
