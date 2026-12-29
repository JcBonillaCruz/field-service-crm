"use client";

import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useLive } from "@/lib/live";
import SelectMenu from "@/components/ui/SelectMenu";
import type { SeoKind } from "@/lib/seo";
import type { LocalData } from "@/lib/seo-data";
import { Act, Band, Row, SAME, bandOf, cardsOf, cityName, localOf } from "@/lib/seo-local";
import { Icon, sCard, sH2, sInput, sLink, sPri, sSub, useSeoFmt } from "@/components/seo/SeoBits";
import { useAutoPull, usePull } from "@/components/seo/ConnectBits";
import { DuelLines, MiniBars, RANK, Spark, TINT } from "@/components/seo/SeoSpark";
import SeoScans from "@/components/seo/SeoScans";
import type { TaskPreset } from "@/components/seo/TaskWindow";

const PAGE_N = 15, BANDS: ("all" | Band)[] = ["all", "a", "b", "c", "d", "none"], NONE = { pos: "all" as "all" | Band, city: "", svc: "", riv: "", act: "", q: "" };
const ACT_TONE: Record<Act, string> = { defend: "#17663f", push: "#17663f", improve: "#1f4f8f", create: "#1f4f8f", skip: "#a32020", watch: "#55657a", later: "#55657a" };
const TASK: Partial<Record<Act, true>> = { push: true, improve: true, create: true };
type F = ReturnType<typeof useSeoFmt>;
// =====================================================================
// Paso M.5d · Ficha del cliente → SEO local: dónde sale en el mapa y en Google, quién le gana en cada palabra y qué hacer.
// Las cuentas están en lib/seo-local.ts. Los puntos de los mapas se piden aparte (SeoScans).
// =====================================================================
export default function SeoLocalTab({ companyId, clientId, today, say, onTask, goData }: { companyId: string; clientId: string; today: string; say: (m: string) => void; onTask: (p: TaskPreset) => void; goData: () => void }) {
  const f = useSeoFmt(today), t = useCallback((k: string, v?: Record<string, string | number>) => f.t(`lo.${k}`, v), [f]);
  const [d, setD] = useState<LocalData | null>(null), [bad, setBad] = useState(false), [word, setWord] = useState("");
  const maps = useRef<HTMLDivElement>(null), turn = useRef(0);
  const load = useCallback(async () => {
    const me = ++turn.current, { data, error } = await createClient().rpc("seo_local_get", { p_client: clientId });
    if (me !== turn.current) return;
    if (error || !data) return setBad(true);
    setBad(false); setD(data as LocalData);
  }, [clientId]);
  useEffect(() => { load(); }, [load]);
  useLive(["seo_sources"], () => load());
  const { busy, pull } = usePull(say, load);
  useAutoPull(companyId, load);
  const l = useMemo(() => (d ? localOf(d) : null), [d]), k = useMemo(() => (d && l ? cardsOf(d, l) : null), [d, l]);
  if (!d || !l || !k) return <p className="py-16 text-center text-[14px] text-[#55657a]">{bad ? <>{f.t("loadFail")} <button type="button" onClick={load} className={sLink}>{f.t("msg.retry")}</button></> : f.t("dt.loading")}</p>;
  const pulling = (d.gsc || d.lf) && <button type="button" disabled={busy} onClick={() => pull(clientId)} className={sPri}><Icon n="down" />{f.t(busy ? "cx.pulling" : "cx.pull")}</button>;
  if (!l.rows.length && !l.scans.size) return (
    <section className={`${sCard} flex flex-col items-center px-6 py-14 text-center`}><Icon n="pin" size={40} color="#56708f" /><h2 className="mt-3 text-[17px] font-bold">{t("none")}</h2><p className="mt-1 max-w-md text-[14px] text-[#55657a]">{t(d.gsc || d.lf ? "noneWait" : "noneS")}</p><div className="mt-5 flex flex-wrap justify-center gap-2.5">{pulling || <button type="button" onClick={goData} className={sPri}><Icon n="chart" />{t("goData")}</button>}</div></section>);

  const cards: { v: ReactNode; label: string; hint: string; art: ReactNode }[] = [];
  if (k.total) {
    const top = k.bands.slice(1).map((n, i) => ({ n, b: (["b", "c", "d"] as const)[i] })).sort((a, b) => b.n - a.n)[0];
    cards.push({ v: t("of", { a: k.bands[0], b: k.total }), label: t("c.top3"), hint: top.n ? t(`c.in.${top.b}`, { n: top.n }) : t("c.allTop"), art: <MiniBars l={k.bands.map((n, i) => ({ n, color: RANK[i] }))} /> });
  }
  if (k.compared) cards.push({ v: t("of", { a: k.moves[0], b: k.compared }), label: t("c.up"), hint: k.moves[1] ? t("c.down", { n: k.moves[1] }) : t("c.same"), art: <MiniBars l={[{ n: k.moves[0], color: "#17803d" }, { n: k.moves[1], color: "#c5221f" }, { n: k.moves[2], color: "#9aa7b2" }]} /> });
  if (k.duel) { const r = k.duel.row, on = r.m! <= r.r!.r; cards.push({ v: r.m, label: t(on ? "c.ahead" : "c.near", { x: r.k }), hint: t(on ? "c.next" : "c.first", { n: r.r!.r }), art: <DuelLines me={k.duel.me} them={k.duel.them} /> }); }
  if (k.chance) cards.push({ v: k.chance.i.toLocaleString("en-US"), label: t("c.seek", { x: t(`svcL.${k.chance.svc}`) }), hint: t("c.noClicks"), art: <Spark v={k.chance.line} tint="views" up w={112} h={40} /> });
  else if (k.all?.i) cards.push({ v: k.all.i.toLocaleString("en-US"), label: t("c.views"), hint: t("c.clicks", { n: k.all.c }), art: <Spark v={k.all.line} tint="views" up w={112} h={40} /> });
  const shown = word && l.scans.has(word) ? word : k.duel?.row.k ?? l.words[0] ?? "";
  const see = (x: string) => { setWord(x); maps.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className={sSub}>{d.synced_at ? f.t("dt.synced", { day: f.stamp(d.synced_at).toLowerCase() }) : ""}</p><div className="max-sm:w-full max-sm:[&>button]:w-full">{pulling}</div></div>
      {cards.length > 0 && <section aria-label={f.t("tab.local")} className={`${sCard} grid grid-cols-1 overflow-hidden sm:grid-cols-2 ${cards.length > 3 ? "xl:grid-cols-4" : cards.length === 3 ? "xl:grid-cols-3" : ""}`}>{cards.map((c) => (
        <div key={c.label} className="-mb-px -mr-px flex min-w-0 flex-col gap-2.5 border-b border-r border-[#edf1f3] px-5 py-[17px]"><div className="flex min-h-[40px] items-center justify-between gap-3"><span className="whitespace-nowrap text-[25px] font-bold tabular-nums leading-none">{c.v}</span>{c.art}</div><div><p className="break-words text-[13.5px] font-semibold">{c.label}</p><p className={sSub}>{c.hint}</p></div></div>))}</section>}
      {shown && <div ref={maps} className="scroll-mt-4"><SeoScans clientId={clientId} l={l} word={shown} onWord={setWord} f={f} /></div>}
      {l.rows.length > 0 && <Words rows={l.rows} map={k.total > 0} f={f} t={t} onSee={see} has={(x) => l.scans.has(x)} onTask={(r) => onTask({ client_id: clientId, title: t(`task.${r.act}`, { x: r.k }).slice(0, 160), kind: (r.m !== null && r.act === "push" ? "gbp" : "web") as SeoKind, note: [t(`why.${r.why.key}`, r.why.v), r.url].filter(Boolean).join("\n") })} />}
    </div>
  );
}

type T = (k: string, v?: Record<string, string | number>) => string;
function Words({ rows, map, f, t, onSee, has, onTask }: { rows: Row[]; map: boolean; f: F; t: T; onSee: (k: string) => void; has: (k: string) => boolean; onTask: (r: Row) => void }) {
  const [mode, setMode] = useState<"m" | "g">(map ? "m" : "g"), [s, setS] = useState(NONE), [n, setN] = useState(PAGE_N);
  const set = (o: Partial<typeof NONE>) => { setS((x) => ({ ...x, ...o })); setN(PAGE_N); };
  const val = (r: Row) => (mode === "m" ? r.m : r.g), q = s.q.trim().toLowerCase();
  const base = rows.filter((r) => (!s.city || (s.city === "-" ? !r.city : r.city === s.city)) && (!s.svc || r.svc === s.svc) && (!s.riv || r.r?.id === s.riv) && (!s.act || r.act === s.act) && (!q || r.k.includes(q)));
  const list = base.filter((r) => s.pos === "all" || bandOf(val(r)) === s.pos), sorted = mode === "m" ? list : [...list].sort((a, b) => Number(a.g === null) - Number(b.g === null) || b.i - a.i);
  const uniq = <X extends string>(l: X[]) => Array.from(new Set(l)), num = (x: number) => x.toLocaleString("en-US");
  const drops: { k: "city" | "svc" | "riv" | "act"; options: { value: string; label: string }[] }[] = [
    { k: "city", options: [...uniq(rows.flatMap((r) => (r.city ? [r.city] : []))).sort().map((c) => ({ value: c, label: cityName(c) })), { value: "-", label: t("noCity") }] },
    { k: "svc", options: uniq(rows.map((r) => r.svc)).map((c) => ({ value: c, label: t(`svc.${c}`) })).sort((a, b) => a.label.localeCompare(b.label)) },
    { k: "riv", options: Array.from(new Map(rows.flatMap((r) => (r.r ? [[r.r.id, r.r.n] as const] : [])))).map(([value, label]) => ({ value, label })) },
    { k: "act", options: uniq(rows.map((r) => r.act)).map((c) => ({ value: c, label: t(`act.${c}`) })) },
  ];
  const seg = (on: boolean) => `min-h-[40px] whitespace-nowrap border-l border-[#cfd8dd] px-3.5 text-[13px] font-semibold transition-colors first:border-l-0 ${on ? "bg-[#0b1f3a] text-white" : "bg-white text-[#33445a] hover:bg-[#f4f7f8]"}`;
  const dirty = JSON.stringify(s) !== JSON.stringify(NONE);
  const sub = (r: Row) => [t(`svc.${r.svc}`), r.city ? cityName(r.city) : t("noCity")].join(" · ");
  const mCap = (r: Row) => (r.m === null ? (r.old ? t("lastScan", { day: f.short(r.old) }) : t("noScan")) : r.diff === null ? f.short(r.md!) : Math.abs(r.diff) < SAME ? t("equal") : t(r.diff > 0 ? "rose" : "fell", { n: Math.abs(r.diff).toFixed(1) }));
  const mTone = (r: Row) => (r.diff !== null && r.diff >= SAME ? "font-semibold text-[#17663f]" : r.diff !== null && r.diff <= -SAME ? "font-semibold text-[#a32020]" : "text-[#55657a]");
  const cell = (v: ReactNode, art: ReactNode, w: string, cap?: ReactNode) => <div className="flex items-center gap-2.5"><div className={`${w} shrink-0`}><p className="text-[17px] font-bold tabular-nums leading-tight">{v}</p>{cap}</div>{art}</div>;
  const mapCell = (r: Row) => cell(r.m ?? "—", <Spark v={r.line} tint="map" />, "min-w-[58px]", <p className={`whitespace-nowrap text-[11.5px] ${mTone(r)}`}>{mCap(r)}</p>);
  const gCell = (r: Row) => cell(r.g ?? "—", <Spark v={r.gl} tint="google" />, "min-w-[58px]", <p className="whitespace-nowrap text-[11.5px] text-[#55657a]">{r.g === null ? t("noData") : t("page", { n: Math.ceil(r.g / 10) })}</p>);
  const iCell = (r: Row) => cell(r.il.length ? num(r.i) : "—", <Spark v={r.il} tint="views" up />, "min-w-[38px]"), cCell = (r: Row) => cell(r.cl.length ? num(r.c) : "—", <Spark v={r.cl} tint="clicks" up />, "min-w-[22px]");
  const width = (x: number) => `${Math.max(3, Math.min(100, Math.round(((21 - x) / 20) * 100)))}%`;
  const duel = (r: Row) => (!r.r || r.m === null ? <span className="text-[#55657a]">—</span> : <div className="space-y-1"><p className="truncate text-[13px] font-semibold" title={r.r.n}>{r.r.n}</p>{([["them", r.r.r, "#9aa7b2"], ["you", r.m, TINT.map[0]]] as const).map(([k, x, c]) => <div key={k} className="grid grid-cols-[38px_minmax(0,1fr)_32px] items-center gap-2 text-[12px]"><span className="text-[#55657a]">{t(k)}</span><span className="h-2 overflow-hidden rounded-full bg-[#edf1f3]"><span className="block h-2 rounded-full" style={{ width: width(x), background: c }} /></span><b className="text-right font-semibold tabular-nums">{x}</b></div>)}</div>);
  const todo = (r: Row) => <div><span className="inline-block whitespace-nowrap rounded-[9px] border px-[9px] py-0.5 text-[12px] font-semibold" style={{ borderColor: ACT_TONE[r.act], color: ACT_TONE[r.act] }}>{t(`act.${r.act}`)}</span><p className="mt-1 text-[12px] leading-[1.4] text-[#55657a]">{t(`why.${r.why.key}`, r.why.v)}</p>{TASK[r.act] && <button type="button" onClick={() => onTask(r)} className={`min-h-[30px] !text-[12.5px] max-lg:min-h-[40px] ${sLink}`}>{f.t("dt.mkTask")}</button>}</div>;
  const name = (r: Row) => (has(r.k) ? <button type="button" title={t("seeMap")} onClick={() => onSee(r.k)} className="break-words text-left font-semibold leading-[1.4] hover:text-[#0f766e]">{r.k}</button> : <span className="break-words font-semibold leading-[1.4]">{r.k}</span>);
  const heads: [string, string, string?][] = [["word", "17.5%"], ["inMap", "14%", TINT.map[0]], ["inG", "13.5%", TINT.google[0]], ["views", "11.5%", TINT.views[0]], ["clicks", "10%", TINT.clicks[0]], ["who", "18%"], ["todo", "15.5%"]];
  const td = "border-t border-[#edf1f3] px-2.5 py-3.5 align-middle text-[13.5px]";
  return (
    <section className={`${sCard} overflow-hidden`}>
      <div className="space-y-3 px-5 pb-3.5 pt-[18px]">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><div><h2 className={sH2}>{t("wordsT")}</h2><p className={sSub}>{t("wordsS")}</p></div><span className="text-[13px] tabular-nums text-[#55657a]">{t("count", { n: list.length })}</span></div>
        <div className="flex flex-wrap gap-3">
          {map && <div role="group" aria-label={t("where")} className="flex overflow-hidden rounded-[11px] border border-[#cfd8dd]">{(["m", "g"] as const).map((x) => <button key={x} type="button" aria-pressed={mode === x} onClick={() => { setMode(x); set({ pos: "all" }); }} className={seg(mode === x)}>{t(x === "m" ? "inMap" : "inG")}</button>)}</div>}
          <div role="group" aria-label={t("position")} className="flex max-w-full overflow-x-auto rounded-[11px] border border-[#cfd8dd]">{BANDS.map((b) => <button key={b} type="button" aria-pressed={s.pos === b} onClick={() => set({ pos: b })} className={seg(s.pos === b)}>{t(`band.${b}`)} ({b === "all" ? base.length : base.filter((r) => bandOf(val(r)) === b).length})</button>)}</div>
        </div>
        <div className="grid grid-cols-1 items-center gap-2.5 sm:grid-cols-2 lg:flex lg:flex-wrap">
          <input type="search" value={s.q} aria-label={t("find")} placeholder={t("find")} onChange={(e) => set({ q: e.target.value })} className={`${sInput} !h-10 sm:!text-[13.5px] sm:max-lg:col-span-2 lg:w-[230px]`} />
          {drops.map((x) => x.options.length > 1 && <div key={x.k} className="min-w-0 lg:w-[186px]"><SelectMenu size="sm" value={s[x.k]} ariaLabel={t(`f.${x.k}`)} options={[{ value: "", label: t(`f.${x.k}All`) }, ...x.options]} onChange={(v) => set({ [x.k]: v })} /></div>)}
          {dirty && <button type="button" onClick={() => set(NONE)} className={`min-h-[40px] px-1 text-left ${sLink}`}>{t("clear")}</button>}
        </div>
      </div>
      {!list.length ? <p className="border-t border-[#edf1f3] px-5 py-8 text-center text-[13.5px] text-[#55657a]">{t("noMatch")}</p> : <>
        <div className="hidden overflow-x-auto xl:block"><table className="w-full min-w-[1090px] table-fixed border-separate border-spacing-0"><thead><tr>{heads.map(([k, w, c], i) => <th key={k} scope="col" style={{ width: w }} className={`px-2.5 py-2.5 text-left text-[12.5px] font-semibold text-[#55657a] ${i ? "" : "!pl-5"}`}><span className="inline-flex items-center gap-1.5">{c && <span aria-hidden="true" className="h-[9px] w-[9px] rounded-full" style={{ background: c }} />}{t(k)}</span></th>)}</tr></thead>
          <tbody>{sorted.slice(0, n).map((r) => <tr key={r.k} className="transition-colors hover:bg-[#fafcfc]"><th scope="row" className={`!pl-5 text-left font-normal ${td}`}>{name(r)}<span className="block text-[12px] text-[#55657a]">{sub(r)}</span></th><td className={td}>{mapCell(r)}</td><td className={td}>{gCell(r)}</td><td className={td}>{iCell(r)}</td><td className={td}>{cCell(r)}</td><td className={td}>{duel(r)}</td><td className={`!pr-5 ${td}`}>{todo(r)}</td></tr>)}</tbody></table></div>
        <ul className="grid grid-cols-1 md:grid-cols-2 xl:hidden">{sorted.slice(0, n).map((r) => <li key={r.k} className="min-w-0 space-y-3 border-t border-[#edf1f3] px-5 py-4 md:odd:border-r"><div className="text-[14px]">{name(r)}<span className="block text-[12px] text-[#55657a]">{sub(r)}</span></div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-3">{([["inMap", TINT.map[0], r.m !== null || r.old, mapCell(r)], ["inG", TINT.google[0], r.g !== null, gCell(r)], ["views", TINT.views[0], r.il.length, iCell(r)], ["clicks", TINT.clicks[0], r.cl.length, cCell(r)]] as const).map(([k, c, ok, x]) => (ok ? <div key={k} className="min-w-0"><dt className="mb-0.5 flex items-center gap-1.5 text-[12px] text-[#55657a]"><span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: c }} />{t(k)}</dt><dd>{x}</dd></div> : null))}</dl>
          {r.r && r.m !== null && duel(r)}{todo(r)}</li>)}</ul></>}
      {sorted.length > n && <div className="border-t border-[#edf1f3] px-5 py-1.5"><button type="button" onClick={() => setN(n + 25)} className={`min-h-[40px] ${sLink}`}>{f.t("dt.more", { n: Math.min(25, sorted.length - n) })}</button></div>}
    </section>
  );
}
