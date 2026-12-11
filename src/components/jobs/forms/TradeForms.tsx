"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { FormKind, Range, Ranges, TRADE_RANGE_DEFS, formsOfModule, mergeRanges } from "@/lib/job-forms";
import { FormKindArt } from "@/components/jobs/forms/FormArt";

// =====================================================================
// Paso M.0 / M.1 · Configuración de Trabajos de cada oficio:
//  · Los formularios que trae el oficio (vienen listos; cada tipo de trabajo escoge cuál abre).
//  · "Lo que sale en rojo": presión de agua y años del calentador (Plomería). Se guarda junto a los
//    rangos de la compañía sin borrar nada más.
// =====================================================================
export function TradeFormsCard({ mod }: { mod: string }) {
  const t = useTranslations("tradeForms");
  const forms = formsOfModule(mod).filter((k) => k !== "work");
  if (!forms.length) return null;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{t(`formsOf.${mod}`)}</h2>
      <p className="text-[13px] text-slate-500">{t("formsReady")}</p>
      <ul className="mt-3 divide-y divide-slate-100">
        {forms.map((k: FormKind) => (
          <li key={k} className="flex items-center gap-3 py-2.5">
            <FormKindArt kind={k} size={36} className="shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-semibold text-[#0b1f3a]">{t(`form.${k}.name`)}</span>
              <span className="block text-[12.5px] text-slate-500">{t(`form.${k}.what`)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Row = { min: string; max: string };
export function TradeRanges({ mod, value, onSave }: { mod: string; value: unknown; onSave: (r: Ranges) => Promise<void> }) {
  const t = useTranslations("tradeForms");
  const tc = useTranslations("common");
  const defs = TRADE_RANGE_DEFS[mod] ?? [];
  const merged = mergeRanges(value);
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(defs.map((d) => [d.key, { min: merged[d.key]?.min != null ? String(merged[d.key]!.min) : "", max: merged[d.key]?.max != null ? String(merged[d.key]!.max) : "" }])));
  const [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  if (!defs.length) return null;
  const set = (k: string, side: keyof Row, v: string) => { setErr(""); setDirty(true); setRows((x) => ({ ...x, [k]: { ...x[k], [side]: v.replace(/[^\d.]/g, "").slice(0, 6) } })); };
  async function save() {
    const base = (value && typeof value === "object" ? value : {}) as Ranges; // lo demás que ya tenía la compañía se queda
    const out: Ranges = { ...base };
    for (const d of defs) {
      const r = rows[d.key], min = r.min === "" ? null : Number(r.min), max = r.max === "" ? null : Number(r.max);
      if (min !== null && max !== null && min > max) return setErr(t("lowHigh", { label: t(`range.${d.key}`) }));
      out[d.key] = { min, max } as Range;
    }
    setBusy(true); await onSave(out); setBusy(false); setDirty(false);
  }
  const inp = "w-16 shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-right text-[14.5px] font-semibold text-[#0b1f3a] outline-none placeholder:font-normal placeholder:text-slate-300 focus:border-[#0f766e] focus:bg-white";
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{t("redTitle")}</h2>
      <p className="max-w-xl text-[13px] text-slate-500">{t("redIntro")}</p>
      <div className="mt-3">
        {defs.map((d) => (
          <div key={d.key} className="flex items-center gap-2 border-b border-slate-100 py-2">
            <span className="min-w-0 flex-1 text-[14px] font-medium text-[#0b1f3a]">{t(`range.${d.key}`)}</span>
            {d.key === "heater_age" ? <span className="shrink-0 text-[12px] text-slate-400">{t("moreThan")}</span>
              : <input inputMode="decimal" value={rows[d.key].min} placeholder={t("low")} aria-label={t("low")} onChange={(e) => set(d.key, "min", e.target.value)} className={inp} />}
            <input inputMode="decimal" value={rows[d.key].max} placeholder={t("high")} aria-label={t("high")} onChange={(e) => set(d.key, "max", e.target.value)} className={inp} />
            <span className="w-12 shrink-0 text-[12px] text-slate-400">{t(`unit.${d.key}`)}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-slate-400">{t("redToday")}</p>
      {err && <p role="alert" className="mt-3 rounded-lg bg-[#fff1f2] px-3 py-2 text-[13px] font-medium text-[#be123c]">{err}</p>}
      <div className="mt-3 flex justify-end">
        <button type="button" onClick={save} disabled={!dirty || busy} className="rounded-lg bg-[#0b1f3a] px-4 py-2 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:bg-slate-200 disabled:text-slate-400">{busy ? tc("saving") : t("saveRed")}</button>
      </div>
    </section>
  );
}
