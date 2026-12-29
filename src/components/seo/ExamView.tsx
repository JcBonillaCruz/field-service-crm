"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import SelectMenu from "@/components/ui/SelectMenu";
import { OutlineTag } from "@/components/AppIcons";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import { SeoMember, SeoStatus, SeoTask, shiftDay } from "@/lib/seo";
import type { LocalData } from "@/lib/seo-data";
import { byDay, localOf, sameSpot } from "@/lib/seo-local";
import { ExamFull, ExamTask, Find, GROUPS, GroupKey, PARTS, PartKey, STAGES, Target, WHENS, after, byDistance, diffOf, dueOf, kindOfFind, scoresOf, sortFinds, totalOf } from "@/lib/seo-exam";
import { DueTag, Icon, PAGE, TickBox, Who, clientHref, sCard, sH2, sLink, sPri, sSec, sSub, useCopy, useSeoFmt, useSeoToast } from "@/components/seo/SeoBits";
import { DistanceChart, RIVAL_COLOR, RaceChart, Radar, RankGrid, ScoreRing, ScoreSpark, SplitDonut, TrendChart } from "@/components/seo/ExamCharts";
import { usePoints } from "@/components/seo/SeoScans";
import TaskWindow, { TaskPreset } from "@/components/seo/TaskWindow";
import { useMoveTask } from "@/components/seo/useTasks";
import { Win, useWin } from "@/components/seo/SeoWin";

type F = ReturnType<typeof useSeoFmt>;
type T = (k: string, v?: Record<string, string | number>) => string;
const TABS = ["result", "checks", "plan", "diff"] as const;
type Tab = (typeof TABS)[number];
const line = "border-t border-[#edf1f3]", AGAIN = "audit-again";
const change = (n: number) => (n > 0 ? "text-[#17663f]" : n < 0 ? "text-[#a32020]" : "text-[#55657a]"), sign = (n: number) => (n > 0 ? `+${n}` : String(n));

// =====================================================================
// Paso M.5f · Resultado de la auditoría: la nota y las 6 calificaciones, dónde se pierde, qué está mal y qué poner, todo lo que se revisó,
// el plan con su avance y la comparación con cualquier auditoría anterior. Los números salen de lib/seo-exam.ts.
// =====================================================================
export default function ExamView({ companyId, first, clients, team, tab: tabIn }: { companyId: string; first: ExamFull; clients: { id: string; name: string; active: boolean }[]; team: SeoMember[]; tab?: string }) {
  const [d, setD] = useState(first), x = d.exam, e = x.data, f = useSeoFmt(d.today), t = useCallback<T>((k, v) => f.t(`xa.${k}`, v), [f]), es = useLocale() === "es";
  const [tab, setTab] = useState<Tab>(TABS.includes(tabIn as Tab) ? (tabIn as Tab) : "result"), [look, setLook] = useState<Find | null>(null), [pick, setPick] = useState(false), [open, setOpen] = useState<{ task: SeoTask | null; preset?: TaskPreset } | null>(null);
  const [toast, say] = useSeoToast(), copy = useCopy(say), turn = useRef(0);
  useEffect(() => { setD(first); turn.current++; }, [first]);
  const load = useCallback(async () => { const me = ++turn.current, { data, error } = await createClient().rpc("seo_exam_get", { p_id: x.id }); if (me === turn.current && !error && data) setD(data as ExamFull); }, [x.id]);
  const soon = useRef<ReturnType<typeof setTimeout>>(); useEffect(() => () => clearTimeout(soon.current), []);
  useLive(["seo_exams", "seo_tasks"], () => { clearTimeout(soon.current); soon.current = setTimeout(load, 200); });
  const go = (k: Tab) => { setTab(k); window.history.replaceState(null, "", `/dashboard/marketing/audits/${x.id}${k === "result" ? "" : `?tab=${k}`}`); };
  const finds = useMemo(() => sortFinds(e.finds), [e.finds]), okN = finds.filter((q) => x.confirmed[q.id]).length, taskOf = useMemo(() => new Map(d.tasks.map((q) => [q.fid, q])), [d.tasks]);
  const ok = async (id: string) => {
    const on = !x.confirmed[id], put = (c: ExamFull["exam"]["confirmed"]) => setD((o) => ({ ...o, exam: { ...o.exam, confirmed: c } })), old = x.confirmed, next = { ...old }; if (on) next[id] = { by: "", at: "" }; else delete next[id];
    put(next); const { data, error } = await createClient().rpc("seo_exam_ok", { p_id: x.id, p_fid: id, p_on: on }); if (error) { put(old); say(f.t("moveFail")); } else put(data as ExamFull["exam"]["confirmed"]);
  };
  const names = Object.fromEntries(PARTS.map((k) => [k, t(`part.${k}`)])) as Record<PartKey, string>;
  const time = f.here ? new Date(x.at).toLocaleTimeString(f.tag, { hour: "numeric", minute: "2-digit" }) : "";
  const inPlan = finds.some((q) => taskOf.has(q.id));
  return (
    <div className={PAGE}>
      <Link prefetch={false} href={`/dashboard/marketing/audits?client=${x.client_id}`} className="-ml-1 mb-2 inline-flex h-8 items-center gap-1 text-[13px] font-semibold text-[#55657a] hover:text-[#0b1f3a]"><Icon n="left" size={15} />{t("title")}</Link>
      <header className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-3"><div className="min-w-0 flex-1 basis-72"><h1 className="break-words text-[20px] font-bold leading-tight tracking-tight">{t("of", { x: x.client })}</h1><p className="mt-0.5 text-[13.5px] text-[#55657a]">{[t("withClaude"), f.long(x.day), time, x.by].filter(Boolean).join(" · ")}</p></div>
        <div className="flex flex-wrap gap-2.5 max-sm:w-full"><Link prefetch={false} href={clientHref(x.client_id)} className={`${sSec} max-sm:flex-1`}>{f.t("al.seeClient")}</Link><Link prefetch={false} href={`/dashboard/marketing/audits/${x.id}/pdf`} className={`${sSec} max-sm:flex-1`}><Icon n="file" />{t("pdf.open")}</Link><Link prefetch={false} href={`/dashboard/marketing/audits?client=${x.client_id}`} className={`${sPri} max-sm:w-full`}><Icon n="search" />{t("redoB")}</Link></div></header>
      <div role="tablist" className="-mx-4 mb-5 flex gap-6 overflow-x-auto border-b border-[#dfe6ea] px-4 sm:mx-0 sm:px-0">{TABS.map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => go(k)} className={`h-11 shrink-0 whitespace-nowrap border-b-[3px] text-[14px] transition-colors ${tab === k ? "border-[#0f766e] font-semibold text-[#0f766e]" : "border-transparent font-medium text-[#55657a] hover:text-[#0b1f3a]"}`}>{t(`tab.${k}`)}</button>)}</div>
      {!x.last && <p className={`${sCard} mb-5 px-5 py-3 text-[13.5px]`}>{t("oldOne")}</p>}
      {tab === "result" ? <div className="space-y-5">
        <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border bg-white px-4 py-3 text-[13.5px] ${okN === finds.length ? "border-[#17803d]" : "border-[#e8a06a]"}`}><Icon n={okN === finds.length ? "check" : "warn"} size={19} color={okN === finds.length ? "#17803d" : "#b34a17"} width={2} /><span className="min-w-0 flex-1"><b className="font-semibold">{t(okN === finds.length ? "allOk" : "checkT")}</b>{okN < finds.length && ` ${t("checkS")}`}</span><b className="font-semibold tabular-nums">{t("okN", { a: okN, b: finds.length })}</b></p>
        <section className={`${sCard} grid grid-cols-1 items-center gap-x-10 gap-y-7 p-[22px] lg:grid-cols-2`}>
          <div className="flex flex-col items-center gap-x-7 gap-y-5 text-center sm:flex-row sm:text-left"><ScoreRing n={x.score} goal={x.goal} size={164} of={t("of100")} label={t("score")} /><div className="min-w-0"><h2 className="break-words text-[20px] font-bold leading-[1.35] [text-wrap:balance]">{e.head}</h2>{e.sum && <p className="mt-1.5 break-words text-[14px] leading-[1.55] text-[#55657a]">{e.sum}</p>}</div></div>
          <div className="min-w-0"><h3 className={sH2}>{t("trend")}</h3><p className="mb-1 mt-0.5 text-[13px] text-[#55657a]">{t("trendS")}</p><TrendChart pts={d.past.map((p) => ({ x: f.short(p.day), n: p.score }))} goal={x.goal} goalLabel={t("goalN", { n: x.goal })} goalDay={f.short(shiftDay(x.day, 30))} label={t("trend")} /></div></section>
        <TargetPart d={d} t={t} onLook={setLook} />
        <section className={`${sCard} p-[22px]`}><div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2"><div><h2 className={sH2}>{t("six")}</h2><p className="mt-0.5 text-[13px] text-[#55657a]">{t(d.past.length > 1 ? "sixS" : "sixS1")}</p></div><p className="flex gap-5 text-[13px]"><span className="flex items-center gap-2"><i className="h-[3px] w-[18px] rounded bg-[#0f766e]" />{f.t("today")}</span><span className="flex items-center gap-2"><i className="w-[18px] border-t-[3px] border-dotted border-[#0b1f3a]" />{t("goal30")}</span></p></div>
          <div className="mt-4 grid grid-cols-1 items-center gap-x-8 gap-y-4 xl:grid-cols-[minmax(0,.62fr)_minmax(0,1fr)]"><Radar now={scoresOf(e)} goal={after(e, 30)} names={names} label={t("six")} />
            <ul className="grid grid-cols-1 gap-x-7 md:grid-cols-2">{PARTS.map((k) => { const q = e.scores[k], hist = d.past.map((p) => p.scores?.[k] ?? null), was = hist.length > 1 ? hist[hist.length - 2] : null, s = q?.s ?? null, diff = s !== null && was !== null ? s - was : null; return (
              <li key={k} className={`flex min-w-0 items-center gap-4 py-3.5 ${line}`}><ScoreRing n={s} goal={after(e, 30)[k]} label={names[k]} /><div className="min-w-0 flex-1"><p className="text-[14px] font-semibold leading-tight">{names[k]}</p><p className="mt-0.5 break-words text-[13px] leading-[1.4] text-[#55657a]">{s === null ? t("noVer") : q?.why}</p></div>{diff !== null && <div className="flex shrink-0 flex-col items-end gap-1"><ScoreSpark v={hist.slice(-6)} /><span className={`text-[12px] ${diff ? "font-semibold" : ""} ${change(diff)}`}>{diff ? t(diff > 0 ? "rose" : "fell", { n: Math.abs(diff) }) : t("equal")}</span></div>}</li>); })}</ul></div></section>
        <MapPart d={d} f={f} t={t} />
        {e.vs.length > 0 && <section className={`${sCard} p-[22px]`}><h2 className={sH2}>{t("vsT")}</h2><div className="mt-3 grid grid-cols-1 gap-x-10 gap-y-5 border-t border-[#edf1f3] pt-4 sm:grid-cols-2 lg:grid-cols-3">{e.vs.map((v) => { const top = Math.max(v.us, v.top, 0.01); return <div key={v.k}><p className="mb-2 text-[13.5px] font-semibold">{t(`vs.${v.k}`)}</p>{([[v.us, "#0f766e"], [v.top, "#a9b5be"]] as const).map(([n, c], i) => <div key={i} className="mb-1.5 flex items-center gap-2.5"><span className="h-3 rounded-[4px]" style={{ width: `${Math.max(1.5, (n / top) * 82)}%`, background: c }} /><b className="text-[13px] font-semibold tabular-nums">{n}</b></div>)}</div>; })}</div><p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px]"><span className="flex items-center gap-2"><i className="h-[3px] w-[18px] rounded bg-[#0f766e]" />{x.client}</span><span className="flex items-center gap-2"><i className="h-[3px] w-[18px] rounded bg-[#a9b5be]" />{t("top3")}</span></p></section>}
        <Finds list={finds} confirmed={x.confirmed} taskOf={taskOf} t={t} f={f} onOk={ok} onLook={setLook} />
        <WhenPart list={finds} t={t} es={es} onLook={setLook} />
        <Reviewed d={d} t={t} onAll={() => go("checks")} />
        <PlanCards d={d} f={f} t={t} es={es} taskOf={taskOf} inPlan={inPlan} onStart={() => setPick(true)} onSee={() => go("plan")} onLook={setLook} />
        {e.ask.length > 0 && <section className={`${sCard} px-5 pb-2 pt-[18px]`}><h2 className={`mb-2 ${sH2}`}>{t("askT")}</h2><ul>{e.ask.map((q, i) => <li key={i} className={`flex gap-3 py-2.5 text-[14px] ${line}`}><Icon n="quiz" size={18} color="#64748b" /><span className="min-w-0 break-words">{q}</span></li>)}</ul></section>}
      </div> : tab === "checks" ? <Checks d={d} t={t} /> : tab === "plan" ? <Plan d={d} f={f} t={t} es={es} taskOf={taskOf} team={team} say={say} reload={load} onStart={() => setPick(true)} onOpen={(task) => setOpen({ task })} onAdd={() => setOpen({ task: null, preset: { client_id: x.client_id } })} /> : <Diff d={d} f={f} t={t} names={names} />}
      {look && <FindWindow q={look} ok={Boolean(x.confirmed[look.id])} task={taskOf.get(look.id)} t={t} f={f} onOk={() => ok(look.id)} copy={copy} onClose={() => setLook(null)} />}
      {pick && <PlanWindow d={d} f={f} t={t} es={es} taskOf={taskOf} onClose={() => setPick(false)} onDone={(n) => { say(t("planOk", { n })); load(); go("plan"); }} />}
      {open && <TaskWindow key={open.task?.id ?? "new"} companyId={companyId} task={open.task} preset={open.preset} clients={clients} team={team} today={d.today} onClose={() => setOpen(null)} onSaved={(m) => { setOpen(null); say(m); load(); }} />}
      {toast}
    </div>
  );
}

// ---------- Paso M.5f2 · Las palabras que se quieren posicionar ----------
function TargetPart({ d, t, onLook }: { d: ExamFull; t: T; onLook: (q: Find) => void }) {
  const l = d.exam.data.targets ?? [], old = d.past.filter((p) => p.id !== d.exam.id), byId = new Map(d.exam.data.finds.map((q) => [q.id, q]));
  if (!l.length) return null;
  const was = (k: string) => { for (let i = old.length - 1; i >= 0; i--) { const x = old[i].targets?.find((y) => y.k === k && y.rank !== null); if (x) return x.rank; } return null; };
  const tone = (n: number | null) => (n === null ? "#55657a" : n <= 3.5 ? "#17803d" : n <= 10 ? "#b34a17" : "#cf1f1f");
  const part = (h: string, x: string[], good: boolean) => x.length > 0 && <div><h4 className="text-[13px] font-semibold">{t(h)}</h4><ul className="mt-1.5 space-y-1.5">{x.map((q, i) => <li key={i} className="flex items-start gap-2 text-[13.5px] leading-[1.45]"><span className="mt-[2px] shrink-0"><Icon n={good ? "check" : "warn"} size={16} color={good ? "#17803d" : "#b34a17"} width={good ? 2.4 : 1.9} /></span><span className="min-w-0 break-words">{q}</span></li>)}</ul></div>;
  const one = (k: Target) => { const o = was(k.k), diff = o !== null && k.rank !== null ? Math.round((o - k.rank) * 10) / 10 : null, fs = k.finds.flatMap((id) => byId.get(id) ?? []); return (
    <li key={k.k} className={`grid grid-cols-1 gap-x-9 gap-y-4 py-5 first:border-t-0 first:pt-0 last:pb-0 lg:grid-cols-[minmax(0,.62fr)_minmax(0,1fr)] ${line}`}>
      <div className="min-w-0"><h3 className="break-words text-[16px] font-bold leading-snug">{k.k}</h3>
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 text-[13px] text-[#55657a]"><b className="text-[26px] font-bold leading-none tabular-nums" style={{ color: tone(k.rank) }}>{k.rank ?? "–"}</b><span>{t(k.rank === null ? "tgNone" : "tgAvg")}</span>{k.best !== undefined && <span>{t("tgBest", { n: k.best })}</span>}{diff !== null && <span className={diff ? `font-semibold ${change(diff)}` : ""}>{diff ? t(diff > 0 ? "tgUp" : "tgDown", { n: Math.abs(diff) }) : t("equal")}</span>}</p>
        <p className="mt-2.5 break-words text-[14px] leading-[1.55]">{k.say}</p></div>
      <div className="min-w-0 space-y-4"><div className="grid grid-cols-1 gap-x-7 gap-y-4 sm:grid-cols-2">{part("tgMiss", k.miss, false)}{part("tgGood", k.good, true)}</div>
        {k.first && <div><h4 className="text-[13px] font-semibold text-[#0f766e]">{t("tgFirst")}</h4><p className="mt-0.5 break-words text-[14px] leading-[1.5]">{k.first}</p></div>}
        {fs.length > 0 && <div className="flex flex-wrap gap-2">{fs.map((q) => <button key={q.id} type="button" onClick={() => onLook(q)} className="min-h-[36px] max-w-full break-words rounded-[10px] border border-[#cfd8dd] px-3 py-1.5 text-left text-[13px] font-medium transition-colors hover:border-[#0f766e] hover:text-[#0f766e]">{q.title}</button>)}</div>}</div></li>); };
  return <section className={`${sCard} p-[22px]`}><h2 className={sH2}>{t("tgH")}</h2><p className="mb-5 mt-0.5 text-[13px] text-[#55657a]">{t("tgHS")}</p><ul>{l.map(one)}</ul></section>;
}
// Qué se puede cambiar hoy en la ficha y qué conviene dejar para otro día
function WhenPart({ list, t, es, onLook }: { list: Find[]; t: T; es: boolean; onLook: (q: Find) => void }) {
  const l = list.filter((q) => q.when); if (!l.length) return null;
  return (
    <section className={`${sCard} p-[22px]`}><h2 className={sH2}>{t("whT")}</h2><p className="mt-0.5 text-[13px] text-[#55657a]">{t("whS")}</p>
      <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-3">{WHENS.map((w) => { const x = l.filter((q) => q.when === w); return <section key={w} aria-label={t(`when.${w}`)} className="min-w-0"><OutlineTag tone={WTONE[w]}>{t(`when.${w}`)}</OutlineTag><ul className="mt-2.5">{x.map((q) => <li key={q.id} className={line}><button type="button" onClick={() => onLook(q)} className="group w-full py-2.5 text-left"><span className="block break-words text-[14px] font-medium leading-[1.4] group-hover:text-[#0f766e]">{taskTitle(q, es)}</span>{q.whenWhy && <span className={`mt-0.5 block break-words ${sSub}`}>{q.whenWhy}</span>}</button></li>)}{!x.length && <li className={`py-2.5 ${line} ${sSub}`}>{t("whNone")}</li>}</ul></section>; })}</div></section>
  );
}
const WTONE = { now: "green", wait: "orange", ask: "gray" } as const;

// ---------- El mapa: dónde se pierde y contra quién ----------
function MapPart({ d, f, t }: { d: ExamFull; f: F; t: T }) {
  const x = d.exam, [m, setM] = useState<LocalData | null>(null), [word, setWord] = useState("");
  useEffect(() => { let on = true; createClient().rpc("seo_local_get", { p_client: x.client_id }).then(({ data }) => { if (on && data) setM(data as LocalData); }); return () => { on = false; }; }, [x.client_id]);
  // Solo lo que ya existía el día de la auditoría
  const l = useMemo(() => (m ? localOf({ ...m, scans: m.scans.filter((s) => s.d <= x.day) }) : null), [m, x.day]);
  const rows = useMemo(() => (l?.rows ?? []).filter((r) => r.scan && r.m !== null), [l]), row = rows.find((r) => r.k === word) ?? rows.find((r) => r.k === x.data.word) ?? [...rows].sort((a, b) => b.line.length - a.line.length || b.i - a.i)[0] ?? null;
  const { got } = usePoints(x.client_id, row?.scan ? [row.scan.key] : []), pts = row?.scan ? got[row.scan.key] : null;
  const race = useMemo(() => {
    if (!row?.scan || !l || !m) return null; const scan = row.scan, same = byDay(l.scans.get(row.k)!.filter((s) => sameSpot(s, scan) && s.d <= scan.d)).slice(-12), riv = Object.entries(scan.o ?? {}).filter(([id]) => m.names[id]).sort((a, b) => a[1] - b[1]).slice(0, 3);
    return { days: same.map((s) => f.short(s.d)), lines: [{ name: x.client, color: "#0f766e", v: same.map((s): number | null => s.atrp), me: true }, ...riv.map(([id], i) => ({ name: m.names[id], color: RIVAL_COLOR[i], v: same.map((s) => s.o?.[id] ?? null) }))] };
  }, [row, l, m, f, x.client]);
  if (!row?.scan) return null;
  const dist = pts?.length ? byDistance(row.scan, pts) : null;
  return (
    <div className={`grid grid-cols-1 gap-5 ${race && race.days.length > 1 && race.lines.length > 1 ? "xl:grid-cols-2" : ""}`}>
      <section className={`${sCard} min-w-0 p-[22px]`}><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className={sH2}>{t("lostT")}</h2><p className="mt-0.5 text-[13px] text-[#55657a]">{t("lostS", { day: f.short(row.scan.d) })}</p></div>{rows.length > 1 && <div className="w-[230px] max-sm:w-full"><SelectMenu size="sm" value={row.k} ariaLabel={f.t("lo.word")} options={rows.map((r) => ({ value: r.k, label: r.k }))} onChange={setWord} /></div>}</div>
        {pts === undefined ? <div className="mt-4 h-[240px] animate-pulse rounded-xl bg-[#eef3f5]" /> : dist ? <div className="mt-4 grid grid-cols-1 items-center gap-6 sm:grid-cols-2"><RankGrid points={pts!} label={`${row.k}: ${row.m}`} /><DistanceChart rows={dist.rows} office={t("center")} label={t("lostT")} /></div> : <p className={`mt-4 py-8 text-center text-[13.5px] text-[#55657a] ${line}`}>{t("noPoints")}</p>}</section>
      {race && race.days.length > 1 && race.lines.length > 1 && <section className={`${sCard} min-w-0 p-[22px]`}><h2 className={sH2}>{t("raceT")}</h2><p className="mb-4 mt-0.5 break-words text-[13px] text-[#55657a]">{t("raceS", { x: row.k })}</p><RaceChart days={race.days} lines={race.lines} label={t("raceT")} /><p className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px]">{race.lines.map((q) => <span key={q.name} className="flex min-w-0 max-w-full items-center gap-2"><i className="h-[3px] w-[18px] shrink-0 rounded" style={{ background: q.color }} /><span className="truncate">{q.name}</span></span>)}</p></section>}
    </div>
  );
}

// ---------- Qué está mal y qué poner ----------
const Impact = ({ q, t, full }: { q: Find; t: T; full?: boolean }) => <OutlineTag tone={q.impact === "high" ? "red" : q.impact === "medium" ? "orange" : "gray"}>{full ? t("impX", { x: t(`imp.${q.impact}`).toLowerCase() }) : t(`imp.${q.impact}`)}</OutlineTag>;
function Finds({ list, confirmed, taskOf, t, f, onOk, onLook }: { list: Find[]; confirmed: ExamFull["exam"]["confirmed"]; taskOf: Map<string, ExamTask>; t: T; f: F; onOk: (id: string) => void; onLook: (q: Find) => void }) {
  const [all, setAll] = useState(false), show = all ? list : list.slice(0, 6), th = "px-2.5 py-2.5 text-left text-[12.5px] font-semibold text-[#55657a]", td = `${line} px-2.5 py-3 align-top text-[13.5px] leading-[1.45]`;
  const done = (q: Find) => taskOf.get(q.id)?.status === "done" && <span className="ml-1.5 inline-flex align-middle" title={f.t("st.done")}><Icon n="check" size={15} color="#17803d" width={2.6} /></span>;
  return (
    <section className={`${sCard} overflow-hidden`}><div className="flex items-center justify-between gap-3 px-5 pb-2 pt-[18px]"><div><h2 className={sH2}>{t("findT")}</h2><p className="mt-0.5 text-[13px] text-[#55657a]">{t("findS")}</p></div>{list.length > 6 && <button type="button" onClick={() => setAll(!all)} className={`min-h-[40px] ${sLink}`}>{all ? t("less") : t("seeN", { n: list.length })}</button>}</div>
      <table className="hidden w-full table-fixed border-separate border-spacing-0 lg:table"><thead><tr>{([["bad", "25%"], ["where", "16%"], ["now", "19%"], ["put", "23%"], ["impact", "9%"], ["ok", "8%"]] as const).map(([k, w], i) => <th key={k} scope="col" style={{ width: w }} className={`${th} ${i ? "" : "!pl-5"}`}>{t(`col.${k}`)}</th>)}</tr></thead>
        <tbody>{show.map((q) => <tr key={q.id} className="group transition-colors hover:bg-[#fafcfc]"><th scope="row" className={`${td} !pl-5 text-left font-normal`}><button type="button" onClick={() => onLook(q)} className="break-words text-left font-semibold hover:text-[#0f766e]">{q.title}{done(q)}</button></th><td className={`${td} break-words`}>{q.where}</td><td className={`${td} text-[#55657a]`}><span className="line-clamp-3 break-words">{q.now}</span></td><td className={td}><span className="line-clamp-3 break-words">{q.put}</span></td><td className={td}><Impact q={q} t={t} /></td><td className={td}><span className="inline-flex pl-0.5 pt-0.5"><TickBox on={Boolean(confirmed[q.id])} label={t("okX", { x: q.title })} onClick={() => onOk(q.id)} /></span></td></tr>)}</tbody></table>
      <ul className="lg:hidden">{show.map((q) => <li key={q.id} className={`flex gap-3.5 px-5 py-3.5 ${line}`}><span className="pl-0.5 pt-0.5"><TickBox on={Boolean(confirmed[q.id])} label={t("okX", { x: q.title })} onClick={() => onOk(q.id)} /></span><button type="button" onClick={() => onLook(q)} className="min-w-0 flex-1 text-left"><span className="flex items-start justify-between gap-3"><span className="min-w-0 break-words text-[14px] font-semibold leading-[1.4]">{q.title}{done(q)}</span><Impact q={q} t={t} /></span><span className={`mt-0.5 block break-words ${sSub}`}>{q.where}</span><span className="mt-1 line-clamp-3 break-words text-[13.5px] leading-[1.45]">{q.put}</span></button></li>)}</ul>
    </section>
  );
}
function FindWindow({ q, ok, task, t, f, onOk, copy, onClose }: { q: Find; ok: boolean; task?: ExamTask; t: T; f: F; onOk: () => void; copy: (s: string) => Promise<boolean>; onClose: () => void }) {
  const tc = useTranslations("common"), part = (k: string, v?: string) => v && <div><h3 className="text-[12.5px] font-semibold text-[#55657a]">{t(k)}</h3><p className="mt-0.5 whitespace-pre-line break-words text-[14px] leading-[1.55]">{v}</p></div>;
  const meta = [t(`part.${q.area}`), t("ptsN", { n: q.pts }), q.min ? t("minN", { n: q.min }) : null, q.src].filter(Boolean).join(" · ");
  return (
    <FloatModal open onClose={onClose} label={q.title} width={620}>
      <div className="flex shrink-0 items-start gap-3 border-b border-[#e3e9ec] px-5 py-3.5"><div className="min-w-0 flex-1"><h2 className="break-words text-[17px] font-bold leading-snug text-[#0b1f3a]">{q.title}</h2><p className={`mt-0.5 ${sSub}`}>{meta}</p></div><FloatClose onClick={onClose} label={tc("close")} /></div>
      <div className="bp-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[#0b1f3a]">
        <div className="flex flex-wrap gap-2"><Impact q={q} t={t} full />{q.when && <OutlineTag tone={WTONE[q.when]}>{t(`when.${q.when}`)}</OutlineTag>}{task && <OutlineTag tone={task.status === "done" ? "green" : "teal"}>{task.status === "done" ? f.t("st.done") : t("inPlan", { day: f.short(task.due) })}</OutlineTag>}</div>
        {part("col.where", q.where)}{part("col.now", q.now)}{part("col.put", q.put)}{part("why", q.why)}{part("whenW", q.whenWhy)}
        {q.copy && <div className="rounded-xl border border-[#dfe6ed] bg-[#f8fafb] px-4 py-3"><div className="flex items-center justify-between gap-3"><h3 className="text-[13px] font-semibold">{t("ready4")}</h3><button type="button" onClick={() => copy(q.copy!)} className={`inline-flex min-h-[36px] items-center gap-1.5 ${sLink}`}><Icon n="copy" />{t("copyT")}</button></div><p className="mt-1 whitespace-pre-line break-words text-[13.5px] leading-[1.6]">{q.copy}</p></div>}
        {q.url && <a href={q.url} target="_blank" rel="noreferrer" className={`inline-flex min-h-[36px] max-w-full items-center gap-1.5 ${sLink}`}><Icon n="link" /><span className="truncate">{t("openIt")}</span></a>}
      </div>
      <div className="flex shrink-0 items-center gap-2.5 border-t border-[#e3e9ec] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"><span className="flex-1" /><button type="button" onClick={onClose} className={`${sSec} max-sm:flex-1`}>{tc("close")}</button><button type="button" onClick={onOk} className={`${ok ? sSec : sPri} max-sm:flex-1`}><Icon n="check" />{t(ok ? "unconfirm" : "confirm")}</button></div>
    </FloatModal>
  );
}

// ---------- Todo lo que revisó ----------
const BAR: Record<string, string> = { ok: "#17803d", warn: "#e8710a", bad: "#cf1f1f", na: "#c3ccd3" };
const groupsOf = (d: ExamFull) => GROUPS.map((g) => { const l = d.exam.data.checks.filter((c) => c.group === g), n = (s: string) => l.filter((c) => c.state === s).length; return { g, l, ok: n("ok"), warn: n("warn"), bad: n("bad"), na: n("na") }; }).filter((x) => x.l.length);
function Reviewed({ d, t, onAll }: { d: ExamFull; t: T; onAll: () => void }) {
  const gs = useMemo(() => groupsOf(d), [d]), l = d.exam.data.finds, bad = l.filter((q) => q.sev === "bad").length, warn = l.length - bad;
  const say = (g: (typeof gs)[number]) => [g.bad && t("nBad", { n: g.bad }), g.warn && t("nWarn", { n: g.warn }), g.na && t("nNa", { n: g.na })].filter(Boolean).join(", ") || t("allGood");
  return (
    <section className={`${sCard} p-[22px]`}><div className="flex items-center justify-between gap-3"><div><h2 className={sH2}>{t("tab.checks")}</h2><p className="mt-0.5 text-[13px] text-[#55657a]">{t("checksS")}</p></div><button type="button" onClick={onAll} className={`min-h-[40px] ${sLink}`}>{t("seeEach")}</button></div>
      <div className="mt-4 grid grid-cols-1 items-center gap-x-10 gap-y-5 md:grid-cols-[190px_minmax(0,1fr)]"><div className="flex flex-col items-center gap-3"><SplitDonut bad={bad} warn={warn} word={t("points")} /><ul className="space-y-1 text-[13px]"><li className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-[#cf1f1f]" />{t("nBad", { n: bad })}</li><li className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-[#e8710a]" />{t("nWarn", { n: warn })}</li></ul></div>
        <ul>{gs.map((g) => <li key={g.g} className={`grid grid-cols-1 items-center gap-x-6 gap-y-1.5 py-3 sm:grid-cols-[minmax(0,.7fr)_minmax(0,1fr)_minmax(0,.62fr)] ${line}`}><span><span className="block text-[14px] font-semibold">{t(`grp.${g.g}`)}</span><span className={sSub}>{t("nChecks", { n: g.l.length })}</span></span><span aria-hidden="true" className="flex h-3 gap-[2px] overflow-hidden rounded-full">{(["ok", "warn", "bad", "na"] as const).map((s) => (g[s] ? <span key={s} style={{ flexGrow: g[s], background: BAR[s] }} /> : null))}</span><span className="text-[13px]">{say(g)}</span></li>)}</ul></div></section>
  );
}
function Checks({ d, t }: { d: ExamFull; t: T }) {
  const gs = useMemo(() => groupsOf(d), [d]), [only, setOnly] = useState<"all" | "fix">("all"), tone = { ok: "green", warn: "orange", bad: "red", na: "gray" } as const, rank = { bad: 0, warn: 1, na: 2, ok: 3 } as const;
  const shown = gs.map((g) => ({ g: g.g as GroupKey, l: [...g.l].filter((c) => only === "all" || c.state === "bad" || c.state === "warn").sort((a, b) => rank[a.state] - rank[b.state]) })).filter((g) => g.l.length);
  return (
    <div className="space-y-5"><div className="flex w-fit overflow-hidden rounded-[11px] border border-[#cfd8dd]">{(["all", "fix"] as const).map((k) => <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(k)} className={`min-h-[40px] border-l border-[#cfd8dd] px-4 text-[13px] font-semibold first:border-l-0 ${only === k ? "bg-[#0b1f3a] text-white" : "bg-white text-[#33445a] hover:bg-[#f4f7f8]"}`}>{t(`only.${k}`)}</button>)}</div>
      {!shown.length && <p className={`${sCard} px-5 py-10 text-center text-[14px] text-[#55657a]`}>{t("allGood")}</p>}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">{shown.map((g) => <section key={g.g} className={`${sCard} min-w-0 px-5 pb-2 pt-[18px]`}><h2 className={`mb-2 ${sH2}`}>{t(`grp.${g.g}`)}</h2><ul>{g.l.map((c, i) => <li key={i} className={`flex items-start justify-between gap-3 py-2.5 ${line}`}><div className="min-w-0"><p className="break-words text-[14px] font-medium leading-[1.4]">{c.item}</p>{c.found && <p className="break-words text-[13px] leading-[1.5] text-[#55657a]">{c.found}</p>}{c.url && <a href={c.url} target="_blank" rel="noreferrer" className={`inline-flex min-h-[30px] items-center max-lg:min-h-[40px] ${sLink}`}>{t("openIt")}</a>}</div><OutlineTag tone={tone[c.state]}>{t(`state.${c.state}`)}</OutlineTag></li>)}</ul></section>)}</div></div>
  );
}

// ---------- El plan ----------
const taskTitle = (q: Find, es: boolean) => (es ? q.task.es ?? q.task.en : q.task.en ?? q.task.es) ?? q.title;
function PlanCards({ d, f, t, es, taskOf, inPlan, onStart, onSee, onLook }: { d: ExamFull; f: F; t: T; es: boolean; taskOf: Map<string, ExamTask>; inPlan: boolean; onStart: () => void; onSee: () => void; onLook: (q: Find) => void }) {
  const e = d.exam.data;
  return (
    <section className={`${sCard} p-[22px]`}><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className={sH2}>{t("planT")}</h2><p className="mt-0.5 text-[13px] text-[#55657a]">{t("planS")}</p></div>{inPlan ? <button type="button" onClick={onSee} className={`${sSec} max-sm:w-full`}>{t("seePlan")}</button> : <button type="button" onClick={onStart} className={`${sPri} max-sm:w-full`}><Icon n="board" />{t("startPlan")}</button>}</div>
      <div className="grid grid-cols-1 gap-x-7 gap-y-7 sm:grid-cols-2 xl:grid-cols-4">{STAGES.map((s) => { const l = e.finds.filter((q) => q.stage === s), n = totalOf(after(e, s)); return (
        <section key={s} aria-label={t("days", { n: s })} className="min-w-0"><div className="mb-3 flex items-center gap-3.5"><ScoreRing n={n} size={52} label={t("days", { n: s })} /><div><h3 className="text-[15.5px] font-bold leading-tight">{t("days", { n: s })}</h3><p className={sSub}>{t(`stage.${s}`)}</p></div></div>
          <ul>{l.map((q) => { const k = taskOf.get(q.id); return <li key={q.id}><button type="button" onClick={() => onLook(q)} className={`group flex w-full gap-2.5 py-2.5 text-left text-[13.5px] ${line}`}><span className="mt-px flex w-[18px] shrink-0 justify-center">{k?.status === "done" ? <Icon n="check" size={18} color="#17803d" width={2.4} /> : k ? <Icon n="clock" size={18} color="#0f766e" /> : <span className="h-[18px] w-[18px] rounded-[6px] border-[1.6px] border-[#8fa1ac]" />}</span><span className="min-w-0 break-words leading-[1.4] group-hover:text-[#0f766e]">{taskTitle(q, es)}</span></button></li>; })}</ul>{!l.length && <p className={`py-2.5 ${line} ${sSub}`}>{f.t("colEmpty")}</p>}</section>); })}</div></section>
  );
}
function PlanWindow({ d, f, t, es, taskOf, onClose, onDone }: { d: ExamFull; f: F; t: T; es: boolean; taskOf: Map<string, ExamTask>; onClose: () => void; onDone: (n: number) => void }) {
  const tc = useTranslations("common"), x = d.exam, [list] = useState(() => STAGES.flatMap((s) => sortFinds(x.data.finds).filter((q) => q.stage === s && !taskOf.has(q.id)))), hasAgain = taskOf.has(AGAIN) && taskOf.get(AGAIN)!.status !== "done", [on, setOn] = useState<string[]>([...list.map((q) => q.id), ...(hasAgain ? [] : [AGAIN])]);
  const again = { es: "Volver a auditar y comparar", en: "Audit again and compare" };
  const w = useWin(async () => {
    const p = [...list.filter((q) => on.includes(q.id)).map((q) => ({ id: q.id, title: taskTitle(q, es), kind: kindOfFind(q), due: dueOf(x.day, q.stage, d.today), tr: { [es ? "en" : "es"]: taskTitle(q, !es) }, note: [q.where, q.now && `${t("col.now")}: ${q.now}`, q.put && `${t("col.put")}: ${q.put}`, q.copy, q.url].filter(Boolean).join("\n\n").slice(0, 2000) })),
      ...(on.includes(AGAIN) ? [{ id: AGAIN, title: es ? again.es : again.en, kind: "report", due: dueOf(x.day, 30, d.today), tr: { [es ? "en" : "es"]: es ? again.en : again.es }, note: "" }] : [])];
    const { data, error } = await createClient().rpc("seo_exam_plan", { p_id: x.id, p }); if (error) return tc("cantSave"); onDone(Number(data ?? 0)); return null;
  }, onClose);
  const row = (id: string, title: string, sub: string, warn?: boolean) => { const flip = () => { w.setErr(""); setOn((l) => (l.includes(id) ? l.filter((y) => y !== id) : [...l, id])); }; return <li key={id} className="flex items-start gap-3.5 border-t border-[#edf1f3] py-3 pl-0.5 first:border-t-0 first:pt-0"><span className="mt-0.5"><TickBox on={on.includes(id)} label={title} onClick={flip} /></span><button type="button" tabIndex={-1} onClick={flip} className="min-w-0 flex-1 text-left"><span className="block break-words text-[14px] font-medium">{title}</span><span className={`block ${sSub}`}>{sub}{warn && <span className="font-medium text-[#97480c]"> · {t("notOk")}</span>}</span></button></li>; };
  return (
    <Win title={t("startPlan")} sub={t("pickS")} onClose={onClose} busy={w.busy} err={w.err} save={t("createN", { n: on.length })} width={600} onSubmit={() => (on.length ? w.run({}) : w.setErr(f.t("sg.eOne")))}>
      <ul>{list.map((q) => row(q.id, taskTitle(q, es), `${f.t(`kind.${kindOfFind(q)}`)} · ${f.short(dueOf(x.day, q.stage, d.today))}`, !x.confirmed[q.id]))}{!hasAgain && row(AGAIN, es ? again.es : again.en, f.short(dueOf(x.day, 30, d.today)))}</ul>
    </Win>
  );
}
function Plan({ d, f, t, es, taskOf, team, say, reload, onStart, onOpen, onAdd }: { d: ExamFull; f: F; t: T; es: boolean; taskOf: Map<string, ExamTask>; team: SeoMember[]; say: (m: string, undo?: () => void) => void; reload: () => void; onStart: () => void; onOpen: (x: SeoTask) => void; onAdd: () => void }) {
  const x = d.exam, e = x.data, move = useMoveTask(say, f.near, reload), [busy, setBusy] = useState<string | null>(null);
  const rows = STAGES.map((s) => ({ s, l: [...sortFinds(e.finds).filter((q) => q.stage === s).map((q) => ({ id: q.id, title: taskTitle(q, es), sub: f.t(`kind.${kindOfFind(q)}`), task: taskOf.get(q.id) })), ...(s === 30 && taskOf.has(AGAIN) ? [{ id: AGAIN, title: taskOf.get(AGAIN)!.title, sub: f.t("kind.report"), task: taskOf.get(AGAIN) }] : [])] })), all = rows.flatMap((r) => r.l), done = all.filter((r) => r.task?.status === "done").length, left = e.finds.filter((q) => !taskOf.has(q.id)).length;
  const late = all.filter((r) => r.task && r.task.status !== "done" && r.task.status !== "waiting" && r.task.due < d.today).length, back = new Set(e.back ?? []);
  const tick = async (k: ExamTask) => { setBusy(k.id); await move(k, (k.status === "done" ? "todo" : "done") as SeoStatus); setBusy(null); reload(); };
  const bar = (a: number, b: number, c = "h-1.5") => <span role="progressbar" aria-valuemin={0} aria-valuemax={b} aria-valuenow={a} className={`block overflow-hidden rounded-full bg-[#e8edf0] ${c}`}><span className="block h-full rounded-full bg-[#0f766e] transition-[width] duration-500" style={{ width: `${b ? (a / b) * 100 : 0}%` }} /></span>;
  return (
    <div className="space-y-5">
      <section className={`${sCard} flex flex-wrap items-center gap-x-8 gap-y-4 px-5 py-5`}><div className="min-w-0 flex-1 basis-72"><h2 className="text-[21px] font-bold leading-tight">{t("doneN", { a: done, b: all.length })}</h2><p className="mb-3 mt-0.5 text-[13.5px] text-[#55657a]">{late ? t("lateN", { n: late }) : t("planLive")}</p>{bar(done, all.length, "h-2")}</div>
        <dl className="flex gap-7">{([["noteStart", x.score, ""], ["noteGoal", x.goal, "text-[#0f766e]"]] as const).map(([k, n, c]) => <div key={k} className="flex flex-col-reverse"><dt className={sSub}>{t(k, { day: f.short(shiftDay(x.day, 30)) })}</dt><dd className={`text-[21px] font-bold tabular-nums leading-tight ${c}`}>{n}</dd></div>)}</dl>
        <div className="flex flex-wrap gap-2.5 max-sm:w-full"><button type="button" onClick={onAdd} className={`${sSec} max-sm:flex-1`}><Icon n="plus" />{f.t("addTask")}</button>{left > 0 && <button type="button" onClick={onStart} className={`${sPri} max-sm:flex-1`}><Icon n="board" />{t(left === e.finds.length ? "startPlan" : "addLeft", { n: left })}</button>}</div></section>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">{rows.filter((r) => r.l.length).map((r) => { const n = r.l.filter((q) => q.task?.status === "done").length; return (
        <section key={r.s} className={`${sCard} px-5 pb-2 pt-[18px]`}><div className="mb-2.5 flex items-baseline justify-between gap-3"><h2 className="text-[16px]"><b className="font-bold text-[#0f766e]">{t("days", { n: r.s })}</b> <span className="text-[13px] text-[#55657a]">· {t("byDay", { day: f.long(dueOf(x.day, r.s, x.day)) })}</span></h2><b className="text-[13px] font-semibold tabular-nums">{f.t("nOf", { a: n, b: r.l.length })}</b></div>{bar(n, r.l.length)}
          <ul className="mt-3">{r.l.map((q) => <li key={q.id} className={`flex items-center gap-3.5 py-2.5 pl-0.5 ${line}`}>{q.task ? <TickBox on={q.task.status === "done"} disabled={busy === q.task.id} label={f.t("markDone", { name: q.title })} onClick={() => tick(q.task!)} /> : <span className="h-5 w-5 shrink-0 rounded-[6px] border-[1.6px] border-dashed border-[#b9c3ca]" />}
            <button type="button" onClick={() => (q.task ? onOpen(q.task) : onStart())} className="group min-w-0 flex-1 text-left"><span className="block break-words text-[14px] font-medium leading-[1.4] group-hover:text-[#0f766e]">{q.task?.title ?? q.title}</span><span className={`block ${sSub}`}>{q.sub}{back.has(q.id) && q.task?.status !== "done" && <span className="font-medium text-[#a32020]"> · {t("cameBack")}</span>}</span></button>
            {q.task ? <DueTag task={q.task} today={d.today} /> : <OutlineTag tone="gray">{f.t("sg.notYet")}</OutlineTag>}{q.task && <span className="max-sm:hidden"><Who id={q.task.assignee} team={team} /></span>}</li>)}</ul></section>); })}</div>
    </div>
  );
}

// ---------- Antes y ahora, contra la que se escoja ----------
function Diff({ d, f, t, names }: { d: ExamFull; f: F; t: T; names: Record<PartKey, string> }) {
  const x = d.exam, olds = d.past.filter((p) => p.id !== x.id).reverse(), [id, setId] = useState(olds[0]?.id ?? ""), old = olds.find((p) => p.id === id) ?? olds[0];
  if (!old) return <section className={`${sCard} flex flex-col items-center px-6 py-14 text-center`}><Icon n="refresh" size={36} color="#56708f" /><h2 className="mt-3 text-[17px] font-bold">{t("firstT")}</h2><p className="mt-1 max-w-md text-[14px] text-[#55657a]">{t("firstS")}</p></section>;
  const g = diffOf(x.data, x.areas, old), now = scoresOf(x.data), cell = "px-2 py-3 text-right text-[14px] tabular-nums", said = new Map(x.data.redo.map((r) => [r.id, r]));
  const row = (k: string, a: number | null, b: number | null, big = false) => { const n = a !== null && b !== null ? b - a : null; return <tr key={k}><th scope="row" className={`${line} py-3 text-left text-[14px] ${big ? "font-bold" : "font-medium"}`}>{k}</th><td className={`${line} ${cell} text-[#55657a]`}>{a ?? "—"}</td><td className={`${line} ${cell} font-bold`}>{b ?? "—"}</td><td className={`${line} ${cell} font-semibold ${n === null ? "text-[#55657a]" : change(n)}`}>{n === null ? "—" : sign(n)}</td></tr>; };
  const box = (k: "fixed" | "same" | "fresh" | "unsure", icon: "check" | "clock" | "plus" | "quiz", color: string, l: { id: string; title: string }[]) => l.length > 0 && <section key={k} className={`${sCard} min-w-0 px-5 pb-2 pt-[18px]`}><h2 className={sH2}>{t(`df.${k}`)} <span className="font-normal text-[#55657a]">({l.length})</span></h2><p className="mb-2 mt-0.5 text-[13px] text-[#55657a]">{t(`df.${k}S`)}</p><ul>{l.map((q) => <li key={q.id} className={`flex gap-3 py-2.5 ${line}`}><span className="mt-px"><Icon n={icon} size={18} color={color} width={2.2} /></span><div className="min-w-0"><p className="break-words text-[14px] font-medium leading-[1.4]">{q.title}</p>{said.get(q.id)?.found && <p className="break-words text-[13px] text-[#55657a]">{said.get(q.id)!.found}</p>}{k === "same" && x.data.back?.includes(q.id) && <p className="text-[13px] font-medium text-[#a32020]">{t("cameBack")}</p>}</div></li>)}</ul></section>;
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
      <section className={`${sCard} px-5 pb-3 pt-[18px]`}><div className="mb-2 flex flex-wrap items-center justify-between gap-3"><h2 className={sH2}>{t("tab.diff")}</h2><div className="flex items-center gap-2.5"><span className="text-[13px] text-[#55657a]">{t("against")}</span><div className="w-[170px]"><SelectMenu size="sm" value={old.id} ariaLabel={t("against")} options={olds.map((p) => ({ value: p.id, label: `${f.short(p.day)} · ${p.score}` }))} onChange={setId} /></div></div></div>
        <table className="w-full border-separate border-spacing-0"><thead><tr className="text-[12.5px] text-[#55657a]"><th /><th scope="col" className="px-2 py-2 text-right font-medium">{f.short(old.day)}</th><th scope="col" className="px-2 py-2 text-right font-medium">{f.short(x.day)}</th><th scope="col" className="px-2 py-2 text-right font-medium">{t("change")}</th></tr></thead><tbody>{PARTS.map((k) => row(names[k], old.scores?.[k] ?? null, now[k] ?? null))}{row(t("score"), old.score, x.score, true)}</tbody></table>{PARTS.some((k) => (old.scores?.[k] ?? null) === null !== ((now[k] ?? null) === null)) && <p className={`pt-2.5 text-[13px] text-[#55657a] ${line}`}>{t("notSame")}</p>}</section>
      {box("fixed", "check", "#17803d", g.fixed)}{box("same", "clock", "#b45309", g.same)}{box("fresh", "plus", "#a32020", g.fresh)}{box("unsure", "quiz", "#64748b", g.unsure)}
    </div>
  );
}
