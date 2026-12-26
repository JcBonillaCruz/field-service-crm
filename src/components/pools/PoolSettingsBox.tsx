"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { POOL_RANGES, PoolRanges } from "@/lib/pool-chem";
import { PoolSettings, RANGE_KEYS, RangeKey, numOf, poolRanges } from "@/lib/pools";
import { Pick, pH2 } from "@/components/pools/PoolBits";

// Paso M.3a · Configuración de Trabajos → Albercas. Se guarda sola, como las demás secciones.
export default function PoolSettingsBox({ companyId, settings, say }: { companyId: string; settings: PoolSettings; say: (m: string, err?: boolean) => void }) {
  const t = useTranslations("pools");
  const T = useTranslations("jobSettings");
  const tc = useTranslations("common");
  const [s, setS] = useState(settings);
  const [ver, setVer] = useState(0); // vuelve a pintar los números cuando uno no se aceptó
  const r = poolRanges(s);
  const card = "rounded-2xl border border-slate-200 bg-white p-5";
  async function patch(p: Partial<PoolSettings>) {
    const prev = s;
    setS({ ...s, ...p });
    const { error } = await createClient().from("pool_settings").upsert({ company_id: companyId, ...p, updated_at: new Date().toISOString() }, { onConflict: "company_id" });
    if (error) { setS(prev); setVer((n) => n + 1); say(tc("cantSave"), true); } else say(T("saved"));
  }
  function range(k: RangeKey, side: "min" | "max", raw: string) {
    const n = numOf(raw), cur = r[k];
    if (n === cur[side]) return;
    const next = { min: cur.min, max: cur.max, [side]: n ?? POOL_RANGES[k][side] };
    if (next.min >= next.max) { setVer((x) => x + 1); return say(t("eRange"), true); }
    patch({ ranges: { ...s.ranges, [k]: next } as Partial<PoolRanges> }); setVer((x) => x + 1);
  }
  const inp = "h-11 w-20 rounded-lg border border-slate-300 bg-white px-2 text-center text-[16px] font-semibold text-[#0b1f3a] outline-none focus:border-[#0f766e] sm:text-[14.5px]";
  return (
    <>
      <section className={card}><h2 className={pH2}>{t("chemicals")}</h2><p className="mb-2 text-[13px] text-slate-600">{t("setBillText")}</p>
        <Pick label={t("chemicals")} value={s.chem_billing} onChange={(chem_billing) => patch({ chem_billing })} options={(["included", "extra"] as const).map((v) => ({ value: v, label: t(`bill.${v}`) }))} /></section>
      <section className={card}><h2 className={pH2}>{t("setRanges")}</h2><p className="mb-2 text-[13px] text-slate-600">{t("setRangesText")}</p>
        <div key={ver} className="divide-y divide-slate-100">
          <div className="flex items-center gap-2 py-2.5"><span className="min-w-0 flex-1 text-[14.5px] font-medium text-[#0b1f3a]">{t("r.fc")}<span className="block text-[13px] font-normal text-slate-600">{t("r.fcSub")}</span></span>
            <span className="text-[13px] text-slate-600">{t("upTo")}</span>
            <input aria-label={`${t("r.fc")}, ${t("max")}`} inputMode="decimal" defaultValue={r.fcMax} className={inp} onBlur={(e) => { const n = numOf(e.target.value); if (n !== r.fcMax) { patch({ ranges: { ...s.ranges, fcMax: n && n > 0 ? n : POOL_RANGES.fcMax } }); setVer((x) => x + 1); } }} /></div>
          {r.fcMax > POOL_RANGES.fcMax && <p className="py-2.5 text-[13.5px] font-semibold text-[#be123c]">{t("warn.over_swim")}</p>}
          {RANGE_KEYS.map((k) => (
            <div key={k} className="flex items-center gap-2 py-2.5"><span className="min-w-0 flex-1 text-[14.5px] font-medium text-[#0b1f3a]">{t(`r.${k}`)}{k === "salt" && <span className="block text-[13px] font-normal text-slate-600">{t("r.saltSub")}</span>}</span>
              <input aria-label={`${t(`r.${k}`)}, ${t("min")}`} inputMode="decimal" defaultValue={r[k].min} className={inp} onBlur={(e) => range(k, "min", e.target.value)} />
              <span className="text-[13px] text-slate-600">{t("to")}</span>
              <input aria-label={`${t(`r.${k}`)}, ${t("max")}`} inputMode="decimal" defaultValue={r[k].max} className={inp} onBlur={(e) => range(k, "max", e.target.value)} /></div>
          ))}
        </div></section>
      <section className={card}>
        <div className="flex items-center gap-4"><span className="min-w-0 flex-1"><span className={pH2}>{t("setOld")}</span><span className="block text-[13px] text-slate-600">{t("setOldText")}</span></span>
          <button type="button" role="switch" aria-checked={s.old_alert} aria-label={t("setOld")} onClick={() => patch({ old_alert: !s.old_alert })} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${s.old_alert ? "bg-[#0f766e]" : "bg-slate-400"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${s.old_alert ? "left-[22px]" : "left-0.5"}`} /></button></div>
        {s.old_alert && <label className="mt-3 flex items-center gap-2 text-[14.5px] text-[#0b1f3a]">{t("atYears")}
          <input key={ver} inputMode="numeric" defaultValue={s.old_years} className={inp} onBlur={(e) => { const n = Math.round(numOf(e.target.value) ?? 0); if (n === s.old_years) return; if (n < 1 || n > 50) { setVer((x) => x + 1); return; } patch({ old_years: n }); }} />{t("years")}</label>}
      </section>
    </>
  );
}
