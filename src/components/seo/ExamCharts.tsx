"use client";

import { useEffect, useRef, useState } from "react";
import { rankColor } from "@/components/seo/SeoSpark";
import { PARTS, PartKey, Scores, softOf, toneOf } from "@/lib/seo-exam";

// Paso M.5f · Gráficas de la auditoría (SVG, sin librerías). La letra no se achica en el celular: el dibujo se mide con el ancho real.
const TEAL = "#0f766e", SOFT = "#deefeb", INK = "#0b1f3a", GRAY = "#55657a", GRID = "#e8edf0";
function useWide() {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0);
  useEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width))); o.observe(el); return () => o.disconnect(); }, []);
  return [box, w] as const;
}
const txt = "text-[12px] tabular-nums";

// La nota en círculo. La raya oscura es la meta.
export function ScoreRing({ n, goal, size = 62, of, label }: { n: number | null; goal?: number | null; size?: number; of?: string; label: string }) {
  const sw = Math.max(4, size * 0.095), r = (size - sw) / 2 - (goal != null ? 2 : 0), c = 2 * Math.PI * r, m = size / 2, a = ((goal ?? 0) / 100) * 2 * Math.PI, at = (k: number) => [m + k * Math.sin(a), m - k * Math.cos(a)];
  const [x1, y1] = at(r - sw * 0.9), [x2, y2] = at(r + sw * 0.8);
  return (
    <span role="img" aria-label={`${label}: ${n ?? "—"}`} className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <svg aria-hidden="true" viewBox={`0 0 ${size} ${size}`} width={size} height={size} fill="none" className="overflow-visible">
        <circle cx={m} cy={m} r={r} stroke="#e8edf0" strokeWidth={sw} />
        {n !== null && n > 0 && <circle cx={m} cy={m} r={r} stroke={toneOf(n)} strokeWidth={sw} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - n / 100)} transform={`rotate(-90 ${m} ${m})`} style={{ transition: "stroke-dashoffset 600ms cubic-bezier(.2,.8,.2,1)" }} />}
        {goal != null && goal > (n ?? 0) && goal < 100 && <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={INK} strokeWidth={Math.max(2, size * 0.02)} strokeLinecap="round" />}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center font-bold tabular-nums leading-none" style={{ fontSize: size * 0.29 }}>{n ?? "—"}{of && <span className="mt-1.5 text-[13px] font-normal text-[#55657a]">{of}</span>}</span>
    </span>
  );
}

// Cómo va la nota, con la meta punteada
export function TrendChart({ pts, goal, goalLabel, goalDay, label }: { pts: { x: string; n: number }[]; goal: number; goalLabel: string; goalDay: string; label: string }) {
  const [box, w] = useWide(), H = 220, L = 30, R = 24, T = 26, B = 28, all = [...pts.map((p) => p.n), goal];
  const lo = Math.max(0, Math.floor((Math.min(...all) - 8) / 10) * 10), hi = Math.min(100, Math.ceil((Math.max(...all) + 6) / 10) * 10), step = hi - lo > 60 ? 20 : 10, n = Math.round((hi - lo) / step), max = Math.max(2, Math.floor((w - 60) / 62)), show = pts.slice(-max);
  const X = (i: number) => L + 18 + (i / show.length) * (w - L - R - 18), Y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B), line = show.map((p, i) => `${i ? "L" : "M"}${X(i)} ${Y(p.n)}`).join(""), e = show.length - 1;
  return (
    <div ref={box} role="img" aria-label={label} className="h-[220px] w-full">{w > 0 && <svg width={w} height={H} aria-hidden="true" className="block overflow-visible">
      {Array.from({ length: n + 1 }, (_, i) => lo + i * step).map((v) => <g key={v}><line x1={L} x2={w - 4} y1={Y(v)} y2={Y(v)} stroke={v === lo ? "#b9c3ca" : GRID} /><text x={L - 9} y={Y(v) + 4} textAnchor="end" className={txt} fill={GRAY}>{v}</text></g>)}
      {show.length > 1 && <path d={`${line}L${X(e)} ${Y(lo)}L${X(0)} ${Y(lo)}Z`} fill={SOFT} />}
      <path d={`M${X(e)} ${Y(show[e].n)}L${X(show.length)} ${Y(goal)}`} fill="none" stroke={TEAL} strokeWidth={2.4} strokeDasharray="2 6" strokeLinecap="round" />
      {show.length > 1 && <path d={line} fill="none" stroke={TEAL} strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" />}
      {show.map((p, i) => <g key={i}><circle cx={X(i)} cy={Y(p.n)} r={5} fill={TEAL} stroke="#fff" strokeWidth={2} /><text x={X(i)} y={Y(p.n) - 12} textAnchor="middle" className="text-[13px] font-bold" fill={INK}>{p.n}</text><text x={X(i)} y={H - 8} textAnchor="middle" className={txt} fill={GRAY}>{p.x}</text></g>)}
      <circle cx={X(show.length)} cy={Y(goal)} r={5} fill="#fff" stroke={TEAL} strokeWidth={2.4} /><text x={w - 2} y={Y(goal) - 12} textAnchor="end" className="text-[13px] font-bold" fill={TEAL}>{goalLabel}</text><text x={w - 2} y={H - 8} textAnchor="end" className={txt} fill={GRAY}>{goalDay}</text>
    </svg>}</div>
  );
}

// Las 6 calificaciones de un vistazo
export function Radar({ now, goal, names, label }: { now: Scores; goal: Scores; names: Record<PartKey, string>; label: string }) {
  const R = 104, cx = 190, cy = 142, at = (i: number, k: number) => { const a = (i / 6) * 2 * Math.PI; return [cx + R * k * Math.sin(a), cy - R * k * Math.cos(a)]; };
  const poly = (f: (k: PartKey) => number) => PARTS.map((k, i) => at(i, f(k)).map((x) => x.toFixed(1)).join(",")).join(" ");
  return (
    <svg viewBox="0 0 380 286" role="img" aria-label={label} className="mx-auto block w-full max-w-[380px]">
      {[1, 0.75, 0.5, 0.25].map((k) => <polygon key={k} points={poly(() => k)} fill={k === 1 ? "#fafcfc" : "none"} stroke={k === 1 ? "#d5dfe3" : GRID} />)}
      {PARTS.map((k, i) => { const [x, y] = at(i, 1); return <line key={k} x1={cx} y1={cy} x2={x} y2={y} stroke={GRID} />; })}
      <polygon points={poly((k) => (goal[k] ?? 0) / 100)} fill="none" stroke={INK} strokeWidth={1.7} strokeDasharray="4 4" />
      <polygon points={poly((k) => (now[k] ?? 0) / 100)} fill={TEAL} fillOpacity={0.15} stroke={TEAL} strokeWidth={2.2} strokeLinejoin="round" />
      {PARTS.map((k, i) => { const [x, y] = at(i, (now[k] ?? 0) / 100), [a, b] = at(i, 1.12), w = names[k].split(" "), two = w.length > 1 && i % 3 !== 0, end = i === 1 || i === 2 ? "start" : i > 3 ? "end" : "middle"; return (
        <g key={k}><circle cx={x} cy={y} r={5.4} fill={toneOf(now[k] ?? null)} stroke="#fff" strokeWidth={2} /><text x={a} y={i === 0 ? b - 2 : i === 3 ? b + 10 : b + (two ? -4 : 4)} textAnchor={end} className="text-[12.5px] font-semibold" fill={INK}>{two ? <>{w[0]}<tspan x={a} dy={15}>{w.slice(1).join(" ")}</tspan></> : names[k]}</text></g>); })}
    </svg>
  );
}
export function ScoreSpark({ v, w = 88, h = 32 }: { v: (number | null)[]; w?: number; h?: number }) {
  const l = v.filter((x): x is number => x !== null); if (l.length < 2) return null;
  const hi = Math.max(...l), lo = Math.min(...l), sp = Math.max(8, hi - lo), p = l.map((y, i) => [2 + (i / (l.length - 1)) * (w - 8), 4 + (1 - (y - lo) / sp) * (h - 10)]), d = `M${p.map((q) => q.map((z) => z.toFixed(1)).join(" ")).join("L")}`, e = p[p.length - 1], n = l[l.length - 1];
  return <svg aria-hidden="true" width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="block overflow-visible"><path d={`${d}L${e[0]} ${h}L${p[0][0]} ${h}Z`} fill={softOf(n)} /><path d={d} fill="none" stroke={toneOf(n)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /><circle cx={e[0]} cy={e[1]} r={3.2} fill={toneOf(n)} /></svg>;
}

// El escaneo en cuadrícula: en qué lugar sale en cada punto
export function RankGrid({ points, label }: { points: [number, number, number][]; label: string }) {
  const la = points.map((p) => p[0]), lo = points.map((p) => p[1]), a0 = Math.min(...la), a1 = Math.max(...la), b0 = Math.min(...lo), b1 = Math.max(...lo), n = Math.max(2, Math.round(Math.sqrt(points.length))), s = 240 / n, r = s * 0.43;
  return (
    <svg viewBox="-4 -4 248 248" role="img" aria-label={label} className="mx-auto block w-full max-w-[250px] rounded-xl bg-[#eef3f1]">{points.map((p, i) => { const x = s / 2 + ((p[1] - b0) / (b1 - b0 || 1)) * (240 - s), y = s / 2 + ((a1 - p[0]) / (a1 - a0 || 1)) * (240 - s), c = rankColor(p[2]), t = p[2] > 0 && p[2] <= 20 ? String(p[2]) : "20+"; return <g key={i}><circle cx={x} cy={y} r={r} fill={c.bg} stroke="#fff" strokeWidth={1.5} />{r > 8 && <text x={x} y={y + r * 0.27} textAnchor="middle" fontSize={r * (t.length > 2 ? 0.68 : 0.8)} fontWeight={700} fill={c.ink}>{t}</text>}</g>; })}</svg>
  );
}
// Lugar promedio según la distancia: el 1 va arriba
export function DistanceChart({ rows, office, label }: { rows: { mi: number; n: number }[]; office: string; label: string }) {
  const [box, w] = useWide(), H = 240, L = 26, R = 40, T = 22, B = 28, X = (i: number) => L + 14 + (rows.length > 1 ? (i / (rows.length - 1)) * (w - L - R - 14) : 0), Y = (v: number) => T + ((Math.min(20, v) - 1) / 19) * (H - T - B), d = rows.map((p, i) => `${i ? "L" : "M"}${X(i)} ${Y(p.n)}`).join("");
  return (
    <div ref={box} role="img" aria-label={label} className="h-[240px] w-full">{w > 0 && <svg width={w} height={H} aria-hidden="true" className="block overflow-visible">
      {[1, 5, 10, 15, 20].map((v) => <g key={v}><line x1={L} x2={w - 8} y1={Y(v)} y2={Y(v)} stroke={v === 20 ? "#b9c3ca" : GRID} /><text x={L - 7} y={Y(v) + 4} textAnchor="end" className={txt} fill={GRAY}>{v}</text></g>)}
      <path d={`${d}L${X(rows.length - 1)} ${Y(20)}L${X(0)} ${Y(20)}Z`} fill={SOFT} /><path d={d} fill="none" stroke={TEAL} strokeWidth={2.4} strokeLinejoin="round" />
      {rows.map((p, i) => <g key={i}><circle cx={X(i)} cy={Y(p.n)} r={5.4} fill={rankColor(p.n > 20 ? 0 : p.n).bg} stroke="#fff" strokeWidth={1.6} /><text x={X(i) + 9} y={Y(p.n) - 8} className="text-[12.5px] font-bold" fill={INK}>{p.n > 20 ? "20+" : p.n}</text>{(rows.length < 6 || w > 330 || i % 2 === 0) && <text x={X(i)} y={H - 8} textAnchor="middle" className="text-[11.5px]" fill={GRAY}>{p.mi === 0 ? office : `${p.mi} mi`}</text>}</g>)}
    </svg>}</div>
  );
}
// Nosotros contra los 3 primeros, escaneo por escaneo
export const RIVAL_COLOR = ["#5e35b1", "#e8710a", "#4285f4"];
export function RaceChart({ days, lines, label }: { days: string[]; lines: { name: string; color: string; v: (number | null)[]; me?: boolean }[]; label: string }) {
  const [box, w] = useWide(), H = 240, L = 26, R = 40, T = 12, B = 28, all = lines.flatMap((l) => l.v.filter((x): x is number => x !== null)), lo = Math.max(1, Math.floor(Math.min(...all)) - 1), span = Math.max(4, Math.min(21, Math.ceil(Math.max(...all)) + 1) - lo), st = Math.ceil(span / 4), hi = lo + st * 4;
  const X = (i: number) => L + 6 + (days.length > 1 ? (i / (days.length - 1)) * (w - L - R - 6) : 0), Y = (v: number) => T + ((v - lo) / (hi - lo)) * (H - T - B);
  // Los números del final no se enciman
  const ends = lines.map((l, k) => ({ k, v: [...l.v].reverse().find((x) => x !== null) ?? null })).filter((x): x is { k: number; v: number } => x.v !== null).sort((a, b) => a.v - b.v), ys: number[] = []; ends.forEach((x, i) => { ys[i] = Math.max(Y(x.v) + 4, i ? ys[i - 1] + 15 : 0); });
  const gap = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor((w - 60) / 70))));
  return (
    <div ref={box} role="img" aria-label={label} className="h-[240px] w-full">{w > 0 && <svg width={w} height={H} aria-hidden="true" className="block overflow-visible">
      {[0, 1, 2, 3, 4].map((i) => { const v = lo + st * i; return <g key={i}><line x1={L} x2={w - R + 4} y1={Y(v)} y2={Y(v)} stroke={i === 4 ? "#b9c3ca" : GRID} /><text x={L - 7} y={Y(v) + 4} textAnchor="end" className={txt} fill={GRAY}>{v}</text></g>; })}
      {days.map((d, i) => ((days.length - 1 - i) % gap === 0 ? <text key={i} x={X(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === days.length - 1 ? "end" : "middle"} className="text-[11.5px]" fill={GRAY}>{d}</text> : null))}
      {lines.map((l) => { const p = l.v.flatMap((y, i) => (y === null ? [] : [[X(i), Y(y)]])); return p.length ? <g key={l.name}><path d={`M${p.map((q) => q.join(" ")).join("L")}`} fill="none" stroke={l.color} strokeWidth={l.me ? 3 : 2} strokeLinejoin="round" strokeLinecap="round" /><circle cx={p[p.length - 1][0]} cy={p[p.length - 1][1]} r={4} fill={l.color} stroke="#fff" strokeWidth={1.6} /></g> : null; })}
      {ends.map((x, i) => <text key={x.k} x={w - R + 12} y={ys[i]} className={`text-[12.5px] tabular-nums ${lines[x.k].me ? "font-bold" : ""}`} fill={INK}>{x.v.toFixed(1)}</text>)}
    </svg>}</div>
  );
}
// Errores y por mejorar, en dona
export function SplitDonut({ bad, warn, word }: { bad: number; warn: number; word: string }) {
  const n = bad + warn, r = 46, c = 2 * Math.PI * r, g = bad && warn ? 3 : 0, b = n ? (bad / n) * c : 0;
  return <span className="relative inline-flex h-[112px] w-[112px]" role="img" aria-label={`${n} ${word}`}><svg aria-hidden="true" viewBox="0 0 112 112" className="-rotate-90" fill="none" strokeWidth={15}>{!n && <circle cx={56} cy={56} r={r} stroke="#17803d" />}{warn > 0 && <circle cx={56} cy={56} r={r} stroke="#e8710a" strokeDasharray={`${c - b - g} ${c}`} strokeDashoffset={-b - g / 2} />}{bad > 0 && <circle cx={56} cy={56} r={r} stroke="#cf1f1f" strokeDasharray={`${b - g} ${c}`} strokeDashoffset={-g / 2} />}</svg><span className="absolute inset-0 flex flex-col items-center justify-center leading-none"><b className="text-[27px] font-bold tabular-nums">{n}</b><span className="mt-1 text-[12px] text-[#55657a]">{word}</span></span></span>;
}
