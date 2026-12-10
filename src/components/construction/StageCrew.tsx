"use client";

import Link from "next/link";
import { useRef } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { money } from "@/lib/finance-period";
import { confirmDelete } from "@/lib/confirm";
import { hm } from "@/lib/timesheets";
import type { Project } from "@/lib/construction-projects";
import { SCREW_COLS, crewCost, crewMinutes, hoursHref, hoursKey, normalizeStageCrew, type CrewOption, type StageCrew as Crew, type StageHours } from "@/lib/stage-crew";
import SelectMenu from "@/components/ui/SelectMenu";
import SearchSelect from "@/components/ui/SearchSelect";
import MoneyInput from "@/components/ui/MoneyInput";
import { OutlineTag } from "@/components/AppIcons";
import { Icon, fld, lbl } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.11c · Gente de una etapa (dentro del editor de la etapa; solo dueño y manager)
//   Con app → sus horas salen solas del reloj (trabajos agendados en esta etapa). Tocar su nombre → sus horas en Reportes.
//   Sin app → las horas se escriben a mano.
//   Por hora = horas × tarifa · Por trabajo = monto fijo por la etapa. Suma en Costo vs. presupuesto (Mano de obra).
// =====================================================================

const r2 = (n: number) => Math.round(n * 100) / 100;
const reloadCosts = () => window.dispatchEvent(new Event("bp:costsReload"));

export default function StageCrew({ project: p, stageId, crew, setCrew, hours, options, actor, onToast }: {
  project: Project; stageId: string; crew: Crew[]; setCrew: (fn: (v: Crew[]) => Crew[]) => void;
  hours: Map<string, StageHours>; options: CrewOption[]; actor: string; onToast: (s: string) => void;
}) {
  const t = useTranslations("screw");
  const sb = () => createClient();
  const mine = crew.filter((c) => c.stage_id === stageId).sort((a, b) => a.position - b.position);
  const free = options.filter((o) => !mine.some((c) => (o.user_id && c.user_id === o.user_id) || (o.crew_member_id && c.crew_member_id === o.crew_member_id)));

  async function add(key: string) {
    const o = key === "__new" ? null : options.find((x) => x.key === key);
    if (key !== "__new" && !o) return;
    const { data, error } = await sb().from("construction_stage_crew").insert({
      company_id: p.company_id, project_id: p.id, stage_id: stageId, user_id: o?.user_id ?? null, crew_member_id: o?.crew_member_id ?? null,
      name: o?.name ?? t("newPerson"), pay_type: o?.pay_type ?? "hourly", rate: o?.rate ?? 0, position: mine.length, created_by_name: actor,
    }).select(SCREW_COLS).single();
    if (error || !data) { onToast(error?.code === "23505" ? t("already") : t("err")); return; }
    setCrew((v) => [...v, normalizeStageCrew(data as Record<string, unknown>)]);
    reloadCosts();
  }

  // Se ve al instante y se guarda solo al dejar de escribir
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  function edit(c: Crew, x: Partial<Crew>) {
    setCrew((v) => v.map((y) => (y.id === c.id ? { ...y, ...x } : y)));
    const k = `${c.id}:${Object.keys(x).join(",")}`;
    clearTimeout(timers.current[k]);
    timers.current[k] = setTimeout(async () => {
      const body = "name" in x ? { ...x, name: String(x.name ?? "").trim() || t("newPerson") } : x;
      const { error } = await sb().from("construction_stage_crew").update(body).eq("id", c.id);
      if (error) { onToast(t("err")); return; }
      reloadCosts();
    }, x.pay_type ? 0 : 700);
  }
  async function del(c: Crew) {
    if (!(await confirmDelete({ title: t("delQ", { name: c.name }) }))) return;
    const { error } = await sb().from("construction_stage_crew").delete().eq("id", c.id);
    if (error) { onToast(t("err")); return; }
    setCrew((v) => v.filter((x) => x.id !== c.id));
    reloadCosts();
  }

  const total = r2(mine.reduce((a, c) => a + crewCost(c, hours), 0));
  const grid = "lg:grid-cols-[minmax(0,1fr)_8.5rem_7rem_minmax(0,9rem)_5.5rem_2rem]";

  return (
    <div className="mt-4 rounded-xl border border-[#e3e9ec] p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <span className={lbl}>{t("title")}</span>
          <p className="text-[11.5px] text-[#94a3b8]">{t("sub")}</p>
        </div>
        {mine.length > 0 && <span className="text-right"><b className="block text-[14px] text-[#be123c]">{money(total)}</b><span className="text-[11px] text-[#94a3b8]">{t("labor")}</span></span>}
      </div>

      {mine.length > 0 && (
        <div className={`mt-3 hidden gap-2 px-0.5 lg:grid ${grid}`}>
          <span className={lbl}>{t("person")}</span><span className={lbl}>{t("pay")}</span><span className={lbl}>{t("rate")}</span><span className={lbl}>{t("hours")}</span><span className={`${lbl} text-right`}>{t("cost")}</span><span />
        </div>
      )}
      <div className="mt-1.5 flex flex-col gap-2">
        {mine.map((c) => {
          const mins = crewMinutes(c, hours);
          const h = c.user_id ? hours.get(hoursKey(c.stage_id, c.user_id)) : undefined;
          const perJob = c.pay_type === "per_job";
          return (
            <div key={c.id} className="rounded-xl border border-[#eef2f4] p-2 lg:border-0 lg:p-0">
              <div className={`grid grid-cols-2 items-center gap-2 ${grid}`}>
                <div className="col-span-2 flex min-w-0 items-center gap-2 lg:col-span-1">
                  {c.user_id
                    ? <Link prefetch={false} href={hoursHref(c.user_id, h?.first_day ?? p.start_date)} title={t("seeHours")} className="truncate text-[13px] font-bold text-[#0b1f3a] hover:text-[#0f766e] hover:underline">{c.name}</Link>
                    : c.crew_member_id ? <b className="truncate text-[13px] text-[#0b1f3a]">{c.name}</b>
                      : <input className={`${fld} h-9 text-[13px]`} value={c.name} aria-label={t("person")} onChange={(e) => edit(c, { name: e.target.value })} />}
                  <OutlineTag tone={c.user_id ? "teal" : "gray"} className="shrink-0">{c.user_id ? t("withApp") : t("noApp")}</OutlineTag>
                </div>
                <SelectMenu value={c.pay_type} onChange={(v) => edit(c, { pay_type: v === "per_job" ? "per_job" : "hourly" })} ariaLabel={t("pay")}
                  options={[{ value: "hourly", label: t("hourly") }, { value: "per_job", label: t("perJob") }]} />
                <MoneyInput value={c.rate} onChange={(v) => edit(c, { rate: v })} ariaLabel={perJob ? t("amountStage") : t("rateHour")} left className="h-9 text-[13px]" />
                <div className="min-w-0 text-[12.5px] text-[#3b4c63]">
                  {perJob ? <span className="text-[#94a3b8]">{t("fixed")}</span> : (
                    <div className="flex items-center gap-1.5">
                      {c.user_id && <span className="whitespace-nowrap font-semibold">{t("clock", { h: hm(mins.clock, "0h") })}{h?.open_now ? " ·" : ""}{h?.open_now && <span className="ml-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[#f59e0b] align-middle" />}</span>}
                      <input className={`${fld} h-9 w-[4.5rem] shrink-0 px-2 text-right text-[13px]`} type="number" min={0} step="0.25" inputMode="decimal" value={c.manual_hours || ""} placeholder={c.user_id ? "+0" : "0"}
                        aria-label={c.user_id ? t("extraHours") : t("hoursHand")} title={c.user_id ? t("extraHours") : t("hoursHand")} onChange={(e) => edit(c, { manual_hours: Math.max(0, Number(e.target.value) || 0) })} />
                      <span className="text-[11.5px] text-[#94a3b8]">h</span>
                    </div>
                  )}
                </div>
                <span className="text-right text-[13px] font-bold text-[#be123c]">{money(crewCost(c, hours))}</span>
                <button type="button" aria-label={t("delete")} onClick={() => del(c)} className="flex h-8 w-8 items-center justify-center justify-self-end rounded-lg text-slate-400 transition-colors hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></button>
              </div>
              <p className="mt-1 text-[11.5px] text-[#5b6b80]">
                {perJob ? t("hint.perJob") : c.user_id ? (mins.clock > 0 ? t("hint.clock", { h: hm(mins.total, "0h") }) : t("hint.noClock")) : t("hint.hand")}
              </p>
            </div>
          );
        })}
        {mine.length === 0 && <p className="text-[12.5px] text-[#94a3b8]">{t("empty")}</p>}
      </div>

      <div className="mt-3 w-full sm:w-80">
        <SearchSelect value="" onChange={(v) => { if (v) add(v); }} ariaLabel={t("add")} placeholder={t("add")}
          options={[{ value: "__new", label: `+ ${t("addNoApp")}` }, ...free.map((o) => ({ value: o.key, label: o.name, hint: o.hint, search: o.hint }))]} />
      </div>
    </div>
  );
}
