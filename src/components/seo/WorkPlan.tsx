"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import DatePicker from "@/components/ui/DatePicker";
import { portalPath } from "@/lib/seo-portal";
import { PLAN_DAYS, SeoPlanData, SeoStep, SeoTask, dayDiff, hm, shiftDay, stageStart, taskName } from "@/lib/seo";
import { Dots, Icon, Ring, TickBox, sCard, sH2, sInput, sLabel, sLink, sSec, sSub, useSeoFmt } from "@/components/seo/SeoBits";
import { Save, Win, useWin } from "@/components/seo/SeoWin";
import { OutlineTag } from "@/components/AppIcons";
import { StartBtn, Timer } from "@/components/seo/Timer";

// Paso M.5b2 · El enlace del cliente siempre a la vista: copiarlo, verlo como él o mandárselo
export function LinkStrip({ d, clientId, copy }: { d: SeoPlanData; clientId: string; copy: (s: string) => Promise<boolean> }) {
  const f = useSeoFmt(d.today), t = f.t, l = d.link, to = `/dashboard/marketing/messages?client=${clientId}`;
  return (
    <section className={`${sCard} mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3.5`}>
      <span className="text-[#0f766e]"><Icon n="link" size={21} /></span>
      <div className="min-w-0 flex-1 basis-56"><h2 className="text-[14px] font-semibold">{t("msg.link")}</h2><p className={sSub}>{!l.is_on ? t("msg.offHint") : l.seen_at ? t("msg.seen", { day: f.stamp(l.seen_at) }) : t("msg.notSeen")}</p></div>
      <div className="grid gap-2 max-sm:w-full max-sm:grid-cols-2 sm:flex">
        {l.is_on ? <><button type="button" onClick={() => copy(`${window.location.origin}${portalPath(l.token)}`)} className={sSec}><Icon n="copy" />{t("lk.copy")}</button>
          <a href={`${portalPath(l.token)}?preview=1`} target="_blank" rel="noreferrer" className={sSec}><Icon n="eye" />{t("lk.see")}</a>
          <Link prefetch={false} href={`${to}&send=1`} className={`${sSec} !border-[#0f766e] !text-[#0f766e] max-sm:col-span-2`}><Icon n="send" />{t("lk.send")}</Link></> : <Link prefetch={false} href={to} className={sSec}>{t("msg.turnOn")}</Link>}
      </div>
    </section>
  );
}

// =====================================================================
// Paso M.5b2 · Plan de trabajo: 3 etapas con sus pasos. Los de los meses que siguen salen del paquete y nacen cuando toca.
// =====================================================================
const CAP = 8;
export default function WorkPlan({ d, clientId, tm, onOpen, onAdd, onChanged }: { d: SeoPlanData; clientId: string; tm: Timer; onOpen: (t: SeoTask) => void; onAdd: (due: string) => void; onChanged: (m: string) => void }) {
  const f = useSeoFmt(d.today), t = f.t, tc = useTranslations("common"), p = d.plan;
  const [edit, setEdit] = useState(false);
  const [all, setAll] = useState<Record<number, boolean>>({});
  const [show, setShow] = useState<boolean | null>(null); // mientras se guarda
  const day = dayDiff(d.today, p.start) + 1, over = day > p.days, shown = show ?? d.link.show_now;
  const save: Save = async (x) => {
    const { error } = await createClient().rpc("seo_plan_save", { p_client: clientId, p: x });
    if (error) return tc("cantSave");
    onChanged(t("saved")); return null;
  };
  const names = p.names ?? [0, 1, 2].map((i) => t(`wp.s${i}`));
  return (<>
    <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-64"><h2 className="text-[17px] font-semibold">{t("wp.title", { n: p.days })}</h2><p className="text-[13.5px] text-[#55657a]">{t("wp.range", { a: f.long(p.start), b: f.long(shiftDay(p.start, p.days - 1)) })} {day < 1 ? "" : over ? t("wp.over") : t("wp.day", { n: day })}</p></div>
      <div className="flex min-h-[40px] items-center gap-3.5"><TickBox on={shown} disabled={show !== null} label={t("wp.showNow")} onClick={async () => { setShow(!shown); await save({ show_now: !shown }); setShow(null); }} /><span className="text-[13.5px] font-medium">{t("wp.showNow")}</span></div>
      <button type="button" onClick={() => setEdit(true)} className={sSec}><Icon n="tune" />{t(over ? "wp.next" : "wp.change")}</button>
    </div>
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">{[0, 1, 2].map((i) => {
      const from = stageStart(p, i), to = shiftDay(stageStart(p, i + 1), -1), l = d.steps.filter((x) => x.stage === i), done = l.filter((x) => x.status === "done").length, now = d.today >= from && d.today <= to;
      const secs = l.reduce((a, x) => a + x.secs, 0), cut = all[i] ? l : l.slice(0, CAP);
      return (
        <section key={i} aria-label={names[i]} className={`${sCard} min-w-0 px-5 pb-2 pt-[18px] ${now ? "!border-[#0f766e]" : ""}`}>
          <div className="mb-3 flex items-center gap-3.5"><Ring size={52} done={done} n={l.length} label={names[i]} /><div className="min-w-0 flex-1"><h3 className={sH2}>{names[i]}</h3><p className={sSub}>{f.short(from)} – {f.short(to)} · {t("nOf", { a: done, b: l.length })}</p>{secs > 0 && <p className={sSub}>{t("wp.worked", { x: hm(secs) })}</p>}</div></div>
          <ul>{cut.map((x, j) => { const run = d.now.find((n) => n.task_id === x.id), late = x.status !== "done" && x.status !== "waiting" && x.due < d.today, s = x as SeoStep;
            const text = <><span className={`block break-words text-[13.5px] font-medium ${x.status === "done" ? "text-[#55657a]" : "group-hover:text-[#0f766e]"}`}>{taskName(x)}</span><span className={`block ${late ? "text-[12.5px] font-medium text-[#a32020]" : sSub}`}>{x.status === "done" ? [s.done_at ? f.stamp(s.done_at) : t("st.done"), x.secs ? hm(x.secs) : ""].filter(Boolean).join(" · ") : [x.status === "todo" ? f.near(x.due) : t(`st.${x.status}`), x.secs ? hm(x.secs) : "", run && !run.mine ? run.who : "", x.repeat_days ? t("repeats", { n: x.repeat_days }) : ""].filter(Boolean).join(" · ")}</span></>;
            return (
              <li key={x.id ?? `f${j}`} className="flex min-h-[56px] items-center gap-3 border-t border-[#edf1f3] py-1.5">
                <span className="flex w-5 shrink-0 justify-center">{x.status === "done" ? <Icon n="check" size={18} color="#17803d" width={2.4} /> : x.status === "todo" ? <span className="h-[15px] w-[15px] rounded-full border-[1.6px] border-[#8fa1ac]" /> : <Icon n="clock" size={18} color={x.status === "waiting" ? "#97480c" : "#0f766e"} />}</span>
                {x.id ? <button type="button" onClick={() => onOpen(s)} className="group min-w-0 flex-1 text-left">{text}</button> : <div className="min-w-0 flex-1" title={t("wp.born")}>{text}</div>}
                <span role="img" aria-label={t(x.sees ? "wp.sees" : "wp.private")} title={t(x.sees ? "wp.sees" : "wp.private")}><Icon n={x.sees ? "eye" : "lock"} size={16} color="#7b8b9a" /></span>
                {x.id && (x.status === "todo" || x.status === "doing" || x.status === "review") && (x.due <= to && x.due <= shiftDay(d.today, 14)) && <StartBtn tm={tm} id={x.id} name={x.title} on={tm.now?.task_id === x.id} />}
              </li>); })}</ul>
          {!l.length && <p className={`border-t border-[#edf1f3] py-4 ${sSub}`}>{t("colEmpty")}</p>}
          <div className="flex justify-between gap-3 border-t border-[#edf1f3]"><button type="button" onClick={() => onAdd(d.today > from ? (d.today > to ? to : d.today) : from)} className={`min-h-[44px] ${sLink}`}>{t("addTask")}</button>{l.length > cut.length && <button type="button" onClick={() => setAll({ ...all, [i]: true })} className={`min-h-[44px] ${sLink}`}>{t("moreN", { n: l.length - cut.length })}</button>}</div>
        </section>); })}</div>
    <p className={`mt-4 flex flex-wrap gap-x-5 gap-y-1 ${sSub}`}><span className="inline-flex items-center gap-1.5"><Icon n="eye" color="#7b8b9a" />{t("wp.sees")}</span><span className="inline-flex items-center gap-1.5"><Icon n="lock" color="#7b8b9a" />{t("wp.private")}</span><span>{t("wp.timeHint")}</span></p>
    {edit && <PlanWindow d={d} names={names} next={over} onSave={save} onClose={() => setEdit(false)} />}
  </>);
}

function PlanWindow({ d, names, next, onSave, onClose }: { d: SeoPlanData; names: string[]; next: boolean; onSave: Save; onClose: () => void }) {
  const t = useTranslations("seo"), tc = useTranslations("common"), p = d.plan;
  const [start, setStart] = useState(next ? d.today : p.start);
  const [pick, setPick] = useState((PLAN_DAYS as readonly number[]).includes(p.days) ? String(p.days) : "x"), [own, setOwn] = useState(String(p.days));
  const [v, setV] = useState(names), w = useWin(onSave, onClose);
  const days = pick === "x" ? Number(own || 0) : Number(pick);
  return (
    <Win title={t(next ? "wp.next" : "wp.change")} sub={t("wp.changeS")} onClose={onClose} busy={w.busy} err={w.err} save={tc("save")}
      onSubmit={() => { if (!start) return w.setErr(t("eStart")); if (days < 14 || days > 366) return w.setErr(t("wp.eDays")); if (v.some((x) => !x.trim())) return w.setErr(t("wp.eNames")); const base = [0, 1, 2].every((i) => v[i].trim() === t(`wp.s${i}`)); w.run({ start, days, names: base ? null : v.map((x) => x.trim()) }); }}>
      <div><p className={sLabel}>{t("wp.howLong")}</p><Dots label={t("wp.howLong")} value={pick} options={[...PLAN_DAYS.map((n) => ({ value: String(n), label: n === 180 ? t("wp.m6") : t("wp.days", { n }) })), { value: "x", label: t("wp.other") }]} onChange={(x) => { setPick(x); w.setErr(""); }} />
        {pick === "x" && <div className="mt-1 flex items-center gap-2.5"><input aria-label={t("wp.howLong")} inputMode="numeric" value={own} onChange={(e) => setOwn(e.target.value.replace(/\D/g, "").slice(0, 3))} className={`${sInput} !w-24 text-center !font-bold tabular-nums`} /><span className="text-[14px]">{t("wp.daysW")}</span></div>}</div>
      <div><p className={sLabel}>{t("startsOn")}</p><div className="max-w-[240px]"><DatePicker value={start} onChange={setStart} /></div></div>
      <div><p className={sLabel}>{t("wp.names")}</p><div className="space-y-2">{v.map((x, i) => <input key={i} aria-label={`${t("wp.names")} ${i + 1}`} value={x} maxLength={40} autoComplete="off" onChange={(e) => setV(v.map((y, j) => (j === i ? e.target.value : y)))} className={sInput} />)}</div><p className={`mt-1.5 ${sSub}`}>{t("wp.namesS")}</p></div>
    </Win>
  );
}
