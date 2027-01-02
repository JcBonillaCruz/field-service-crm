"use client";

import { useState } from "react";
import { INDUSTRY_GROUPS } from "@/lib/types";
import { useTranslations } from "next-intl";
import { useIndustry } from "@/i18n/useIndustry";
import { INDUSTRY_ART } from "@/components/IndustryArt";

// Paso C.0c: tipo de negocio en dos pasos — primero el tipo (6 tarjetas), luego la rama (círculos con check).
// 10 dic: tarjetas cuadraditas (104×84) con ícono chico y nombre en una línea; "¿A qué se dedica?" separado con aire arriba y abajo.
// Solo los negocios que BrightPro atiende. Se guarda la rama en inglés ("Roofing", "Residential cleaning"…).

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
    <div id={id}>
      <div role="radiogroup" aria-label={t("typeQ")} className="grid grid-cols-3 gap-2 sm:grid-cols-[repeat(auto-fill,108px)]">
        {INDUSTRY_GROUPS.map((g) => {
          const on = type === g.key;
          const Art = INDUSTRY_ART[g.key];
          return (
            <button key={g.key} type="button" role="radio" aria-checked={on} onClick={() => pickType(g.key)}
              className={`group flex h-[84px] w-full min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border bg-white px-1 text-center text-[12px] font-semibold transition-[transform,border-color,background-color] duration-100 hover:-translate-y-0.5 ${on ? "border-[#0f766e] text-[#0b1f3a] ring-2 ring-[#14a39a]/20" : "border-slate-200 text-slate-700 hover:border-[#14a39a] hover:bg-[#e9f7f4]"}`}>
              <Art size={36} className="h-8 w-8 sm:h-9 sm:w-9" />
              <span className="w-full truncate leading-tight" title={t(`g.${g.key}`)}>{t(`g.${g.key}`)}</span>
            </button>
          );
        })}
      </div>

      {group && group.items.length > 1 && (
        <div className="mb-2 mt-6 animate-[bp-fade_0.25s_ease-out] border-y border-slate-100 py-5">
          <p className="mb-3 text-[13.5px] font-semibold text-slate-700">{t("branchQ")}</p>
          <div role="radiogroup" aria-label={t("branchQ")} className="flex flex-wrap gap-x-7 gap-y-3">
            {group.items.map((it) => {
              const on = value === it;
              return (
                <button key={it} type="button" role="radio" aria-checked={on} onClick={() => onChange(it)} className="group flex items-center gap-2 text-[13.5px] text-slate-700">
                  <span className={`flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full border-2 transition-colors ${on ? "border-[#0f766e] bg-[#0f766e]" : "border-slate-300 bg-white group-hover:border-[#14a39a]"}`}>
                    {on && <svg viewBox="0 0 20 20" className="h-3 w-3 text-white" fill="currentColor" aria-hidden="true"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>}
                  </span>
                  <span className={on ? "font-semibold text-[#0b1f3a]" : ""}>{tr(it)}</span>
                </button>
              );
            })}
          </div>
          {/* Paso M.0: Construcción de albercas trabaja con el módulo Construcción */}
          {group.key === "pool" && <p className="mt-3 text-[12.5px] leading-snug text-slate-500">{t("poolBuildNote")}</p>}
        </div>
      )}

      {/* Empresas viejas con un tipo que ya no está en la lista: se ve cuál tienen hasta que escojan otro */}
      {value && !found && !group && <p className="mt-3 text-[12.5px] text-slate-500">{t("current", { name: tr(value) })}</p>}
    </div>
  );
}
