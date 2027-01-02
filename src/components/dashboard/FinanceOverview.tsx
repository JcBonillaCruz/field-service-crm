"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PeriodStats } from "@/lib/finance-view";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useFinTx } from "@/i18n/useFinTx";
import { useCountUp } from "@/components/dashboard/MobileWidgets";

const short = (v: number) => `${v < 0 ? "-" : ""}$${Math.abs(v) >= 1000 ? `${(Math.abs(v) / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1)}K` : Math.abs(Math.round(v))}`;

// Curva suave (Catmull-Rom → Bézier) por los puntos
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    // La curva nunca sube ni baja más que los dos puntos que une (no inventa dinero entre un mes y otro)
    const lo = Math.min(p1[1], p2[1]), up = Math.max(p1[1], p2[1]);
    c1[1] = Math.min(up, Math.max(lo, c1[1])); c2[1] = Math.min(up, Math.max(lo, c2[1]));
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  return d;
}

function Spark({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(1, ...values.map(Math.abs)), min = Math.min(0, ...values);
  const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * 100, 28 - ((v - min) / (max - min || 1)) * 24] as [number, number]);
  return <svg viewBox="0 0 100 30" className="h-8 w-full" preserveAspectRatio="none"><path d={smooth(pts)} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>;
}

// Paso 10i · Tarjetas de arriba, sobrias: fondo blanco, número grande con su color (recibido negro, gastado rojo,
// ganancia verde, te deben naranja) y barras suaves detrás como marca de agua. Toda la tarjeta lleva a su detalle.
type KpiTheme = { value: string; bars: string; href: string };
const KPI_THEME: Record<"in" | "out" | "profit" | "owe", KpiTheme> = {
  in: { value: "text-[#0b1f3a]", bars: "#0b1f3a", href: "/dashboard/jobs/reports?tab=payments&p=year" },
  out: { value: "text-[#be123c]", bars: "#e11d48", href: "/dashboard/expenses" },
  profit: { value: "text-[#047857]", bars: "#059669", href: "/dashboard/reports" },
  owe: { value: "text-[#c2410c]", bars: "#ea580c", href: "/dashboard/jobs/reports#owing" },
};
function Kpi({ label, value, sub, tone, series, theme, tip, delay = 0 }: { label: string; value: number; sub: string; color?: string; tone: string; series: number[]; theme: KpiTheme; tip: string; delay?: number }) {
  const $ = useFinTx().money0;
  const v = useCountUp(value, 1200);
  const last = series; // todo el periodo escogido
  const top = Math.max(1, ...last.map(Math.abs));
  return (
    <div className="group relative animate-[bp-pop-in_0.5s_cubic-bezier(.2,.8,.2,1)_both]" style={{ animationDelay: `${delay}ms` }}>
      <div className="pointer-events-none absolute -top-2 left-1/2 z-20 w-[min(17rem,92%)] -translate-x-1/2 -translate-y-full rounded-xl bg-[#0b1f3a] px-3.5 py-2.5 text-[12.5px] leading-snug text-white opacity-0 shadow-[0_12px_30px_rgba(11,31,58,0.28)] transition-all duration-200 group-hover:-translate-y-[calc(100%+4px)] group-hover:opacity-100 group-hover:delay-700">
        {tip}
        <span className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-[#0b1f3a]" />
      </div>
      <Link prefetch={false} href={theme.href} className="relative block overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 transition-all duration-300 group-hover:-translate-y-1 group-hover:border-slate-300 group-hover:shadow-[0_18px_36px_rgba(15,40,60,0.10)]">
        {/* Barras de todo el periodo, a color */}
        <span aria-hidden="true" className="pointer-events-none absolute bottom-0 right-0 flex h-[58%] w-[40%] items-end pr-4 2xl:w-[50%] opacity-60 transition-opacity duration-300 group-hover:opacity-90" style={{ gap: last.length > 14 ? 2 : 5 }}>
          {last.map((x, i) => (
            <span key={i} className="flex-1 origin-bottom rounded-t-[3px] animate-[bp-bar-up_1.1s_cubic-bezier(.2,.8,.2,1)_both]"
              style={{ height: x ? `${Math.max(6, (Math.abs(x) / top) * 100)}%` : "3px", opacity: x ? 1 : 0.25, background: theme.bars, animationDelay: `${delay + i * 30}ms` }} />
          ))}
        </span>
        <p className={`relative text-[11.5px] font-semibold uppercase tracking-[0.06em] ${tone}`}>{label}</p>
        <p className={`relative mt-2.5 text-[28px] font-bold leading-none tracking-tight tabular-nums ${value < 0 ? "text-[#be123c]" : theme.value}`}>{value < 0 ? "-" : ""}{$(Math.abs(v))}</p>
        <p className="relative mt-2 text-[12.5px] font-medium text-slate-500">{sub}</p>
      </Link>
    </div>
  );
}

// Anillo animado (margen, cobranza, cierre de cotizaciones): se puede hacer clic y te lleva a esa información
function Ring({ pct, label, sub, color, href, cta }: { pct: number; label: string; sub: string; color: string; href: string; cta: string }) {
  const [p, setP] = useState(0);
  useEffect(() => { const k = setTimeout(() => setP(Math.max(0, Math.min(1, pct))), 150); return () => clearTimeout(k); }, [pct]);
  const r = 34, c = 2 * Math.PI * r;
  return (
    <Link prefetch={false} href={href} className="group -mx-2 flex items-center gap-4 rounded-2xl px-2 py-1.5 transition-all duration-200 hover:bg-slate-50 hover:shadow-[inset_0_0_0_1px_rgba(15,40,60,0.06)] active:scale-[0.99]">
      <span className="relative shrink-0">
        <span className="absolute inset-[10px] rounded-full opacity-0 transition-all duration-300 group-hover:inset-[6px] group-hover:opacity-100" style={{ background: `${color}1f` }} />
        <svg viewBox="0 0 84 84" className="relative h-[84px] w-[84px] -rotate-90 transition-transform duration-300 group-hover:scale-105">
          <circle cx="42" cy="42" r={r} fill="none" stroke="#eef2f6" strokeWidth="9" className="transition-[stroke] duration-300" />
          <circle cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)}
            className="transition-[stroke-width] duration-300 group-hover:[stroke-width:11]" style={{ transition: "stroke-dashoffset 1.1s cubic-bezier(.2,.8,.2,1), stroke-width .3s" }} />
          <text x="42" y="47" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0b1f3a" transform="rotate(90 42 42)">{Math.round(pct * 100)}%</text>
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold text-[#0b1f3a] transition-colors group-hover:text-[color:var(--ring)]" style={{ ["--ring" as string]: color }}>{label}</span>
        <span className="block text-[12px] text-slate-500">{sub}</span>
        <span className="mt-1 inline-flex max-h-0 items-center gap-1 overflow-hidden text-[12px] font-semibold opacity-0 transition-all duration-200 group-hover:max-h-5 group-hover:opacity-100" style={{ color }}>
          {cta}<svg viewBox="0 0 20 20" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" fill="currentColor"><path d="M7.3 5.3a1 1 0 0 1 1.4 0l4 4a1 1 0 0 1 0 1.4l-4 4a1 1 0 0 1-1.4-1.4L10.6 10 7.3 6.7a1 1 0 0 1 0-1.4z" /></svg>
        </span>
      </span>
    </Link>
  );
}

const CAT_COLORS = ["#0f766e", "#e8713a", "#2563eb", "#7c3aed", "#f59e0b", "#be123c", "#64748b"];

export default function FinanceOverview({ st }: { st: PeriodStats }) {
  const t = useTranslations("finOverview");
  const fx = useFinTx();
  const $ = fx.money0;
  const months = st.months.map(fx.monName);
  const n = st.months.length;
  const title = (i: number) => st.starts[i].toLocaleDateString(fx.tag, st.gran === "day" ? { day: "numeric", month: "short", year: "numeric" } : { month: "long", year: "numeric" });
  // La gráfica llena su espacio: se dibuja al tamaño real de la tarjeta
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 760, h: 320 });
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(280, Math.round(e.contentRect.width)), h: Math.max(240, Math.round(e.contentRect.height)) }));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const [hover, setHover] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { const k = setTimeout(() => setMounted(true), 60); return () => clearTimeout(k); }, []);
  const profitM = st.receipts.map((r, i) => r - st.expenses[i]);
  const profitYtd = st.ytdReceived - st.ytdExpenses;
  const margin = st.ytdReceived > 0 ? profitYtd / st.ytdReceived : 0;
  const collect = st.income12 > 0 ? Math.min(1, (st.invoiceReceipts12 ?? st.receipts12) / st.income12) : 0;
  const decided = st.quoteStats.accepted + st.quoteStats.declined;
  const win = decided ? st.quoteStats.accepted / decided : 0;

  // Gráfica de curvas
  const W = size.w, H = size.h, L = 54, R = 12, T = 14, B = 30;
  const top = Math.max(1, ...st.receipts, ...st.expenses, ...profitM), low = Math.min(0, ...profitM);
  // Números redondos en el eje
  const raw = (top - low) / 4, ten = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * ten).find((k) => k >= raw) ?? raw;
  const max = Math.ceil(top / step) * step, min = Math.floor(low / step) * step;
  const x = (i: number) => L + (i / (n - 1)) * (W - L - R);
  const y = (v: number) => T + (H - T - B) * (1 - (v - min) / (max - min || 1));
  const line = (vals: number[]) => smooth(vals.slice(0, st.upto + 1).map((v, i) => [x(i), y(v)]));
  const area = (vals: number[]) => `${line(vals)} L${x(st.upto)},${y(0)} L${x(0)},${y(0)} Z`;
  const ticks = useMemo(() => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + step * i), [max, min, step]);
  // Sin pasar el mouse se enseña el último mes (o día) con movimiento
  const moved = st.receipts.reduce((k, v, i) => (v || st.expenses[i] ? i : k), -1);
  const hi = hover ?? (moved >= 0 ? moved : st.upto);
  const each = st.gran === "day" ? (W < 700 ? 5 : 2) : 1;

  const totalCat = st.expenseByCat.reduce((a, [, v]) => a + v, 0);
  let acc = 0;

  return (
    <section className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi delay={0} theme={KPI_THEME.in} label={t("received")} value={st.ytdReceived} sub={st.label} color="#14b8a6" tone="text-slate-500" series={st.receipts}
          tip={st.ytdReceived > 0 ? t("receivedTip", { amt: $(st.ytdReceived), period: st.label }) : t("receivedEmpty")} />
        <Kpi delay={80} theme={KPI_THEME.out} label={t("spent")} value={st.ytdExpenses} sub={st.label} color="#f97316" tone="text-slate-500" series={st.expenses}
          tip={st.ytdExpenses > 0 ? t("spentTip", { amt: $(st.ytdExpenses), period: st.label }) : t("spentEmpty")} />
        <Kpi delay={160} theme={KPI_THEME.profit} label={t("net")} value={profitYtd} sub={st.ytdReceived ? t("margin", { n: Math.round(margin * 100) }) : st.ytdExpenses ? st.label : t("netEmpty")} color="#0b1f3a" tone="text-slate-500" series={profitM}
          tip={profitYtd >= 0 ? profitYtd ? t("netTip", { amt: $(profitYtd), period: st.label }) : t("netEmpty") : t("lossTip", { amt: $(Math.abs(profitYtd)), period: st.label })} />
        <Kpi delay={240} theme={KPI_THEME.owe} label={t("owe")} value={st.total} sub={t("overdueSub", { amt: $(st.overdue) })} color="#f59e0b" tone="text-slate-500" series={st.income}
          tip={st.total > 0 ? (st.overdue > 0 ? t("oweTipLate", { amt: $(st.total), late: $(st.overdue) }) : t("oweTip", { amt: $(st.total) })) : t("oweNone")} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[15px] font-semibold text-[#0b1f3a]">{t("cashFlow")} · {st.label}</p>
              <p className="text-[12px] text-slate-500">{t("cashFlowSub")}</p>
            </div>
            <div className="flex gap-4 text-[12px] text-slate-600">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#14b8a6]" />{t("lReceived")}</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#f97316]" />{t("lSpent")}</span>
              <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dashed border-[#0b1f3a]" />{t("lProfit")}</span>
            </div>
          </div>
          <div ref={box} className="relative mt-3 min-h-[320px] flex-1">
            <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" onMouseLeave={() => setHover(null)}>
              <defs>
                <linearGradient id="bpRec" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#14b8a6" stopOpacity="0.28" /><stop offset="100%" stopColor="#14b8a6" stopOpacity="0" /></linearGradient>
                <linearGradient id="bpExp" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#f97316" stopOpacity="0.16" /><stop offset="100%" stopColor="#f97316" stopOpacity="0" /></linearGradient>
                <clipPath id="bpReveal"><rect x="0" y="0" height={H} width={mounted ? W : 0} style={{ transition: "width 1.4s cubic-bezier(.2,.8,.2,1)" }} /></clipPath>
              </defs>
              {ticks.map((v, k) => (
                <g key={k}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#eef2f6" /><text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="#64748b">{short(v)}</text></g>
              ))}
              <g clipPath="url(#bpReveal)">
                <path d={area(st.receipts)} fill="url(#bpRec)" />
                <path d={area(st.expenses)} fill="url(#bpExp)" />
                <path d={line(st.receipts)} fill="none" stroke="#14b8a6" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                <path d={line(st.expenses)} fill="none" stroke="#f97316" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                <path d={line(profitM)} fill="none" stroke="#0b1f3a" strokeWidth="1.6" strokeDasharray="5 5" />
              </g>
              {months.map((m, i) => (
                <g key={i}>
                  {(i % each === 0 || hi === i) && <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="12" fill={hi === i ? "#0f766e" : "#94a3b8"} fontWeight={hi === i ? 700 : 400}>{m}</text>}
                  <rect x={x(i) - (W - L - R) / (n - 1) / 2} y={T} width={(W - L - R) / (n - 1)} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} />
                </g>
              ))}
              <line x1={x(hi)} x2={x(hi)} y1={T} y2={H - B} stroke="#0f766e" strokeOpacity="0.25" strokeDasharray="3 3" />
              {([[st.receipts[hi], "#14b8a6"], [st.expenses[hi], "#f97316"], [profitM[hi], "#0b1f3a"]] as const).map(([v, c], k) => (
                <circle key={k} cx={x(hi)} cy={y(v)} r="4.5" fill="#fff" stroke={c} strokeWidth="2" />
              ))}
            </svg>
            <div className="pointer-events-none absolute top-1 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-[12px] shadow-lg backdrop-blur"
              style={{ left: `clamp(0px, calc(${(x(hi) / W) * 100}% - 70px), calc(100% - 150px))` }}>
              <p className="font-semibold text-[#0b1f3a] first-letter:uppercase">{title(hi)}</p>
              <p className="text-[#0f766e]">{t("lReceived")} {$(st.receipts[hi])}</p>
              <p className="text-[#ea580c]">{t("lSpent")} {$(st.expenses[hi])}</p>
              <p className={profitM[hi] >= 0 ? "font-semibold text-[#047857]" : "font-semibold text-[#e11d48]"}>{t("lProfit")} {$(profitM[hi])}</p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <Ring href="/dashboard/expenses" cta={t("rMarginCta")} pct={margin} label={t("rMargin")} sub={st.ytdReceived ? t("rMarginSub") : t("rMarginEmpty")} color={margin >= 0.3 ? "#10b981" : margin >= 0.15 ? "#f59e0b" : "#ef4444"} />
            <Ring href="/dashboard/invoices" cta={t("rCollectCta")} pct={collect} label={t("rCollect")} sub={t("rCollectSub")} color="#14b8a6" />
            <Ring href="/dashboard/quotes" cta={t("rWinCta")} pct={win} label={t("rWin")} sub={decided ? t("rWinSub", { won: st.quoteStats.accepted, lost: st.quoteStats.declined }) : t("rWinEmpty")} color="#6366f1" />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-[15px] font-semibold text-[#0b1f3a]">{t("where")}</p>
            {totalCat === 0 ? <p className="mt-2 text-[13px] text-slate-500">{t("whereEmpty")}</p> : (
              <div className="mt-3 flex items-center gap-4">
                <svg viewBox="0 0 42 42" className="h-28 w-28 shrink-0 -rotate-90">
                  {st.expenseByCat.slice(0, 7).map(([name, v], k) => {
                    const frac = v / totalCat; const dash = `${frac * 100} ${100 - frac * 100}`; const off = -acc * 100; acc += frac;
                    return <circle key={name} cx="21" cy="21" r="15.915" fill="none" stroke={CAT_COLORS[k % CAT_COLORS.length]} strokeWidth="6" strokeDasharray={dash} strokeDashoffset={off} style={{ transition: "stroke-dasharray 1s ease" }}><title>{`${fx.cat(name)}: ${$(v)}`}</title></circle>;
                  })}
                </svg>
                <ul className="min-w-0 flex-1 space-y-1.5 text-[12px]">
                  {st.expenseByCat.slice(0, 5).map(([name, v], k) => (
                    <li key={name} className="flex items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CAT_COLORS[k % CAT_COLORS.length] }} /><span className="min-w-0 flex-1 truncate text-slate-600">{fx.cat(name)}</span><span className="font-semibold tabular-nums text-[#0b1f3a]">{Math.round((v / totalCat) * 100)}%</span></li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>

    </section>
  );
}
