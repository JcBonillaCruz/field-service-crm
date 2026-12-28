// Paso M.5d · Gráficas chicas: van al lado del número, nunca debajo. Sin datos suficientes no se dibuja nada (una raya plana solo estorba).
export const TINT = { map: ["#0f766e", "#dff0ec"], google: ["#e8710a", "#fdeadb"], views: ["#5e35b1", "#ece7f7"], clicks: ["#4285f4", "#e3edfd"] } as const;
// Colores del mapa, al estilo de Local Falcon: verdes arriba, luego amarillo, naranja y rojo. Dentro de cada grupo, más fuerte = mejor lugar.
export const RANK = ["#1f9d3a", "#f5c518", "#f07a13", "#cf1f1f"] as const;
const SHADE = ["#12862f", "#1f9d3a", "#3fae3c", "#c3d62f", "#d6d827", "#ead61f", "#f5d018", "#f8c516", "#f9ba15", "#f9ae14"];
export const rankColor = (n: number) => (n > 0 && n <= 10 ? { bg: SHADE[Math.max(1, Math.round(n)) - 1], ink: n <= 3 ? "#fff" : "#1f1f1f" } : n > 0 ? { bg: n <= 15 ? "#f58a1f" : "#ea6a12", ink: "#1f1f1f" } : { bg: RANK[3], ink: "#fff" });

// up = más arriba es mejor (impresiones, clics). En lugares, el 1 va arriba.
export function Spark({ v, tint, up = false, w = 70, h = 28, min = 4, fill = true }: { v: (number | null)[]; tint: keyof typeof TINT; up?: boolean; w?: number; h?: number; min?: number; fill?: boolean }) {
  const real = v.flatMap((y, x) => (y === null ? [] : [[x, y] as const])), P = 4;
  if (real.length < min || (up && !real.some((q) => q[1] > 0))) return null;
  const ys = real.map((q) => q[1]), hi = Math.max(...ys), lo = up ? 0 : Math.min(...ys), sp = Math.max(hi - lo, up ? 1 : 2), n = Math.max(1, v.length - 1);
  const at = real.map(([x, y]) => [P + (x / n) * (w - 2 * P), up ? h - P - ((y - lo) / sp) * (h - 2 * P) : P + ((y - lo) / sp) * (h - 2 * P)].map((z) => +z.toFixed(1))), line = `M${at.map((q) => q.join(" ")).join("L")}`, e = at[at.length - 1];
  const [ink, soft] = TINT[tint];
  return <svg aria-hidden="true" width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible">{fill && <path d={`${line}L${e[0]} ${h}L${at[0][0]} ${h}Z`} fill={soft} />}<path d={line} fill="none" stroke={ink} strokeWidth={w > 80 ? 2.2 : 1.8} strokeLinejoin="round" strokeLinecap="round" /><circle cx={e[0]} cy={e[1]} r={w > 80 ? 3.6 : 3} fill={ink} stroke="#fff" strokeWidth={1.5} /></svg>;
}
export function MiniBars({ l }: { l: { n: number; color: string }[] }) {
  const top = Math.max(1, ...l.map((x) => x.n)), gap = 8, w = 112, bw = Math.min(22, (w - gap * (l.length - 1)) / l.length), all = l.length * bw + (l.length - 1) * gap;
  return <svg aria-hidden="true" width={w} height={40} viewBox={`0 0 ${w} 40`} className="shrink-0">{l.map((x, i) => { const h = x.n ? Math.max(7, (x.n / top) * 36) : 3; return <rect key={i} x={w - all + i * (bw + gap)} y={39 - h} width={bw} height={h} rx={x.n ? 3 : 1.5} fill={x.color} />; })}</svg>;
}
// Tú contra el que va mejor, en la misma escala
export function DuelLines({ me, them }: { me: number[]; them: (number | null)[] }) {
  const all = [...me, ...them.filter((x): x is number => x !== null)], hi = Math.max(...all), lo = Math.min(...all), sp = Math.max(2, hi - lo), n = Math.max(1, me.length - 1), w = 112, h = 40;
  if (me.length < 2) return null;
  const at = (l: (number | null)[]) => l.flatMap((y, x) => (y === null ? [] : [[4 + (x / n) * (w - 8), 5 + ((y - lo) / sp) * (h - 10)]])), d = (q: number[][]) => `M${q.map((p) => p.map((z) => z.toFixed(1)).join(" ")).join("L")}`, a = at(me), b = at(them), e = a[a.length - 1];
  return <svg aria-hidden="true" width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible">{b.length > 1 && <path d={d(b)} fill="none" stroke="#9aa7b2" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}<path d={d(a)} fill="none" stroke={TINT.map[0]} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" /><circle cx={e[0]} cy={e[1]} r={3.6} fill={TINT.map[0]} stroke="#fff" strokeWidth={1.5} /></svg>;
}
// Un escaneo en chiquito
export function Thumb({ points }: { points: [number, number, number][] | undefined }) {
  if (!points?.length) return <span className="block h-[63px] w-[63px] rounded bg-[#eef3f5]" />;
  const la = points.map((p) => p[0]), lo = points.map((p) => p[1]), a0 = Math.min(...la), a1 = Math.max(...la), b0 = Math.min(...lo), b1 = Math.max(...lo), n = Math.max(2, Math.round(Math.sqrt(points.length))), r = 27 / n;
  return <svg aria-hidden="true" viewBox="0 0 63 63" width={63} height={63} className="block">{points.map((p, i) => <circle key={i} cx={r + 0.5 + ((p[1] - b0) / (b1 - b0 || 1)) * (62 - 2 * r)} cy={62.5 - r - ((p[0] - a0) / (a1 - a0 || 1)) * (62 - 2 * r)} r={r} fill={rankColor(p[2]).bg} />)}</svg>;
}
