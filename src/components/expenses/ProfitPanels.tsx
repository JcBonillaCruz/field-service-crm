"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useCountUp } from "@/components/dashboard/MobileWidgets";
import { COST_TYPES, Profit, costTypeOf } from "@/lib/job-costing";
import { useTranslations } from "next-intl";
import { useFinTx } from "@/i18n/useFinTx";

// =====================================================================
// Rentabilidad: Total cobrado · Total de gastos (Material / Mano de obra / Otros) · Ganancia y margen.
// La usan la lista de Gastos (filtrada por cliente) y el perfil del cliente — en todos los módulos.
// Paso 11.9b: tarjetas blancas; al tocar una, la parte de abajo cambia (sin ventana flotante) y muestra
// un mini tablero de ese cliente (barras por fecha, reporte rápido, círculo por categoría) + la lista en renglones.
// Los íconos de los renglones van en gris; el color (verde/rojo) solo en los montos.
// =====================================================================
const fmt = (v: number, currency = "USD", tag = "en-US") => {
  try { return new Intl.NumberFormat(tag, { style: "currency", currency, maximumFractionDigits: Math.abs(v) >= 10000 ? 0 : 2 }).format(v || 0); }
  catch { return `$${(v || 0).toFixed(2)}`; }
};
const Ico = ({ d, className = "h-5 w-5" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
export type ProfitView = "collected" | "costs" | "profit";
const GREEN = "#047857", RED = "#be123c", NAVY = "#0b1f3a"; // cobrado = azul marino · gastos = rojo · ganancia = verde
const PAL: Record<ProfitView, string[]> = {
  collected: ["#0b1f3a", "#2563eb", "#0d9488", "#7c3aed", "#ca8a04", "#94a3b8"],
  costs: ["#e11d48", "#ea580c", "#d97706", "#7c3aed", "#2563eb", "#64748b"],
  profit: ["#059669", "#e11d48", "#64748b"],
};
const GrayIco = ({ d }: { d: string }) => (
  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500"><Ico d={d} className="h-[18px] w-[18px]" /></span>
);

function Card({ label, on, onClick, children, delay, tip }: { label: string; on: boolean; onClick: () => void; children: React.ReactNode; delay: number; tip: string }) {
  return (
    <button type="button" onClick={onClick} title={tip} aria-pressed={on}
      className={`group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(15,40,60,0.08)] animate-[bp-pop-in_0.4s_cubic-bezier(.2,.8,.2,1)_both] lg:p-5 ${on ? "border-[#14a39a] shadow-[0_8px_22px_rgba(15,118,110,0.10)]" : "border-slate-200 hover:border-[#b9e3da]"}`}
      style={{ animationDelay: `${delay}ms` }}>
      <span className="text-[12.5px] font-semibold text-slate-500">{label}</span>
      {children}
      <span className={`absolute inset-x-5 bottom-0 h-[3px] rounded-t-full bg-[#0f766e] transition-transform duration-200 ${on ? "scale-x-100" : "scale-x-0"}`} />
    </button>
  );
}

// Tarjetas + el detalle abajo. En el perfil el detalle siempre se ve (empieza en Ganancia); en Gastos se abre al tocar.
export function ProfitSummary({ p, currency = "USD", period, initial = null }: { p: Profit; currency?: string; period?: string; initial?: ProfitView | null }) {
  const t = useTranslations("profit");
  const fx = useFinTx();
  const f$ = (v: number) => fmt(v, currency, fx.tag);
  const col = useCountUp(p.collected, 900);
  const cost = useCountUp(p.costs, 900);
  const prof = useCountUp(Math.abs(p.profit), 1000);
  const [grow, setGrow] = useState(false);
  const [view, setView] = useState<ProfitView | null>(initial);
  useEffect(() => { setGrow(false); const k = setTimeout(() => setGrow(true), 150); return () => clearTimeout(k); }, [p.costs, p.material, p.labor]);
  const parts = COST_TYPES.map((c) => ({ ...c, label: fx.cost(c.value), v: p[c.value] }));
  const pos = p.profit >= 0;
  const pct = p.margin === null ? null : Math.round(p.margin * 100);
  const nIn = p.history?.income.length ?? 0, nCost = p.history?.costs.length ?? 0;
  const pick = (v: ProfitView) => setView((cur) => (cur === v && initial === null ? null : v));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-3">
        <Card delay={0} on={view === "collected"} label={t("collected")} tip={t("collectedTip")} onClick={() => pick("collected")}>
          <span className="mt-1.5 text-[24px] font-bold leading-tight tracking-tight tabular-nums" style={{ color: NAVY }}>{f$(col)}</span>
          <span className="text-[12.5px] text-slate-500">{t("records", { n: nIn })}{period ? ` · ${period}` : ""}</span>
          <span className="mt-3 flex flex-col gap-1 text-[12.5px]">
            <span className="flex justify-between gap-2"><span className="text-slate-500">{t("paidInvoices")}</span><span className="font-semibold tabular-nums text-[#0b1f3a]">{f$(p.fromInvoices)}</span></span>
            <span className="flex justify-between gap-2"><span className="text-slate-500">{t("moneyIn")}</span><span className="font-semibold tabular-nums text-[#0b1f3a]">{f$(p.fromMoneyIn)}</span></span>
          </span>
        </Card>
        <Card delay={70} on={view === "costs"} label={t("costs")} tip={t("costsTip")} onClick={() => pick("costs")}>
          <span className="mt-1.5 text-[24px] font-bold leading-tight tracking-tight tabular-nums" style={{ color: RED }}>-{f$(cost)}</span>
          <span className="text-[12.5px] text-slate-500">{t("records", { n: nCost })}{period ? ` · ${period}` : ""}</span>
          <span className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-slate-100">
            {parts.filter((x) => x.v > 0).map((x, i) => (
              <span key={x.value} className="h-full transition-[width] duration-700 ease-[cubic-bezier(.2,.8,.2,1)]" style={{ width: grow && p.costs ? `${(x.v / p.costs) * 100}%` : "0%", background: x.color, transitionDelay: `${i * 120}ms` }} />
            ))}
          </span>
          <span className="mt-2 flex flex-col gap-1 text-[12.5px]">
            {parts.map((x) => (
              <span key={x.value} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 text-slate-500"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: x.color }} /><span className="truncate">{x.label}</span></span>
                <span className="font-semibold tabular-nums text-[#0b1f3a]">{f$(x.v)}</span>
              </span>
            ))}
          </span>
        </Card>
        <Card delay={140} on={view === "profit"} label={t("net")} tip={t("netTip")} onClick={() => pick("profit")}>
          <span className="mt-1.5 text-[24px] font-bold leading-tight tracking-tight tabular-nums" style={{ color: pos ? GREEN : RED }}>{p.profit < 0 ? "-" : ""}{f$(prof)}</span>
          <span className="text-[12.5px] text-slate-500">{t("jobsN", { n: p.jobs.length })}{period ? ` · ${period}` : ""}</span>
          <span className="mt-3 flex items-center gap-3">
            <MarginRing pct={pct} pos={pos} />
            <span className="min-w-0 text-[12.5px] leading-snug text-slate-500">
              {pct === null ? t("noMargin") : pos ? <>{t.rich("keep", { pct, b: (c) => <b className="text-[#0b1f3a]">{c}</b> })}.</> : <>{t("costing")}.</>}
            </span>
          </span>
        </Card>
      </div>
      {view && <ProfitDetail key={view} p={p} currency={currency} view={view} />}
    </div>
  );
}

function MarginRing({ pct, pos }: { pct: number | null; pos: boolean }) {
  const [v, setV] = useState(0);
  useEffect(() => { const k = setTimeout(() => setV(Math.max(0, Math.min(100, pct ?? 0))), 200); return () => clearTimeout(k); }, [pct]);
  const r = 20, c = 2 * Math.PI * r;
  const color = !pos ? "#e11d48" : (pct ?? 0) >= 30 ? "#10b981" : (pct ?? 0) >= 15 ? "#f59e0b" : "#ef4444";
  return (
    <svg viewBox="0 0 52 52" className="h-[46px] w-[46px] shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="26" cy="26" r={r} fill="none" stroke="#eef2f4" strokeWidth="6" />
      <circle cx="26" cy="26" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: "stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1)" }} />
      <text x="26" y="30" textAnchor="middle" fontSize="12" fontWeight="700" fill="#0b1f3a" transform="rotate(90 26 26)">{pct === null ? "—" : `${pct}%`}</text>
    </svg>
  );
}

// ---------- Mini tablero + lista del cliente (lo que cambia al tocar una tarjeta) ----------
type Pt = { date: string; amount: number; label: string; group: string };
function ProfitDetail({ p, currency, view }: { p: Profit; currency: string; view: ProfitView }) {
  const t = useTranslations("profit");
  const fx = useFinTx();
  const f$ = (v: number) => fmt(v, currency, fx.tag);
  const inc = p.history?.income ?? [], cos = p.history?.costs ?? [];
  const color = view === "costs" ? RED : view === "collected" ? NAVY : p.profit >= 0 ? GREEN : RED;
  const sign = view === "costs" ? "-" : "";

  // Puntos de la vista elegida (fecha, monto, qué es, grupo para el círculo)
  const pts: Pt[] = useMemo(() => view === "collected"
    ? inc.map((r) => ({ date: r.date, amount: r.amount, label: r.kind === "invoice" ? t("invoicePay", { n: r.label }) : fx.cat(r.label || "Other"), group: r.mode ? fx.pay(r.mode) : t("noMethod") }))
    : view === "costs"
      ? cos.map((r) => ({ date: r.date, amount: r.amount, label: [r.job, r.vendor].filter(Boolean).join(" · ") || fx.cat(r.category), group: fx.cat(r.category) }))
      : p.jobs.map((j) => ({ date: j.date, amount: j.profit, label: j.number, group: "" })),
  [view, inc, cos, p.jobs, t, fx]);

  // Barras: por mes si hay 3 meses o más; si no, por día con movimiento
  const bars = useMemo(() => {
    const months = new Set(pts.map((x) => x.date.slice(0, 7)));
    const byMonth = months.size >= 3;
    const m = new Map<string, number>();
    pts.forEach((x) => { const k = byMonth ? x.date.slice(0, 7) : x.date; m.set(k, (m.get(k) ?? 0) + x.amount); });
    const list = Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-14);
    const lab = (k: string) => new Date(`${k.length === 7 ? `${k}-15` : k}T12:00:00Z`).toLocaleDateString(fx.tag, byMonth ? { month: "short", year: "2-digit", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" });
    return { list: list.map(([k, v]) => ({ k, v, label: lab(k) })), byMonth };
  }, [pts, fx.tag]);
  const maxBar = Math.max(1, ...bars.list.map((b) => Math.abs(b.v)));
  const [hover, setHover] = useState<number | null>(null);

  // Círculo: forma de pago (cobrado), categoría (gastos) o ganancia vs. gastos (ganancia)
  const slices = useMemo(() => {
    if (view === "profit") return [{ k: t("net"), v: Math.max(0, p.profit) }, ...COST_TYPES.map((c) => ({ k: fx.cost(c.value), v: p[c.value] }))].filter((x) => x.v > 0);
    const m = new Map<string, number>();
    pts.forEach((x) => m.set(x.group, (m.get(x.group) ?? 0) + x.amount));
    return Array.from(m.entries()).map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v).slice(0, 6);
  }, [view, pts, p, t, fx]);
  const sliceTotal = slices.reduce((a, s) => a + s.v, 0);
  const palette = view === "profit" ? ["#059669", ...COST_TYPES.map((c) => c.color)] : PAL[view];

  // Reporte rápido en frases
  const facts = useMemo(() => {
    const byDay = new Map<string, number>();
    pts.forEach((x) => byDay.set(x.date, (byDay.get(x.date) ?? 0) + x.amount));
    const best = Array.from(byDay.entries()).sort((a, b) => b[1] - a[1])[0];
    const top = [...pts].sort((a, b) => b.amount - a.amount)[0];
    const worst = view === "profit" ? [...pts].sort((a, b) => a.amount - b.amount)[0] : undefined;
    const avg = pts.length ? pts.reduce((a, x) => a + x.amount, 0) / pts.length : 0;
    const first = pts.length ? pts.map((x) => x.date).sort()[0] : null;
    return { best, top, worst, avg, first };
  }, [pts, view]);
  const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(fx.tag, { weekday: "long", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  const empty = pts.length === 0;
  const box = "rounded-2xl border border-slate-200 bg-white p-4 lg:p-5";
  return (
    <div className="space-y-3 animate-[bp-fade_0.25s_ease-out]">
      {!empty && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,0.9fr)]">
          {/* Barras por fecha */}
          <section className={box}>
            <p className="text-[12.5px] font-semibold uppercase tracking-wide text-slate-500">{t(`dash.${view}`)} · {bars.byMonth ? t("byMonth") : t("byDay")}</p>
            <div className="mt-1 h-5 text-[13px] font-semibold tabular-nums" style={{ color: hover != null && bars.list[hover].v < 0 ? RED : color }}>
              {hover != null ? `${bars.list[hover].label}: ${bars.list[hover].v < 0 ? "-" : sign}${f$(Math.abs(bars.list[hover].v))}` : ""}
            </div>
            <div className="mt-2 flex h-28 items-end gap-1.5" onMouseLeave={() => setHover(null)}>
              {bars.list.map((b, i) => (
                <button key={b.k} type="button" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => setHover(i)} aria-label={`${b.label}: ${f$(b.v)}`}
                  className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                  <span className="w-full max-w-[14px] rounded-full transition-all duration-500" style={{ height: `${Math.max(4, (Math.abs(b.v) / maxBar) * 100)}%`, background: b.v < 0 ? RED : color, opacity: hover === null || hover === i ? 1 : 0.35 }} />
                </button>
              ))}
            </div>
            <div className="mt-1.5 flex gap-1.5">
              {bars.list.map((b, i) => <span key={b.k} className="min-w-0 flex-1 truncate text-center text-[10.5px] text-slate-400">{bars.list.length <= 8 || i % 2 === 0 ? b.label : ""}</span>)}
            </div>
          </section>

          {/* Reporte rápido */}
          <section className={box}>
            <p className="text-[12.5px] font-semibold uppercase tracking-wide text-slate-500">{t("quick")}</p>
            <ul className="mt-3 space-y-3 text-[13.5px] leading-snug text-slate-600">
              {facts.best && <li className="flex items-center gap-2.5"><GrayIco d="M3 9h18M7 3v4M17 3v4M5 5h14v16H5z" /><span>{t(`fact.best.${view}`, { day: day(facts.best[0]) })} <b style={{ color: facts.best[1] < 0 ? RED : color }}>{facts.best[1] < 0 ? "-" : sign}{f$(Math.abs(facts.best[1]))}</b></span></li>}
              {facts.top && <li className="flex items-center gap-2.5"><GrayIco d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /><span>{t(`fact.top.${view}`)} <b style={{ color: facts.top.amount < 0 ? RED : color }}>{facts.top.amount < 0 ? "-" : sign}{f$(Math.abs(facts.top.amount))}</b> · {facts.top.label}</span></li>}
              {facts.worst && pts.length > 1 && <li className="flex items-center gap-2.5"><GrayIco d="M3 7l6 6 4-4 8 8M15 17h6v-6" /><span>{t("fact.worst")} <b style={{ color: facts.worst.amount < 0 ? RED : GREEN }}>{facts.worst.amount < 0 ? "-" : ""}{f$(Math.abs(facts.worst.amount))}</b> · {facts.worst.label}</span></li>}
              <li className="flex items-center gap-2.5"><GrayIco d="M4 19h16M7 15l4-4 3 3 5-6" /><span>{t(`fact.avg.${view}`, { n: pts.length })} <b className="text-[#0b1f3a]">{f$(Math.abs(facts.avg))}</b></span></li>
              {facts.first && <li className="flex items-center gap-2.5"><GrayIco d="M12 8v4l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" /><span>{t("fact.since", { day: day(facts.first) })}</span></li>}
            </ul>
          </section>

          {/* Círculo por categoría / forma de pago */}
          <section className={`${box} md:col-span-2 xl:col-span-1`}>
            <p className="text-[12.5px] font-semibold uppercase tracking-wide text-slate-500">{t(`ring.${view}`)}</p>
            <div className="mt-3 flex items-center gap-4">
              <Donut slices={slices} palette={palette} total={sliceTotal} center={view === "profit" ? (p.margin === null ? "—" : `${Math.round(p.margin * 100)}%`) : String(slices.length)} sub={view === "profit" ? t("margin") : t("groups", { n: slices.length })} />
              <ul className="min-w-0 flex-1 space-y-1.5 text-[12.5px]">
                {slices.map((s, i) => (
                  <li key={s.k} className="flex items-center gap-2"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: palette[i % palette.length] }} />
                    <span className="min-w-0 flex-1 truncate text-slate-600">{s.k}</span>
                    <span className="shrink-0 tabular-nums text-slate-400">{sliceTotal ? Math.round((s.v / sliceTotal) * 100) : 0}%</span>
                    <b className="shrink-0 tabular-nums text-[#0b1f3a]">{f$(s.v)}</b></li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      )}

      {/* Lista completa en renglones */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between px-4 py-3">
          <h3 className="text-[14px] font-semibold text-[#0b1f3a]">{t(`list.${view}`)}</h3>
          <span className="text-[12px] text-slate-400">{view === "profit" ? t("eachInvoice") : t("records", { n: pts.length })}</span>
        </div>
        <div className="border-t border-slate-100">
          {view === "collected" && <IncomeList p={p} currency={currency} />}
          {view === "costs" && <CostList p={p} currency={currency} />}
          {view === "profit" && <JobList p={p} currency={currency} />}
        </div>
      </section>
    </div>
  );
}

function Donut({ slices, palette, total, center, sub }: { slices: { k: string; v: number }[]; palette: string[]; total: number; center: string; sub: string }) {
  const r = 38, c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg viewBox="0 0 100 100" className="h-[104px] w-[104px] shrink-0" aria-hidden="true">
      <circle cx="50" cy="50" r={r} fill="none" stroke="#eef2f4" strokeWidth="12" />
      {total > 0 && slices.map((s, i) => {
        const len = (s.v / total) * c;
        const el = <circle key={s.k} cx="50" cy="50" r={r} fill="none" stroke={palette[i % palette.length]} strokeWidth="12" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} transform="rotate(-90 50 50)" />;
        acc += len;
        return el;
      })}
      <text x="50" y="52" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0b1f3a">{center}</text>
      <text x="50" y="65" textAnchor="middle" fontSize="8.5" fill="#64748b">{sub}</text>
    </svg>
  );
}

function DayRow({ d, total, c }: { d: string; total: string; c: string }) {
  const fx = useFinTx();
  return <div className="flex items-center justify-between bg-[#f8fafb] px-4 py-1.5 text-[11.5px] font-bold uppercase tracking-wide text-slate-500"><span>{fx.fmtD(d)}</span><span style={{ color: c }}>{total}</span></div>;
}
function byDate<T extends { date: string }>(rows: T[]) {
  const m = new Map<string, T[]>();
  rows.forEach((r) => m.set(r.date, [...(m.get(r.date) ?? []), r]));
  return Array.from(m.entries());
}

function IncomeList({ p, currency }: { p: Profit; currency: string }) {
  const t = useTranslations("profit");
  const fx = useFinTx();
  const f$ = (v: number) => fmt(v, currency, fx.tag);
  const inc = p.history?.income ?? [];
  if (!inc.length) return <p className="px-4 py-10 text-center text-[13.5px] text-slate-500">{t("noIncome")}</p>;
  return <>{byDate(inc).map(([d, rows]) => (
    <div key={d}>
      <DayRow d={d} c={NAVY} total={`+${f$(rows.reduce((a, r) => a + r.amount, 0))}`} />
      {rows.map((r) => {
        const body = (
          <>
            <GrayIco d={r.kind === "invoice" ? "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" : "M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"} />
            <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium text-[#0b1f3a]">{r.kind === "invoice" ? t("invoicePay", { n: r.label }) : fx.cat(r.label || "Other")}</span>
              <span className="block truncate text-[12px] text-slate-500">{[r.kind === "invoice" ? t("paidInvoices") : t("moneyIn"), r.mode ? fx.pay(r.mode) : ""].filter(Boolean).join(" · ")}</span></span>
            <span className="shrink-0 text-[14px] font-semibold tabular-nums" style={{ color: NAVY }}>+{f$(r.amount)}</span>
          </>
        );
        return r.href
          ? <Link key={r.id} prefetch={false} href={r.href} className="flex items-center gap-3 border-t border-slate-100 px-4 py-2.5 transition-colors hover:bg-[#f6fbfa]">{body}</Link>
          : <div key={r.id} className="flex items-center gap-3 border-t border-slate-100 px-4 py-2.5">{body}</div>;
      })}
    </div>
  ))}</>;
}

function CostList({ p, currency }: { p: Profit; currency: string }) {
  const t = useTranslations("profit");
  const fx = useFinTx();
  const f$ = (v: number) => fmt(v, currency, fx.tag);
  const cos = p.history?.costs ?? [];
  if (!cos.length) return <p className="px-4 py-10 text-center text-[13.5px] text-slate-500">{t("noCosts")}</p>;
  return <>{byDate(cos).map(([d, rows]) => (
    <div key={d}>
      <DayRow d={d} c={RED} total={`-${f$(rows.reduce((a, r) => a + r.amount, 0))}`} />
      {rows.map((r) => {
        const ct = costTypeOf(r.costType);
        return (
          <div key={r.id} className="flex items-center gap-3 border-t border-slate-100 px-4 py-2.5">
            <GrayIco d={ct.icon} />
            <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium text-[#0b1f3a]">{[r.job, r.vendor].filter(Boolean).join(" · ") || fx.cat(r.category)}</span>
              <span className="block truncate text-[12px] text-slate-500">{[fx.cat(r.category), fx.costShort(r.costType), r.note].filter(Boolean).join(" · ")}</span></span>
            <span className="shrink-0 text-[14px] font-semibold tabular-nums" style={{ color: RED }}>-{f$(r.amount)}</span>
          </div>
        );
      })}
    </div>
  ))}</>;
}

// Ganancia por trabajo (cada factura es un trabajo): cobrado − gastos, con su margen
function JobList({ p, currency }: { p: Profit; currency: string }) {
  const t = useTranslations("profit");
  const fx = useFinTx();
  const f$ = (v: number) => fmt(v, currency, fx.tag);
  if (p.jobs.length === 0 && p.unassigned.costs === 0) return <p className="px-4 py-10 text-center text-[13.5px] text-slate-500">{t("emptyJobs")}</p>;
  return (
    <div>
      {p.jobs.map((j) => {
        const m = j.collected > 0 ? Math.round((j.profit / j.collected) * 100) : null;
        const pos = j.profit >= 0;
        return (
          <Link key={j.id} prefetch={false} href={`/dashboard/invoices/${j.id}`} className="flex items-center gap-3 border-t border-slate-100 px-4 py-2.5 transition-colors first:border-t-0 hover:bg-[#f6fbfa]">
            <GrayIco d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{j.number} <span className="font-normal text-slate-400">· {fx.fmtD(j.date)}</span></span>
              <span className="block truncate text-[12px] text-slate-500">
                {t("colCollected")} {f$(j.collected)}
                {j.material > 0 && <> · {fx.costShort("material")} {f$(j.material)}</>}
                {j.labor > 0 && <> · {fx.costShort("labor")} {f$(j.labor)}</>}
                {j.other > 0 && <> · {fx.costShort("other")} {f$(j.other)}</>}
                {j.costs === 0 && <> · {t("noCostsShort")}</>}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-[14px] font-bold tabular-nums" style={{ color: pos ? GREEN : RED }}>{pos ? "" : "-"}{f$(Math.abs(j.profit))}</span>
              {m !== null && <span className="text-[11px] font-bold text-slate-500">{m}%</span>}
            </span>
          </Link>
        );
      })}
      {p.unassigned.costs > 0 && (
        <div className="flex items-center gap-3 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5">
          <GrayIco d="M12 9v4M12 17h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />
          <span className="min-w-0 flex-1"><span className="block text-[14px] italic text-slate-500">{t("notTied")}</span>
            <span className="block truncate text-[12px] text-slate-400">{t("notTiedHint")}</span></span>
          <span className="shrink-0 text-[14px] font-semibold tabular-nums" style={{ color: RED }}>-{f$(p.unassigned.costs)}</span>
        </div>
      )}
    </div>
  );
}

// ---------- Perfil del cliente: tablero pequeño del dueño para este cliente ----------
export function CustomerProfitPanel({ p, customerId, currency = "USD" }: { p: Profit; customerId: string; currency?: string }) {
  const t = useTranslations("profit");
  const expensesHref = `/dashboard/expenses?range=all&customer=${customerId}`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-[#0b1f3a]">{t("panelTitle")}</h2>
          <p className="text-[12.5px] text-slate-500">{t("panelSub")}</p>
        </div>
        <Link prefetch={false} href={expensesHref} className="group inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] font-semibold text-[#0f766e] transition-all hover:-translate-y-0.5 hover:border-[#0f766e] hover:shadow-sm">
          {t("seeExpenses")}<Ico d="m9 6 6 6-6 6" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
      {!p.ready && <p className="rounded-xl bg-[#fff7ef] px-4 py-3 text-[13px] text-[#9a3412]">{t.rich("needsSql", { b: (c) => <b>{c}</b> })}</p>}
      <ProfitSummary p={p} currency={currency} initial="profit" />
    </div>
  );
}
