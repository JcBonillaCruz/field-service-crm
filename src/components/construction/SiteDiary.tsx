"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { projectCode, shortDay, todayStr, addDays } from "@/lib/construction-projects";
import { CrewRow, LOG_COLS, SiteLog, WEATHER, WEATHER_ICON, Weather, crewHours, normalizeLog } from "@/lib/construction-site";
import SearchSelect from "@/components/ui/SearchSelect";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import AutoTextarea from "@/components/ui/AutoTextarea";
import { Toast } from "@/components/sales/SalesBits";
import { OutlineTag } from "@/components/AppIcons";
import { Icon, NumInput, btn, btnPri, card, fld, lbl } from "@/components/construction/TemplatesWorkspace";
import { SitePhotoStrip } from "@/components/construction/SitePhotos";

// =====================================================================
// Paso C.8 · Diario de obra — un registro por obra y por día.
//   Quién trabajó y cuántas horas, qué se hizo, material que llegó, clima, problemas y fotos.
//   Protege si el cliente reclama y explica los atrasos. Lo llena el técnico desde el celular.
//   Sin obra escogida: "Diario de hoy" (qué obras ya tienen su diario y cuáles faltan) + lo último que se escribió.
// =====================================================================

export type DiaryProject = { id: string; number: number; name: string; status: string; stages: { id: string; name: string; status: string }[] };
type Draft = { weather: Weather | null; stage_id: string; crew: CrewRow[]; work_done: string; materials: string; problems: string };
const blank = (stage = ""): Draft => ({ weather: null, stage_id: stage, crew: [{ name: "", hours: 8 }], work_done: "", materials: "", problems: "" });

export function WeatherIcon({ w, size = 18 }: { w: Weather; size?: number }) {
  const x = WEATHER_ICON[w];
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={x.c} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={x.d} /></svg>;
}

export default function SiteDiary({ companyId, actor, me, canManage, projects, recent, today: todayIn, initialProject, initialDate }: {
  companyId: string; actor: string; me: string; canManage: boolean; projects: DiaryProject[]; recent: SiteLog[];
  today: string; initialProject: string; initialDate: string;
}) {
  const t = useTranslations("csite");
  const router = useRouter();
  const [today, setToday] = useState(todayIn);
  useEffect(() => { setToday(todayStr()); }, []);
  const [pid, setPid] = useState(projects.some((p) => p.id === initialProject) ? initialProject : "");
  const [day, setDay] = useState(initialDate || todayIn);
  const [logs, setLogs] = useState<SiteLog[]>(recent);
  const [log, setLog] = useState<SiteLog | null>(null);
  const [d, setD] = useState<Draft>(blank());
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 3200); return () => clearTimeout(tm); } }, [toast]);

  const proj = projects.find((p) => p.id === pid) ?? null;
  const runStage = proj?.stages.find((s) => s.status === "run")?.id ?? "";
  const pName = (id: string) => projects.find((p) => p.id === id)?.name ?? t("closedProject");
  const sName = (p: string, s: string | null) => projects.find((x) => x.id === p)?.stages.find((x) => x.id === s)?.name ?? "";

  // Cambia la URL (para que "atrás" y compartir funcionen) sin recargar
  useEffect(() => {
    const q = new URLSearchParams();
    if (pid) q.set("project", pid);
    if (day && day !== today) q.set("date", day);
    window.history.replaceState(null, "", `/dashboard/construction/diary${q.toString() ? `?${q}` : ""}`);
  }, [pid, day, today]);

  // Historial de la obra + el registro de ese día
  useEffect(() => {
    if (!pid) { setLog(null); return; }
    let live = true;
    setLoading(true);
    createClient().from("construction_logs").select(LOG_COLS).eq("project_id", pid).order("log_date", { ascending: false }).limit(120)
      .then(({ data }) => {
        if (!live) return;
        const list = (data ?? []).map((r) => normalizeLog(r as Record<string, unknown>));
        setLogs(list); setLoading(false);
      });
    return () => { live = false; };
  }, [pid]);
  useEffect(() => {
    if (!pid) return;
    const x = logs.find((l) => l.project_id === pid && l.log_date === day) ?? null;
    setLog(x);
    setD(x ? { weather: x.weather, stage_id: x.stage_id ?? "", crew: x.crew.length ? x.crew : [{ name: "", hours: 8 }], work_done: x.work_done, materials: x.materials, problems: x.problems } : blank(runStage));
  }, [pid, day, logs, runStage]);

  const set = (x: Partial<Draft>) => setD((v) => ({ ...v, ...x }));
  const dirty = useMemo(() => {
    const base = log ? { weather: log.weather, stage_id: log.stage_id ?? "", crew: log.crew.length ? log.crew : [{ name: "", hours: 8 }], work_done: log.work_done, materials: log.materials, problems: log.problems } : blank(runStage);
    return JSON.stringify(base) !== JSON.stringify(d);
  }, [d, log, runStage]);

  async function save() {
    if (!proj) return;
    const crew = d.crew.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), hours: Math.round(Math.max(0, c.hours) * 10) / 10 }));
    if (!crew.length && !d.work_done.trim() && !d.problems.trim() && !d.materials.trim()) { setToast(t("e.empty")); return; }
    setBusy(true);
    const row = { weather: d.weather, stage_id: d.stage_id || null, crew, work_done: d.work_done.trim() || null, materials: d.materials.trim() || null, problems: d.problems.trim() || null };
    const sb = createClient();
    const res = log
      ? await sb.from("construction_logs").update({ ...row, updated_by_name: actor }).eq("id", log.id).select(LOG_COLS).single()
      : await sb.from("construction_logs").insert({ ...row, company_id: companyId, project_id: proj.id, log_date: day, author_name: actor }).select(LOG_COLS).single();
    setBusy(false);
    if (res.error || !res.data) { setToast(t("e.save")); return; }
    const saved = normalizeLog(res.data as Record<string, unknown>);
    setLogs((l) => [saved, ...l.filter((x) => x.id !== saved.id)].sort((a, b) => b.log_date.localeCompare(a.log_date)));
    setToast(log ? t("saved") : t("savedPhotos"));
    router.refresh();
  }
  async function remove() {
    if (!log || !(await confirmDelete({ title: t("delLogQ", { d: shortDay(log.log_date) }), download: { filename: `diario-${log.log_date}`, data: log } }))) return;
    const { error } = await createClient().from("construction_logs").delete().eq("id", log.id);
    if (error) { setToast(t("e.save")); return; }
    setLogs((l) => l.filter((x) => x.id !== log.id));
  }

  const ctx = proj ? { companyId, projectId: proj.id, actor, me, canManage, stages: proj.stages } : null;
  const canDel = log && (canManage || log.author_id === me);
  const todays = new Set(logs.filter((l) => l.log_date === today).map((l) => l.project_id));

  return (
    <section className="flex flex-col gap-4 px-4 pb-16 pt-5 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[20px] font-extrabold tracking-tight text-[#0b1f3a]">{t("diaryTitle")}</h1>
          <p className="mt-0.5 text-[13px] text-[#5b6b80]">{t("diarySub")}</p>
        </div>
        {proj && canManage && <Link prefetch={false} href={`/dashboard/construction/projects/${proj.id}`} className={btn}><Icon d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6" />{t("openProject")}</Link>}
      </div>

      <div className={`${card} grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_220px]`}>
        <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("project")}</span>
          <SearchSelect value={pid} onChange={setPid} placeholder={t("pickProject")} ariaLabel={t("project")}
            options={projects.map((p) => ({ value: p.id, label: p.name, hint: projectCode(p.number) }))} /></div>
        <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("day")}</span>
          <div className="flex items-center gap-1.5">
            <button type="button" aria-label={t("prevDay")} onClick={() => setDay(addDays(day, -1))} className="flex h-10 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-[#14a39a] hover:text-[#0f766e]"><Icon d="m15 6-6 6 6 6" /></button>
            <div className="min-w-0 flex-1"><DatePicker value={day} onChange={(v) => v <= today && setDay(v)} /></div>
            <button type="button" aria-label={t("nextDay")} disabled={day >= today} onClick={() => setDay(addDays(day, 1))} className="flex h-10 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-[#14a39a] hover:text-[#0f766e] disabled:opacity-40"><Icon d="m9 6 6 6-6 6" /></button>
          </div></div>
      </div>

      {projects.length === 0 && (
        <div className={`${card} px-6 py-10 text-center text-[13.5px] text-[#5b6b80]`}>{t("noProjects")}</div>
      )}

      {/* Sin obra: el diario de hoy de todas las obras */}
      {!proj && projects.length > 0 && (
        <div className={`${card} p-4`}>
          <div className="flex items-center justify-between gap-2"><h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("todayTitle")}</h2>
            <OutlineTag tone={todays.size >= projects.length ? "green" : "orange"}>{t("todayCount", { n: todays.size, m: projects.length })}</OutlineTag></div>
          <div className="mt-2 flex flex-col gap-1">
            {projects.map((p) => {
              const ok = todays.has(p.id);
              return (
                <button key={p.id} type="button" onClick={() => { setPid(p.id); setDay(today); }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] text-[#0b1f3a] transition-colors hover:bg-[#f3fbf8]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full" style={{ background: ok ? "#ecfdf5" : "#fff7ed", color: ok ? "#059669" : "#ea580c" }}>
                    <Icon d={ok ? "m5 12 5 5 9-10" : "M12 5v14M5 12h14"} className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1"><b className="block truncate">{p.name}</b><span className="block truncate text-[11.5px] text-[#5b6b80]">{p.stages.find((s) => s.status === "run")?.name ?? projectCode(p.number)}</span></span>
                  <span className="shrink-0 text-[12px] font-bold" style={{ color: ok ? "#047857" : "#c2410c" }}>{ok ? t("done") : t("missing")}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* El registro del día */}
      {proj && ctx && (
        <div className={`${card} p-4 sm:p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-bold text-[#0b1f3a]">{day === today ? t("todayOf", { name: proj.name }) : t("dayOf", { d: shortDay(day), name: proj.name })}</h2>
            {log ? <span className="text-[11.5px] text-[#5b6b80]">{t("by", { name: log.author_name || "—" })}{log.updated_by_name && log.updated_by_name !== log.author_name ? ` · ${t("editedBy", { name: log.updated_by_name })}` : ""}</span>
              : <OutlineTag tone="orange">{t("notYet")}</OutlineTag>}
          </div>
          {loading ? <div className="mt-4 h-40 animate-pulse rounded-xl bg-[#f1f5f9]" /> : (
            <>
              <div className="mt-4"><span className={`${lbl} mb-2 block`}>{t("weather")}</span>
                <div className="grid grid-cols-3 gap-x-3 gap-y-3.5 sm:flex sm:flex-wrap sm:gap-x-6">
                  {WEATHER.map((w) => {
                    const on = d.weather === w; const c = WEATHER_ICON[w].c;
                    return (
                      <button key={w} type="button" onClick={() => set({ weather: on ? null : w })} className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-[#0b1f3a]">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors" style={{ borderColor: c, background: on ? c : "#fff" }}>
                          {on && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                        </span>
                        <span className="shrink-0"><WeatherIcon w={w} size={16} /></span><span className="truncate">{t(`w.${w}`)}</span>
                      </button>
                    );
                  })}
                </div></div>

              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("stage")}</span>
                  <SelectMenu value={d.stage_id} onChange={(v) => set({ stage_id: v })} ariaLabel={t("stage")} placeholder={t("noStage")}
                    options={[{ value: "", label: t("noStage") }, ...proj.stages.map((s, i) => ({ value: s.id, label: `${i + 1} · ${s.name}` }))]} /></div>
                <div className="min-w-0">
                  <span className={`${lbl} mb-1 flex items-center justify-between`}><span>{t("crew")}</span><span className="text-[#0b1f3a]">{t("hoursTotal", { n: crewHours(d.crew.filter((c) => c.name.trim())) })}</span></span>
                  <div className="flex flex-col gap-2">
                    {d.crew.map((c, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <input className={`${fld} min-w-0 flex-1`} value={c.name} placeholder={t("crewPh")} onChange={(e) => set({ crew: d.crew.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)) })} />
                        <div className="w-24 shrink-0"><NumInput value={c.hours} max={24} suffix="h" ariaLabel={t("hours")} onChange={(n) => set({ crew: d.crew.map((x, k) => (k === i ? { ...x, hours: n } : x)) })} /></div>
                        <button type="button" aria-label={t("remove")} onClick={() => set({ crew: d.crew.length > 1 ? d.crew.filter((_, k) => k !== i) : [{ name: "", hours: 8 }] })}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:rotate-90 hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d="M6 6l12 12M18 6 6 18" /></button>
                      </div>
                    ))}
                    <button type="button" onClick={() => set({ crew: [...d.crew, { name: "", hours: d.crew[d.crew.length - 1]?.hours ?? 8 }] })} className="self-start text-[12.5px] font-bold text-[#0f766e] hover:underline">+ {t("addPerson")}</button>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid gap-4 lg:grid-cols-3">
                <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("workDone")}</span>
                  <AutoTextarea minRows={3} className={`${fld} h-auto py-2`} value={d.work_done} placeholder={t("workDonePh")} onChange={(v) => set({ work_done: v })} ariaLabel={t("workDone")} /></label>
                <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("materials")}</span>
                  <AutoTextarea minRows={3} className={`${fld} h-auto py-2`} value={d.materials} placeholder={t("materialsPh")} onChange={(v) => set({ materials: v })} ariaLabel={t("materials")} /></label>
                <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("problems")}</span>
                  <AutoTextarea minRows={3} className={`${fld} h-auto py-2`} value={d.problems} placeholder={t("problemsPh")} onChange={(v) => set({ problems: v })} ariaLabel={t("problems")} /></label>
              </div>

              <div className="mt-4"><span className={`${lbl} mb-2 block`}>{t("photosDay")}</span>
                {log ? <SitePhotoStrip key={log.id} ctx={ctx} filter={{ col: "log_id", id: log.id }} defaults={{ logId: log.id, stageId: d.stage_id || null, takenOn: day }} onToast={setToast} />
                  : <p className="rounded-xl bg-[#f8fafb] px-3 py-2.5 text-[12.5px] text-[#5b6b80]">{t("saveForPhotos")}</p>}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
                {canDel && <button type="button" onClick={remove} className="mr-auto text-[12.5px] font-semibold text-slate-400 transition-colors hover:text-[#be123c]">{t("delete")}</button>}
                <button type="button" className={btnPri} disabled={busy || !dirty} onClick={save}>{busy ? t("saving") : log ? t("saveChanges") : t("saveDiary")}</button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Historial */}
      {logs.length > 0 && (
        <div className={`${card} p-4`}>
          <h2 className="text-[15px] font-bold text-[#0b1f3a]">{proj ? t("historyOf", { name: proj.name }) : t("latest")}</h2>
          <div className="mt-2 flex flex-col gap-1">
            {logs.slice(0, 60).map((l) => <LogRow key={l.id} l={l} on={!!log && log.id === l.id} showProject={!proj} pName={pName} sName={sName}
              onClick={() => { setPid(l.project_id); setDay(l.log_date); window.scrollTo({ top: 0, behavior: "smooth" }); }} />)}
          </div>
        </div>
      )}

      {toast && <Toast text={toast} />}
    </section>
  );
}

export function LogRow({ l, on = false, showProject, pName, sName, onClick, href }: {
  l: SiteLog; on?: boolean; showProject: boolean; pName: (id: string) => string; sName: (p: string, s: string | null) => string; onClick?: () => void; href?: string;
}) {
  const t = useTranslations("csite");
  const hrs = crewHours(l.crew);
  const body = (
    <>
      <span className="flex w-[64px] shrink-0 flex-col items-start">
        <b className="text-[13px] text-[#0f766e]">{shortDay(l.log_date).replace(/\/\d{4}$/, "")}</b>
        {l.weather && <span className="mt-0.5 flex items-center gap-1 text-[11px] text-[#5b6b80]"><WeatherIcon w={l.weather} size={14} />{t(`w.${l.weather}`)}</span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{showProject ? pName(l.project_id) : sName(l.project_id, l.stage_id) || t("noStage")}{showProject && sName(l.project_id, l.stage_id) ? <span className="font-medium text-[#5b6b80]"> · {sName(l.project_id, l.stage_id)}</span> : null}</span>
        {l.work_done && <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-[#3b4c63]">{l.work_done}</span>}
        {l.materials && <span className="mt-0.5 block truncate text-[12px] text-[#5b6b80]"><b>{t("materialsShort")}:</b> {l.materials}</span>}
        {l.problems && <span className="mt-0.5 block truncate text-[12px] font-semibold text-[#c2410c]">⚠ {l.problems}</span>}
        <span className="mt-0.5 block truncate text-[11px] text-[#94a3b8]">{[l.crew.length ? t("crewLine", { n: l.crew.length, h: hrs }) : "", l.author_name].filter(Boolean).join(" · ")}</span>
      </span>
    </>
  );
  const cls = `flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] text-[#0b1f3a] transition-colors hover:bg-[#f3fbf8] ${on ? "bg-[#f3fbf8]" : ""}`;
  return href ? <Link prefetch={false} href={href} className={cls}>{body}</Link> : <button type="button" onClick={onClick} className={cls}>{body}</button>;
}
