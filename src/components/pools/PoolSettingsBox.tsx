"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { POOL_RANGES, PoolRanges } from "@/lib/pool-chem";
import { DEFAULT_TASKS, PoolSettings, PoolTask, isBaseTask, RANGE_KEYS, RangeKey, numOf, poolRanges } from "@/lib/pools";
import SelectMenu from "@/components/ui/SelectMenu";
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
  const tasks = s.tasks ?? DEFAULT_TASKS, [newTask, setNewTask] = useState("");
  const setTask = (id: string, p: Partial<PoolTask>) => patch({ tasks: tasks.map((k) => (k.id === id ? { ...k, ...p } : k)) });
  const addTask = () => { const label = newTask.trim().slice(0, 80); if (!label) return; patch({ tasks: [...tasks, { id: Math.random().toString(36).slice(2, 10), label, months: 0 }] }); setNewTask(""); };
  const often = [0, 1, 2, 3, 6, 12].map((n) => ({ value: String(n), label: n ? t("everyMonths", { n }) : t("everyVisit") }));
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
      <section className={card}><h2 className={pH2}>{t("setTasks")}</h2><p className="mb-1 text-[13px] text-slate-600">{t("setTasksText")}</p>
        <div className="divide-y divide-slate-100">{tasks.map((k) => { const name = k.label || (isBaseTask(k.id) ? t(`task.${k.id}` as never) : ""); return (
          <div key={k.id} className="flex flex-wrap items-center gap-2 py-2.5"><span className="min-w-0 flex-1 basis-40 text-[14.5px] font-medium text-[#0b1f3a]">{name}{k.id === "cell" && <span className="block text-[13px] font-normal text-slate-600">{t("onlySalt")}</span>}</span>
            <div className="w-44"><SelectMenu size="sm" value={String(k.months)} ariaLabel={name} options={often} onChange={(v) => setTask(k.id, { months: Number(v) })} /></div>
            <button type="button" onClick={() => patch({ tasks: tasks.filter((x) => x.id !== k.id) })} className="h-10 rounded-lg px-2 text-[13.5px] font-semibold text-[#be123c] hover:bg-[#fff1f2]">{tc("remove")}</button></div>); })}</div>
        <div className="mt-2 flex gap-2"><input value={newTask} maxLength={80} aria-label={t("newTask")} placeholder={t("newTaskPh")} onChange={(e) => setNewTask(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addTask(); }} className="h-11 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-[16px] outline-none placeholder:text-slate-500 focus:border-[#0f766e] sm:text-[14.5px]" /><button type="button" onClick={addTask} className="h-11 rounded-lg border border-slate-300 px-4 text-[14px] font-semibold text-[#0b1f3a] hover:border-[#0b1f3a]">{tc("add")}</button></div>
        <div className="mt-4 flex items-center gap-4 border-t border-slate-100 pt-4"><span className="min-w-0 flex-1"><span className="block text-[14.5px] font-medium text-[#0b1f3a]">{t("setPhoto")}</span><span className="block text-[13px] text-slate-600">{t("setPhotoText")}</span></span>
          <button type="button" role="switch" aria-checked={s.photo_required} aria-label={t("setPhoto")} onClick={() => patch({ photo_required: !s.photo_required })} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${s.photo_required ? "bg-[#0f766e]" : "bg-slate-400"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${s.photo_required ? "left-[22px]" : "left-0.5"}`} /></button></div></section>
      <section className={card}>
        <div className="flex items-center gap-4"><span className="min-w-0 flex-1"><span className={pH2}>{t("setOld")}</span><span className="block text-[13px] text-slate-600">{t("setOldText")}</span></span>
          <button type="button" role="switch" aria-checked={s.old_alert} aria-label={t("setOld")} onClick={() => patch({ old_alert: !s.old_alert })} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${s.old_alert ? "bg-[#0f766e]" : "bg-slate-400"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${s.old_alert ? "left-[22px]" : "left-0.5"}`} /></button></div>
        {s.old_alert && <label className="mt-3 flex items-center gap-2 text-[14.5px] text-[#0b1f3a]">{t("atYears")}
          <input key={ver} inputMode="numeric" defaultValue={s.old_years} className={inp} onBlur={(e) => { const n = Math.round(numOf(e.target.value) ?? 0); if (n === s.old_years) return; if (n < 1 || n > 50) { setVer((x) => x + 1); return; } patch({ old_years: n }); }} />{t("years")}</label>}
      </section>
      {/* Paso M.3d: correo de resumen al cliente después de cada visita */}
      <section className={card}>
        <div className="flex items-center gap-4"><span className="min-w-0 flex-1"><span className={pH2}>{t("setEmail")}</span><span className="block text-[13px] text-slate-600">{t("setEmailText")}</span></span>
          <button type="button" role="switch" aria-checked={s.email_client} aria-label={t("setEmail")} onClick={() => patch({ email_client: !s.email_client })} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${s.email_client ? "bg-[#0f766e]" : "bg-slate-400"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${s.email_client ? "left-[22px]" : "left-0.5"}`} /></button></div>
      </section>
      {/* Paso M.3d: costo de mano de obra por hora, para el costo por alberca (dueño y gerente) */}
      <section className={card}>
        <span className={pH2}>{t("setLabor")}</span><span className="mt-0.5 block text-[13px] text-slate-600">{t("setLaborText")}</span>
        <label className="mt-3 flex items-center gap-2 text-[14.5px] text-[#0b1f3a]"><span className="text-slate-500">$</span>
          <input key={ver} inputMode="decimal" defaultValue={s.labor_cost ?? ""} placeholder="0" aria-label={t("setLabor")} className={inp} onBlur={(e) => { const raw = e.target.value.trim(); const n = raw === "" ? null : numOf(raw); if ((n ?? null) === (s.labor_cost ?? null)) return; if (n !== null && (n < 0 || n > 100000)) { setVer((x) => x + 1); return; } patch({ labor_cost: n }); }} />{t("perHour")}</label>
      </section>
    </>
  );
}
