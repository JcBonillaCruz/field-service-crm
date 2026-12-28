"use client";

import { useState } from "react";
import { Icon } from "@/components/seo/icons";
import { Lang, PortalView, inLang } from "@/lib/seo-portal";
import { SeoKind, fmtDate, shiftDay } from "@/lib/seo";
import { stagesOf } from "@/lib/seo-stages";
import { Tx } from "@/components/seo/portal/text";

// =====================================================================
// Paso M.5b2 · El tablero del cliente: en qué estamos ahora, cuánto llevamos del plan y lo último que se hizo.
// El inicio es corto; el detalle (cada paso y todo lo hecho) está en la pestaña "Plan".
// =====================================================================
const card = "rounded-2xl border border-[#e3e9ec] bg-white p-4 sm:p-6";
const h2 = "text-[17px] font-semibold leading-snug";
const sub = "text-[13px] text-[#55657a]";
const link = "min-h-[44px] text-[14px] font-semibold text-[#0f766e] hover:text-[#0b1f3a]";
type P = { v: PortalView; L: Tx; lang: Lang; tag: string };

// Dibujo de cada área (colores sólidos)
export function KindArt({ k, size = 40 }: { k: SeoKind; size?: number }) {
  const s = { stroke: "#56708f", strokeWidth: 1.6, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" width={size} height={size} fill="none" className="shrink-0">
      {k === "gbp" && <><path d="M8 21h32v20H8z" fill="#fff" {...s} /><path d="M20 41V29h9v12z" fill="#d5e8f7" {...s} /><path d="M6 20 10 8h28l4 12a4.5 4.5 0 0 1-9 0 4.5 4.5 0 0 1-9 0 4.5 4.5 0 0 1-9 0 4.5 4.5 0 0 1-9 0z" fill="#e8713a" stroke="#b34a17" strokeWidth="1.6" strokeLinejoin="round" /></>}
      {k === "web" && <><rect x="5" y="8" width="38" height="32" rx="4" fill="#fff" {...s} /><path d="M5 12a4 4 0 0 1 4-4h30a4 4 0 0 1 4 4v5H5z" fill="#1f4f8f" /><circle cx="10.5" cy="12.6" r="1.5" fill="#fff" /><circle cx="15.5" cy="12.6" r="1.5" fill="#fff" /><rect x="10" y="22" width="13" height="12" rx="1.5" fill="#f5b52a" /><path d="M27.5 24H38M27.5 29H38M27.5 34h6" {...s} /></>}
      {k === "citations" && <><rect x="9" y="5" width="30" height="38" rx="3.5" fill="#fff" {...s} /><path d="m14 15 2.4 2.4 4-4.4M14 25l2.4 2.4 4-4.4M14 35l2.4 2.4 4-4.4" stroke="#17803d" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /><path d="M25 15.500h9M25 25.500h9M25 35.500h6" {...s} /></>}
      {k === "reviews" && <><path d="M6 8h36v26H22l-9 7v-7H6z" fill="#fff" {...s} /><path d="m24 12.5 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" fill="#f5b52a" stroke="#d99012" strokeWidth="1" strokeLinejoin="round" /></>}
      {k === "map" && <><path d="M5 13l12-5 14 5 12-5v27l-12 5-14-5-12 5z" fill="#fff" {...s} /><path d="M17 8v27M31 13v27" {...s} /><path d="M24 31c-5-5.2-8-9.2-8-13.200a8 8 0 0 1 16 0c0 4-3 8-8 13.200z" fill="#e8713a" stroke="#b34a17" strokeWidth="1.4" /><circle cx="24" cy="17.6" r="3" fill="#fff" /></>}
      {k === "report" && <><rect x="6" y="7" width="36" height="34" rx="4" fill="#fff" {...s} /><rect x="12" y="25" width="6" height="10" fill="#7fb2e0" /><rect x="21" y="19" width="6" height="16" fill="#1f4f8f" /><rect x="30" y="13" width="6" height="22" fill="#17803d" /></>}
      {k === "other" && <><circle cx="24" cy="24" r="17" fill="#fff" {...s} /><path d="m16.5 24.5 5 5 10-11" stroke="#17803d" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></>}
    </svg>
  );
}

function Circle({ done, n, size, children, label }: { done: number; n: number; size: number; children: React.ReactNode; label: string }) {
  const w = size * 0.095, r = (size - w) / 2, c = 2 * Math.PI * r, p = n ? done / n : 0;
  return (
    <span role="img" aria-label={label} className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg aria-hidden="true" viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" fill="none" strokeWidth={w}><circle cx={size / 2} cy={size / 2} r={r} stroke="#e8edf0" />{p > 0 && <circle cx={size / 2} cy={size / 2} r={r} stroke="#0f766e" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} style={{ transition: "stroke-dashoffset 700ms cubic-bezier(.2,.8,.2,1)" }} />}</svg>
      <span className="relative text-center tabular-nums">{children}</span>
    </span>
  );
}
const day = (d: string, tag: string) => fmtDate(d, tag, { day: "numeric", month: "short" }).replace(".", "");
// ---------- Ahora mismo ----------
export function NowCard({ v, L, lang }: Omit<P, "tag">) {
  if (!v.now.length) return null;
  return (
    <section aria-live="polite" className={`${card} !border-[#0f766e]`}>
      <h2 className="flex items-center gap-2.5 text-[13.5px] font-semibold text-[#0f766e]"><span aria-hidden="true" className="relative flex h-2.5 w-2.5"><span className="absolute inset-0 rounded-full bg-[#0f766e] motion-safe:animate-ping" /><span className="relative h-2.5 w-2.5 rounded-full bg-[#0f766e]" /></span>{L.nowT}</h2>
      {v.now.map((x, i) => <div key={i} className="mt-3 flex items-center gap-4"><KindArt k={x.kind} size={46} /><div className="min-w-0"><p className="break-words text-[18px] font-semibold leading-snug sm:text-[20px]">{inLang(x, lang)}</p><p className="mt-0.5 break-words text-[14px] text-[#55657a]">{x.note ? `${x.who ? `${x.who}: ` : ""}${x.note}` : x.who ? L.nowBy(x.who) : L.area[x.kind]}</p></div></div>)}
    </section>
  );
}

// ---------- Cuánto llevamos ----------
export function PlanCard({ v, L, tag, onStage }: Omit<P, "lang"> & { onStage: (i: number) => void }) {
  const st = stagesOf(v, L), n = v.plan.steps.length, done = st.reduce((a, s) => a + s.done, 0), { day: d, days } = v.plan;
  const cur = st.find((s) => s.now);
  const line = !n ? L.planEmpty : d < 1 ? L.planSoon : d > days ? L.planOver(done, n) : `${L.planIn(cur?.name ?? "")}${v.plan.on_time ? ` ${L.onTime}` : ""}`;
  return (
    <section className={card}>
      <div className="flex items-center gap-5 sm:gap-7">
        <Circle done={done} n={n} size={128} label={L.pct(n ? Math.round((done / n) * 100) : 0)}><b className="block text-[27px] font-semibold leading-none">{n ? Math.round((done / n) * 100) : 0}%</b><span className="mt-1.5 block text-[12.5px] text-[#55657a]">{L.of(done, n)}</span></Circle>
        <div className="min-w-0"><p className={sub}>{L.planT(days)}</p><h2 className="text-[22px] font-semibold leading-tight sm:text-[26px]">{d < 1 ? L.starts(fmtDate(v.plan.start, tag, { day: "numeric", month: "long" })) : d > days ? L.planEnd : L.dayOf(d, days)}</h2><p className="mt-1.5 max-w-[46ch] text-[14px] leading-relaxed text-[#33445a]">{line}</p></div>
      </div>
      {n > 0 && <ol className="mt-5 grid grid-cols-3 gap-2 border-t border-[#edf1f3] pt-4 sm:gap-5">{st.map((s) => (
        <li key={s.i}><button type="button" onClick={() => onStage(s.i)} className="group flex w-full flex-col items-center gap-2 rounded-xl py-1 text-center sm:flex-row sm:gap-3 sm:text-left">
          <Circle done={s.done} n={s.steps.length} size={52} label={`${s.name}: ${L.of(s.done, s.steps.length)}`}>{s.steps.length > 0 && s.done === s.steps.length ? <Icon n="check" size={20} color="#0f766e" width={2.6} /> : <b className="text-[13px] font-semibold">{s.done}/{s.steps.length}</b>}</Circle>
          <span className="min-w-0"><span className={`block text-[13.5px] leading-snug group-hover:text-[#0f766e] ${s.now ? "font-semibold" : "font-medium"}`}>{s.name}</span><span className="block text-[12px] text-[#55657a]">{day(s.from, tag)} – {day(s.to, tag)}</span></span>
        </button></li>))}</ol>}
    </section>
  );
}

// ---------- Paso M.5c · Cómo va tu negocio: pocos números, con lo de antes al lado. Verde solo si mejoró. ----------
export function BizCard({ v, L, tag }: Omit<P, "lang">) {
  if (!v.biz) return null;
  const { items, to } = v.biz, fmt = (n: number) => n.toLocaleString(tag);
  return (
    <section className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4"><h2 className={h2}>{L.biz}</h2>{to && items.some((x) => x.k !== "map") && <p className={sub}>{L.bizS(fmtDate(to, tag, { day: "numeric", month: "long" }))}</p>}</div>
      <ul className={`mt-3 grid grid-cols-2 gap-x-5 border-t border-[#edf1f3] ${items.length > 2 ? "lg:grid-cols-4" : ""}`}>{items.map((x) => { const up = x.was !== null && x.now !== x.was && (x.k === "map" ? x.now < x.was : x.now > x.was); return (
        <li key={x.k} className="pt-4"><span className="block text-[26px] font-semibold leading-none tabular-nums">{fmt(x.now)}</span><span className="mt-1.5 block text-[13.5px] font-medium leading-snug">{L.bizK[x.k]}</span>{x.was !== null && <span className={`mt-0.5 block text-[13px] ${up ? "font-medium text-[#17803d]" : "text-[#55657a]"}`}>{(x.k === "map" ? L.bizStart : L.bizWas)(fmt(x.was))}</span>}</li>); })}</ul>
      {items.some((x) => x.k === "map") && <p className={`mt-4 ${sub}`}>{L.bizMap}</p>}
    </section>
  );
}

// ---------- Lo que se ha hecho ----------
function Did({ x, L, lang, right }: { x: PortalView["did"][number]; L: Tx; lang: Lang; right: string }) {
  return (
    <li className="flex items-center gap-3.5 border-t border-[#edf1f3] py-3"><KindArt k={x.kind} size={34} />
      <span className="min-w-0 flex-1"><span className="block break-words text-[14.5px] font-medium">{inLang(x, lang)}</span>{x.url ? <a href={x.url} target="_blank" rel="noreferrer noopener" className="-my-1 inline-flex min-h-[32px] items-center gap-1.5 text-[13px] font-semibold text-[#0f766e]">{L.seeIt}<Icon n="right" size={12} width={2.2} /></a> : <span className={`block ${sub}`}>{L.area[x.kind]}</span>}</span>
      <span className={`shrink-0 text-right ${sub}`}>{right}</span></li>
  );
}
export function Latest({ v, L, lang, when, onAll }: Omit<P, "tag"> & { when: (s: string) => string; onAll: () => void }) {
  return (
    <section className={card}><h2 className={h2}>{L.latest}</h2>
      {v.did.length ? <><ul className="mt-2.5">{v.did.slice(0, 4).map((x, i) => <Did key={i} x={x} L={L} lang={lang} right={when(x.at)} />)}</ul>{(v.did.length > 4 || v.plan.steps.length > 0) && <button type="button" onClick={onAll} className={link}>{L.seePlan}</button>}</> : <p className="mt-1.5 text-[14px] text-[#55657a]">{L.didNone}</p>}
    </section>
  );
}

// ---------- Pestaña Plan: cada paso y todo lo hecho ----------
export function PlanTab({ v, L, lang, tag, when, start, token }: P & { when: (s: string) => string; start: number | null; token: string }) {
  const st = stagesOf(v, L);
  const [open, setOpen] = useState<number>(start ?? st.find((s) => s.now)?.i ?? 0);
  const [n, setN] = useState(8);
  const time = (iso: string) => (when(iso) ? new Date(iso).toLocaleTimeString(tag, { hour: "numeric", minute: "2-digit" }) : "");
  const days: { d: string; l: PortalView["did"] }[] = [];
  for (const x of v.did.slice(0, n)) { const d = when(x.at); if (days[days.length - 1]?.d === d) days[days.length - 1].l.push(x); else days.push({ d, l: [x] }); }
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <section className={`${card} !pb-2`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><div><h2 className={h2}>{L.steps}</h2><p className={sub}>{fmtDate(v.plan.start, tag, { day: "numeric", month: "long" })} – {fmtDate(shiftDay(v.plan.start, v.plan.days - 1), tag, { day: "numeric", month: "long" })}</p></div><a href={`/client/${token}/pdf?lang=${lang}`} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-2 ${link}`}><Icon n="file" size={17} />{L.pdf}</a></div>
        {!v.plan.steps.length && <p className="border-t border-[#edf1f3] py-6 text-[14px] text-[#55657a]">{L.planEmpty}</p>}
        {v.plan.steps.length > 0 && st.map((s) => { const on = open === s.i; return (
          <div key={s.i} className="border-t border-[#edf1f3]">
            <button type="button" aria-expanded={on} onClick={() => setOpen(on ? -1 : s.i)} className="group flex min-h-[64px] w-full items-center gap-3.5 py-2 text-left">
              <Circle done={s.done} n={s.steps.length} size={42} label={L.of(s.done, s.steps.length)}><b className="text-[13px] font-semibold">{s.i + 1}</b></Circle>
              <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold group-hover:text-[#0f766e]">{s.name}</span><span className={sub}>{day(s.from, tag)} – {day(s.to, tag)} · {L.of(s.done, s.steps.length)}</span></span>
              <span className={`text-[#7b8b9a] transition-transform ${on ? "rotate-90" : ""}`}><Icon n="right" /></span></button>
            {on && <ul className="pb-3 pl-[56px]">{s.steps.map((x, i) => (
              <li key={i} className="flex items-start gap-3 py-2 text-[14px]">
                <span className="mt-[1px] flex h-5 w-5 shrink-0 items-center justify-center">{x.st === "done" ? <Icon n="check" size={19} color="#17803d" width={2.5} /> : x.st === "todo" ? <span className="h-[17px] w-[17px] rounded-full border-[1.6px] border-[#a9b7c0]" /> : <Icon n="clock" size={19} color={x.st === "waiting" ? "#97480c" : "#0f766e"} width={2} />}<span className="sr-only">{L.step[x.st]}</span></span>
                <span className="min-w-0 flex-1"><span className={`block break-words ${x.st === "done" ? "text-[#55657a]" : "font-medium"}`}>{inLang(x, lang)}</span>{(x.st === "doing" || x.st === "waiting") && <span className={`block text-[12.5px] font-medium ${x.st === "waiting" ? "text-[#97480c]" : "text-[#0f766e]"}`}>{L.step[x.st]}</span>}{x.url && <a href={x.url} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-[32px] items-center text-[13px] font-semibold text-[#0f766e]">{L.seeIt}</a>}</span>
                {x.st === "todo" && <span className={`shrink-0 pt-px ${sub}`}>{day(x.due, tag)}</span>}</li>))}
              {!s.steps.length && <li className={`py-2 ${sub}`}>{L.stageEmpty}</li>}</ul>}
          </div>); })}
      </section>
      <section className={card}>
        <h2 className={h2}>{L.didAll}</h2>
        {!v.did.length && <p className="mt-1.5 text-[14px] text-[#55657a]">{L.didNone}</p>}
        {days.map((g, i) => <div key={i} className="mt-4"><h3 className="mb-1.5 text-[13px] font-semibold text-[#55657a]">{g.d}</h3><ul>{g.l.map((x, j) => <Did key={j} x={x} L={L} lang={lang} right={time(x.at)} />)}</ul></div>)}
        {v.did.length > n && <button type="button" onClick={() => setN(n + 20)} className={link}>{L.more}</button>}
      </section>
    </div>
  );
}

// Paso M.5e · Los reportes que ya se le mandaron, del más nuevo al más viejo
export function ReportsCard({ v, L, tag }: Omit<P, "lang">) {
  const [all, setAll] = useState(false), list = all ? v.reports : v.reports.slice(0, 4);
  if (!v.reports?.length) return null;
  const name = (m: string) => { const s = fmtDate(m, tag, { month: "long", year: "numeric" }); return s.charAt(0).toUpperCase() + s.slice(1); };
  return (
    <section className={card}><h2 className={h2}>{L.reps}</h2><p className={sub}>{L.repsS}</p>
      <ul className="mt-2 sm:grid sm:grid-cols-2 sm:gap-x-8">{list.map((r) => <li key={r.month} className="border-t border-[#edf1f3]"><a href={r.url} target="_blank" rel="noreferrer" className="group flex min-h-[48px] items-center gap-3"><Icon n="file" size={20} color="#64748b" /><span className="min-w-0 flex-1 truncate text-[14px] font-medium group-hover:text-[#0f766e]">{name(r.month)}</span><span className="shrink-0 text-[13px] font-semibold text-[#0f766e]">{L.seePdf}</span></a></li>)}</ul>
      {!all && v.reports.length > 4 && <button type="button" onClick={() => setAll(true)} className="mt-1 min-h-[40px] text-[13px] font-semibold text-[#0f766e]">+{v.reports.length - 4}</button>}
    </section>);
}
