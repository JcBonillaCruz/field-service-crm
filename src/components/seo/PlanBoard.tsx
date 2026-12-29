"use client";

import { useState } from "react";
import SelectMenu from "@/components/ui/SelectMenu";
import { useSwipe } from "@/components/ui/useSwipe";
import { STATUSES, STATUS_COLOR, SeoMember, SeoStatus, SeoTask, dayDiff, fmtDate, shiftDay, shiftMonth, sortTasks, taskName } from "@/lib/seo";
import { DueTag, Who, sSub, useSeoFmt } from "@/components/seo/SeoBits";

type Props = { tasks: SeoTask[]; today: string; team: SeoMember[]; showClient: boolean; onOpen: (t: SeoTask) => void; onMove: (t: SeoTask, s: SeoStatus) => void; onAdd: (s: SeoStatus) => void; startAt?: SeoStatus };
const CAP = 25;

// Paso M.5a · Tablero: en la computadora se arrastran las tarjetas; en el celular una columna a la vez (se cambia con el dedo)
export default function PlanBoard({ tasks, today, team, showClient, onOpen, onMove, onAdd, startAt = "todo" }: Props) {
  const { t } = useSeoFmt(today);
  const [col, setCol] = useState<SeoStatus>(startAt);
  const [drag, setDrag] = useState<SeoTask | null>(null);
  const [over, setOver] = useState<SeoStatus | null>(null);
  const [all, setAll] = useState<Partial<Record<SeoStatus, boolean>>>({});
  const step = (n: number) => setCol((c) => STATUSES[Math.min(STATUSES.length - 1, Math.max(0, STATUSES.indexOf(c) + n))]);
  const swipe = useSwipe(() => step(-1), () => step(1));
  const of = (s: SeoStatus) => sortTasks(tasks.filter((x) => x.status === s));
  const card = (x: SeoTask, mobile: boolean) => (
    <article key={x.id} draggable={!mobile} onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", x.id); setDrag(x); }} onDragEnd={() => { setDrag(null); setOver(null); }}
      className={`relative rounded-xl border border-[#e3e9ec] bg-white p-3 transition-[border-color,opacity] hover:border-[#0f766e] ${mobile ? "" : "cursor-grab active:cursor-grabbing"} ${drag?.id === x.id ? "opacity-40" : ""}`}>
      <button type="button" onClick={() => onOpen(x)} className="block w-full text-left text-[14px] font-medium leading-[1.35] outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-[#0f766e]">{taskName(x)}</button>
      <p className={`mt-1 ${sSub}`}>{showClient && <>{x.client}<br /></>}{t(`kind.${x.kind}`)}{x.approve && x.status !== "done" ? ` · ${t("needsYes")}` : ""}</p>
      <div className="mt-2 flex items-center justify-between gap-2"><DueTag task={x} today={today} />
        {mobile && <span className="relative z-10 ml-auto min-w-0"><SelectMenu size="chip" value={x.status} ariaLabel={t("moveTo")} options={STATUSES.map((s) => ({ value: s, label: t(`st.${s}`) }))} onChange={(s) => onMove(x, s as SeoStatus)} /></span>}
        <Who id={x.assignee} team={team} size={25} /></div>
    </article>
  );
  const list = (s: SeoStatus, mobile: boolean) => {
    const l = of(s), shown = all[s] ? l : l.slice(0, s === "done" ? 8 : CAP);
    return (<>
      {shown.map((x) => card(x, mobile))}
      {l.length > shown.length && <button type="button" onClick={() => setAll((o) => ({ ...o, [s]: true }))} className="min-h-[36px] px-1 text-left text-[13px] font-semibold text-[#0f766e]">{t("seeN", { n: l.length })}</button>}
      {!l.length && <p className="px-1 py-3 text-[13px] text-[#55657a]">{t("colEmpty")}</p>}
      {s === "todo" && <button type="button" onClick={() => onAdd(s)} className="min-h-[36px] px-1 text-left text-[13px] font-semibold text-[#0f766e] hover:text-[#0b1f3a]">{t("addTask")}</button>}
    </>);
  };
  const dot = (s: SeoStatus) => <span aria-hidden="true" className="h-[9px] w-[9px] shrink-0 rounded-full" style={{ background: STATUS_COLOR[s] }} />;
  return (<>
    <div className="hidden overflow-x-auto pb-2 lg:block"><div className="grid min-w-[1000px] grid-cols-5 items-start gap-3.5">
      {STATUSES.map((s) => (
        <section key={s} aria-label={t(`st.${s}`)} onDragOver={(e) => { if (drag) { e.preventDefault(); if (over !== s) setOver(s); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
          onDrop={(e) => { e.preventDefault(); if (drag && drag.status !== s) onMove(drag, s); setDrag(null); setOver(null); }}
          className={`flex min-h-[180px] min-w-0 flex-col gap-2.5 rounded-[14px] p-3 transition-colors ${over === s && drag?.status !== s ? "bg-[#d3efe8]" : "bg-[#e9eff2]"}`}>
          <h2 className="flex items-center gap-2 px-1 text-[13.5px] font-semibold">{dot(s)}{t(`st.${s}`)}<span className="ml-auto font-medium text-[#55657a]">{of(s).length}</span></h2>
          {list(s, false)}
        </section>))}
    </div></div>
    <div className="lg:hidden" {...swipe}>
      <div role="tablist" className="-mx-4 mb-3 flex gap-5 overflow-x-auto border-b border-[#dfe6ea] px-4 sm:-mx-7 sm:px-7">{STATUSES.map((s) => (
        <button key={s} type="button" role="tab" aria-selected={col === s} onClick={() => setCol(s)} className={`flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-[3px] text-[14px] ${col === s ? "border-[#0f766e] font-semibold text-[#0f766e]" : "border-transparent font-medium text-[#55657a]"}`}>{t(`st.${s}`)} <span className="text-[12.5px]">{of(s).length}</span></button>))}</div>
      <div className="flex min-h-[40vh] flex-col gap-2.5">{list(col, true)}</div>
    </div>
  </>);
}

// El mismo plan en calendario
export function PlanCalendar({ tasks, today, month, showClient, onOpen }: { tasks: SeoTask[]; today: string; month: string; showClient: boolean; onOpen: (t: SeoTask) => void }) {
  const { t, tag, full } = useSeoFmt(today);
  const lead = new Date(`${month}T12:00:00Z`).getUTCDay(), days = dayDiff(shiftMonth(month, 1), month);
  const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => shiftDay(month, i - lead));
  const by = new Map<string, SeoTask[]>();
  for (const x of sortTasks(tasks)) by.set(x.due, [...(by.get(x.due) ?? []), x]);
  const [big, setBig] = useState("");
  const chip = (x: SeoTask) => (
    <button key={x.id} type="button" onClick={() => onOpen(x)} title={`${taskName(x)} · ${x.client}`} className="flex w-full items-center gap-1.5 rounded-md px-1 py-[3px] text-left text-[12px] transition-colors hover:bg-[#eef3f5]">
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: STATUS_COLOR[x.status] }} /><span className={`min-w-0 flex-1 truncate ${x.status === "done" ? "text-[#55657a] line-through" : "font-medium"}`}>{showClient ? `${x.client}: ` : ""}{taskName(x)}</span></button>
  );
  const outside = sortTasks(tasks.filter((x) => x.due.slice(0, 7) !== month.slice(0, 7)));
  return (<>
    {outside.length > 0 && <section className="mb-3 rounded-2xl border border-[#e3e9ec] bg-white px-4 py-3"><h2 className="mb-1 text-[13.5px] font-semibold">{t("otherMonths")}</h2>{outside.map(chip)}</section>}
    <div className="hidden overflow-hidden rounded-2xl border border-[#e3e9ec] bg-white md:block">
      <div className="grid grid-cols-7 border-b border-[#e3e9ec]">{cells.slice(0, 7).map((d) => <span key={d} className="px-2.5 py-2 text-[12.5px] font-semibold capitalize text-[#55657a]">{fmtDate(d, tag, { weekday: "short" }).replace(".", "")}</span>)}</div>
      <div className="grid grid-cols-7">{cells.map((d, i) => { const l = by.get(d) ?? [], inside = d.slice(0, 7) === month.slice(0, 7), n = big === d ? l.length : l.length > 5 ? 4 : 5; return (
        <div key={d} className={`min-h-[108px] min-w-0 border-[#edf1f3] p-1.5 ${i % 7 ? "border-l" : ""} ${i > 6 ? "border-t" : ""} ${inside ? "" : "bg-[#f8fafb]"}`}>
          <span className={`mb-0.5 flex h-6 w-6 items-center justify-center rounded-full text-[12.5px] ${d === today ? "bg-[#0b1f3a] font-bold text-white" : inside ? "font-semibold" : "text-[#7b8b9a]"}`}>{Number(d.slice(8))}</span>
          {inside && l.slice(0, n).map(chip)}{inside && l.length > n && <button type="button" onClick={() => setBig(d)} className="px-1 text-[12px] font-semibold text-[#0f766e]">{t("moreN", { n: l.length - n })}</button>}
        </div>); })}</div>
    </div>
    <div className="space-y-2.5 md:hidden">{Array.from(by.keys()).filter((d) => d.slice(0, 7) === month.slice(0, 7)).sort().map((d) => <section key={d} className="rounded-2xl border border-[#e3e9ec] bg-white px-4 py-3"><h2 className="mb-1 text-[13.5px] font-semibold">{d === today ? `${t("today")} · ` : ""}{full(d)}</h2><div className="[&>button]:min-h-[36px] [&>button]:text-[13.5px]">{by.get(d)!.map(chip)}</div></section>)}
      {!by.size && <p className="py-12 text-center text-[14px] text-[#55657a]">{t("colEmpty")}</p>}</div>
  </>);
}
