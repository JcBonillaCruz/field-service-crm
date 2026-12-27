"use client";

import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import { TechDot } from "@/components/jobs/EventBar";
import { useJobsTx } from "@/i18n/useJobsTx";
import { ARRIVAL_WINDOWS, type TeamMember, durationLabel, fromIsoDay, isoDay, addDays, dayStart } from "@/lib/jobs";

// =====================================================================
// 26 dic 2026 · Diseño aprobado de las ventanas de crear/editar (trabajo, cotización, día libre, plan).
// Izquierda: para quién y qué. Derecha (panel gris): cuándo y quién. Abajo: resumen y botones, siempre visibles.
// En celular es una sola columna: para quién y qué → cuándo y quién → lo opcional.
// Toda ventana nueva de crear/editar usa estas piezas.
// =====================================================================
export const WIN_BOX = "h-[100dvh] w-full overflow-hidden bg-white shadow-[0_30px_80px_rgba(11,31,58,0.35)] sm:h-[min(95dvh,54rem)] sm:max-w-[74rem] sm:rounded-[20px]";
export const COLS = "flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain md:flex-row md:overflow-hidden";
export const LEFT = "contents md:flex md:min-w-0 md:flex-1 md:flex-col md:gap-[17px] md:overflow-y-auto md:overscroll-contain md:px-7 md:py-[22px] [&>*]:mx-[18px] [&>*]:mt-5 [&>*]:shrink-0 md:[&>*]:mx-0 md:[&>*]:mt-0";
export const RIGHT = "order-2 mt-6 flex shrink-0 flex-col gap-4 border-y border-[#dfe6ed] bg-[#f3f6f9] px-[18px] py-5 md:order-none md:mt-0 md:w-[350px] md:overflow-y-auto md:overscroll-contain md:border-y-0 md:border-l md:px-6 lg:w-[404px]";
export const EXTRA = "order-3 pb-6 md:order-none md:pb-0"; // lo opcional: en celular va al final

export const Big = ({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) => (
  <div className="mb-2 flex min-h-[24px] items-center justify-between gap-3"><h3 className="text-[16px] font-bold text-[#0b1f3a]">{children}</h3>{right}</div>
);
export const Small = ({ children }: { children: React.ReactNode }) => <h3 className="mb-2 text-[14px] font-semibold text-[#0b1f3a]">{children}</h3>;

// Encabezado gris con título, X y (si hay) pestañas de carpeta
export function WinHead<T extends string>({ title, onClose, tabs, tab, onTab, id }: { title: string; onClose: () => void; tabs?: { id: T; label: string }[]; tab?: T; onTab?: (t: T) => void; id?: string }) {
  const tc = useTranslations("common");
  const many = tabs && tabs.length > 1;
  return (
    <div className="shrink-0 bg-[#e9eef3]">
      <div className={`flex items-center gap-3 pl-5 pr-2.5 md:pl-7 md:pr-3.5 ${many ? "pt-1.5" : "py-2"}`}>
        <h2 id={id} className="min-w-0 flex-1 truncate text-[20px] font-bold tracking-tight text-[#0b1f3a]">{title}</h2>
        <button type="button" onClick={onClose} aria-label={tc("close")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-white hover:text-[#0b1f3a]">
          <svg viewBox="0 0 24 24" className="h-[21px] w-[21px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      {many && (
        <div role="tablist" className="flex gap-1 overflow-x-auto px-3 md:px-6">
          {tabs.map((x) => {
            const on = tab === x.id;
            return <button key={x.id} type="button" role="tab" aria-selected={on} onClick={() => onTab?.(x.id)}
              className={`h-[46px] shrink-0 whitespace-nowrap rounded-t-[14px] px-5 text-[14px] transition-colors ${on ? "bg-white font-bold text-[#0b1f3a]" : "font-medium text-slate-600 hover:text-[#0b1f3a]"}`}>{x.label}</button>;
          })}
        </div>
      )}
    </div>
  );
}

// Pie fijo: resumen (o el error) a la izquierda, botones a la derecha
export function WinFoot({ sum, error, saving, save, onCancel, form, danger }: {
  sum?: string[]; error?: string; saving: boolean; save: string; onCancel: () => void; form?: string; danger?: { label: string; onClick: () => void };
}) {
  const tc = useTranslations("common");
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-[#dfe6ed] bg-white px-[18px] pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:flex-nowrap md:px-7 md:py-3.5">
      {error ? <p role="alert" className="w-full min-w-0 text-[14px] font-medium text-[#b91c30] md:w-auto md:flex-1">{error}</p>
        : <div className="hidden min-w-0 flex-1 md:block">{sum?.[0] && <p className="truncate text-[14.5px] font-semibold text-[#0b1f3a]">{sum[0]}</p>}{sum?.[1] && <p className="truncate text-[13px] text-slate-600">{sum[1]}</p>}</div>}
      {danger && <button type="button" onClick={danger.onClick} disabled={saving} className="order-last h-9 w-full rounded-xl px-3 text-[14px] font-semibold text-[#b91c30] transition-colors hover:bg-[#fdeef0] md:order-none md:h-12 md:w-auto">{danger.label}</button>}
      <button type="button" onClick={onCancel} disabled={saving} className="h-12 flex-1 rounded-[13px] border border-[#cbd5df] bg-white px-5 text-[14.5px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a] md:flex-none">{tc("cancel")}</button>
      <button type="submit" form={form} disabled={saving} className="h-12 flex-[1.6] whitespace-nowrap rounded-[13px] bg-[#0b1f3a] px-6 text-[14.5px] font-bold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60 md:flex-none">{saving ? tc("saving") : save}</button>
    </div>
  );
}

// Interruptor de varias opciones (una sola): Poner fecha / Sin fecha · ventana de llegada
export function Seg<T extends string | number | boolean>({ value, opts, onChange, aria }: { value: T; opts: { value: T; label: string }[]; onChange: (v: T) => void; aria: string }) {
  return (
    <div role="group" aria-label={aria} className="flex rounded-[13px] bg-[#dde4eb] p-1">
      {opts.map((o) => {
        const on = o.value === value;
        return <button key={String(o.value)} type="button" aria-pressed={on} onClick={() => onChange(o.value)}
          className={`h-10 min-w-0 flex-auto whitespace-nowrap rounded-[10px] px-1.5 text-[13px] transition-colors ${on ? "bg-white font-bold text-[#0b1f3a]" : "font-medium text-slate-600 hover:text-[#0b1f3a]"}`}>{o.label}</button>;
      })}
    </div>
  );
}

// Radios (se escoge una) o casillas (varias), cada una con su puntito de color
export function Options({ label, kind, items, isOn, onPick }: { label: string; kind: "radio" | "checkbox"; items: { value: string; label: string; color?: string }[]; isOn: (v: string) => boolean; onPick: (v: string) => void }) {
  const name = useId();
  return (
    <div role={kind === "radio" ? "radiogroup" : "group"} aria-label={label} className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[86px_minmax(0,1fr)]">
      <span className="text-[14px] font-semibold text-[#0b1f3a] md:pt-[11px]">{label}</span>
      <div className="flex flex-wrap gap-x-[18px]">
        {items.map((o) => (
          <label key={o.value} className="flex min-h-[44px] cursor-pointer items-center gap-2 text-[14px] text-[#0b1f3a]">
            <input type={kind} name={kind === "radio" ? name : undefined} checked={isOn(o.value)} onChange={() => onPick(o.value)} className="h-5 w-5 shrink-0 cursor-pointer accent-[#0f766e]" />
            {o.color && <span aria-hidden="true" className="-mr-0.5 h-2 w-2 shrink-0 rounded-full" style={{ background: o.color }} />}
            {o.label}
          </label>
        ))}
      </div>
    </div>
  );
}

// Tarjeta "¿Qué hay que hacer?": texto grande, detalles y abajo las celdas (tipo, precio)
export const WHAT_CELL = "flex min-h-[58px] flex-1 basis-[190px] flex-col justify-center border-l border-[#dfe6ed] px-[18px] first:border-l-0";
export function WhatCard({ id, label, value, onChange, placeholder, details, onDetails, detailsPh, detailsLabel, children, max = 120 }: {
  id: string; label: string; value: string; onChange: (v: string) => void; placeholder: string; details: string; onDetails: (v: string) => void; detailsPh: string; detailsLabel: string; children?: React.ReactNode; max?: number;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-[#cbd5df] transition-colors focus-within:border-[#0f766e]">
      <label htmlFor={id} className="block px-[18px] pt-3.5 text-[13px] font-semibold text-slate-600">{label}</label>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} maxLength={max} placeholder={placeholder} className="block w-full border-0 bg-transparent px-[18px] pb-2 pt-1 text-[18px] font-semibold text-[#0b1f3a] outline-none placeholder:font-medium placeholder:text-slate-500" />
      <textarea aria-label={detailsLabel} value={details} onChange={(e) => onDetails(e.target.value)} rows={Math.min(8, Math.max(2, details.split("\n").length + Math.floor(details.length / 90)))} placeholder={detailsPh} className="block w-full resize-none border-0 bg-transparent px-[18px] pb-2.5 text-[14px] leading-normal text-[#0b1f3a] outline-none placeholder:text-slate-500" />
      {children && <div className="flex flex-wrap border-t border-[#dfe6ed] bg-[#f8fafb]">{children}</div>}
    </section>
  );
}
export function MoneyCell({ id, label, value, onChange, readOnly }: { id: string; label: string; value: string; onChange: (v: string) => void; readOnly?: boolean }) {
  return (
    <label htmlFor={id} className={`${WHAT_CELL} !basis-[140px]`}>
      <span className="text-[12.5px] text-slate-600">{label}</span>
      <span className="flex gap-1 text-[14.5px] font-semibold text-[#0b1f3a]">$<input id={id} inputMode="decimal" value={value} readOnly={readOnly} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0.00" className="w-full min-w-0 border-0 bg-transparent p-0 font-semibold outline-none placeholder:text-slate-500" /></span>
    </label>
  );
}

// Lo que no siempre se usa: renglones cerrados con su resumen
const ICONS = {
  form: "M7 4h10v16H7zM10 9h4M10 13h4", list: "M4 7l2 2 3-4M4 16l2 2 3-4M13 7h7M13 16h7", note: "M4 20l1-4L16 5l3 3L8 19z", lock: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3",
  tools: "M14 6a4 4 0 0 0 5 5l-8 8a2.1 2.1 0 0 1-3-3l8-8M14 6l3-3", money: "M4 6h16v12H4zM12 9.5v5M4 10h2M18 14h2",
};
export const Folds = ({ children }: { children: React.ReactNode }) => <div className="divide-y divide-[#dfe6ed] rounded-2xl border border-[#cbd5df]">{children}</div>;
export function Fold({ icon, title, sum, hint, children }: { icon: keyof typeof ICONS; title: string; sum: string; hint?: string; children: React.ReactNode }) {
  const [on, setOn] = useState(false);
  return (
    <div>
      <button type="button" aria-expanded={on} onClick={() => setOn(!on)} className="flex min-h-[47px] w-full items-center gap-3 px-4 text-left text-[#0b1f3a]">
        <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[icon]} /></svg>
        <span className="shrink-0 text-[14px] font-semibold">{title}</span>
        <span className="min-w-0 flex-1 truncate text-right text-[13px] text-slate-600">{sum}</span>
        <svg viewBox="0 0 24 24" className={`h-[17px] w-[17px] shrink-0 text-slate-600 transition-transform duration-150 ${on ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {on && <div className="px-4 pb-4 md:pl-12">{hint && <p className="mb-2.5 text-[13px] text-slate-600">{hint}</p>}{children}</div>}
    </div>
  );
}
export const NOTE = "block w-full resize-y rounded-[11px] border border-[#cbd5df] bg-white px-3.5 py-2.5 text-[14px] leading-normal text-[#0b1f3a] outline-none placeholder:text-slate-500 focus:border-[#0f766e]";

// ¿Qué día?: los 7 días a la mano y el calendario completo en el mes
export function DayPick({ title, value, onChange, workDays, minDate }: { title: string; value: string; onChange: (v: string) => void; workDays?: number[] | null; minDate?: string }) {
  const jt = useJobsTx();
  const near = (v: string) => { const n = Math.round((fromIsoDay(v).getTime() - dayStart(new Date()).getTime()) / 864e5); return n >= 0 && n < 7 ? isoDay(new Date()) : v; };
  const [from, setFrom] = useState(() => near(value));
  useEffect(() => { if (value && (value < from || value > isoDay(addDays(fromIsoDay(from), 6)))) setFrom(near(value)); }, [value, from]);
  const open = workDays ?? [1, 2, 3, 4, 5];
  return (
    <div>
      <Big right={<DatePicker asLink value={value} onChange={onChange} minDate={minDate} />}>{title}</Big>
      <div className="grid grid-cols-7 gap-[5px]">
        {Array.from({ length: 7 }, (_, i) => addDays(fromIsoDay(from), i)).map((d) => {
          const v = isoDay(d), on = v === value, wd = jt.date(d, { weekday: "short" }).replace(".", "");
          return (
            <button key={v} type="button" aria-pressed={on} aria-label={jt.dayLong(d)} disabled={Boolean(minDate && v < minDate)} onClick={() => onChange(v)}
              className={`flex h-[62px] flex-col items-center justify-center rounded-[13px] border transition-colors disabled:opacity-40 ${on ? "border-[#0f766e] bg-[#0f766e] text-white" : `border-[#d3dce5] bg-white hover:border-[#0f766e] ${open.includes(d.getDay()) ? "text-[#0b1f3a]" : "text-slate-500"}`}`}>
              <span className="text-[12px] font-medium">{wd.charAt(0).toUpperCase() + wd.slice(1, 3)}</span><b className="text-[18px] font-bold leading-tight">{d.getDate()}</b>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const TIMES = Array.from({ length: 96 }, (_, i) => i * 15);
export function TimePick({ start, end, onStart, onEnd }: { start: number; end: number; onStart: (m: number) => void; onEnd: (m: number) => void }) {
  const t = useTranslations("jobForm");
  const jt = useJobsTx();
  const opts = TIMES.map((m) => ({ value: String(m), label: jt.time(new Date(2000, 0, 1, 0, m)) }));
  return (
    <div className="flex items-center rounded-[14px] border border-[#cbd5df] bg-white">
      <div className="min-w-0 flex-1"><SelectMenu size="time" value={String(start)} ariaLabel={t("startTime")} options={opts} onChange={(v) => onStart(Number(v))} /></div>
      <span className="shrink-0 rounded-[9px] bg-[#e9eef3] px-2.5 py-1 text-[12.5px] font-semibold text-slate-700">{end > start ? durationLabel(end - start) : "–"}</span>
      <div className="min-w-0 flex-1"><SelectMenu size="time" value={String(end)} ariaLabel={t("endTime")} options={opts.filter((o) => Number(o.value) > start)} onChange={(v) => onEnd(Number(v))} /></div>
    </div>
  );
}

export function ArrivalPick({ value, onChange, start }: { value: number; onChange: (m: number) => void; start: number }) {
  const t = useTranslations("win");
  const tj = useTranslations("jobForm");
  const jt = useJobsTx();
  const at = (m: number) => jt.time(new Date(2000, 0, 1, 0, Math.min(24 * 60 - 15, m)));
  return (
    <div>
      <Small>{tj("arrival")}</Small>
      <Seg aria={tj("arrival")} value={value} onChange={onChange} opts={Array.from(new Set([...ARRIVAL_WINDOWS, value])).sort((a, b) => a - b).map((m) => ({ value: m, label: m === 0 ? t("exact") : m < 60 ? `${m} min` : `${m / 60} h` }))} />
      <p className="mt-1.5 text-[13px] text-slate-600">{t("sees")} <b className="font-semibold text-[#0b1f3a]">{value ? t("seesRange", { a: at(start), b: at(start + value) }) : t("seesExact", { a: at(start) })}</b></p>
    </div>
  );
}

// ¿Quién va?: una persona por renglón. La primera marcada es la líder.
export function People({ team, ids, onToggle, onLead, disabled }: { team: TeamMember[]; ids: string[]; onToggle: (id: string) => void; onLead?: (id: string) => void; disabled?: boolean }) {
  const t = useTranslations("jobForm");
  const [q, setQ] = useState("");
  const many = team.length > 8, s = q.trim().toLowerCase();
  const list = !many ? team : [...team.filter((m) => ids.includes(m.user_id)), ...team.filter((m) => !ids.includes(m.user_id) && (!s || m.full_name.toLowerCase().includes(s))).slice(0, s ? 12 : 6)];
  return (
    <div className="flex flex-col gap-[7px]">
      {many && !disabled && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchTechs", { n: team.length })} aria-label={t("searchTechs", { n: team.length })} className="h-11 w-full rounded-[14px] border border-[#cbd5df] bg-white px-3.5 text-[14px] outline-none placeholder:text-slate-500 focus:border-[#0f766e]" />}
      {list.map((m) => {
        const i = ids.indexOf(m.user_id), on = i >= 0;
        return (
          <div key={m.user_id} className={`flex min-h-[52px] items-center rounded-[14px] border-[1.5px] bg-white pr-3 transition-colors ${on ? "border-[#0f766e]" : "border-[#d3dce5] hover:border-slate-400"}`}>
            <label className={`flex min-w-0 flex-1 items-center gap-[11px] self-stretch pl-2 ${disabled ? "" : "cursor-pointer"}`}>
              <input type="checkbox" checked={on} disabled={disabled} onChange={() => onToggle(m.user_id)} className="peer sr-only" />
              <TechDot t={m} size={34} ring={false} />
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[#0b1f3a] peer-focus-visible:underline">{m.full_name}</span>
              <span aria-hidden="true" className={`order-last ml-2 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px] border-2 ${on ? "border-[#0f766e] bg-[#0f766e]" : "border-slate-400 bg-white"}`}>{on && <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-white" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}</span>
              {onLead && on && i === 0 && ids.length > 1 && <span className="shrink-0 text-[12.5px] font-semibold text-[#0b5a54]">{t("lead")}</span>}
            </label>
            {onLead && i > 0 && <button type="button" onClick={() => onLead(m.user_id)} className="ml-2 shrink-0 rounded-lg px-2 py-2 text-[12.5px] font-semibold text-slate-600 hover:bg-[#e9f7f4] hover:text-[#0b5a54]">{t("makeLead")}</button>}
          </div>
        );
      })}
    </div>
  );
}
