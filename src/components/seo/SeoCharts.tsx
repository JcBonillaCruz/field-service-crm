"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { shiftDay } from "@/lib/seo";
import { CHANNELS, Channel, Daily, RANGES, Range } from "@/lib/seo-data";
import type { G28 } from "@/lib/seo-audit";
import { sCard, sH2, sSub, useSeoFmt } from "@/components/seo/SeoBits";

// =====================================================================
// Paso M.5c · Gráficas de Datos, como las de cada herramienta: Search Console (cuadros que se prenden y apagan, una línea por medida)
// y Analytics (una medida a la vez, barras azules por canal). Sin librerías: es SVG.
// =====================================================================
type F = ReturnType<typeof useSeoFmt>;
type Line = { key: string; name: string; color: string; vals: (number | null)[]; fmt: (n: number) => string; axis?: (n: number) => string; invert?: boolean; whole?: boolean };
const DAYS: Record<Range, number> = { "7": 7, "28": 28, "91": 91, all: 9999 };
const big = (n: number) => (n >= 10000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : n.toLocaleString("en-US"));
const sum = (l: (number | null)[]) => l.reduce<number>((a, x) => a + (x ?? 0), 0);

// Pasos redondos: 1, 2, 5, 10…
const step = (x: number, whole?: boolean) => { if (!(x > 0)) return 1; const p = 10 ** Math.floor(Math.log10(x)), m = x / p, s = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; return whole ? Math.max(1, s) : s; };
// n = rayas; todas las líneas comparten las mismas rayas, cada una con su propia escala
const scale = (l: Line, n: number) => {
  const v = l.vals.filter((x): x is number => x !== null), hi = v.length ? Math.max(...v) : 0, lo = l.invert && v.length ? Math.min(...v) : 0;
  let s = step((hi - lo) / n, l.whole), a = Math.floor(lo / s) * s;
  while (a + s * n < hi) { s = step(s * 1.01, l.whole); a = Math.floor(lo / s) * s; }
  return { at: (x: number) => (x - a) / (s * n), tick: (i: number) => a + s * i };
};

function LineChart({ from, lines, side, label, f }: { from: string; lines: Line[]; side: "left" | "right"; label: string; f: F }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0), [hot, setHot] = useState<number | null>(null), tip = useId();
  useEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width))); o.observe(el); return () => o.disconnect(); }, []);
  const len = lines[0]?.vals.length ?? 0;
  useEffect(() => setHot(null), [len, from]);
  // Con una o dos medidas se ven sus números a los lados; con más, no se entenderían (así lo hace Google)
  const axes = lines.length <= 2, room = axes ? 46 : 14, L = side === "left" || lines.length === 2 ? room : 10, R = side === "right" || (axes && lines.length === 2) ? room : 14, H = 270, T = 14, B = 30, ph = H - T - B, pw = Math.max(1, w - L - R);
  const max0 = Math.max(0, ...(lines[0]?.vals ?? []).map((x) => x ?? 0)), n = lines.length === 1 && lines[0].whole && max0 > 0 && max0 < 4 ? max0 : 4;
  const sc = lines.map((l) => scale(l, n)), X = (i: number) => L + (len > 1 ? (i / (len - 1)) * pw : pw / 2), Y = (k: number, v: number) => { const p = sc[k].at(v); return T + (lines[k].invert ? p : 1 - p) * ph; };
  const every = Math.max(1, Math.ceil(len / Math.max(2, Math.floor(pw / 84)))), marks = Array.from({ length: Math.ceil(len / every) }, (_, i) => i * every);
  const path = (k: number) => { let pen = "M"; return lines[k].vals.map((v, i) => { if (v === null) return ""; const p = `${pen}${X(i).toFixed(1)} ${Y(k, v).toFixed(1)}`; pen = "L"; return p; }).join(""); };
  const pick = (x: number) => { const r = box.current?.getBoundingClientRect(); if (r && len) setHot(Math.max(0, Math.min(len - 1, Math.round(((x - r.left - L) / pw) * (len - 1))))); };
  const axisText = "text-[11.5px] tabular-nums", sideOf = (k: number) => (lines.length === 2 ? (k === 0 ? "left" : "right") : side);
  return (
    <div ref={box} className="relative h-[270px] w-full touch-pan-y select-none outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]/40" tabIndex={0} role="group" aria-label={label} aria-describedby={hot !== null ? tip : undefined}
      onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHot(null); }} onBlur={() => setHot(null)}
      onKeyDown={(e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { e.preventDefault(); setHot((h) => Math.max(0, Math.min(len - 1, (h ?? (d > 0 ? -1 : len)) + d))); } }}>
      {w > 0 && len > 0 && <svg width={w} height={H} aria-hidden="true" className="block text-[#5f6368]">
        {Array.from({ length: n + 1 }, (_, i) => <line key={i} x1={L} x2={w - R} y1={T + (i / n) * ph} y2={T + (i / n) * ph} stroke={i === n ? "#9aa0a6" : "#e8eaed"} strokeWidth={1} />)}
        {axes && lines.map((l, k) => Array.from({ length: n + 1 }, (_, i) => <text key={`${l.key}${i}`} x={sideOf(k) === "left" ? L - 8 : w - R + 8} y={T + (i / n) * ph + 4} textAnchor={sideOf(k) === "left" ? "end" : "start"} className={axisText} fill={lines.length === 2 ? l.color : "currentColor"}>{(l.axis ?? l.fmt)(sc[k].tick(l.invert ? i : n - i))}</text>))}
        {marks.map((i) => <text key={i} x={X(i)} y={H - 8} textAnchor={i === 0 && L < 26 ? "start" : X(i) > w - 26 ? "end" : "middle"} className={axisText} fill="currentColor">{f.short(shiftDay(from, i))}</text>)}
        {hot !== null && <line x1={X(hot)} x2={X(hot)} y1={T} y2={T + ph} stroke="#9aa0a6" strokeWidth={1} />}
        {lines.map((l, k) => <path key={l.key} d={path(k)} fill="none" stroke={l.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
        {hot !== null && lines.map((l, k) => l.vals[hot] !== null && <circle key={l.key} cx={X(hot)} cy={Y(k, l.vals[hot]!)} r={4.5} fill={l.color} stroke="#fff" strokeWidth={2} />)}
      </svg>}
      {hot !== null && w > 0 && <div id={tip} role="status" className="pointer-events-none absolute top-2 z-10 min-w-[150px] rounded-lg border border-[#dadce0] bg-white px-3 py-2 text-[12.5px] text-[#0b1f3a] shadow-md" style={X(hot) > w / 2 ? { right: w - X(hot) + 12 } : { left: X(hot) + 12 }}>
        <p className="mb-1 font-semibold">{f.full(shiftDay(from, hot))}</p>
        {lines.map((l) => <p key={l.key} className="flex items-center gap-2 whitespace-nowrap leading-6"><span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color }} /><span className="flex-1 pr-3">{l.name}</span><b className="font-semibold tabular-nums">{l.vals[hot] === null ? "—" : l.fmt(l.vals[hot]!)}</b></p>)}
      </div>}
    </div>
  );
}

// 7 días · 28 días · 3 meses · 6 meses
function Ranges({ v, len, onPick, f }: { v: Range; len: number; onPick: (r: Range) => void; f: F }) {
  const l = RANGES.filter((r, i) => i === 0 || len > DAYS[RANGES[i - 1]]);
  return <div role="group" aria-label={f.t("dt.range")} className="flex overflow-hidden rounded-lg border border-[#747775] max-sm:w-full">{l.map((r) => <button key={r} type="button" aria-pressed={v === r} onClick={() => onPick(r)} className={`h-9 whitespace-nowrap border-l border-[#747775] px-3 text-[13px] font-medium first:border-l-0 max-sm:flex-1 max-sm:px-1 ${v === r ? "bg-[#c2e7ff] text-[#001d35]" : "bg-white text-[#444746] hover:bg-[#f1f3f4]"}`}>{f.t(`dt.r${r}`)}</button>)}</div>;
}
const useRange = (len: number) => { const [r, setR] = useState<Range>("91"); const ok = RANGES.find((x, i) => x === r && (i === 0 || len > DAYS[RANGES[i - 1]])) ?? (len > 7 ? "28" : "7"); return [ok, setR] as const; };

// ---------- Search Console ----------
type GKey = "c" | "i" | "ctr" | "p";
const G: { k: GKey; color: string; ink: string }[] = [{ k: "c", color: "#4285f4", ink: "#fff" }, { k: "i", color: "#5e35b1", ink: "#fff" }, { k: "ctr", color: "#00897b", ink: "#fff" }, { k: "p", color: "#e8710a", ink: "#1f1f1f" }];
export function GscChart({ d, f }: { d: NonNullable<Daily["gsc"]>; f: F }) {
  const [range, setRange] = useRange(d.c.length), [on, setOn] = useState<GKey[]>(["c", "i", "p"]);
  const { from, lines, tot } = useMemo(() => {
    const cut = Math.max(0, d.c.length - DAYS[range]), c = d.c.slice(cut), i = d.i.slice(cut), p = d.p.slice(cut), views = sum(i), clicks = sum(c), pct = (n: number) => `${n.toFixed(1)}%`, one = (n: number) => n.toFixed(1).replace(/\.0$/, "");
    const vals: Record<GKey, (number | null)[]> = { c, i, p, ctr: c.map((x, k) => (i[k] ? (x / i[k]) * 100 : 0)) };
    return { from: shiftDay(d.from, cut), tot: { c: big(clicks), i: big(views), ctr: views ? pct((clicks / views) * 100) : "—", p: views ? one(sum(p.map((x, k) => (x ?? 0) * i[k])) / views) : "—" } as Record<GKey, string>,
      lines: Object.fromEntries(G.map((g) => [g.k, { key: g.k, name: f.t(`dt.g.${g.k}`), color: g.color, vals: vals[g.k], fmt: g.k === "ctr" ? pct : g.k === "p" ? one : big, invert: g.k === "p", whole: g.k !== "ctr" }])) as Record<GKey, Line> };
  }, [d, range, f]);
  const shown = G.filter((g) => on.includes(g.k)).map((g) => lines[g.k]);
  return (
    <section className={`${sCard} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4"><div><h2 className={sH2}>{f.t("cx.gsc")}</h2><p className={sSub}>{f.t("dt.upTo", { day: f.short(d.to) })}</p></div><Ranges v={range} len={d.c.length} onPick={setRange} f={f} /></div>
      <div className="grid grid-cols-2 border-y border-[#e8eaed] sm:grid-cols-4">{G.map((g) => { const x = on.includes(g.k); return (
        <button key={g.k} type="button" role="checkbox" aria-checked={x} onClick={() => setOn((l) => (x ? (l.length > 1 ? l.filter((k) => k !== g.k) : l) : [...l, g.k]))} className={`min-w-0 border-r border-[#e8eaed] px-4 py-3.5 text-left transition-colors last:border-r-0 max-sm:[&:nth-child(2)]:border-r-0 max-sm:[&:nth-child(n+3)]:border-t ${x ? "" : "bg-white hover:bg-[#f8f9fa]"}`} style={x ? { background: g.color, color: g.ink } : undefined}>
          <span className="flex items-center gap-2 text-[13px] font-medium"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="shrink-0"><rect x="1.75" y="1.75" width="12.5" height="12.5" rx="2" />{x && <path d="m4.5 8.2 2.4 2.4 4.7-5" strokeWidth="1.8" />}</svg><span className="min-w-0">{lines[g.k].name}</span></span>
          <span className="mt-1 block text-[26px] font-medium tabular-nums leading-tight">{tot[g.k]}</span></button>); })}</div>
      <div className="px-3 pb-2 pt-4 sm:px-5"><LineChart from={from} lines={shown} side="left" label={f.t("cx.gsc")} f={f} /></div>
    </section>
  );
}

// Paso M.5d4 · Reporte en vivo: 28 días contra los 28 de antes, con los mismos cuadros que se prenden y apagan
export function Gsc28({ d, f, more }: { d: G28; f: F; more: React.ReactNode }) {
  const [on, setOn] = useState<GKey[]>(["c", "i"]), one = (n: number | null) => (n === null ? "—" : String(n)), pct = (n: number | null) => (n === null ? "—" : `${n}%`);
  const val = (t: G28["now"], k: GKey) => (k === "ctr" ? pct(t.ctr) : k === "p" ? one(t.p) : big(t[k]));
  const vals: Record<GKey, (number | null)[]> = { c: d.c, i: d.i, p: d.p, ctr: d.c.map((x, k) => (d.i[k] ? (x / d.i[k]) * 100 : 0)) };
  const lines = G.filter((g) => on.includes(g.k)).map((g): Line => ({ key: g.k, name: f.t(`dt.g.${g.k}`), color: g.color, vals: vals[g.k], fmt: g.k === "ctr" ? (n) => `${n.toFixed(1)}%` : g.k === "p" ? (n) => n.toFixed(1).replace(/\.0$/, "") : big, invert: g.k === "p", whole: g.k !== "ctr" }));
  return (
    <section id="rep-gsc" className={`${sCard} scroll-mt-4 overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-4"><div><h2 className={sH2}>{f.t("cx.gsc")}</h2><p className="mt-0.5 text-[13px] text-[#55657a]">{f.t(d.was ? "au.vs28" : "au.r28")}</p></div>{more}</div>
      <div className="grid grid-cols-2 border-y border-[#e8eaed] sm:grid-cols-4">{G.map((g) => { const x = on.includes(g.k); return (
        <button key={g.k} type="button" role="checkbox" aria-checked={x} onClick={() => setOn((l) => (x ? (l.length > 1 ? l.filter((k) => k !== g.k) : l) : [...l, g.k]))} className={`min-w-0 border-r border-[#e8eaed] px-4 py-3 text-left transition-colors last:border-r-0 max-sm:[&:nth-child(2)]:border-r-0 max-sm:[&:nth-child(n+3)]:border-t ${x ? "" : "bg-white hover:bg-[#f8f9fa]"}`} style={x ? { background: g.k === "c" ? "#1f63d6" : g.color, color: g.ink } : undefined}>
          <span className="block text-[13px] font-medium">{f.t(`dt.g.${g.k}`)}</span><span className="block text-[25px] font-medium tabular-nums leading-tight">{val(d.now, g.k)}</span>{d.was && <span className="block text-[12px]">{f.t("au.before", { x: val(d.was, g.k) })}</span>}</button>); })}</div>
      <div className="px-3 pb-2 pt-4 sm:px-5"><LineChart from={d.from} lines={lines} side="left" label={f.t("cx.gsc")} f={f} /></div>
    </section>
  );
}

// ---------- Analytics ----------
const BLUE = "#1a73e8", A = ["u", "n", "s", "e"] as const;
export function Ga4Chart({ d, f }: { d: NonNullable<Daily["ga4"]>; f: F }) {
  const [range, setRange] = useRange(d.s.length), [m, setM] = useState<(typeof A)[number]>("u");
  const time = (x: number) => { const s = Math.round(x), a = Math.floor(s / 60); return a ? `${a} min${s % 60 ? ` ${s % 60} s` : ""}` : `${s} s`; };
  const cut = Math.max(0, d.s.length - DAYS[range]), t = d.tot[range];
  const total = (k: (typeof A)[number]) => { if (k === "s") return big(sum(d.s.slice(cut))); if (!t) return "—"; return k === "u" ? big(t[1]) : k === "n" ? big(t[2]) : t[1] ? time(t[3] / t[1]) : "—"; };
  const vals = m === "e" ? d.e.map((x, i) => (d.u[i] ? x / d.u[i] : 0)) : d[m];
  const line: Line = { key: m, name: f.t(`dt.a.${m}`), color: BLUE, vals: vals.slice(cut), fmt: m === "e" ? time : big, axis: m === "e" ? (x) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, "0")}` : undefined, whole: true };
  return (
    <section className={`${sCard} min-w-0 overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4"><div><h2 className={sH2}>{f.t("cx.ga4")}</h2><p className={sSub}>{f.t("dt.upTo", { day: f.short(d.to) })}</p></div><Ranges v={range} len={d.s.length} onPick={setRange} f={f} /></div>
      <div className="grid grid-cols-2 border-t border-[#e8eaed] sm:grid-cols-4">{A.map((k) => { const x = m === k; return (
        <button key={k} type="button" aria-pressed={x} onClick={() => setM(k)} className={`min-w-0 border-t-[3px] px-4 pb-2 pt-2.5 text-left hover:bg-[#f8f9fa] ${x ? "border-[#1a73e8]" : "border-transparent"}`}><span className={`block text-[13px] font-medium ${x ? "text-[#1a73e8]" : "text-[#5f6368]"}`}>{f.t(`dt.a.${k}`)}</span><span className={`block text-[24px] font-medium tabular-nums leading-tight ${x ? "" : "text-[#5f6368]"}`}>{total(k)}</span></button>); })}</div>
      <div className="px-3 pb-2 pt-3 sm:px-5"><LineChart from={shiftDay(d.from, cut)} lines={[line]} side="right" label={`${f.t("cx.ga4")}: ${line.name}`} f={f} /></div>
    </section>
  );
}

// Visitas por canal, en el mes escogido
export function ChannelChart({ ch, month, f }: { ch: Partial<Record<Channel, number>>; month: string; f: F }) {
  const l = CHANNELS.map((c) => ({ c, n: ch[c] ?? 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n), top = Math.max(1, ...l.map((x) => x.n)), s = step(top / 3, true), n = Math.ceil(top / s), max = s * n, name = f.month(month);
  return (
    <section className={`${sCard} flex min-w-0 flex-col px-5 pb-3 pt-4`}>
      <h2 className={sH2}>{f.t("dt.where")}</h2><p className={sSub}>{f.t("dt.byCh", { m: `${name.charAt(0).toUpperCase()}${name.slice(1)}` })}</p>
      <div className="mt-4 grid flex-1 grid-cols-[minmax(88px,34%)_1fr] gap-x-3">
        <ul className="flex flex-col">{l.map((x) => <li key={x.c} className="flex min-h-[40px] flex-1 items-center text-[13px] font-medium leading-tight">{f.t(`dt.ch.${x.c}`)}</li>)}</ul>
        <ul className="relative flex flex-col pr-9">{Array.from({ length: n + 1 }, (_, i) => <li key={i} aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-[#dadce0]" style={{ left: `calc((100% - 36px) * ${i / n})` }} />)}
          {l.map((x) => <li key={x.c} className="relative flex min-h-[40px] flex-1 items-center"><span className="block h-[30px] shrink-0 bg-[#1a73e8]" style={{ width: `${Math.max(0.8, (x.n / max) * 100)}%` }} /><b className="ml-1.5 text-[13px] font-semibold tabular-nums">{big(x.n)}</b></li>)}</ul>
        <span /><div aria-hidden="true" className="relative mr-9 mt-1 h-5 text-[11.5px] tabular-nums text-[#5f6368]">{Array.from({ length: n + 1 }, (_, i) => <span key={i} className="absolute -translate-x-1/2" style={{ left: `${(i / n) * 100}%` }}>{big(s * i)}</span>)}</div>
      </div>
      {!ch.gbp && <p className={`mt-2 border-t border-[#edf1f3] pt-2.5 ${sSub}`}>{f.t("dt.gbpHint")}</p>}
    </section>
  );
}
