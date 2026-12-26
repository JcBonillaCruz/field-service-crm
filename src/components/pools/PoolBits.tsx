"use client";

import { useTranslations } from "next-intl";
import SectionTabs from "@/components/ui/SectionTabs";

// Paso M.3a · Piezas que comparten las pantallas de Albercas
export function PoolArt({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className="shrink-0">
      <rect x="4" y="17" width="40" height="25" rx="8" fill="#d8eff8" stroke="#7cc4de" strokeWidth="1.6" />
      <path d="M8 29c3 0 3 2.2 6 2.2s3-2.2 6-2.2 3 2.2 6 2.2 3-2.2 6-2.2 3 2.2 6 2.2M10 36c3 0 3 2 6 2s3-2 6-2 3 2 6 2 3-2 6-2" fill="none" stroke="#2b9cc4" strokeWidth="2" strokeLinecap="round" />
      <path d="M17 26V10a4 4 0 0 1 7.5-2M30 26V10a4 4 0 0 1 7.5-2M17 15h13M17 21h13" fill="none" stroke="#46566b" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}
export function DropArt({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className="shrink-0">
      <path d="M19 6h10M21 6v11L9.5 37.5A3.5 3.5 0 0 0 12.6 43h22.8a3.5 3.5 0 0 0 3.1-5.5L27 17V6" fill="#fff" stroke="#46566b" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M15.5 31h17l4 7.5a2 2 0 0 1-1.7 3H13.2a2 2 0 0 1-1.7-3z" fill="#7cc4de" />
      <circle cx="21" cy="35.5" r="1.6" fill="#fff" /><circle cx="27" cy="38" r="1.2" fill="#fff" />
    </svg>
  );
}
export function ReadArt({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className="shrink-0">
      <rect x="6" y="7" width="36" height="34" rx="7" fill="#fff" stroke="#46566b" strokeWidth="2.2" /><rect x="11" y="18" width="26" height="9" rx="2" fill="#d5f0e6" />
      <path d="M12 31l7-8 6 4 6-10 5 6" fill="none" stroke="#0f766e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /><circle cx="31" cy="17" r="3" fill="#d3183f" />
    </svg>
  );
}
export function RouteArt({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className="shrink-0">
      <path d="M13 38h17a7 7 0 0 0 0-14H19a7 7 0 0 1 0-14h13" fill="none" stroke="#b9c6d4" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M13 38h17a7 7 0 0 0 0-14H19a7 7 0 0 1 0-14h13" fill="none" stroke="#fff" strokeWidth="1.4" strokeDasharray="3 4" strokeLinecap="round" />
      <circle cx="11" cy="38" r="5" fill="#0f766e" stroke="#fff" strokeWidth="1.6" /><path d="M36 4a6.5 6.5 0 0 1 6.5 6.5c0 4.7-6.5 10-6.5 10s-6.5-5.3-6.5-10A6.5 6.5 0 0 1 36 4z" fill="#d3183f" /><circle cx="36" cy="10.5" r="2.3" fill="#fff" />
    </svg>
  );
}
export function RainArt({ size = 30, label }: { size?: number; label?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className="shrink-0" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <path d="M9 20a6 6 0 0 1 .8-11.9A8 8 0 0 1 25 10.5 5 5 0 0 1 24.5 20z" fill="#9fb3c8" /><path d="M11 23.5l-1.5 4M17 23.5l-1.5 4M23 23.5l-1.5 4" stroke="#2f7fd6" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
export function PoolTabs({ active }: { active: "routes" | "pools" | "readings" | "formulas" }) {
  const t = useTranslations("pools");
  return <SectionTabs aria={t("aria")} active={active} tabs={[
    { key: "routes", href: "/dashboard/jobs/pools/routes", label: t("tabRoutes"), art: <RouteArt /> },
    { key: "pools", href: "/dashboard/jobs/pools", label: t("tabPools"), art: <PoolArt /> },
    { key: "readings", href: "/dashboard/jobs/pools/readings", label: t("tabReadings"), art: <ReadArt /> },
    { key: "formulas", href: "/dashboard/jobs/pools/formulas", label: t("tabFormulas"), art: <DropArt /> },
  ]} />;
}

export const pCard = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
export const pH2 = "text-[15px] font-bold text-[#0b1f3a]";
export const pLab = "mb-1.5 block text-[13px] font-semibold text-slate-700";
export const pBtn = "inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-[14px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a] disabled:opacity-50";
export const pPri = "inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0b1f3a] px-5 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60";

// Opciones con circulito (una sola)
export function Pick<V extends string>({ value, options, onChange, label, column }: { value: V | null; options: { value: V; label: string; note?: string }[]; onChange: (v: V) => void; label: string; column?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex ${column ? "flex-col gap-1" : "flex-wrap gap-x-6 gap-y-1"}`}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)} className="flex min-h-[40px] items-center gap-2.5 text-left text-[14px] text-[#0b1f3a]">
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#0f766e]" : "border-slate-400"}`}>{on && <span className="h-2.5 w-2.5 rounded-full bg-[#0f766e]" />}</span>
            <span><span className={on ? "font-semibold" : ""}>{o.label}</span>{o.note && <span className="block text-[13px] text-slate-600">{o.note}</span>}</span>
          </button>
        );
      })}
    </div>
  );
}

// Número con su unidad a la derecha
export function NumField({ id, label, unit, value, onChange, placeholder, className = "" }: { id: string; label: string; unit?: string; value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className={pLab}>{label}</label>
      <span className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-3 focus-within:border-[#0f766e] focus-within:ring-4 focus-within:ring-[#14a39a]/15">
        <input id={id} inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
          className="h-full w-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] font-semibold text-[#0b1f3a] outline-none placeholder:font-normal placeholder:text-slate-500" />
        {unit && <span className="shrink-0 pl-2 text-[13px] text-slate-600">{unit}</span>}
      </span>
    </div>
  );
}
