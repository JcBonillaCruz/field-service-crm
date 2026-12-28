"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import SelectMenu from "@/components/ui/SelectMenu";
import { LocalScan } from "@/lib/seo-data";
import { Local, SAME, byDay, mainScan, sameSpot } from "@/lib/seo-local";
import { sCard, sH2, sLink, sSub, useSeoFmt } from "@/components/seo/SeoBits";
import { RANK, Thumb } from "@/components/seo/SeoSpark";
import type { Points } from "@/components/seo/SeoGridMap";

const SeoGridMap = dynamic(() => import("@/components/seo/SeoGridMap"), { ssr: false, loading: () => <div className="h-full w-full animate-pulse bg-[#eef3f5]" /> });
const FEW = 8, STEP = 24;
// Los puntos se piden solo de los mapas que se ven. Los que faltan se leen de Local Falcon una sola vez (sin créditos).
export function usePoints(clientId: string, keys: string[]) {
  const [got, setGot] = useState<Record<string, Points | null>>({}), asked = useRef(new Set<string>()), here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const list = keys.join(",");
  const add = useCallback((k: string[], p: Record<string, Points>) => { if (here.current) setGot((o) => ({ ...o, ...Object.fromEntries(k.map((x) => [x, p[x] ?? null])) })); }, []);
  useEffect(() => {
    const need = list.split(",").filter((k) => k && !asked.current.has(k));
    if (!need.length) return;
    need.forEach((k) => asked.current.add(k));
    (async () => {
      for (let i = 0; i < need.length; i += 30) {
        const part = need.slice(i, i + 30), { data } = await createClient().rpc("seo_scan_points", { p_client: clientId, p_keys: part }), have = (data ?? {}) as Record<string, Points>;
        add(part.filter((k) => have[k]), have);
        const miss = part.filter((k) => !have[k]);
        for (let j = 0; j < miss.length && here.current; j += 12) {
          const some = miss.slice(j, j + 12), r = await fetch("/api/seo/scans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client: clientId, keys: some }) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
          add(some, (r?.points ?? {}) as Record<string, Points>);
        }
      }
    })();
  }, [list, clientId, add]);
  const retry = useCallback((k: string) => { asked.current.delete(k); setGot((o) => { const n = { ...o }; delete n[k]; return n; }); }, []);
  return { got, retry };
}

export default function SeoScans({ clientId, l, word, onWord, f }: { clientId: string; l: Local; word: string; onWord: (k: string) => void; f: ReturnType<typeof useSeoFmt> }) {
  const t = (k: string, v?: Record<string, string | number>) => f.t(`lo.${k}`, v);
  const all = useMemo(() => l.scans.get(word) ?? [], [l, word]);
  const [nowKey, setNow] = useState(""), [wasKey, setWas] = useState(""), [n, setN] = useState(FEW);
  useEffect(() => { setNow(""); setWas(""); setN(FEW); }, [word]);
  const now = all.find((s) => s.key === nowKey) ?? mainScan(all);
  const same = useMemo(() => (now ? byDay(all.filter((s) => s.key === now.key || (sameSpot(s, now) && s.d !== now.d))).reverse() : []), [all, now]);
  const older = now ? same.filter((s) => s.d < now.d) : [], was = older.find((s) => s.key === wasKey) ?? older[0] ?? null;
  const thumbs = same.slice(0, n), { got, retry } = usePoints(clientId, [now?.key, was?.key, ...thumbs.map((s) => s.key)].filter((x): x is string => Boolean(x)));
  if (!now) return null;
  const other = all.filter((s) => !sameSpot(s, now) && s.d >= now.d).slice(-1)[0], spots = all.some((s) => !sameSpot(s, now));
  const note = (s: LocalScan) => `${s.atrp}${spots && !sameSpot(s, now) ? ` · ${t("otherSpot")}` : ""}`;
  const opt = (s: LocalScan) => ({ value: s.key, label: f.short(s.d), note: note(s) });
  const diff = was ? Math.round((was.atrp - now.atrp) * 10) / 10 : 0, tone = !was || Math.abs(diff) < SAME ? ["#0b1f3a", "#0b1f3a"] : diff > 0 ? ["#a32020", "#17663f"] : ["#17663f", "#a32020"];
  const side = (kind: "was" | "now", s: LocalScan, color: string, options: LocalScan[]) => (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-2.5"><span className="text-[13.5px] font-medium text-[#55657a]">{t(kind)}</span><div className="w-[136px]"><SelectMenu size="sm" value={s.key} ariaLabel={t(kind)} options={options.map(opt)} onChange={(v) => { if (kind === "now") { setNow(v); setWas(""); setN(FEW); } else setWas(v); }} /></div></div>
        <p className="flex gap-4 whitespace-nowrap text-[13px] text-[#55657a]"><span><b className="text-[19px] font-bold tabular-nums" style={{ color }}>{s.atrp}</b> {t("avg")}</span>{s.solv !== null && s.solv !== undefined && <span><b className="text-[19px] font-bold tabular-nums" style={{ color }}>{Math.round(s.solv)}%</b> {t("inTop3")}</span>}</p>
      </div>
      <div data-noswipe className="relative isolate z-0 aspect-square max-h-[560px] w-full overflow-hidden rounded-xl bg-[#eef3f5]" role="img" aria-label={t("mapAlt", { x: word, day: f.long(s.d), n: s.atrp })}>
        {got[s.key] ? <SeoGridMap points={got[s.key]!} none="20+" /> : <div className="flex h-full flex-col items-center justify-center gap-1 text-[13.5px] text-[#55657a]">{got[s.key] === null ? <>{t("noPoints")}<button type="button" onClick={() => retry(s.key)} className={`min-h-[40px] ${sLink}`}>{f.t("msg.retry")}</button></> : t("reading")}</div>}</div>
    </div>);
  const known = new Set(l.rows.filter((r) => r.m !== null).map((r) => r.k));
  return (
    <section className={`${sCard} space-y-4 px-5 py-[18px]`}>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div><h2 className={sH2}>{t(was ? "mapT" : "mapT1")}</h2><p className={sSub}>{t("mapS")}</p></div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 max-sm:w-full">
          <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px]">{(["a", "b", "c", "d"] as const).map((b, i) => <li key={b} className="flex items-center gap-1.5"><span aria-hidden="true" className="h-[11px] w-[11px] rounded-full" style={{ background: RANK[i] }} />{t(`band.${b}`)}</li>)}</ul>
          <div className="w-full sm:w-[260px]"><SelectMenu size="sm" value={word} ariaLabel={t("word")} options={l.words.map((k) => ({ value: k, label: k, note: known.has(k) ? undefined : f.short(l.scans.get(k)!.slice(-1)[0].d) }))} onChange={onWord} /></div></div>
      </div>
      <div className={`grid grid-cols-1 gap-x-[22px] gap-y-6 ${was ? "lg:grid-cols-2" : ""}`}>
        {was && side("was", was, tone[0], older.slice(0, 120))}
        <div className={was ? "min-w-0" : "min-w-0 lg:max-w-[560px]"}>{side("now", now, tone[1], [...all].reverse().slice(0, 150))}</div>
      </div>
      {!was && <p className="text-[13.5px] text-[#55657a]">{t("noOther")}</p>}
      {other && <p className="text-[13.5px] text-[#55657a]">{t("fromOther", { day: f.short(other.d), n: other.atrp })} <button type="button" onClick={() => { setNow(other.key); setWas(""); setN(FEW); }} className={`min-h-[32px] ${sLink}`}>{t("seeIt")}</button></p>}
      {same.length > 1 && <div className="border-t border-[#edf1f3] pt-3.5">
        <ul data-noswipe className="flex flex-wrap gap-x-3.5 gap-y-3">{thumbs.map((s) => { const on = s.key === now.key || s.key === was?.key, can = s.d < now.d; return (
          <li key={s.key}><button type="button" disabled={!can} aria-pressed={on} aria-label={t("putBefore", { day: f.short(s.d), n: s.atrp })} onClick={() => setWas(s.key)} className="group block text-center disabled:cursor-default"><span className={`block rounded-[11px] border-2 p-1.5 transition-colors ${on ? "border-[#0b1f3a]" : `border-[#e3e9ec] ${can ? "group-hover:border-[#8fa1ac]" : ""}`}`}><Thumb points={got[s.key] ?? undefined} /></span><span className="mt-1 block text-[12px] font-semibold">{f.short(s.d)}</span><span className="block text-[12px] tabular-nums text-[#55657a]">{s.atrp}</span></button></li>); })}</ul>
        <p className="mt-2 flex flex-wrap items-center gap-x-4 text-[13px] text-[#55657a]"><span>{t("tapHint")}</span>{same.length > n && <button type="button" onClick={() => setN(n + STEP)} className={`min-h-[40px] ${sLink}`}>{t("moreScans", { n: Math.min(STEP, same.length - n), all: same.length })}</button>}</p>
      </div>}
    </section>
  );
}
