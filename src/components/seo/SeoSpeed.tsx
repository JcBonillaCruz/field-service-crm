"use client";

import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { keyOf } from "@/lib/seo-audit";
import { shortName } from "@/lib/seo-audit-text";
import { hostOf } from "@/lib/seo-data";
import { CATS, Cat, DEVS, Dev, GAUGE, METRICS, Metric, SpeedData, SpeedOk, SpeedOne, Tone, fmtMetric, okSide, toneOf } from "@/lib/seo-speed";
import { Icon, sCard, sH2, sInput, sLink, sPri, sSec, useSeoFmt } from "@/components/seo/SeoBits";
import type { TaskPreset } from "@/components/seo/TaskWindow";

type T = (k: string, v?: Record<string, string | number>) => string;
// Los colores de PageSpeed: anillo, letra y fondo
const RING: Record<Tone, string> = { g: "#0cce6b", o: "#ffa400", r: "#ff4e42" }, INK: Record<Tone, string> = { g: "#0b7a3e", o: "#a33f00", r: "#c5221f" }, SOFT: Record<Tone, string> = { g: "#e7faf0", o: "#fff5e2", r: "#ffebea" };
// Desde dónde Google pinta cada medida en verde: el celular y la computadora no se miden igual
const GOAL: Record<Dev, Record<Metric, number>> = { m: { fcp: 1800, lcp: 2500, tbt: 200, cls: 0.1, si: 3400 }, d: { fcp: 930, lcp: 1200, tbt: 150, cls: 0.1, si: 1300 } };
const EN: Record<Metric, string> = { fcp: "First Contentful Paint", lcp: "Largest Contentful Paint", tbt: "Total Blocking Time", cls: "Cumulative Layout Shift", si: "Speed Index" };
const sub = "mt-0.5 text-[13px] leading-[1.5] text-[#55657a]", rowLine = "border-t border-[#edf1f3]", MAX_WAIT = 75, ERRS = ["NOT_ACTIVE", "NO_WEB", "BAD_URL", "OTHER_SITE", "BUSY", "DAY_LIMIT", "NO_ACCESS"];

function Shape({ k, size = 13 }: { k: Tone; size?: number }) {
  return <svg aria-hidden="true" viewBox="0 0 14 14" width={size} height={size} className="shrink-0">{k === "g" ? <circle cx="7" cy="7" r="6" fill={RING.g} /> : k === "o" ? <rect x="1.5" y="1.5" width="11" height="11" fill={RING.o} /> : <path d="M7 1 13.2 12.5H.8z" fill={RING.r} />}</svg>;
}
function Score({ n, size, label, big }: { n: number; size: string; label: string; big?: boolean }) {
  const c = toneOf(n), r = 55.5, L = 2 * Math.PI * r;
  return <svg role="img" aria-label={`${label}: ${n}`} viewBox="0 0 120 120" className={`${size} shrink-0`}><circle cx="60" cy="60" r={r} fill={SOFT[c]} /><circle cx="60" cy="60" r={r} fill="none" stroke={RING[c]} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(L * n) / 100} ${L}`} transform="rotate(-90 60 60)" /><text x="60" y="60" dy=".35em" textAnchor="middle" fontSize={big ? 30 : 36} fontWeight="600" fill={INK[c]}>{n}</text></svg>;
}
// El círculo grande, partido por medida como el de Google. Con 100 va completo.
function Gauge({ side, label }: { side: SpeedOk; label: string }) {
  if (side.s === 100 || GAUGE.some(([k]) => !side.met[k])) return <Score n={side.s} size="h-[168px] w-[168px]" label={label} big />;
  const r = 54, L = 2 * Math.PI * r, c = toneOf(side.s); let at = -90;
  return <svg role="img" aria-label={`${label}: ${side.s}`} viewBox="0 0 120 120" className="h-[168px] w-[168px] shrink-0"><circle cx="60" cy="60" r="56" fill={SOFT[c]} />{GAUGE.map(([k, w]) => { const a = at + 3.7, len = (L * w) / 100 - 7, m = side.met[k]!, tone = toneOf(m.s); at += w * 3.6; return <g key={k}><circle cx="60" cy="60" r={r} fill="none" stroke={RING[tone]} strokeOpacity=".22" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${len} ${L}`} transform={`rotate(${a} 60 60)`} />{m.s > 3 && <circle cx="60" cy="60" r={r} fill="none" stroke={RING[tone]} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(len * m.s) / 100} ${L}`} transform={`rotate(${a} 60 60)`} />}</g>; })}<text x="60" y="60" dy=".35em" textAnchor="middle" fontSize="30" fontWeight="600" fill={INK[c]}>{side.s}</text></svg>;
}

// =====================================================================
// Paso M.5d5 · PageSpeed en la ficha del cliente: analizar una página cuando uno quiera y verla como la ve Google.
// La medición corre en /api/seo/pagespeed (un aparato por llamada) y se guarda aunque la persona se salga. Las cuentas están en lib/seo-speed.ts.
// =====================================================================
export default function SeoSpeed({ clientId, name, today, onBack, onTask }: { clientId: string; name: string; today: string; onBack: () => void; onTask: (p: TaskPreset) => void }) {
  const f = useSeoFmt(today), t = useCallback<T>((k, v) => f.t(`ps.${k}`, v), [f]), es = f.tag.startsWith("es");
  const [d, setD] = useState<SpeedData | null>(null), [bad, setBad] = useState(false), [url, setUrl] = useState(""), [dev, setDev] = useState<Dev>("m"), [starting, setStarting] = useState(false), [err, setErr] = useState(""), [all, setAll] = useState(false);
  const turn = useRef(0), top = useRef<HTMLDivElement>(null);
  const load = useCallback(async (id?: string, first = false) => {
    const me = ++turn.current, { data, error } = await createClient().rpc("seo_speed_get", { p_client: clientId, p_id: id ?? null });
    if (me !== turn.current) return null; if (error || !data) { setBad(true); return null; }
    const x = data as SpeedData; setBad(false); setD(x); if (first) setUrl(x.one?.url ?? (hostOf(x.web) ? `https://${hostOf(x.web)}/` : "")); return x;
  }, [clientId]);
  useEffect(() => { load(undefined, true); }, [load]);
  const one = d?.one ?? null, wait = Boolean(one && one.age < MAX_WAIT && (!one.m || !one.d)), busy = starting || wait, oneId = one?.id;
  useEffect(() => { if (!wait || !oneId) return; const x = setInterval(() => { if (document.visibilityState === "visible") load(oneId); }, 3500); return () => clearInterval(x); }, [wait, oneId, load]);

  async function analyze(raw: string) {
    if (busy) return; const typed = raw.trim(), u = !typed || /^https?:\/\//i.test(typed) ? typed : `https://${typed}`; let full = u; try { full = new URL(u).href.split("#")[0]; } catch { /* lo dice el servidor */ }
    setUrl(full); setErr(""); setAll(false); setStarting(true); top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    const { data: id, error } = await createClient().rpc("seo_speed_start", { p_client: clientId, p_url: full });
    if (error || !id) { setStarting(false); setErr(t(`err.${ERRS.find((x) => error?.message.includes(x)) ?? "SERVER"}`)); return; }
    // Las dos salen juntas; cada una guarda lo suyo al terminar
    const runs = DEVS.map((x) => fetch("/api/seo/pagespeed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, dev: x, es }) }).catch(() => null).finally(() => load(id as string)));
    await load(id as string); setStarting(false); await Promise.all(runs);
  }
  const open = (id: string, u: string) => { setErr(""); setAll(false); setUrl(u); load(id); top.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const when = (iso: string) => `${f.stamp(iso)}, ${new Date(iso).toLocaleTimeString(f.tag, { hour: "numeric", minute: "2-digit" })}`;
  const pages = useMemo(() => {
    const m = new Map<string, { k: string; url: string; s: number; lcp: number | null }>(), sc = d?.scan;
    for (const x of sc?.speed ?? []) if (x.dev === "m") m.set(x.k, { k: x.k, url: sc?.pages?.[x.k] ?? `https://${sc?.host}${encodeURI(x.k)}`, s: x.s, lcp: x.lcp });
    for (const x of d?.own ?? []) { const k = keyOf(x.url); if (!m.has(k) || !sc || x.at > sc.at) m.set(k, { k, url: x.url, s: x.s, lcp: x.lcp }); }
    return Array.from(m.values()).sort((a, b) => Number(b.k === "/") - Number(a.k === "/") || a.s - b.s).slice(0, 12);
  }, [d]);
  const side = one ? okSide(one[dev]) : null, sideErr = one && !busy ? (one[dev] && "err" in one[dev]! ? (one[dev] as { err: string }).err : !one[dev] ? "SLOW" : "") : "", host = hostOf(d?.web);

  return (
    <div ref={top} className="scroll-mt-4">
      <button type="button" onClick={onBack} className="-ml-1 mb-2 inline-flex h-8 items-center gap-1 text-[13px] font-semibold text-[#55657a] hover:text-[#0b1f3a]"><Icon n="left" size={15} />{name}</button>
      <header className="mb-4"><h1 className="text-[20px] font-bold tracking-tight">PageSpeed</h1><p className="mt-0.5 text-[13px] text-[#55657a]">{t("sub")}</p></header>
      {!d ? <p className="py-16 text-center text-[14px] text-[#55657a]">{bad ? <>{f.t("loadFail")} <button type="button" onClick={() => load(undefined, true)} className={sLink}>{f.t("msg.retry")}</button></> : f.t("dt.loading")}</p>
        : !host ? <p className={`${sCard} px-5 py-10 text-center text-[14px] text-[#55657a]`}>{t("err.NO_WEB")}</p> : <>
          <form onSubmit={(e) => { e.preventDefault(); analyze(url); }} className="flex flex-wrap gap-2.5"><label htmlFor="ps-url" className="sr-only">{t("url")}</label>
            <input id="ps-url" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={600} value={url} disabled={busy} onChange={(e) => setUrl(e.target.value)} className={`${sInput} min-w-0 flex-1 basis-60 disabled:opacity-70`} />
            <button type="submit" disabled={busy || !url.trim()} className={`${sPri} !h-11 min-w-[130px] max-sm:w-full`}>{busy && <Spin color="#fff" />}{busy ? t("busy") : t("go")}</button></form>
          {err && <p role="alert" className="mt-3 rounded-xl border border-[#e8713a] bg-white px-4 py-3 text-[13.5px] font-medium text-[#97480c]">{err}</p>}
          {busy ? <Waiting one={starting ? null : one} t={t} />
            : one ? <><div role="tablist" aria-label={t("device")} className="my-3 flex justify-center gap-2">{DEVS.map((x) => <button key={x} type="button" role="tab" aria-selected={dev === x} onClick={() => { setDev(x); setAll(false); }} className={`inline-flex h-12 items-center gap-2 whitespace-nowrap border-b-[3px] px-4 text-[14.5px] transition-colors ${dev === x ? "border-[#1a66d6] font-semibold text-[#1a58b8]" : "border-transparent font-medium text-[#55657a] hover:text-[#0b1f3a]"}`}><Icon n={x === "m" ? "phone" : "laptop"} size={20} />{t(x)}</button>)}</div>
              {side ? <Result side={side} dev={dev} t={t} at={f.here ? when(one.at) : ""} page={shortName(keyOf(one.url), es)} /> : <section className={`${sCard} px-5 py-10 text-center`}><p className="text-[14px] text-[#0b1f3a]">{t(`err.${sideErr || "FAILED"}`)}</p><button type="button" onClick={() => analyze(one.url)} className={`mt-4 ${sSec}`}>{t("again")}</button></section>}
              {side && <Improve side={side} dev={dev} t={t} all={all} onAll={() => setAll(true)} onTask={(title, note) => onTask({ client_id: clientId, kind: "web", title: title.slice(0, 160), note: `${note}\n${one.url}`.slice(0, 2000) })} />}</>
              : <section className={`${sCard} mt-4 px-5 py-12 text-center`}><h2 className="text-[17px] font-bold">{t("firstT")}</h2><p className="mx-auto mt-1 max-w-md text-[14px] leading-[1.55] text-[#55657a]">{t("firstS")}</p></section>}
          {(pages.length > 0 || d.list.length > 0) && <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
            {pages.length > 0 && <Box title={t("pagesT")} text={t("pagesS")}>{pages.map((p) => <button key={p.k} type="button" disabled={busy} onClick={() => analyze(p.url)} className={`group flex min-h-[56px] w-full items-center gap-3.5 py-2 text-left disabled:opacity-60 ${rowLine}`}><Score n={p.s} size="h-10 w-10" label={shortName(p.k, es)} /><span className="min-w-0 flex-1 truncate text-[14px] font-semibold group-hover:text-[#0f766e]">{shortName(p.k, es)}</span>{p.lcp !== null && <span className="whitespace-nowrap text-[13px] font-semibold tabular-nums" style={{ color: INK[p.lcp <= 2500 ? "g" : p.lcp <= 4000 ? "o" : "r"] }}>{fmtMetric("lcp", p.lcp)}</span>}<Icon n="right" size={16} color="#64748b" /></button>)}</Box>}
            {d.list.length > 0 && <Box title={t("oldT")} text={t("oldS")}>{d.list.map((x) => <button key={x.id} type="button" disabled={busy} aria-current={x.id === one?.id || undefined} onClick={() => open(x.id, x.url)} className={`group flex min-h-[56px] w-full items-center gap-3 py-2 text-left disabled:opacity-60 ${rowLine}`}><span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold group-hover:text-[#0f766e]">{f.here ? when(x.at) : ""}</span><span className="block truncate text-[12.5px] text-[#55657a]">{shortName(keyOf(x.url), es)}{x.id === one?.id ? ` · ${t("seeing")}` : ""}</span></span>{DEVS.map((v) => x[v] !== null && <span key={v} className="inline-flex items-center gap-1.5"><span className="sr-only">{t(v)}</span><Icon n={v === "m" ? "phone" : "laptop"} size={17} color="#55657a" /><b className="text-[15px] font-semibold tabular-nums" style={{ color: INK[toneOf(x[v]!)] }}>{x[v]}</b></span>)}<Icon n="right" size={16} color="#64748b" /></button>)}</Box>}</div>}
        </>}
    </div>
  );
}
const Spin = ({ color = "#0b1f3a" }: { color?: string }) => <span className="inline-flex shrink-0 animate-spin [animation-duration:1.6s] motion-reduce:animate-none"><Icon n="refresh" size={18} color={color} width={2} /></span>;
const Box = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => <section className={`${sCard} min-w-0 px-5 pb-2 pt-[18px]`}><h2 className={sH2}>{title}</h2><p className={`${sub} mb-2.5`}>{text}</p>{children}</section>;

function Waiting({ one, t }: { one: SpeedOne | null; t: T }) {
  return <section aria-live="polite" className={`${sCard} mt-4 px-5 pb-2 pt-[18px]`}><h2 className={sH2}>{t("waitT")}</h2><p className={`${sub} mb-2.5`}>{t("waitS")}</p>{DEVS.map((x) => { const v = one?.[x], ok = okSide(v); return <div key={x} className={`flex items-center gap-3.5 py-3.5 ${rowLine}`}>{v ? <Icon n={ok ? "check" : "x"} size={20} color={ok ? "#0b7a3e" : "#a33f00"} width={2} /> : <Spin />}<div><div className="text-[14px] font-semibold">{t(x)}</div><div className="text-[13px] text-[#55657a]">{ok ? t("ready", { n: ok.s }) : v ? t("noData") : t("measuring")}</div></div></div>; })}</section>;
}

function Result({ side, dev, t, at, page }: { side: SpeedOk; dev: Dev; t: T; at: string; page: string }) {
  const cats = CATS.filter((c) => side.cats[c] !== undefined);
  return (
    <section className={`${sCard} overflow-hidden`}>
      <div className="flex justify-center gap-1.5 border-b border-[#e6ecef] px-2 pb-[18px] pt-[22px] sm:gap-5 sm:px-6">{cats.map((c) => <div key={c} className="flex min-w-0 max-w-[150px] flex-1 flex-col items-center gap-2 text-center"><Score n={side.cats[c]!} size="h-[60px] w-[60px] sm:h-[68px] sm:w-[68px]" label={t(`cat.${c}`)} /><span className="text-[11.5px] font-semibold leading-[1.35] sm:text-[13px]">{t(`cat.${c}`)}</span></div>)}</div>
      <div className="flex flex-wrap items-center gap-7 px-4 py-7 sm:px-6">
        <div className="flex min-w-0 flex-1 basis-[280px] flex-col items-center gap-3 text-center"><Gauge side={side} label={t("cat.performance")} /><h2 className="text-[20px] font-semibold">{t("cat.performance")}</h2><p className="max-w-[360px] text-[13px] leading-[1.55] text-[#55657a]">{t("approx")}</p><div className="flex gap-5 text-[13px] text-[#33445a]">{([["r", "0 – 49"], ["o", "50 – 89"], ["g", "90 – 100"]] as [Tone, string][]).map(([k, x]) => <span key={k} className="inline-flex items-center gap-1.5 whitespace-nowrap"><Shape k={k} />{x}</span>)}</div></div>
        {side.shot && <div className="flex min-w-0 flex-1 basis-[280px] justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={side.shot} alt={t(dev === "m" ? "shotM" : "shotD", { page })} className={`block h-auto rounded-[10px] border border-[#d9e1e5] ${dev === "m" ? "w-[150px]" : "w-full max-w-[400px]"}`} /></div>}
      </div>
      <div className="px-4 pb-2 sm:px-6"><h3 className="mb-2.5 text-[14px] font-semibold">{t("metrics")}</h3><div className="grid gap-x-8 md:grid-cols-2">{METRICS.map((k) => { const m = side.met[k]; if (!m) return null; const c = toneOf(m.s); return <div key={k} className="flex items-start gap-3 border-t border-[#e6ecef] px-1 py-3"><span className="pt-[3px]"><Shape k={c} /></span><div className="min-w-0 flex-1"><div className="text-[14px] font-semibold">{t(`met.${k}`)}</div><div className="text-[12.5px] text-[#55657a]">{EN[k]}</div></div><div className="whitespace-nowrap text-[23px] font-medium leading-[1.3] tabular-nums" style={{ color: INK[c] }}>{fmtMetric(k, m.v)}</div></div>; })}</div></div>
      <div className="flex flex-wrap gap-x-7 gap-y-2 bg-[#f4f6f8] px-4 py-3 text-[12.5px] text-[#44546a] sm:px-6">{([["clock", at], [dev === "m" ? "phone" : "laptop", t(dev === "m" ? "howM" : "howD")], ["gauge", t("by")]] as const).map(([i, x]) => <span key={i} className="inline-flex items-center gap-2"><Icon n={i} size={16} color="#55657a" />{x}</span>)}</div>
    </section>
  );
}

// Primero las medidas que no están en verde y luego lo que Google señaló, con el lugar donde está
function Improve({ side, dev, t, all, onAll, onTask }: { side: SpeedOk; dev: Dev; t: T; all: boolean; onAll: () => void; onTask: (title: string, note: string) => void }) {
  const rows = [
    ...METRICS.filter((k) => side.met[k] && side.met[k]!.s < 90).map((k) => { const m = side.met[k]!; return { id: k, cat: "performance" as Cat, tone: toneOf(m.s), t: `${t(`met.${k}`)}: ${fmtMetric(k, m.v)}`, d: t("goal", { v: k === "tbt" ? `${GOAL[dev][k]} ms` : k === "cls" ? String(GOAL[dev][k]) : `${+(GOAL[dev][k] / 1000).toFixed(1)} s` }), v: "", at: [] as string[] }; }),
    ...side.list.map((x) => ({ ...x, v: x.v ?? "", tone: toneOf(x.s ?? 0) })),
  ], show = all ? rows : rows.slice(0, 6);
  return (
    <section className={`${sCard} mt-5 px-5 pb-2 pt-[18px]`}><h2 className={sH2}>{t("impT")}</h2><p className={`${sub} mb-2.5`}>{rows.length ? t("impS") : t("impNone")}</p>
      {show.map((x) => <div key={x.id} className={`flex flex-wrap items-center gap-3 py-3.5 ${rowLine}`}><div className="flex min-w-0 flex-1 basis-[280px] gap-3"><span className="pt-1"><Shape k={x.tone} /></span><div className="min-w-0 flex-1"><div className="break-words text-[14px] font-semibold leading-[1.45]">{x.t}</div><div className="break-words text-[13px] leading-[1.5] text-[#55657a]"><b className="font-semibold">{t(`cat.${x.cat}`)}.</b> {[x.v, x.d].filter(Boolean).join(". ")}</div>
        {x.at.length > 0 && <ul className="mt-1.5 space-y-0.5">{x.at.map((a) => <li key={a} title={a} className="truncate text-[12.5px] text-[#33445a]">{a}</li>)}</ul>}</div></div>
        <button type="button" onClick={() => onTask(`${x.t} (${t(dev)})`, [t(`cat.${x.cat}`), x.v, x.d, ...x.at].filter(Boolean).join("\n"))} className={`${sSec} max-sm:w-full`}>{t("task")}</button></div>)}
      {!all && rows.length > 6 && <button type="button" onClick={onAll} className={`min-h-[44px] w-full text-left ${rowLine} ${sLink}`}>{t("more", { n: rows.length - 6 })}</button>}
    </section>
  );
}
