"use client";

import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import { pathOf } from "@/lib/seo-data";
import { localOf } from "@/lib/seo-local";
import { Item, Page, Step, Strategy, StrategyData, Versus, stepTitle, strategyOf } from "@/lib/seo-strategy";
import { Icon, IconName, TickBox, sCard, sH2, sInput, sLabel, sLink, sPri, sSec, sSub, useSeoFmt } from "@/components/seo/SeoBits";
import { useAutoPull, usePull } from "@/components/seo/ConnectBits";
import { Win, useWin } from "@/components/seo/SeoWin";

type F = ReturnType<typeof useSeoFmt>;
type T = (k: string, v?: Record<string, string | number>) => string;
// =====================================================================
// Paso M.5d2 · Ficha del cliente → Estrategia: qué está bien, qué está mal, qué se toca, qué no, qué no hacer y el plan de 90 días.
// Todo sale de lib/seo-strategy.ts con los datos reales. El plan pasa a tareas con un botón, sin repetirse.
// =====================================================================
export default function SeoStrategyTab({ companyId, clientId, today, say, goData, onTask, onMoved }: { companyId: string; clientId: string; today: string; say: (m: string) => void; goData: () => void; onTask: (id: string) => void; onMoved: () => void }) {
  const f = useSeoFmt(today), t = useCallback<T>((k, v) => f.t(`sg.${k}`, v), [f]), es = useLocale() === "es";
  const [d, setD] = useState<StrategyData | null>(null), [bad, setBad] = useState(false), [pick, setPick] = useState<string[] | null>(null), [aims, setAims] = useState(false);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const me = ++turn.current, { data, error } = await createClient().rpc("seo_strategy_get", { p_client: clientId });
    if (me !== turn.current) return;
    if (error || !data) return setBad(true);
    setBad(false); setD(data as StrategyData);
  }, [clientId]);
  useEffect(() => { load(); }, [load]);
  const soon = useRef<ReturnType<typeof setTimeout>>();
  useLive(["seo_sources", "seo_tasks"], () => { clearTimeout(soon.current); soon.current = setTimeout(load, 180); });
  const { busy, pull } = usePull(say, load);
  useAutoPull(companyId, load);
  const l = useMemo(() => (d ? localOf(d) : null), [d]), s = useMemo(() => (d && l ? strategyOf(d, l) : null), [d, l]);
  if (!d || !l || !s) return <p className="py-16 text-center text-[14px] text-[#55657a]">{bad ? <>{f.t("loadFail")} <button type="button" onClick={load} className={sLink}>{f.t("msg.retry")}</button></> : f.t("dt.loading")}</p>;
  if (!l.rows.length) return (
    <section className={`${sCard} flex flex-col items-center px-6 py-14 text-center`}><Icon n="chart" size={40} color="#56708f" /><h2 className="mt-3 text-[17px] font-bold">{t("none")}</h2><p className="mt-1 max-w-md text-[14px] text-[#55657a]">{t(d.gsc || d.lf ? "noneWait" : "noneS")}</p><div className="mt-5">{d.gsc || d.lf ? <button type="button" disabled={busy} onClick={() => pull(clientId)} className={sPri}><Icon n="down" />{f.t(busy ? "cx.pulling" : "cx.pull")}</button> : <button type="button" onClick={goData} className={sPri}><Icon n="chart" />{f.t("lo.goData")}</button>}</div></section>);

  const pg = (p?: Page) => (!p ? "" : p.k === "svc" ? t("pg.svc", { x: f.t(`lo.svcL.${p.x}`) }) : t(`pg.${p.k}`, { x: p.x }));
  const vals = (x: Item) => { const v: Record<string, string | number> = { p: pg(x.page), ...x.v }; for (const k of ["d1", "d2", "d"]) if (v[k]) v[k] = k === "d" ? f.long(String(v[k])) : f.short(String(v[k])); if (v.m) v.m = f.month(String(v.m)); return v; };
  const up = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const box = (k: "good" | "bad" | "touch" | "keep" | "dont", icon: IconName, list: Item[], wide = false) => list.length > 0 && (
    <section key={k} className={`${sCard} min-w-0 px-5 pb-2 pt-[18px] ${wide ? "lg:col-span-2" : ""}`}><h2 className={`mb-2 ${sH2}`}>{t(`${k}T`)}</h2>
      <ul className={wide ? "lg:grid lg:grid-cols-2 lg:gap-x-10" : ""}>{list.map((x, i) => { const v = vals(x); return (
        <li key={`${x.key}${i}`} className="flex gap-3 border-t border-[#edf1f3] py-[11px]"><span className="mt-px"><Icon n={icon} size={20} color="#64748b" /></span><div className="min-w-0"><p className="break-words text-[14px] font-semibold leading-[1.4]">{up(t(`${k}.${x.key}.t`, v))}</p><p className="break-words text-[13px] leading-[1.5] text-[#55657a]">{t(`${k}.${x.key}.s`, v)}</p>{x.url && k === "touch" && <a href={x.url} target="_blank" rel="noreferrer" className="inline-flex min-h-[30px] max-w-full items-center text-[12.5px] font-semibold text-[#0f766e] hover:text-[#0b1f3a] max-lg:min-h-[40px]"><span className="truncate">{pathOf(x.url)}</span></a>}</div></li>); })}</ul></section>);
  const goal = (i: number) => { const g = s.stages[i]; return g.own ?? t(`goal.${g.goal.key}`, g.goal.v); };
  return (
    <div className="space-y-5">
      {s.first || s.then ? <section className={`${sCard} px-[22px] py-5`}><h2 className="text-[13px] font-semibold text-[#55657a]">{t("oneLine")}</h2><p className="mt-1.5 max-w-[980px] text-[16px] font-semibold leading-[1.45] [text-wrap:pretty] sm:text-[19px]">{[s.first && t(`first.${s.first.key}`, vals(s.first)), s.then && t(`${s.first ? "then" : "only"}.${s.then.key}`, vals(s.then))].filter(Boolean).join(" ")}</p></section> : null}
      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-2">{box("good", "check", s.good, !s.bad.length)}{box("bad", "warn", s.bad, !s.good.length)}{box("touch", "pencil", s.touch, !s.keep.length)}{box("keep", "lock", s.keep, !s.touch.length)}{box("dont", "ban", s.dont, true)}</div>
      <section className={`${sCard} px-5 py-[18px]`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><h2 className={sH2}>{t("planT")}</h2><p className="mt-0.5 text-[13px] text-[#55657a]">{t("planS")}</p></div>
          <div className="flex flex-wrap gap-2.5 max-sm:w-full max-sm:[&>button]:w-full"><button type="button" onClick={() => setAims(true)} className={sSec}><Icon n="tune" />{t("aims")}</button>{s.left.length ? <button type="button" onClick={() => setPick(s.left.map((x) => x.id))} className={sPri}><Icon n="board" />{t("move")}</button> : <span className="inline-flex min-h-[40px] items-center gap-2 text-[13.5px] font-semibold"><Icon n="check" size={18} color="#17803d" width={2.4} />{t("allIn")}</span>}</div></div>
        <div className="grid grid-cols-1 gap-x-7 gap-y-7 sm:grid-cols-2 xl:grid-cols-4">{s.stages.map((g, i) => (
          <section key={g.a} aria-label={t("days", { a: g.a, b: g.b })} className="flex min-w-0 flex-col gap-2.5"><div><h3 className="text-[15px] font-bold">{t("days", { a: g.a, b: g.b })}</h3><p className={sSub}>{f.short(g.from)} – {f.short(g.to)}</p></div><p className="text-[14px] font-semibold">{t(`stage.${i}`)}</p>
            <ul>{g.steps.map((x) => { const k = x.task, done = k?.status === "done", late = k && !done && k.status !== "waiting" && k.due < d.today; return (
              <li key={x.id}><button type="button" onClick={() => (k ? onTask(k.id) : setPick([x.id]))} className="group flex w-full gap-2.5 border-t border-[#edf1f3] py-2.5 text-left"><span className="mt-px flex w-[18px] shrink-0 justify-center">{done ? <Icon n="check" size={18} color="#17803d" width={2.4} /> : k ? <Icon n="clock" size={18} color="#0f766e" /> : <span className="h-[18px] w-[18px] rounded-[6px] border-[1.6px] border-[#8fa1ac] group-hover:border-[#0f766e]" />}</span><span className="min-w-0 text-[13px] leading-[1.45]"><span className="block break-words font-medium group-hover:text-[#0f766e]">{k?.title ?? stepTitle(x, es)}</span><span className={`block text-[12px] ${late ? "font-medium text-[#a32020]" : "text-[#55657a]"}`}>{[f.t(`kind.${x.kind}`), done ? f.t("st.done") : f.short(x.due), k ? "" : t("notYet")].filter(Boolean).join(" · ")}</span></span></button></li>); })}</ul>
            {!g.steps.length && <p className={`border-t border-[#edf1f3] py-2.5 ${sSub}`}>{f.t("colEmpty")}</p>}
            <p className="mt-auto border-t border-[#edf1f3] pt-2 text-[12.5px] leading-[1.45]"><span className="text-[#55657a]">{t("goalW")} </span><b className="font-semibold">{goal(i)}</b></p></section>))}</div>
      </section>
      {s.vs && <Against vs={s.vs} t={t} />}
      {pick && <MoveWindow s={s} ids={pick} clientId={clientId} f={f} t={t} es={es} onClose={() => setPick(null)} onDone={(n) => { say(t("moved", { n })); load(); onMoved(); }} />}
      {aims && <AimsWindow s={s} clientId={clientId} t={t} auto={s.stages.map((g) => t(`goal.${g.goal.key}`, g.goal.v))} onClose={() => setAims(false)} onDone={() => { say(f.t("saved")); load(); }} />}
    </div>
  );
}

// Los que más veces nos ganan, palabra por palabra. Tabla en la computadora, renglones en el celular.
function Against({ vs, t }: { vs: Versus; t: T }) {
  const cell = (n: number | null, best: boolean): ReactNode => (n === null ? <span className="text-[#55657a]" title={t("out10")}>—</span> : <span className={best ? "font-bold" : "font-medium"}>{n.toFixed(1)}</span>);
  const best = (r: Versus["rows"][number]) => Math.min(r.me, ...r.them.filter((x): x is number => x !== null)), td = "border-t border-[#edf1f3] px-2.5 py-3.5 text-[13.5px] tabular-nums";
  return (
    <section className={`${sCard} overflow-hidden`}><div className="px-5 pb-3 pt-[18px]"><h2 className={sH2}>{t("vsT")}</h2><p className="mt-0.5 text-[13px] text-[#55657a]">{t("vsS")}</p></div>
      <table className="hidden w-full table-fixed border-separate border-spacing-0 md:table"><thead><tr><th scope="col" className="w-[34%] py-2.5 pl-5 pr-2.5 text-left text-[12.5px] font-semibold text-[#55657a]">{t("vsWord")}</th>{[t("us"), ...vs.rivals.map((r) => r.n)].map((n, i) => <th key={i} scope="col" title={n} className="px-2.5 py-2.5 text-left align-bottom text-[12.5px] font-semibold text-[#55657a]"><span className="line-clamp-2">{n}</span></th>)}</tr></thead>
        <tbody>{vs.rows.map((r) => <tr key={r.k}><th scope="row" className={`!pl-5 text-left font-medium ${td}`}>{r.k}</th><td className={td}>{cell(r.me, r.me === best(r))}</td>{r.them.map((x, i) => <td key={i} className={td}>{cell(x, x !== null && x === best(r))}</td>)}</tr>)}</tbody></table>
      <ul className="md:hidden">{vs.rows.map((r) => <li key={r.k} className="border-t border-[#edf1f3] px-5 py-3.5"><p className="break-words text-[14px] font-semibold">{r.k}</p><dl className="mt-1.5 space-y-1 text-[13px]">{[{ n: t("us"), x: r.me as number | null }, ...vs.rivals.map((v, i) => ({ n: v.n, x: r.them[i] }))].map((q, i) => <div key={i} className="flex items-baseline justify-between gap-3"><dt className={`min-w-0 truncate ${i ? "text-[#55657a]" : "font-medium"}`}>{q.n}</dt><dd className="tabular-nums">{cell(q.x, q.x !== null && q.x === best(r))}</dd></div>)}</dl></li>)}</ul>
    </section>);
}

// Qué pasos se vuelven tareas. Nada se crea hasta tocar el botón.
function MoveWindow({ s, ids, clientId, f, t, es, onClose, onDone }: { s: Strategy; ids: string[]; clientId: string; f: F; t: T; es: boolean; onClose: () => void; onDone: (n: number) => void }) {
  const tc = useTranslations("common"), [list] = useState<Step[]>(s.left), [on, setOn] = useState(ids), born = useRef(0);
  const w = useWin(async () => {
    const p = list.filter((x) => on.includes(x.id)).map((x) => ({ id: x.id, title: stepTitle(x, es), kind: x.kind, due: x.due, tr: { [es ? "en" : "es"]: stepTitle(x, !es) }, note: [t(`note.${x.key}`), x.words?.join("\n"), x.url].filter(Boolean).join("\n\n").slice(0, 2000) }));
    const { data, error } = await createClient().rpc("seo_strategy_apply", { p_client: clientId, p });
    if (error) return tc("cantSave");
    born.current = Number(data ?? 0); onDone(born.current); return null;
  }, onClose);
  const flip = (id: string) => { setOn((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); w.setErr(""); };
  return (
    <Win title={t("move")} sub={t("moveS")} onClose={onClose} busy={w.busy} err={w.err} save={t("moveN", { n: on.length })} width={600} onSubmit={() => (on.length ? w.run({}) : w.setErr(t("eOne")))}>
      <ul>{list.map((x) => <li key={x.id} className="flex items-start gap-3.5 border-t border-[#edf1f3] py-3 pl-0.5 first:border-t-0 first:pt-0"><span className="mt-0.5"><TickBox on={on.includes(x.id)} label={stepTitle(x, es)} onClick={() => flip(x.id)} /></span><button type="button" tabIndex={-1} onClick={() => flip(x.id)} className="min-w-0 flex-1 text-left"><span className="block break-words text-[14px] font-medium">{stepTitle(x, es)}</span><span className={`block ${sSub}`}>{f.t(`kind.${x.kind}`)} · {f.short(x.due)}</span></button></li>)}</ul>
    </Win>);
}

// Las metas: se proponen solas y la agencia las cambia. Vacía = la que propone el sistema.
function AimsWindow({ s, auto, clientId, t, onClose, onDone }: { s: Strategy; auto: string[]; clientId: string; t: T; onClose: () => void; onDone: () => void }) {
  const tc = useTranslations("common"), [v, setV] = useState(s.stages.map((g) => g.own ?? ""));
  const w = useWin(async () => {
    const { error } = await createClient().rpc("seo_strategy_goals", { p_client: clientId, p: Object.fromEntries(v.map((x, i) => [i, x.trim()])) });
    if (error) return tc("cantSave");
    onDone(); return null;
  }, onClose);
  return (
    <Win title={t("aims")} sub={t("aimsS")} onClose={onClose} busy={w.busy} err={w.err} save={tc("save")} onSubmit={() => w.run({})}>
      {s.stages.map((g, i) => <div key={g.a}><label htmlFor={`aim-${i}`} className={sLabel}>{t("days", { a: g.a, b: g.b })}</label><input id={`aim-${i}`} value={v[i]} maxLength={120} placeholder={auto[i]} autoComplete="off" onChange={(e) => setV(v.map((y, j) => (j === i ? e.target.value : y)))} className={sInput} /></div>)}
    </Win>);
}
