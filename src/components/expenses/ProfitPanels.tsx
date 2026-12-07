"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCountUp } from "@/components/dashboard/MobileWidgets";
import { COST_TYPES, Profit, costTypeOf } from "@/lib/job-costing";
import { useTranslations } from "next-intl";
import { useFinTx } from "@/i18n/useFinTx";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";

// =====================================================================
// Rentabilidad: Total cobrado · Total de gastos (Material / Mano de obra / Otros) · Ganancia y margen.
// La usan la lista de Gastos (filtrada por cliente) y el perfil del cliente — en todos los módulos.
// Paso 11.9: mismo estilo que el resumen nuevo de Gastos / Entradas (tarjetas blancas, números verdes y rojos)
// y cada tarjeta se toca para ver su historial con fechas en una ventana flotante.
// =====================================================================
const fmt = (v: number, currency = "USD", tag = "en-US") => {
  try { return new Intl.NumberFormat(tag, { style: "currency", currency, maximumFractionDigits: Math.abs(v) >= 10000 ? 0 : 2 }).format(v || 0); }
  catch { return `$${(v || 0).toFixed(2)}`; }
};
const Ico = ({ d, className = "h-5 w-5" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
type View = "collected" | "costs" | "profit";
const GREEN = "#047857", RED = "#be123c";

function Card({ label, onClick, children, delay, tip }: { label: string; onClick: () => void; children: React.ReactNode; delay: number; tip: string }) {
  const t = useTranslations("profit");
  return (
    <button type="button" onClick={onClick} title={tip}
      className="group flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#b9e3da] hover:shadow-[0_12px_28px_rgba(15,40,60,0.08)] animate-[bp-pop-in_0.4s_cubic-bezier(.2,.8,.2,1)_both] lg:p-5"
      style={{ animationDelay: `${delay}ms` }}>
      <span className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-slate-500">{label}</span>
        <span className="flex items-center gap-0.5 whitespace-nowrap text-[12px] font-semibold text-[#0f766e] opacity-80 transition-opacity group-hover:opacity-100">{t("history")}
          <Ico d="m9 6 6 6-6 6" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></span>
      </span>
      {children}
    </button>
  );
}

export function ProfitSummary({ p, currency = "USD", period }: { p: Profit; currency?: string; period?: string }) {
  const t = useTranslations("profit");
  const fx = useFinTx();
  const f$ = (v: number) => fmt(v, currency, fx.tag);
  const col = useCountUp(p.collected, 900);
  const cost = useCountUp(p.costs, 900);
  const prof = useCountUp(Math.abs(p.profit), 1000);
  const [grow, setGrow] = useState(false);
  const [view, setView] = useState<View | null>(null);
  useEffect(() => { setGrow(false); const k = setTimeout(() => setGrow(true), 150); return () => clearTimeout(k); }, [p.costs, p.material, p.labor]);
  const parts = COST_TYPES.map((c) => ({ ...c, label: fx.cost(c.value), v: p[c.value] }));
  const pos = p.profit >= 0;
  const pct = p.margin === null ? null : Math.round(p.margin * 100);
  const nIn = p.history?.income.length ?? 0, nCost = p.history?.costs.length ?? 0;

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-3">
        {/* Total cobrado */}
        <Card delay={0} label={t("collected")} tip={t("collectedTip")} onClick={() => setView("collected")}>
          <span className="mt-1.5 text-[24px] font-bold leading-tight tracking-tight tabular-nums" style={{ color: GREEN }}>{f$(col)}</span>
          <span className="text-[12.5px] text-slate-500">{t("records", { n: nIn })}{period ? ` · ${period}` : ""}</span>
          <span className="mt-3 flex flex-col gap-1 text-[12.5px]">
            <span className="flex justify-between gap-2"><span className="text-slate-500">{t("paidInvoices")}</span><span className="font-semibold tabular-nums text-[#0b1f3a]">{f$(p.fromInvoices)}</span></span>
            <span className="flex justify-between gap-2"><span className="text-slate-500">{t("moneyIn")}</span><span className="font-semibold tabular-nums text-[#0b1f3a]">{f$(p.fromMoneyIn)}</span></span>
          </span>
        </Card>

        {/* Total de gastos */}
        <Card delay={70} label={t("costs")} tip={t("costsTip")} onClick={() => setView("costs")}>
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

        {/* Ganancia */}
        <Card delay={140} label={t("net")} tip={t("netTip")} onClick={() => setView("profit")}>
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
      <ProfitHistory p={p} currency={currency} view={view} setView={setView} period={period} />
    </>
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

// ---------- Historial con fechas (ventana flotante con 3 pestañas) ----------
function ProfitHistory({ p, currency, view, setView, period }: { p: Profit; currency: string; view: View | null; setView: (v: View | null) => void; period?: string }) {
  const t = useTranslations("profit");
  const fx = useFinTx();
  const f$ = (v: number) => fmt(v, currency, fx.tag);
  const close = () => setView(null);
  const inc = p.history?.income ?? [], cos = p.history?.costs ?? [];
  const group = <T extends { date: string },>(rows: T[]) => {
    const m = new Map<string, T[]>();
    rows.forEach((r) => m.set(r.date, [...(m.get(r.date) ?? []), r]));
    return Array.from(m.entries());
  };
  const tabs: { k: View; label: string; v: string; c: string }[] = [
    { k: "collected", label: t("collected"), v: f$(p.collected), c: GREEN },
    { k: "costs", label: t("costs"), v: `-${f$(p.costs)}`, c: RED },
    { k: "profit", label: t("net"), v: `${p.profit < 0 ? "-" : ""}${f$(Math.abs(p.profit))}`, c: p.profit >= 0 ? GREEN : RED },
  ];
  const Day = ({ d, total, c }: { d: string; total: string; c: string }) => (
    <div className="flex items-center justify-between bg-[#f8fafb] px-4 py-1.5 text-[11.5px] font-bold uppercase tracking-wide text-slate-500"><span>{fx.fmtD(d)}</span><span style={{ color: c }}>{total}</span></div>
  );
  return (
    <FloatModal open={view !== null} onClose={close} label={t("historyTitle")} width={720}>
      <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0 flex-1"><p className="text-[16px] font-semibold text-[#0b1f3a]">{t("historyTitle")}</p>
          <p className="text-[12.5px] text-slate-500">{period ? period.charAt(0).toUpperCase() + period.slice(1) : t("allTime")}</p></div>
        <FloatClose onClick={close} label={t("close")} />
      </div>
      <div className="grid grid-cols-3 gap-1.5 border-b border-slate-100 p-2">
        {tabs.map((x) => (
          <button key={x.k} type="button" onClick={() => setView(x.k)} aria-pressed={view === x.k}
            className={`min-w-0 rounded-xl px-2 py-2 text-left transition-colors ${view === x.k ? "bg-[#eef8f5] ring-1 ring-[#b9e3da]" : "hover:bg-slate-50"}`}>
            <span className="block truncate text-[11.5px] font-semibold text-slate-500">{x.label}</span>
            <span className="block truncate text-[15px] font-bold tabular-nums" style={{ color: x.c }}>{x.v}</span>
          </button>
        ))}
      </div>
      <div className="min-h-[200px] flex-1 overflow-y-auto overscroll-contain">
        {view === "collected" && (inc.length === 0 ? <p className="px-4 py-12 text-center text-[13.5px] text-slate-500">{t("noIncome")}</p> :
          group(inc).map(([d, rows]) => (
            <div key={d}>
              <Day d={d} c={GREEN} total={`+${f$(rows.reduce((a, r) => a + r.amount, 0))}`} />
              {rows.map((r) => {
                const body = (
                  <>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ecfdf5] text-[#047857]"><Ico d={r.kind === "invoice" ? "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" : "M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"} className="h-[18px] w-[18px]" /></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium text-[#0b1f3a]">{r.kind === "invoice" ? t("invoicePay", { n: r.label }) : fx.cat(r.label || "Other")}</span>
                      <span className="block truncate text-[12px] text-slate-500">{[r.kind === "invoice" ? t("paidInvoices") : t("moneyIn"), r.mode ? fx.pay(r.mode) : ""].filter(Boolean).join(" · ")}</span></span>
                    <span className="shrink-0 text-[14px] font-semibold tabular-nums" style={{ color: GREEN }}>+{f$(r.amount)}</span>
                  </>
                );
                return r.href
                  ? <Link key={r.id} prefetch={false} href={r.href} className="flex items-center gap-3 border-t border-slate-100 px-4 py-2.5 transition-colors hover:bg-[#f6fbfa]">{body}</Link>
                  : <div key={r.id} className="flex items-center gap-3 border-t border-slate-100 px-4 py-2.5">{body}</div>;
              })}
            </div>
          )))}
        {view === "costs" && (cos.length === 0 ? <p className="px-4 py-12 text-center text-[13.5px] text-slate-500">{t("noCosts")}</p> :
          group(cos).map(([d, rows]) => (
            <div key={d}>
              <Day d={d} c={RED} total={`-${f$(rows.reduce((a, r) => a + r.amount, 0))}`} />
              {rows.map((r) => {
                const ct = costTypeOf(r.costType);
                return (
                  <div key={r.id} className="flex items-center gap-3 border-t border-slate-100 px-4 py-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: ct.soft, color: ct.color }}><Ico d={ct.icon} className="h-[18px] w-[18px]" /></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium text-[#0b1f3a]">{fx.cat(r.category)}</span>
                      <span className="block truncate text-[12px] text-slate-500"><b className="font-semibold" style={{ color: ct.color }}>{fx.costShort(r.costType)}</b>{[r.vendor, r.job, r.note].filter(Boolean).map((x) => ` · ${x}`).join("")}</span></span>
                    <span className="shrink-0 text-[14px] font-semibold tabular-nums" style={{ color: RED }}>-{f$(r.amount)}</span>
                  </div>
                );
              })}
            </div>
          )))}
        {view === "profit" && <JobList p={p} currency={currency} />}
      </div>
    </FloatModal>
  );
}

// Ganancia por trabajo (cada factura es un trabajo): cobrado − gastos, con su margen
function JobList({ p, currency }: { p: Profit; currency: string }) {
  const t = useTranslations("profit");
  const fx = useFinTx();
  const f$ = (v: number) => fmt(v, currency, fx.tag);
  if (p.jobs.length === 0 && p.unassigned.costs === 0) return <p className="px-4 py-12 text-center text-[13.5px] text-slate-500">{t("emptyJobs")}</p>;
  return (
    <div>
      {p.jobs.map((j) => {
        const m = j.collected > 0 ? Math.round((j.profit / j.collected) * 100) : null;
        const pos = j.profit >= 0;
        return (
          <Link key={j.id} prefetch={false} href={`/dashboard/invoices/${j.id}`} className="flex items-center gap-3 border-t border-slate-100 px-4 py-2.5 transition-colors first:border-t-0 hover:bg-[#f6fbfa]">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-[#0f766e]">{j.number} <span className="font-normal text-slate-400">· {fx.fmtD(j.date)}</span></span>
              <span className="block truncate text-[12px] text-slate-500">
                <span style={{ color: GREEN }}>+{f$(j.collected)}</span>
                {j.material > 0 && <> · {fx.costShort("material")} -{f$(j.material)}</>}
                {j.labor > 0 && <> · {fx.costShort("labor")} -{f$(j.labor)}</>}
                {j.other > 0 && <> · {fx.costShort("other")} -{f$(j.other)}</>}
                {j.costs === 0 && <> · {t("noCostsShort")}</>}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-[14px] font-bold tabular-nums" style={{ color: pos ? GREEN : RED }}>{pos ? "" : "-"}{f$(Math.abs(j.profit))}</span>
              {m !== null && <span className={`text-[11px] font-bold ${pos ? "text-[#047857]" : "text-[#be123c]"}`}>{m}%</span>}
            </span>
          </Link>
        );
      })}
      {p.unassigned.costs > 0 && (
        <div className="flex items-center gap-3 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5">
          <span className="min-w-0 flex-1"><span className="block text-[14px] italic text-slate-500">{t("notTied")}</span>
            <span className="block truncate text-[12px] text-slate-400">{t("notTiedHint")}</span></span>
          <span className="shrink-0 text-[14px] font-semibold tabular-nums" style={{ color: RED }}>-{f$(p.unassigned.costs)}</span>
        </div>
      )}
    </div>
  );
}

// ---------- Perfil del cliente: resumen + ganancia por trabajo ----------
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
      <ProfitSummary p={p} currency={currency} />
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between px-4 py-3">
          <h3 className="text-[14px] font-semibold text-[#0b1f3a]">{t("byJob")}</h3>
          <span className="text-[12px] text-slate-400">{t("eachInvoice")}</span>
        </div>
        <div className="border-t border-slate-100"><JobList p={p} currency={currency} /></div>
      </section>
    </div>
  );
}
