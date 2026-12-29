"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import { confirmDelete } from "@/lib/confirm";
import SelectMenu from "@/components/ui/SelectMenu";
import { MarketingArt, OutlineTag } from "@/components/AppIcons";
import { AREAS, AreaKey, ExamHomeData, ExamOpts, askText, claudeLink, toneOf } from "@/lib/seo-exam";
import { hostOf } from "@/lib/seo-data";
import { ClientDot, Icon, PAGE, TickBox, sCard, sH2, sLink, sPri, sSec, sSub, useCopy, useSeoFmt, useSeoToast } from "@/components/seo/SeoBits";

const line = "border-t border-[#edf1f3]";
const tidy = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 80);
type T = (k: string, v?: Record<string, string | number>) => string;
// Paso M.5f2 · Qué palabras se quieren posicionar (hasta 5): se escriben o se tocan las que ya se han medido
function Targets({ list, known, onChange, t }: { list: string[]; known: string[]; onChange: (l: string[]) => void; t: T }) {
  const [v, setV] = useState(""), full = list.length >= 5, more = known.filter((k) => !list.includes(k)).slice(0, 6);
  const add = (s: string) => { const l = [...list]; for (const x of s.split(/[,;\n]+/).map(tidy)) if (x.length > 1 && !l.includes(x) && l.length < 5) l.push(x); onChange(l); setV(""); };
  return (
    <div className="mt-4"><label htmlFor="exam-word" className="text-[14px] font-semibold">{t("tgT")}</label><p className="mt-0.5 text-[13px] text-[#55657a]">{t("tgS")}</p>
      {list.length > 0 && <ul className="mt-2.5 flex flex-wrap gap-2">{list.map((k) => <li key={k} className="inline-flex max-w-full items-center rounded-[10px] border border-[#9fd3c8] bg-[#f0f8f6] pl-3 text-[13.5px] font-medium"><span className="min-w-0 break-words py-1.5">{k}</span><button type="button" onClick={() => onChange(list.filter((x) => x !== k))} aria-label={t("tgDel", { x: k })} className="flex h-9 w-9 shrink-0 items-center justify-center text-slate-500 transition-colors hover:text-[#b4123c]"><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m3 3 10 10M13 3 3 13" /></svg></button></li>)}</ul>}
      {!full && <div className="mt-2.5 flex gap-2"><input id="exam-word" value={v} maxLength={200} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(v); } }} onBlur={() => v.trim() && add(v)} placeholder="house cleaning service" autoComplete="off" className="h-11 min-w-0 flex-1 rounded-[11px] border border-[#cfd8dd] bg-white px-3 text-[16px] outline-none transition-colors placeholder:text-[#8fa1ac] focus:border-[#0f766e]" /><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(v)} disabled={!tidy(v)} className={`${sSec} !h-11`}>{t("tgAdd")}</button></div>}
      {!full && more.length > 0 && <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-2"><span className="text-[13px] text-[#55657a]">{t("tgKnown")}</span>{more.map((k) => <button key={k} type="button" onClick={() => add(k)} className="min-h-[36px] max-w-full break-words rounded-[10px] border border-dashed border-[#a9b8c0] px-3 py-1.5 text-left text-[13px] transition-colors hover:border-[#0f766e] hover:text-[#0f766e]">+ {k}</button>)}</div>}
    </div>
  );
}
// =====================================================================
// Paso M.5f · Marketing → Auditorías: hacer una nueva con el Claude del usuario y ver las anteriores.
// BrightPro solo abre la app de Claude con la petición escrita; el usuario la manda. El resultado llega por el conector.
// =====================================================================
export default function ExamHome({ companyId, first, start }: { companyId: string; first: ExamHomeData; start?: string }) {
  const [d, setD] = useState(first), f = useSeoFmt(d.today), t = useCallback((k: string, v?: Record<string, string | number>) => f.t(`xa.${k}`, v), [f]), es = useLocale() === "es";
  const [id, setId] = useState(d.clients.find((c) => c.id === start)?.id ?? d.clients[0]?.id ?? ""), [on, setOn] = useState<AreaKey[]>([...AREAS]), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [all, setAll] = useState(false);
  const [toast, say] = useSeoToast(), copy = useCopy(say), turn = useRef(0);
  useEffect(() => { setD(first); turn.current++; }, [first]);
  const load = useCallback(async () => { const me = ++turn.current, { data, error } = await createClient().rpc("seo_exam_home", { p_company: companyId }); if (me === turn.current && !error && data) setD(data as ExamHomeData); }, [companyId]);
  useLive(["seo_exams", "seo_clients", "seo_sources"], () => { load(); });
  const c = d.clients.find((x) => x.id === id) ?? null, open = c?.open ?? null;
  // Cada cliente recuerda las últimas palabras que se escogieron para él
  const [words, setWords] = useState<Record<string, string[]>>({}), [owner, setOwner] = useState(false), [scan, setScan] = useState(false), targets = words[id] ?? c?.targets ?? [];
  const opts: ExamOpts = { targets, owner, scan: scan && targets.length > 0 }, text = c ? askText(c.name, c.id, es, opts) : "";
  // La liga se abre en el mismo toque (si no, el navegador la bloquea); lo de la base va después
  const begin = async (how: "app" | "copy") => {
    if (!c) return; if (!on.length) return setErr(t("eOne")); setErr("");
    if (how === "app") window.location.href = claudeLink(text); else if (!(await copy(text))) return;
    setBusy(true); const { error } = await createClient().rpc("seo_exam_open", { p_client: c.id, p_areas: on, p_opts: opts }); setBusy(false);
    if (error) setErr(t("eOpen")); load();
  };
  const cancel = async () => { if (!c) return; const { error } = await createClient().rpc("seo_exam_cancel", { p_client: c.id }); if (error) say(f.t("moveFail")); load(); };
  const drop = async (x: ExamHomeData["exams"][number]) => { if (!(await confirmDelete({ title: t("delQ", { x: x.client }), message: t("delMsg") }))) return; const { error } = await createClient().rpc("seo_exam_delete", { p_id: x.id }); say(error ? f.t("moveFail") : f.t("deleted")); load(); };
  const mine = useMemo(() => [...d.exams].sort((a, b) => Number(b.client_id === id) - Number(a.client_id === id) || b.at.localeCompare(a.at)), [d.exams, id]);
  if (!d.clients.length) return <div className={PAGE}><h1 className="mb-4 text-[20px] font-bold tracking-tight">{t("title")}</h1><section className={`${sCard} flex flex-col items-center px-6 py-14 text-center`}><MarketingArt size={72} /><h2 className="mt-3 text-[17px] font-bold">{f.t("au.noClients")}</h2><Link prefetch={false} href="/dashboard/marketing/clients" className={`mt-5 ${sPri}`}>{f.t("au.goClients")}</Link></section></div>;
  const tag = (ok: boolean, no: string) => <OutlineTag tone={ok ? "green" : "gray"}>{ok ? t("ready") : no}</OutlineTag>;
  const data = c ? [["web", c.web ? hostOf(c.web) : t("noWeb"), Boolean(c.web)], ["site", c.site ? t("siteOn", { day: f.stamp(c.site).toLowerCase() }) : t("siteNo"), Boolean(c.site)], ["lf", c.lf ? t("lfOn", { n: c.words, day: f.near(c.lf).toLowerCase() }) : t("lfNo"), Boolean(c.lf)], ["gsc", t("m28"), c.gsc], ["ga4", t("m28"), c.ga4]] as const : [];
  return (
    <div className={PAGE}>
      <header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3"><div className="min-w-0 flex-1 basis-72"><h1 className="text-[20px] font-bold tracking-tight">{t("title")}</h1><p className="mt-0.5 text-[13.5px] text-[#55657a]">{t("sub")}</p></div>
        <div className="w-[260px] max-sm:w-full"><SelectMenu value={id} ariaLabel={f.t("client")} options={d.clients.map((x) => ({ value: x.id, label: x.name }))} onChange={(x) => { setId(x); setErr(""); window.history.replaceState(null, "", `/dashboard/marketing/audits?client=${x}`); }} /></div></header>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <div className="grid min-w-0 grid-cols-1 gap-5">
          <section className={`${sCard} px-5 py-[18px]`}>
            {open ? <>
              <div className="flex items-start gap-3"><span className="mt-0.5 h-[18px] w-[18px] shrink-0 animate-spin rounded-full border-[2.5px] border-[#cfe3df] border-t-[#0f766e]" aria-hidden="true" /><div className="min-w-0"><h2 className={sH2}>{t(open.seen ? "running" : "waiting")}</h2><p className="mt-1 text-[13.5px] leading-[1.5] text-[#55657a]">{t(open.seen ? "runningS" : "waitingS")}</p></div></div>
              <div className="mt-4 flex flex-wrap gap-2.5">{!open.seen && <><button type="button" disabled={busy} onClick={() => begin("app")} className={`${sPri} max-sm:w-full`}><Icon n="globe" />{t("again")}</button><button type="button" disabled={busy} onClick={() => begin("copy")} className={`${sSec} max-sm:flex-1`}><Icon n="copy" />{t("copy")}</button></>}<button type="button" onClick={cancel} className={`${sSec} max-sm:flex-1`}>{t("cancel")}</button></div>
            </> : <>
              <h2 className={sH2}>{t("newT")}</h2><p className="mt-0.5 text-[13px] text-[#55657a]">{t("newS")}</p>
              <Targets list={targets} known={c?.known ?? []} onChange={(l) => setWords((o) => ({ ...o, [id]: l }))} t={t} />
              <ul className="mt-4">{([["owner", owner, () => setOwner(!owner), false], ["scan", scan && targets.length > 0, () => setScan(!scan), !targets.length]] as const).map(([k, v, flip, off]) => <li key={k} className={`flex items-start gap-3.5 py-3 pl-0.5 ${line}`}><span className="mt-0.5"><TickBox on={v} label={t(`opt.${k}`)} onClick={flip} disabled={off} /></span><button type="button" tabIndex={-1} disabled={off} onClick={flip} className="min-w-0 flex-1 text-left"><span className="block text-[14px] font-medium">{t(`opt.${k}`)}</span><span className={`block ${sSub}`}>{t(off ? "optS.scanOff" : `optS.${k}`)}</span></button></li>)}</ul>
              <ul className={`space-y-2 pt-3.5 text-[13.5px] ${line}`}>{["p1", "p2", "p3"].map((k) => <li key={k} className="flex items-start gap-2.5"><Icon n="check" size={17} color="#0f766e" width={2.4} /><span>{t(k)}</span></li>)}</ul>
              <div className="mt-4 flex flex-wrap gap-2.5"><button type="button" disabled={busy || !d.ai} onClick={() => begin("app")} className={`${sPri} max-sm:w-full`}><Icon n="globe" />{t("start")}</button><button type="button" disabled={busy || !d.ai} onClick={() => begin("copy")} className={`${sSec} max-sm:w-full`}><Icon n="copy" />{t("copy")}</button></div>
            </>}
            {err && <p role="alert" className="mt-3 text-[13.5px] font-medium text-[#b91c30]">{err}</p>}
            <p className="mt-3 text-[13px] text-[#55657a]">{d.ai ? t("need") : t("aiOff")} <Link prefetch={false} href="/dashboard/settings/ai" className={sLink}>{t("howTo")}</Link></p>
          </section>
          {!open && <section className={`${sCard} px-5 pb-2 pt-[18px]`}><h2 className={`mb-2 ${sH2}`}>{t("what")}</h2>
            <ul>{AREAS.map((a) => { const flip = () => { setErr(""); setOn((l) => (l.includes(a) ? l.filter((x) => x !== a) : [...l, a])); }; return <li key={a} className={`flex items-center gap-3.5 py-2.5 pl-0.5 ${line}`}><TickBox on={on.includes(a)} label={t(`area.${a}`)} onClick={flip} /><button type="button" tabIndex={-1} onClick={flip} className="min-w-0 flex-1 text-left"><span className="block text-[14px] font-medium">{t(`area.${a}`)}</span><span className={`block ${sSub}`}>{t(`areaS.${a}`)}</span></button></li>; })}</ul></section>}
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-5">
          <section className={`${sCard} overflow-hidden pt-[18px]`}><h2 className={`mb-2.5 px-5 ${sH2}`}>{t("past")}</h2>
            {!mine.length ? <p className={`px-5 py-8 text-center text-[13.5px] text-[#55657a] ${line}`}>{t("pastNone")}</p> : <ul>{(all ? mine : mine.slice(0, 8)).map((x) => (
              <li key={x.id} className={`flex items-center gap-1 pr-2 transition-colors hover:bg-[#f7fafb] ${line}`}><Link prefetch={false} href={`/dashboard/marketing/audits/${x.id}`} className="group flex min-w-0 flex-1 items-center gap-3 py-3 pl-5"><b className="w-9 shrink-0 text-[19px] font-bold tabular-nums" style={{ color: toneOf(x.score) }}>{x.score}</b><span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold group-hover:text-[#0f766e]">{x.client}</span><span className={`block truncate ${sSub}`}>{[f.stamp(x.at), x.by].filter(Boolean).join(" · ")}</span></span><OutlineTag tone={x.ok >= x.n ? "green" : "orange"}>{x.ok >= x.n ? t("checked") : t("toCheck")}</OutlineTag></Link>
                {d.boss && <button type="button" onClick={() => drop(x)} aria-label={t("delQ", { x: x.client })} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-[#fff1f2] hover:text-[#b4123c]"><Icon n="trash" size={17} /></button>}</li>))}</ul>}
            {!all && mine.length > 8 && <button type="button" onClick={() => setAll(true)} className={`min-h-[44px] w-full ${line} ${sLink}`}>{t("more", { n: mine.length - 8 })}</button>}</section>
          {c && <section className={`${sCard} px-5 pb-2 pt-[18px]`}><div className="mb-3 flex items-center gap-3"><ClientDot id={c.id} name={c.name} size={34} /><div className="min-w-0 flex-1"><h2 className={sH2}>{t("from")}</h2><p className={sSub}>{t("fromS")}</p></div></div>
            <ul>{data.map(([k, sub, ok]) => <li key={k} className={`flex items-center justify-between gap-3 py-2.5 ${line}`}><span className="min-w-0"><span className="block text-[14px] font-medium">{t(`src.${k}`)}</span><span className={`block truncate ${sSub}`}>{sub}</span></span>{tag(ok, t("noData"))}</li>)}
              <li className={`flex items-center justify-between gap-3 py-2.5 ${line}`}><span className="min-w-0"><span className="block text-[14px] font-medium">{t("src.gbp")}</span><span className={`block ${sSub}`}>{t("gbpLive")}</span></span><OutlineTag tone="teal">{t("live")}</OutlineTag></li></ul></section>}
        </div>
      </div>
      {toast}
    </div>
  );
}
