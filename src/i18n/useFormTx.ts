"use client";

import { useCompanyModule } from "@/components/module-ctx";
import { useMemo } from "react";
import { useTranslations } from "next-intl";
import type { FormKind, FormTx } from "@/lib/job-forms";

// Paso 6.1: textos de los formularios Work / Tune-Up en el idioma de la persona.
// Si a un campo le falta su traducción se ve el texto original (inglés) de lib/job-forms.ts.
export function useFormTx(): FormTx {
  const t = useTranslations("forms");
  return useMemo<FormTx>(() => {
    const pick = (path: string, fallback: string) => (t.has(path) ? t(path) : fallback);
    return {
      section: (_k, s) => pick(`sec.${s.id}`, s.title),
      label: (k, f) => pick(`f.${k}.${f.key}`, f.label),
      option: (k, f, o) => pick(`o.${k}.${f.key}.${o.value}`, o.label),
      placeholder: (k, f) => (f.placeholder ? pick(`ph.${k}.${f.key}`, f.placeholder) : undefined),
      words: { orMore: t("orMore"), orLess: t("orLess") },
      attention: t("attention"),
      outOfRange: (range) => t("outOfRange", { range }),
      above: (tag, value) => t("above", { tag, value }),
      capOff: (off, tol) => t("capOff", { off, tol }),
      deltaT: t("deltaT"),
      tempRise: t("tempRise"),
      // Paso M.1: plomería
      oldHeater: (age, max) => t("oldHeater", { age, max }),
      finding: (ft, problem) => t("finding", { ft, problem }),
    };
  }, [t]);
}

export function useFormTitle() {
  const t = useTranslations("forms");
  return (k: FormKind) => t(`title.${k}`);
}

// Equipos del Job Site: tipos, garantía y nombre ("Condensadora · Trane 4TTR4036") en el idioma de la persona
const POOL_KINDS = ["pool_pump", "pool_filter", "pool_heater", "pool_chlorinator", "pool_cleaner", "pool_automation", "pool_light", "other"];
export function useEquipText() {
  const t = useTranslations("equipment");
  const mod = useCompanyModule();
  return useMemo(() => {
    // Paso M.3a: en albercas el equipo es otro (bomba, filtro…)
    const kinds = mod === "pool" ? POOL_KINDS : ["condenser", "air_handler", "furnace", "heat_pump", "package_unit", "mini_split", "coil", "thermostat", "water_heater", "other"];
    const full = (k: string) => (t.has(`kind.${k}`) ? t(`kind.${k}`) : t("kind.other"));
    const short = (k: string) => full(k).replace(/ \(.*\)$/, "");
    return {
      kindOptions: kinds.map((k) => ({ value: k, label: full(k) })),
      kindLabel: short,
      equipmentName: (e: { kind: string; brand: string | null; model: string | null }) => [short(e.kind), [e.brand, e.model].filter(Boolean).join(" ")].filter(Boolean).join(" · "),
      warranty: (w: "active" | "expiring" | "expired" | "check" | "unknown") => t(`warranty.${w}`),
    };
  }, [t, mod]);
}
