"use client";

import { useState } from "react";
import { INDUSTRY_GROUPS } from "@/lib/types";
import { useTranslations } from "next-intl";
import { useIndustry } from "@/i18n/useIndustry";

// Paso C.0c: tipo de negocio en dos pasos — primero el tipo (6 tarjetas), luego la rama (círculos con check).
// Solo los negocios que BrightPro atiende. Se guarda la rama en inglés ("Roofing", "Residential cleaning"…).
const ICONS: Record<string, { bg: string; d: React.ReactNode }> = {
  hvac: { bg: "linear-gradient(135deg,#38bdf8,#0369a1)", d: <><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" /><path d="M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5" /></> },
  plumbing: { bg: "linear-gradient(135deg,#60a5fa,#1d4ed8)", d: <><path d="M4 7h7a3 3 0 0 1 3 3v2h4" /><path d="M18 9v6" /><path d="M8 14s-2 2.4-2 3.6a2 2 0 0 0 4 0C10 16.4 8 14 8 14z" fill="currentColor" fillOpacity=".3" /></> },
  electrical: { bg: "linear-gradient(135deg,#fbbf24,#d97706)", d: <path d="M13 2 5 13.5h6L10 22l8-11.5h-6z" fill="currentColor" fillOpacity=".3" /> },
  cleaning: { bg: "linear-gradient(135deg,#2dd4bf,#0f766e)", d: <><path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z" fill="currentColor" fillOpacity=".3" /><path d="M18.5 15l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" /></> },
  construction: { bg: "linear-gradient(135deg,#fb923c,#c2410c)", d: <><path d="M4 16a8 8 0 0 1 16 0" fill="currentColor" fillOpacity=".3" /><path d="M3 16h18v3H3zM10 8.3V5.5h4v2.8" /></> },
  restoration: { bg: "linear-gradient(135deg,#818cf8,#4338ca)", d: <><path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5" /><path d="M12 11s-2.5 2.9-2.5 4.4a2.5 2.5 0 0 0 5 0C14.5 13.9 12 11 12 11z" fill="currentColor" fillOpacity=".3" /></> },
};

export default function IndustrySelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  const t = useTranslations("industry");
  const tr = useIndustry();
  const found = INDUSTRY_GROUPS.find((g) => g.items.includes(value));
  const [type, setType] = useState<string | null>(found?.key ?? null);
  const group = INDUSTRY_GROUPS.find((g) => g.key === type);

  const pickType = (k: string) => {
    setType(k);
    const g = INDUSTRY_GROUPS.find((x) => x.key === k)!;
    if (g.items.length === 1) onChange(g.items[0]);
    else if (!g.items.includes(value)) onChange("");
  };

  return (
    <div id={id} className="space-y-3">
      <div role="radiogroup" aria-label={t("typeQ")} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {INDUSTRY_GROUPS.map((g) => {
          const on = type === g.key;
          const ic = ICONS[g.key];
          return (
            <button key={g.key} type="button" role="radio" aria-checked={on} onClick={() => pickType(g.key)}
              className={`flex min-w-0 items-center gap-2.5 rounded-xl border bg-white px-2.5 py-2 text-left text-[13.5px] font-semibold transition-all hover:-translate-y-px ${on ? "border-[#0f766e] text-[#0b1f3a] ring-2 ring-[#14a39a]/20" : "border-slate-200 text-slate-700 hover:border-[#14a39a] hover:bg-[#e9f7f4]"}`}>
              <span className="flex h-8 w-8 flex-none items-center justify-center rounded-[9px] text-white shadow-[0_4px_10px_rgba(11,31,58,0.15)]" style={{ background: ic.bg }}>
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ic.d}</svg>
              </span>
              <span className="min-w-0 leading-tight">{t(`g.${g.key}`)}</span>
            </button>
          );
        })}
      </div>

      {group && group.items.length > 1 && (
        <div className="animate-[bp-fade_0.25s_ease-out]">
          <p className="mb-2 text-[13px] font-medium text-slate-600">{t("branchQ")}</p>
          <div role="radiogroup" aria-label={t("branchQ")} className="flex flex-wrap gap-x-4 gap-y-2.5">
            {group.items.map((it) => {
              const on = value === it;
              return (
                <button key={it} type="button" role="radio" aria-checked={on} onClick={() => onChange(it)} className="group flex items-center gap-2 text-[14px] text-slate-700">
                  <span className={`flex h-5 w-5 flex-none items-center justify-center rounded-full border-2 transition-colors ${on ? "border-[#0f766e] bg-[#0f766e]" : "border-slate-300 bg-white group-hover:border-[#14a39a]"}`}>
                    {on && <svg viewBox="0 0 20 20" className="h-3 w-3 text-white" fill="currentColor" aria-hidden="true"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>}
                  </span>
                  <span className={on ? "font-semibold text-[#0b1f3a]" : ""}>{tr(it)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Empresas viejas con un tipo que ya no está en la lista: se ve cuál tienen hasta que escojan otro */}
      {value && !found && !group && <p className="text-[12.5px] text-slate-500">{t("current", { name: tr(value) })}</p>}
    </div>
  );
}
