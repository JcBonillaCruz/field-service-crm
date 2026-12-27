"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { noticeCopy } from "@/lib/customer-notice-text";
import { addDaysIso, isIsoDay } from "@/lib/finance-period";
import { JobSettings, TeamMember, receivesJobs } from "@/lib/jobs";
import { MoveReason, Moved, RoutesData, Stop, canMove, leadOf } from "@/lib/pool-routes";
import { createClient } from "@/lib/supabase/client";
import PopLayer from "@/components/jobs/forms/PopLayer";
import type { Weather } from "@/components/pools/PoolRoutes";
import { Pick, pBtn, pPri } from "@/components/pools/PoolBits";

// Paso M.3c · Mover una ruta completa: a otro día o a otro técnico. Antes de mover se ve a qué hora queda cada quien.
export default function MoveRoute({ companyId, company, day, today, tz, job, team, stops, days, weather, onClose, onDone }: {
  companyId: string; company: string; day: string; today: string; tz: string; job: JobSettings; team: TeamMember[]; stops: Stop[]; days: RoutesData["days"]; weather: Weather; onClose: () => void; onDone: (msg: string, day: string) => void;
}) {
  const t = useTranslations("pools");
  const tc = useTranslations("common");
  const locale = useLocale(), tag = intlTag(locale);
  const [reason, setReason] = useState<MoveReason | null>(null);
  const wet = (weather?.days[day]?.pct ?? 0) >= 50;
  useEffect(() => { if (wet) setReason((r) => r ?? "rain"); }, [wet]); // el pronóstico puede llegar después de abrir la ventana
  const [who, setWho] = useState("all");
  const [dest, setDest] = useState<"day" | "tech">("day");
  const [toDay, setToDay] = useState<string | null>(null);
  const [other, setOther] = useState(false);
  const [toTech, setToTech] = useState<string | null>(null); // una persona, o "all" = entre todos
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(job.notify_customer !== "never");
  const [plan, setPlan] = useState<Moved[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const chips = useMemo(() => { const m = new Map<string, string>(); for (const s of stops) if (canMove(s)) m.set(leadOf(s), s.techs[0]?.name ?? t("noTech")); return Array.from(m); }, [stops, t]);
  const picked = useMemo(() => stops.filter((s) => canMove(s) && (who === "all" || leadOf(s) === who)), [stops, who]);
  const stay = stops.filter((s) => !canMove(s) && (who === "all" || leadOf(s) === who)).length;
  const options = useMemo(() => { const l: string[] = []; for (let x = addDaysIso(day, 1); l.length < 4; x = addDaysIso(x, 1)) if (job.business_days.includes(new Date(`${x}T12:00:00Z`).getUTCDay()) || !job.business_days.length) l.push(x); return l; }, [day, job.business_days]);
  const people = team.filter((m) => receivesJobs(m) && m.user_id !== who);
  const target = dest === "day" ? toDay : day, techs = useMemo(() => (dest === "day" ? null : toTech === "all" ? people.map((m) => m.user_id) : toTech ? [toTech] : []), [dest, toTech, who, team]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = Boolean(picked.length && isIsoDay(target) && (dest === "day" || techs?.length));
  const key = JSON.stringify([ready, picked.map((s) => s.visit_id), target, techs]);
  useEffect(() => {
    setPlan(null); setErr("");
    if (!ready) return;
    let off = false;
    const h = setTimeout(() => { createClient().rpc("pool_route_plan", { p_company: companyId, p_visits: picked.map((s) => s.visit_id), p_to_day: target, p_techs: techs?.length ? techs : null }).then(({ data, error }) => { if (off) return; if (error) setErr(/BAD_DAY/.test(error.message) ? t("mvBadDay") : tc("cantSave")); else setPlan(data as Moved[]); }); }, 200);
    return () => { off = true; clearTimeout(h); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const noon = (x: string) => new Date(`${x}T12:00:00Z`);
  const dayName = (x: string, long = false) => { const s = long ? noon(x).toLocaleDateString(tag, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }) : `${noon(x).toLocaleDateString(tag, { timeZone: "UTC", weekday: "short" }).replace(".", "")} ${Number(x.slice(8))}`; return s.charAt(0).toUpperCase() + s.slice(1); };
  const time = (iso: string) => new Date(iso).toLocaleTimeString(tag, { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const result = useMemo(() => { const m = new Map<string, Moved[]>(); for (const x of plan ?? []) m.set(x.tech ?? "none", [...(m.get(x.tech ?? "none") ?? []), x]); return Array.from(m); }, [plan]);
  const nameOf = (id: string) => (id === "none" ? t("noTech") : team.find((m) => m.user_id === id)?.full_name ?? stops.flatMap((s) => s.techs).find((k) => k.user_id === id)?.name ?? "");
  const changed = (plan ?? []).filter((m) => Date.parse(m.was) !== Date.parse(m.starts_at));
  const sample = changed[0] ? stops.find((s) => s.visit_id === changed[0].visit_id) : null;
  const preview = sample && target ? noticeCopy("rescheduled", locale === "es" ? "es" : "en", { company, customer: sample.customer.split(" ")[0], number: "", moved: reason === "rain" ? "rain" : "other", day: dayName(target, true), arrival: time(changed[0].starts_at) }) : null;

  async function save() {
    if (!reason) return setErr(t("mvWhyFirst"));
    if (!ready || !plan) return setErr(t(dest === "day" ? "mvDayFirst" : "mvTechFirst"));
    setBusy(true); setErr("");
    const r = await fetch("/api/jobs/pool-routes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "move", visits: picked.map((s) => s.visit_id), day: target, techs, reason, note, notify }) }).then((x) => x.json()).catch(() => ({ error: "net" })) as { ok?: boolean; moved?: number; customers?: number; noEmail?: number; failed?: number; error?: string };
    setBusy(false);
    if (!r.ok) return setErr(/ROUTE_CHANGED|VISIT_CLOSED/.test(r.error ?? "") ? t("mvChanged") : tc("cantSave"));
    onDone([t("mvDone", { n: r.moved ?? 0 }), r.customers ? t("mvSent", { n: r.customers }) : "", r.noEmail ? t("mvNoEmail", { n: r.noEmail }) : "", r.failed ? t("mvFailed", { n: r.failed }) : ""].filter(Boolean).join(" "), target!);
  }
  const chip = (on: boolean) => `flex min-h-[60px] flex-col items-center justify-center rounded-xl bg-white px-2 py-2 text-center text-[#0b1f3a] ${on ? "border-2 border-[#0b1f3a]" : "border border-slate-300 hover:border-slate-500"}`;
  const lab = (s: string) => <p className="mb-1.5 text-[14px] font-bold text-[#0b1f3a]">{s}</p>;
  return (
    <PopLayer onClose={() => !busy && onClose()} label={t("moveRouteT")} z={90} className="items-end justify-center bg-slate-900/55 sm:items-center sm:p-6">
      <div className="flex max-h-[94dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-t-3xl bg-white sm:rounded-3xl">
        <header className="flex items-start gap-3 border-b border-slate-200 px-5 py-4"><div className="min-w-0 flex-1"><h2 className="text-[18px] font-bold text-[#0b1f3a]">{t("moveRouteT")}</h2><p className="text-[14px] text-slate-600">{dayName(day, true)} · {t("nStops", { n: stops.length })}</p></div>
          <button type="button" onClick={onClose} disabled={busy} aria-label={tc("close")} className="flex h-10 w-10 items-center justify-center rounded-xl text-[#0b1f3a] hover:bg-slate-100"><svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg></button></header>
        <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto overscroll-contain px-5 py-4">
          <div>{lab(t("mvWhy"))}<Pick label={t("mvWhy")} value={reason} onChange={(v) => { setReason(v); setErr(""); }} options={(["rain", "tech", "truck", "other"] as const).map((v) => ({ value: v, label: t(`mv.${v}`) }))} />
            {reason === "other" && <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} aria-label={t("mvNote")} placeholder={t("mvNote")} className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-[16px] text-[#0b1f3a] outline-none focus:border-[#0f766e]" />}</div>
          <div>{lab(t("mvWhich"))}<Pick label={t("mvWhich")} value={who} onChange={(v) => { setWho(v); setToTech(null); }} options={[{ value: "all", label: t("mvAll") }, ...chips.map(([id, n]) => ({ value: id, label: n }))]} />
            {stay > 0 && <p className="mt-1 text-[13px] text-slate-600">{t("mvStay", { n: stay })}</p>}</div>
          <div>{lab(t("mvWhere"))}<Pick label={t("mvWhere")} value={dest} onChange={setDest} options={[{ value: "day", label: t("mvToDay") }, { value: "tech", label: t("mvToTech") }]} />
            {dest === "day" ? <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {options.map((x) => <button key={x} type="button" aria-pressed={!other && toDay === x} onClick={() => { setOther(false); setToDay(x); }} className={chip(!other && toDay === x)}><b className="text-[14px] font-semibold">{dayName(x)}</b><span className="text-[12.5px] text-slate-600">{t("mvHas", { n: days[x]?.n ?? 0 })}</span>{(weather?.days[x]?.pct ?? 0) >= 50 && <span className="text-[12.5px] font-semibold text-[#1d5fa8]">{t("rain")} {weather!.days[x].pct}%</span>}</button>)}
              <button type="button" aria-pressed={other} onClick={() => { setOther(true); setToDay(null); }} className={chip(other)}><b className="text-[14px] font-semibold">{t("mvOther")}</b><span className="text-[12.5px] text-slate-600">{t("mvPick")}</span></button>
              {other && <input type="date" min={today} value={toDay ?? ""} onChange={(e) => setToDay(e.target.value || null)} aria-label={t("mvOther")} className="col-span-full h-11 rounded-lg border border-slate-300 px-3 text-[16px] text-[#0b1f3a]" />}
            </div> : !people.length ? <p className="mt-1 text-[14px] text-slate-700">{t("mvNoPeople")}</p> : <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {people.map((m) => <button key={m.user_id} type="button" aria-pressed={toTech === m.user_id} onClick={() => setToTech(m.user_id)} className={chip(toTech === m.user_id)}><b className="max-w-full truncate text-[14px] font-semibold">{m.full_name}</b><span className="text-[12.5px] text-slate-600">{t("mvHas", { n: days[day]?.techs[m.user_id] ?? 0 })}</span></button>)}
              {people.length > 1 && <button type="button" aria-pressed={toTech === "all"} onClick={() => setToTech("all")} className={chip(toTech === "all")}><b className="text-[14px] font-semibold">{t("mvSpread")}</b><span className="text-[12.5px] text-slate-600">{t("mvSpreadSub")}</span></button>}
            </div>}</div>
          {result.length > 0 && <div className="rounded-xl bg-slate-50 px-4 py-3">{lab(t("mvResult"))}<ul className="grid gap-1 text-[14px] text-[#0b1f3a]">{result.map(([id, l]) => { const end = l.map((x) => x.ends_at).sort((a, b) => Date.parse(b) - Date.parse(a))[0], late = hhmm(end) > job.day_end.slice(0, 5); return <li key={id}><b className="font-semibold">{nameOf(id)}:</b> {t("mvLine", { n: l.length, a: time(l[0].starts_at), b: time(end) })}{late && <span className="font-semibold text-[#a34a10]"> {t("mvLate")}</span>}</li>; })}</ul><p className="mt-1.5 text-[13px] text-slate-600">{t("mvHint")}</p></div>}
          <div className="flex items-start gap-3 rounded-xl border border-slate-200 px-4 py-3"><div className="min-w-0 flex-1"><b className="block text-[14.5px] font-semibold text-[#0b1f3a]">{t("mvNotify")}</b><p className="text-[13.5px] text-slate-600">{plan && !changed.length ? t("mvSameTime") : preview && notify ? `“${preview.intro} ${preview.rows[0][1]}”` : t("mvNotifySub")}</p></div>
            <button type="button" role="switch" aria-checked={notify} aria-label={t("mvNotify")} onClick={() => setNotify((x) => !x)} className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-colors ${notify ? "bg-[#0f766e]" : "bg-slate-400"}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${notify ? "left-[22px]" : "left-0.5"}`} /></button></div>
        </div>
        <footer className="border-t border-slate-200 px-5 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3.5">{err && <p role="alert" className="mb-2 text-[14px] font-semibold text-[#be123c]">{err}</p>}
          <div className="flex justify-end gap-2"><button type="button" onClick={onClose} disabled={busy} className={pBtn}>{tc("cancel")}</button><button type="button" onClick={save} disabled={busy || !picked.length} className={`${pPri} flex-1 sm:flex-none`}>{busy ? tc("saving") : t("mvGo", { n: picked.length })}</button></div></footer>
      </div>
    </PopLayer>
  );
}
