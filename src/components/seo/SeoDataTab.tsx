"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { useLive } from "@/lib/live";
import SelectMenu from "@/components/ui/SelectMenu";
import { CHANNELS, ConnectData, SRCS, SeoData, Src, bizOf, contactsOf, ideasOf, mapAvg, wordsOf } from "@/lib/seo-data";
import { Icon, IconName, TickBox, sCard, sH2, sLink, sPri, sSec, sSub, useSeoFmt } from "@/components/seo/SeoBits";
import { MapWindow, useAutoPull, usePull, useSourceSave } from "@/components/seo/ConnectBits";
import { Win, useWin } from "@/components/seo/SeoWin";
import UploadWords from "@/components/seo/UploadWords";
import type { TaskPreset } from "@/components/seo/TaskWindow";

const IDEA_ICON: Record<string, IconName> = { page2: "search", title: "file", map: "pin", rival: "people" };
const FEW = 10;
// =====================================================================
// Paso M.5c · Ficha del cliente → Datos: lo que miden sus herramientas en un mes, junto, y qué conviene hacer.
// Se pide a la base cuando se abre la pestaña. Las cuentas (promedios, cruces) están en lib/seo-data.ts.
// =====================================================================
export default function SeoDataTab({ companyId, clientId, name, today, say, onTask }: { companyId: string; clientId: string; name: string; today: string; say: (m: string) => void; onTask: (p: TaskPreset) => void }) {
  const f = useSeoFmt(today), t = (k: string, v?: Record<string, string | number>) => f.t(`dt.${k}`, v);
  const [d, setD] = useState<SeoData | null>(null), [bad, setBad] = useState(false);
  const [month, setMonth] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [win, setWin] = useState<"file" | "events" | null>(null), [map, setMap] = useState<ConnectData | null>(null);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const me = ++turn.current, { data, error } = await createClient().rpc("seo_data_get", { p_client: clientId, p_month: month });
    if (me !== turn.current) return;
    if (error || !data) return setBad(true);
    setBad(false); setD(data as SeoData);
  }, [clientId, month]);
  useEffect(() => { load(); }, [load]);
  useLive(["seo_sources"], () => load());
  const { busy, pull } = usePull(say, load);
  useAutoPull(companyId, load);
  const save = useSourceSave(clientId);
  const words = useMemo(() => (d ? wordsOf(d.data) : []), [d]), ideas = useMemo(() => (d ? ideasOf(d.data, words) : []), [d, words]);
  async function openMap() { const { data, error } = await createClient().rpc("seo_connect_get", { p_company: companyId }); if (error || !data) say(f.t("loadFail")); else setMap(data as ConnectData); }
  if (!d) return <p className="py-16 text-center text-[14px] text-[#55657a]">{bad ? <>{f.t("loadFail")} <button type="button" onClick={load} className={sLink}>{f.t("msg.retry")}</button></> : t("loading")}</p>;

  const { gsc, ga4, lf, file } = d.data, s = d.src, tools = Boolean(d.tools.google || d.tools.localfalcon), picked = SRCS.some((x) => s[x] && s[x] !== "none"), empty = !d.months.length;
  const n = (x: number) => x.toLocaleString("en-US"), contacts = ga4 ? contactsOf(ga4.ev, s.ga4_events) : null, avg = lf ? mapAvg(lf.words) : null;
  const errs = SRCS.filter((x) => s[x] && s.errs[x]);
  const buttons = <>
    {tools && <button type="button" onClick={openMap} className={sSec}><Icon n="tune" />{t("accounts")}</button>}
    <button type="button" onClick={() => setWin("file")} className={sSec}><Icon n="up" />{f.t("cx.upload")}</button>
    {picked && <button type="button" disabled={busy} onClick={() => pull(clientId)} className={sPri}><Icon n="down" />{f.t(busy ? "cx.pulling" : "cx.pull")}</button>}</>;
  const biz = bizOf(s.recent, s.ga4_events);
  const share = <section className={`${sCard} flex items-start gap-3.5 px-5 py-4`}><TickBox on={s.show_biz} label={t("share")} onClick={async () => { const on = !s.show_biz; setD({ ...d, src: { ...s, show_biz: on } }); const e = await save({ show_biz: on }); say(e ?? f.t("saved")); if (e) load(); }} /><div className="min-w-0 flex-1"><h2 className="text-[14px] font-semibold">{t("share")}</h2><p className={sSub}>{t(biz ? "shareS" : "shareNone")}</p></div></section>;
  const windows = <>
    {win === "file" && <UploadWords clients={[{ id: clientId, name }]} client={clientId} today={today} onClose={() => setWin(null)} onSaved={(m) => { say(m); load(); }} />}
    {win === "events" && ga4 && <Events names={Object.keys({ ...ga4.ev, ...s.recent.ga4?.ev })} on={s.ga4_events} counts={ga4.ev} t={t} f={f} save={save} onClose={() => setWin(null)} onSaved={() => { say(f.t("saved")); load(); }} />}
    {map && <MapWindow d={map} client={map.clients.find((c) => c.id === clientId) ?? { id: clientId, name, gsc: s.gsc, ga4: s.ga4, lf: s.lf }} onClose={() => setMap(null)} onSaved={(go) => { if (go) { say(f.t("cx.savedPull")); pull(clientId); } else { say(f.t("saved")); load(); } }} />}</>;
  const problems = errs.length > 0 && <div role="alert" className="rounded-xl border border-[#e8713a] bg-white px-4 py-3 text-[13.5px] font-medium text-[#97480c]">{errs.map((x) => <p key={x}>{f.t(`cx.${x}`)}: {f.t(`cx.err.${s.errs[x]}`)}</p>)}</div>;

  if (empty) return (<div className="space-y-5">{problems}
    <section className={`${sCard} flex flex-col items-center px-6 py-14 text-center`}><Icon n="chart" size={40} color="#56708f" /><h2 className="mt-3 text-[17px] font-bold">{t("none")}</h2><p className="mt-1 max-w-md text-[14px] text-[#55657a]">{t(!tools ? "noneTool" : picked ? "noneWait" : "noneS")}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2.5">{!tools && <Link prefetch={false} href="/dashboard/marketing/connections" className={sPri}><Icon n="key" />{t("goCx")}</Link>}{buttons}</div></section>{windows}</div>);

  const kpis: { v: string; label: string; src: Src; hint?: string; act?: { label: string; go: () => void } }[] = [];
  if (gsc) kpis.push({ v: n(gsc.clicks), label: t("clicks"), src: "gsc", hint: t("upTo", { day: f.short(gsc.to) }) }, { v: n(gsc.views), label: t("views"), src: "gsc", hint: t("upTo", { day: f.short(gsc.to) }) });
  if (ga4) kpis.push({ v: n(ga4.visits), label: t("visits"), src: "ga4", hint: t("upTo", { day: f.short(ga4.to) }) }, { v: contacts === null ? "—" : n(contacts), label: t("contacts"), src: "ga4", hint: contacts === null ? t("noKey") : undefined, act: { label: t("pickEv"), go: () => setWin("events") } });
  if (lf && avg !== null) kpis.push({ v: String(avg), label: t("map"), src: "lf", hint: t("asOf", { day: f.short(lf.words.reduce((a, w) => (w.d > a ? w.d : a), "")) }) });
  const top = Math.max(1, ...d.series.map((x) => x.n)), ch = ga4 ? CHANNELS.map((c) => ({ c, n: ga4.ch[c] ?? 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n) : [], total = ch.reduce((a, x) => a + x.n, 0);
  const cols = [words.some((w) => w.vol !== null) && "vol", "inG", (lf || words.some((w) => w.map !== null)) && "inM", words.some((w) => w.best) && "rival"].filter(Boolean) as ("vol" | "inG" | "inM" | "rival")[];
  const val = (w: (typeof words)[number], c: (typeof cols)[number]) => (c === "vol" ? (w.vol === null ? "—" : n(w.vol)) : c === "inG" ? w.google ?? "—" : c === "inM" ? w.map ?? "—" : w.best ? <><span className="tabular-nums">{w.best.r}</span> <span className="text-[#55657a]">{w.best.n}</span></> : "—");
  const taskOf = (k: string) => onTask({ client_id: clientId, title: t("wordT", { x: k }).slice(0, 160), kind: "web" });
  const shown = all ? words : words.slice(0, FEW), names = [gsc && f.t("cx.gsc"), lf && f.t("cx.lf"), file && t("file", { x: file.name || "—" })].filter(Boolean).join(" · ");
  const th = "border-b border-[#e3e9ec] py-2.5 pr-4 text-left text-[12.5px] font-semibold text-[#55657a] first:pl-5", td = "border-b border-[#edf1f3] py-2.5 pr-4 align-middle text-[13.5px] first:pl-5";
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <div className="w-[190px]"><SelectMenu value={d.month} ariaLabel={t("month")} options={(d.months.includes(d.month) ? d.months : [d.month, ...d.months]).map((m) => { const x = f.month(m); return { value: m, label: `${x.charAt(0).toUpperCase()}${x.slice(1)} ${m.slice(0, 4)}` }; })} onChange={(m) => { setAll(false); setMonth(m); }} /></div>
        {s.synced_at && <p className={`min-w-0 flex-1 ${sSub}`}>{t("synced", { day: f.stamp(s.synced_at).toLowerCase() })}</p>}
        <div className="grid gap-2.5 max-sm:w-full max-sm:grid-cols-2 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:ml-auto sm:flex sm:flex-wrap">{buttons}</div>
      </div>
      {problems}
      {kpis.length > 0 && <section aria-label={f.t("tab.data")} className={`${sCard} grid grid-cols-2 overflow-hidden sm:grid-cols-3 ${kpis.length > 4 ? "xl:grid-cols-5" : kpis.length === 4 ? "xl:grid-cols-4" : ""}`}>{kpis.map((k) => (
        <div key={k.label} title={k.src === "lf" ? t("mapHint") : undefined} className="-mb-px -mr-px border-b border-r border-[#edf1f3] px-[18px] py-3.5"><span className="block text-[21px] font-semibold tabular-nums leading-tight">{k.v}</span><span className="block text-[13px]">{k.label}</span><span className="block text-[12.5px] font-medium text-[#b34a17]">{f.t(`cx.${k.src}`)}</span>{k.hint && <span className={`block ${sSub}`}>{k.hint}</span>}{k.act && <button type="button" onClick={k.act.go} className={`min-h-[32px] text-left !whitespace-normal ${sLink}`}>{k.act.label}</button>}</div>))}</section>}
      {(d.series.length > 0 || ch.length > 0) && <div className={`grid grid-cols-1 items-start gap-5 ${d.series.length && ch.length ? "lg:grid-cols-2" : ""}`}>
        {d.series.length > 0 && <section className={`${sCard} px-5 py-[18px]`}><div className="flex items-baseline justify-between gap-3"><h2 className={sH2}>{t("clicks")}</h2><span className={sSub}>{f.t("cx.gsc")}</span></div>
          <ul className="mt-4 flex h-[190px] max-w-[620px] items-end gap-3 sm:gap-6">{d.series.map((x) => { const on = x.m === d.month, m = f.month(x.m).slice(0, 3); return <li key={x.m} className="flex h-full min-w-0 flex-1"><button type="button" aria-label={`${f.month(x.m)}: ${n(x.n)}`} aria-pressed={on} onClick={() => setMonth(x.m)} className="group flex h-full w-full flex-col items-center justify-end"><span className="text-[13px] font-semibold tabular-nums">{n(x.n)}</span><span className={`mt-1 w-full max-w-[46px] rounded-[6px] transition-colors ${on ? "bg-[#0f766e]" : "bg-[#9fcfc6] group-hover:bg-[#6fb5a8]"}`} style={{ height: Math.max(3, Math.round((x.n / top) * 130)) }} /><span className={`mt-1.5 text-[12.5px] ${on ? "font-semibold" : "text-[#55657a]"}`}>{m}</span></button></li>; })}</ul></section>}
        {ch.length > 0 && <section className={`${sCard} px-5 pb-3 pt-[18px]`}><div className="mb-2.5 flex items-baseline justify-between gap-3"><h2 className={sH2}>{t("where")}</h2><span className={sSub}>{f.t("cx.ga4")}</span></div>
          <ul>{ch.map((x) => { const p = Math.round((x.n / total) * 100); return <li key={x.c} className="border-t border-[#edf1f3] py-2.5"><div className="flex justify-between gap-3 text-[13.5px]"><span>{t(`ch.${x.c}`)}</span><b className="font-semibold tabular-nums">{p < 1 ? "<1" : p}%</b></div><div className="mt-1.5 h-[7px] overflow-hidden rounded-full bg-[#e8edf0]"><div className="h-full rounded-full bg-[#0f766e]" style={{ width: `${Math.max(1, p)}%` }} /></div></li>; })}</ul>{!ga4!.ch.gbp && <p className={`border-t border-[#edf1f3] pt-2.5 ${sSub}`}>{t("gbpHint")}</p>}</section>}
      </div>}
      <section className={`${sCard} overflow-hidden pt-[18px]`}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pb-1.5"><h2 className={sH2}>{t("words")}</h2><span className={`min-w-0 break-words ${sSub}`}>{names}</span></div>
        {!words.length ? <p className="border-t border-[#edf1f3] px-5 py-8 text-center text-[13.5px] text-[#55657a]">{t("noWords")}</p> : <>
          <table className="hidden w-full border-separate border-spacing-0 md:table"><thead><tr><th scope="col" className={th}>{t("word")}</th>{cols.map((c) => <th key={c} scope="col" className={th}>{t(c)}</th>)}<th className={th}><span className="sr-only">{t("mkTask")}</span></th></tr></thead>
            <tbody>{shown.map((w) => <tr key={w.k} className="transition-colors hover:bg-[#f7fafb]"><td className={`break-words font-semibold ${td}`}>{w.k}</td>{cols.map((c) => <td key={c} className={`tabular-nums ${td}`}>{val(w, c)}</td>)}<td className={`text-right ${td}`}><button type="button" onClick={() => taskOf(w.k)} className={`min-h-[32px] ${sLink}`}>{t("mkTask")}</button></td></tr>)}</tbody></table>
          <ul className="md:hidden">{shown.map((w) => <li key={w.k} className="border-t border-[#edf1f3] px-5 py-3"><div className="flex items-center justify-between gap-3"><span className="min-w-0 break-words text-[14px] font-semibold">{w.k}</span><button type="button" onClick={() => taskOf(w.k)} className={`min-h-[40px] shrink-0 ${sLink}`}>{t("mkTask")}</button></div><dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">{cols.filter((c) => val(w, c) !== "—").map((c) => <div key={c} className={c === "rival" ? "col-span-2" : ""}><dt className="inline text-[#55657a]">{t(c)}: </dt><dd className="inline tabular-nums">{val(w, c)}</dd></div>)}</dl></li>)}</ul></>}
        <div className="flex flex-wrap items-center gap-x-5 px-5 py-2">{!all && words.length > FEW && <button type="button" onClick={() => setAll(true)} className={`min-h-[40px] ${sLink}`}>{t("more", { n: words.length - FEW })}</button>}{file ? <button type="button" onClick={async () => { if (!(await confirmDelete({ title: t("fileDelQ"), message: t("fileDelMsg") }))) return; const { error } = await createClient().rpc("seo_file_save", { p_client: clientId, p: { clear: true } }); say(f.t(error ? "loadFail" : "deleted")); setMonth(null); load(); }} className={`min-h-[40px] ${sLink} !text-[#b91c30]`}>{t("fileDel")}</button> : <p className={`py-2 ${sSub}`}>{t("volHint")}</p>}</div>
      </section>
      <section className={`${sCard} px-5 pb-2 pt-[18px]`}><div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4"><h2 className={sH2}>{t("todo")}</h2><span className={sSub}>{t("todoS")}</span></div>
        {!ideas.length ? <p className="border-t border-[#edf1f3] py-6 text-center text-[13.5px] text-[#55657a]">{t("todoNone")}</p> : <ul>{ideas.map((i) => { const v = { x: i.x, a: i.key === "page2" ? n(i.a) : i.key === "title" ? n(i.a) : i.a, b: i.b, n: i.n ?? "" }, sub = t(`id.${i.key}S`, v); return (
          <li key={i.key + i.x} className="flex flex-wrap items-center gap-x-3.5 border-t border-[#edf1f3] py-3"><Icon n={IDEA_ICON[i.key]} size={21} color="#64748b" /><div className="min-w-0 flex-1 basis-52"><p className="break-words text-[14px] font-medium">{t(`id.${i.key}`, v)}</p><p className={sSub}>{sub}</p></div><button type="button" onClick={() => onTask({ client_id: clientId, title: t(`id.${i.key}T`, v).slice(0, 160), kind: i.kind, note: [sub, i.url].filter(Boolean).join("\n") })} className={`min-h-[40px] max-sm:ml-[35px] ${sLink}`}>{t("mkTask")}</button></li>); })}</ul>}</section>
      {share}
      {windows}
    </div>
  );
}

type T = (k: string, v?: Record<string, string | number>) => string;
function Events({ names, on, counts, t, f, save, onClose, onSaved }: { names: string[]; on: string[] | null; counts: Record<string, number>; t: T; f: ReturnType<typeof useSeoFmt>; save: (p: Record<string, unknown>) => Promise<string | null>; onClose: () => void; onSaved: () => void }) {
  const list = useMemo(() => Array.from(new Set([...names, ...(on ?? [])])).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0)), [names, on, counts]);
  const [v, setV] = useState<string[]>(on ?? list), w = useWin(save, onClose), tc = useTranslations("common");
  return (
    <Win title={t("evT")} sub={list.length ? t("evS") : undefined} onClose={onClose} busy={w.busy} err={w.err} save={tc("save")} onSubmit={async () => { if (!list.length) return onClose(); if (!v.length) return w.setErr(t("eEv")); if (!(await w.run({ ga4_events: v.length === list.length ? null : v }))) onSaved(); }}>
      {!list.length ? <p className="text-[14px] leading-relaxed">{t("evNone")}</p> : <ul>{list.map((k) => { const flip = () => { w.setErr(""); setV((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k])); }; return <li key={k} className="flex min-h-[44px] items-center gap-3.5 border-t border-[#edf1f3] first:border-t-0"><TickBox on={v.includes(k)} label={k} onClick={flip} /><button type="button" tabIndex={-1} onClick={flip} className="min-w-0 flex-1 break-all text-left text-[14px] font-medium">{k}</button><span className="text-[13.5px] tabular-nums text-[#55657a]">{(counts[k] ?? 0).toLocaleString("en-US")}</span></li>; })}</ul>}
    </Win>
  );
}
