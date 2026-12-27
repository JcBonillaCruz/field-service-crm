"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { addDaysIso } from "@/lib/finance-period";
import { CalVisit, JobSettings, TeamMember } from "@/lib/jobs";
import { useLive } from "@/lib/live";
import { isBaseTask, poolSettings } from "@/lib/pools";
import { RoutesData, Stop, badReading, dueTasks, leadOf, stopAddress, stopState } from "@/lib/pool-routes";
import { Plan, fmtDrive, fmtMiles } from "@/lib/routes";
import { RAIN_PCT as RAIN, type Wx } from "@/lib/weather";
import WeatherBar, { SkyArt, useWeather } from "@/components/pools/WeatherBar";
import MoveRoute from "@/components/pools/MoveRoute";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import PopLayer from "@/components/jobs/forms/PopLayer";
import { PoolTabs, RouteArt, pBtn, pCard, pPri } from "@/components/pools/PoolBits";

const RouteOptimizer = dynamic(() => import("@/components/jobs/routes/RouteOptimizer"), { ssr: false });
const RouteMap = dynamic(() => import("@/components/jobs/routes/RouteMap"), { ssr: false });

// =====================================================================
// Paso M.3c · Rutas del día: una tarjeta por técnico con sus paradas en orden. La lluvia llega después (la pantalla no la espera).
// Mover una ruta: MoveRoute. Ordenar por cercanía: el mismo "Optimizar rutas" del calendario (Paso 11.3).
// =====================================================================
export type Weather = Wx | null;

export default function PoolRoutes({ companyId, company, day, today, weekFrom, tz, job, team, data: d, openMove }: {
  companyId: string; company: string; day: string; today: string; weekFrom: string; tz: string; job: JobSettings; team: TeamMember[]; data: RoutesData; openMove: boolean;
}) {
  const t = useTranslations("pools");
  const tag = intlTag(useLocale());
  const router = useRouter();
  const [busy, start] = useTransition();
  const [want, setWant] = useState(day);
  useEffect(() => setWant(day), [day]);
  const wx = useWeather(companyId), weather = wx.weather;
  const [move, setMove] = useState(false);
  useEffect(() => { if (openMove) setMove(true); }, [openMove, day]); // la ventana solo existe en el navegador
  const [add, setAdd] = useState(false);
  const [opt, setOpt] = useState(false);
  const [map, setMap] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const st = useMemo(() => poolSettings(d.settings), [d.settings]);
  useLive(["job_visit_techs", "pool_visits"], () => { if (document.visibilityState === "visible") router.refresh(); }); // trabajos y visitas: ya los refresca LiveSync
  // Lo que se crea en la ventana flotante aparece aquí mismo: si quedó en otro día, se brinca a ese día
  const jump = useRef<(d: string) => void>(() => undefined);
  useEffect(() => {
    const on = (e: Event) => { const x = (e as CustomEvent<{ date?: string }>).detail?.date; if (x) jump.current(x); };
    window.addEventListener("bp:job-created", on);
    return () => window.removeEventListener("bp:job-created", on);
  }, []);

  const noon = (x: string) => new Date(`${x}T12:00:00Z`);
  const fmtDay = (x: string, o: Intl.DateTimeFormatOptions) => { const s = noon(x).toLocaleDateString(tag, { timeZone: "UTC", ...o }).replace(".", ""); return s.charAt(0).toUpperCase() + s.slice(1); };
  const time = (iso: string) => new Date(iso).toLocaleTimeString(tag, { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const hour = (h: number) => new Date(Date.UTC(2026, 0, 1, h % 24)).toLocaleTimeString(tag, { timeZone: "UTC", hour: "numeric" });
  const week = Array.from({ length: 7 }, (_, i) => addDaysIso(weekFrom, i)).filter((x) => job.business_days.includes(noon(x).getUTCDay()) || d.days[x]?.n || x === day);
  const go = (x: string, mv = false) => { setWant(x); start(() => router.push(`/dashboard/jobs/pools/routes?day=${x}${mv ? "&move=1" : ""}`)); };
  jump.current = (x) => { if (x !== day) go(x); };
  const addDay = day >= today ? day : today;
  const wet = week.filter((x) => x >= today && (weather?.days[x]?.pct ?? 0) >= RAIN && d.days[x]?.n);

  const groups = useMemo(() => {
    const m = new Map<string, Stop[]>();
    for (const s of d.stops) m.set(leadOf(s), [...(m.get(leadOf(s)) ?? []), s]);
    return Array.from(m).map(([id, stops]) => ({ id, stops, chip: stops[0].techs[0] ?? null })).sort((a, b) => (a.id === "none" ? 1 : b.id === "none" ? -1 : a.chip!.name.localeCompare(b.chip!.name)));
  }, [d.stops]);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast((x) => (x === m ? "" : x)), 6000); };
  const visits = useMemo(() => d.stops.map((s) => ({ visit_id: s.visit_id, starts_at: s.starts_at, visit_status: s.status, tech_ids: s.techs.map((k) => k.user_id) }) as unknown as CalVisit), [d.stops]);

  function tagOf(s: Stop): { text: string; red: boolean } | null {
    if (s.miss) return { text: t(`miss.${s.miss.reason}`), red: true };
    for (const p of s.pools) { const b = badReading(p.saved, p, st); if (b) return { text: t(b.dir > 0 ? "isHigh" : "isLow", { name: t(`rd.${b.k}`) }), red: true }; }
    if (stopState(s) === "done") return null;
    for (const p of s.pools) { const k = dueTasks(p, st, new Date(s.starts_at))[0]; if (k) return { text: k.label || (isBaseTask(k.id) ? t(`task.${k.id}` as never) : ""), red: false }; }
    return null;
  }
  const mapGroup = groups.find((g) => g.id === map);
  const plan = useMemo(() => {
    if (!mapGroup) return null;
    const stops = mapGroup.stops.filter((s) => s.lat != null && s.lng != null).map((s) => ({ visit_id: s.visit_id, customer_name: s.customer, lat: Number(s.lat), lng: Number(s.lng) }));
    const r = d.routes[mapGroup.id], same = r && r.visit_ids.length === stops.length && stops.every((s, i) => r.visit_ids[i] === s.visit_id);
    const pts = [...(r?.start ? [r.start] : []), ...stops, ...(r?.end ? [r.end] : [])];
    return { stops, start: r?.start ? { label: "", ...r.start } : null, end: r?.end ? { label: "", ...r.end } : null, geometry: same && r.geometry?.length ? r.geometry : pts.map((p) => [p.lat, p.lng]) } as unknown as Plan;
  }, [mapGroup, d.routes]);
  const row = "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-[#0b1f3a] transition-colors hover:border-[#0b1f3a]";

  return (
    <>
      <PoolTabs active="routes" />
      <div className="px-4 py-5 sm:px-7">
        <div className="mb-4 flex flex-wrap items-center gap-2.5">
          <div className="w-full sm:w-auto sm:min-w-[220px] sm:flex-1"><h1 className="text-[20px] font-bold text-[#0b1f3a]">{t("tabRoutes")}</h1>
            <p className="text-[14px] text-slate-600">{fmtDay(day, { weekday: "long", day: "numeric", month: "long" })}{day === today ? ` · ${t("rtToday")}` : ""} · {t("nStops", { n: d.stops.length })}</p></div>
          {d.stops.length > 0 && <>
            <button type="button" onClick={() => setAdd(true)} className={`${pBtn} flex-1 sm:flex-none`}>{t("newStop")}</button>
            <a href={`/print/pool-routes?day=${day}`} target="_blank" rel="noreferrer" className={`${pBtn} hidden sm:inline-flex`}>{t("printSheets")}</a>
            <button type="button" onClick={() => setMap(groups[0]?.id ?? null)} className={`${pBtn} flex-1 sm:flex-none`}>{t("seeMap")}</button>
            {day >= today && <button type="button" onClick={() => setMove(true)} className={`${pBtn} flex-1 sm:flex-none`}>{t("moveRoute")}</button>}
            {day >= today && <button type="button" onClick={() => setOpt(true)} className={`${pPri} w-full sm:w-auto`}>{t("optimize")}</button>}
          </>}
        </div>

        <WeatherBar wx={wx} tz={tz} />

        <div className="mb-3 flex items-stretch gap-2" data-noswipe>
          <button type="button" aria-label={t("prevWeek")} onClick={() => go(addDaysIso(day, -7))} className={`${row} !h-auto`}><Chev left /></button>
          <div className="grid min-w-0 flex-1 gap-1.5 sm:gap-2" style={{ gridTemplateColumns: `repeat(${week.length}, minmax(0, 1fr))` }}>
            {week.map((x) => { const r = weather?.days[x], n = d.days[x]?.n ?? 0, on = x === want; return (
              <button key={x} type="button" onClick={() => go(x)} aria-pressed={on}
                className={`flex min-h-[64px] flex-col items-center justify-center gap-0.5 rounded-xl sm:flex-row sm:gap-1 bg-white px-1 py-2 text-[#0b1f3a] transition-colors sm:justify-between sm:px-3.5 ${on ? "border-2 border-[#0b1f3a]" : "border border-slate-200 hover:border-slate-400"}`}>
                <span className="min-w-0 text-center sm:text-left"><b className="block text-[13px] font-semibold leading-tight sm:text-[14.5px]">{fmtDay(x, { weekday: "short" })} <span className="block sm:inline">{Number(x.slice(8))}</span></b>
                  <span className="hidden text-[13px] text-slate-600 sm:block">{t("nStops", { n })}</span><span className="block text-[12px] text-slate-600 sm:hidden" aria-label={t("nStops", { n })}>{n || "—"}</span></span>
                {r && <span className={`flex flex-col items-center text-[12px] font-semibold leading-tight ${(r.pct ?? 0) >= RAIN ? "text-[#1d5fa8]" : "text-slate-600"}`}><SkyArt sky={r.sky} size={26} label={t(`sky.${r.sky}`)} />{r.hi != null && <span>{r.hi}°</span>}{(r.pct ?? 0) > 0 && <span>{r.pct}%</span>}</span>}
              </button>); })}
          </div>
          <button type="button" aria-label={t("nextWeek")} onClick={() => go(addDaysIso(day, 7))} className={`${row} !h-auto`}><Chev /></button>
        </div>
        {day !== today && <button type="button" onClick={() => go(today)} className="mb-2 h-10 text-[14px] font-semibold text-[#0f766e]">{t("backToday")}</button>}

        {wet.map((x) => { const r = weather!.days[x]; return (
          <div key={x} className={`${pCard} mb-3 flex flex-wrap items-center gap-3 !py-3`}><SkyArt sky={r.storm ? "storm" : "rain"} size={34} />
            <p className="min-w-0 flex-1 text-[14.5px] text-[#0b1f3a]"><b>{t(r.storm ? "stormDay" : "rainDay", { day: `${fmtDay(x, { weekday: "long" })} ${Number(x.slice(8))}`, pct: r.pct ?? 0 })}</b> <span className="text-slate-600">{r.from != null && r.to != null ? t("rainHours", { a: hour(r.from), b: hour(r.to) }) : ""} {t("rainStops", { n: d.days[x].n })}</span></p>
            <button type="button" onClick={() => (x === day ? setMove(true) : go(x, true))} className={pBtn}>{t("moveRoute")}</button></div>); })}

        {!d.stops.length ? <div className={`${pCard} flex flex-col items-center px-6 py-14 text-center`}><RouteArt size={64} /><h2 className="mt-3 text-[17px] font-bold text-[#0b1f3a]">{t("rtEmpty")}</h2><p className="mt-1 max-w-md text-[14.5px] text-slate-600">{t("rtEmptySub")}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2"><Link prefetch={false} href={`/dashboard/jobs/plans/new?day=${addDay}`} className={pPri}>{t("rtNewPlan")}</Link><Link prefetch={false} href={`/dashboard/jobs/new?day=${addDay}`} className={pBtn}>{t("rtNewJob")}</Link></div></div>
          : <div className={`grid items-start gap-4 transition-opacity lg:grid-cols-[repeat(auto-fill,minmax(330px,1fr))] ${busy ? "opacity-50" : ""}`}>
            {groups.map((g) => { const r = d.routes[g.id], done = g.stops.filter((s) => stopState(s) === "done").length, closed = shut[g.id]; return (
              <section key={g.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <button type="button" onClick={() => setShut((o) => ({ ...o, [g.id]: !o[g.id] }))} aria-expanded={!closed} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white" style={{ background: g.chip ? g.chip.color : "#64748b" }}>{g.chip?.initials ?? "?"}</span>
                  <span className="min-w-0 flex-1"><b className="block truncate text-[15.5px] font-bold text-[#0b1f3a]">{g.chip?.name ?? t("noTech")}</b><span className="block truncate text-[13px] text-slate-600">{[t("nStops", { n: g.stops.length }), r ? fmtMiles(Number(r.miles)) : "", r ? fmtDrive(r.drive_min) : ""].filter(Boolean).join(" · ")}</span></span>
                  <b className="shrink-0 text-[14px] font-semibold text-[#0b1f3a]">{t("ofN", { a: done, b: g.stops.length })}</b>
                </button>
                {!closed && <ul className="divide-y divide-slate-100 border-t border-slate-100">{g.stops.map((s, i) => { const x = stopState(s), k = tagOf(s), c = x === "done" ? "#15803d" : x === "miss" ? "#d3183f" : x === "now" ? "#0b1f3a" : ""; return (
                  <li key={s.visit_id}><Link prefetch={false} href={`/dashboard/jobs/${s.job_id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                    <span role="img" aria-label={t(`state.${x}`)} className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold ${c ? "text-white" : "border-2 border-slate-400 text-slate-700"}`} style={c ? { background: c } : undefined}>{x === "done" ? "✓" : x === "miss" ? "✕" : i + 1}</span>
                    <span className="min-w-0 flex-1"><b className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{s.customer || s.number}</b><span className="block truncate text-[13px] text-slate-600">{[stopAddress(s.site), s.pools[0] ? t("galOnly", { gal: s.pools[0].gallons.toLocaleString(tag) }) : t("noPoolCard")].filter(Boolean).join(" · ")}</span></span>
                    <span className="flex shrink-0 flex-col items-end text-[13px] text-[#0b1f3a]"><span className={x === "now" ? "font-bold" : ""}>{x === "now" ? t("now") : time(x === "done" && s.finished_at ? s.finished_at : s.starts_at)}</span>
                      {k && <span className={`max-w-[120px] truncate font-semibold ${k.red ? "text-[#b4123c]" : "text-[#a34a10]"}`}>{k.text}</span>}</span>
                  </Link></li>); })}</ul>}
              </section>); })}
          </div>}
      </div>

      {move && d.stops.length > 0 && day >= today && <MoveRoute companyId={companyId} company={company} day={day} today={today} tz={tz} job={job} team={team} stops={d.stops} days={d.days} weather={weather} onClose={() => { setMove(false); if (openMove) router.replace(`/dashboard/jobs/pools/routes?day=${day}`); }}
        onDone={(m, to) => { setMove(false); flash(m); if (to !== day) go(to); else router.refresh(); }} />}
      {opt && <RouteOptimizer anchor={new Date(`${day}T12:00:00`)} weekStartsOn={job.week_starts_on} businessDays={job.business_days} visits={visits} team={team} onClose={() => setOpt(false)} onApplied={(m) => { flash(m); router.refresh(); }} />}
      {map && <PopLayer onClose={() => setMap(null)} label={t("seeMap")} z={92} className="items-center justify-center bg-slate-900/55 p-3 sm:p-6">
        <div className="flex h-full max-h-[760px] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white">
          <div className="flex items-center gap-2 border-b border-slate-200 p-3"><div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">{groups.map((g) => <button key={g.id} type="button" aria-pressed={g.id === map} onClick={() => setMap(g.id)} className={`h-10 shrink-0 rounded-full px-4 text-[14px] font-semibold ${g.id === map ? "bg-[#0b1f3a] text-white" : "border border-slate-300 bg-white text-[#0b1f3a]"}`}>{g.chip?.name ?? t("noTech")}</button>)}</div>
            <button type="button" onClick={() => setMap(null)} className={`${pBtn} shrink-0`}>{t("close")}</button></div>
          {mapGroup && plan && plan.stops.length < mapGroup.stops.length && <p className="border-b border-slate-200 px-4 py-2 text-[13.5px] text-[#a34a10]">{t("mapMissing", { n: mapGroup.stops.length - plan.stops.length })}</p>}
          <div className="min-h-0 flex-1"><RouteMap plan={plan} color={mapGroup?.chip?.color ?? "#0f766e"} labels={{ start: t("mapStart"), end: t("mapEnd") }} /></div>
        </div></PopLayer>}
      <FloatModal open={add} onClose={() => setAdd(false)} label={t("newStop")} width={420}>
        <div className="flex items-center justify-between px-5 pb-1 pt-4"><b className="text-[17px] text-[#0b1f3a]">{t("newStop")}</b><FloatClose onClick={() => setAdd(false)} label={t("close")} /></div>
        <div className="grid gap-2 px-5 pb-5 pt-2" onClick={() => setAdd(false)}>
          {([["/dashboard/jobs/plans/new", "addWeekly", "addWeeklySub"], ["/dashboard/jobs/new", "addOnce", "addOnceSub"]] as const).map(([h, a, b]) => <Link key={a} prefetch={false} href={`${h}?day=${addDay}`} className="rounded-xl border border-slate-300 px-4 py-3 transition-colors hover:border-[#0b1f3a]"><b className="block text-[15px] font-semibold text-[#0b1f3a]">{t(a)}</b><span className="text-[13.5px] text-slate-600">{t(b)}</span></Link>)}
        </div></FloatModal>
      {toast && <div role="status" className="fixed bottom-6 left-1/2 z-[95] w-max max-w-[92vw] -translate-x-1/2 rounded-xl bg-[#0b1f3a] px-4 py-3 text-[14px] font-semibold text-white shadow-lg">{toast}</div>}
    </>
  );
}
const Chev = ({ left }: { left?: boolean }) => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={left ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} /></svg>;
