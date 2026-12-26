"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useJobsTx } from "@/i18n/useJobsTx";
import type { TradeReportData } from "@/lib/trade-report-server";
import { intlTag } from "@/i18n/config";

// =====================================================================
// Paso M.1 · Reporte de trabajos (Plomería y oficios nuevos), arriba del Resumen de Reportes:
//   Cobrado (azul marino) · Gastos (rojo) · Ganancia (verde), últimos 6 meses (barras), de dónde vino,
//   cómo va el servicio (anillos), por tipo de trabajo (anillo), ventas por hacer y por técnico.
// Todo se toca y lleva al reporte o al trabajo exacto.
// =====================================================================
const NAVY = "#0b1f3a", RED = "#dc2626", GREEN = "#16a34a";
const TYPE_COLORS = ["#2563eb", "#0891b2", "#e8713a", "#7c3aed", "#94a3b8"]; // orden fijo; lo demás va en "Otros"
const card = "rounded-2xl border border-slate-200 bg-white p-4 lg:p-5";

export default function TradeReport({ data }: { data: TradeReportData }) {
  const t = useTranslations("tradeReport");
  const { usd } = useJobsTx();
  const locale = t("locale");
  const money0 = (v: number) => new Intl.NumberFormat(intlTag(locale), { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(v || 0);
  const [openOpp, setOpenOpp] = useState<string | null>(null);
  const c = data.current;
  const change = data.previous && data.previous.revenue > 0 ? Math.round(((c.revenue - data.previous.revenue) / data.previous.revenue) * 100) : null;
  const monthName = (iso: string, style: "long" | "short" = "long") => new Date(iso).toLocaleDateString(locale, { month: style });
  const curMonth = data.months[5];

  // Barras: cobrado y ganancia por mes (una sola escala)
  const maxBar = Math.max(1, ...data.months.map((m) => Math.max(m.revenue, m.profit)));
  // Anillo por tipo: 4 tipos con más trabajos + "Otros"
  const types = [...data.byType].sort((a, b) => b.jobs - a.jobs);
  const top = types.slice(0, 4), rest = types.slice(4).reduce((a, x) => a + x.jobs, 0);
  const slices = [...top.map((x) => ({ name: x.name, jobs: x.jobs })), ...(rest ? [{ name: t("others"), jobs: rest }] : [])];
  const totalJobs = slices.reduce((a, x) => a + x.jobs, 0);

  const big = (label: string, value: string, color: string, hint: string, href: string) => (
    <Link prefetch={false} href={href} className={`${card} block transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(15,40,60,0.08)]`}>
      <p className="text-[13px] font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-[24px] font-bold tabular-nums leading-tight lg:text-[28px]" style={{ color }}>{value}</p>
      <p className="mt-0.5 text-[12px] text-slate-400">{hint}</p>
    </Link>
  );
  const ring = (pct: number | null, label: string) => {
    const r = 26, len = 2 * Math.PI * r, v = pct ?? 0;
    return (
      <div className="flex flex-col items-center">
        <svg viewBox="0 0 64 64" className="h-16 w-16" role="img" aria-label={`${label}: ${pct ?? "—"}%`}>
          <circle cx="32" cy="32" r={r} fill="none" stroke="#e8edf2" strokeWidth="7" />
          <circle cx="32" cy="32" r={r} fill="none" stroke={NAVY} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(v / 100) * len} ${len}`} transform="rotate(-90 32 32)" />
          <text x="32" y="36" textAnchor="middle" className="fill-[#0b1f3a] text-[13px] font-bold">{pct === null ? "—" : `${pct}%`}</text>
        </svg>
        <span className="mt-1 text-center text-[12px] text-slate-500">{label}</span>
      </div>
    );
  };

  let acc = 0;
  const R = 46, LEN = 2 * Math.PI * R;
  return (
    <section className="px-3 pt-4 lg:px-6">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-[17px] font-semibold text-[#0b1f3a]">{t("title")}</h2>
        <span className="text-[13px] text-slate-500">{t("sub", { month: `${monthName(curMonth.from)} ${new Date(curMonth.from).getFullYear()}`, prev: monthName(data.months[4].from) })}</span>
      </div>

      {/* Cobrado · Gastos · Ganancia */}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {big(t("collected"), money0(c.revenue), NAVY, change === null ? t("jobsDone", { n: c.jobs }) : t("vsPrev", { pct: `${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}%`, prev: monthName(data.months[4].from, "short") }), "/dashboard/jobs/reports?tab=pnl")}
        {big(t("expenses"), money0(c.costs), RED, t("expensesHint"), "/dashboard/jobs/reports?tab=pnl")}
        {big(t("profit"), money0(c.profit), c.profit < 0 ? RED : GREEN, c.margin === null ? "—" : t("margin", { n: c.margin }), "/dashboard/jobs/reports?tab=pnl")}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* Últimos 6 meses */}
        <div className={`${card} lg:col-span-2`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[14px] font-semibold text-[#0b1f3a]">{t("last6")}</p>
            <span className="flex items-center gap-3 text-[12px] text-slate-500">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: NAVY }} />{t("collected")}</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: GREEN }} />{t("profit")}</span>
            </span>
          </div>
          <div className="mt-3 flex h-40 items-end gap-3 border-b border-slate-200 px-1">
            {data.months.map((m) => (
              <div key={m.key} className="group relative flex h-full min-w-0 flex-1 items-end justify-center gap-[2px]">
                <span className="w-1/3 max-w-[18px] rounded-t bp-bar" style={{ height: `${(m.revenue / maxBar) * 100}%`, background: NAVY, minHeight: m.revenue ? 2 : 0 }} />
                <span className="w-1/3 max-w-[18px] rounded-t bp-bar" style={{ height: `${(Math.max(0, m.profit) / maxBar) * 100}%`, background: GREEN, minHeight: m.profit > 0 ? 2 : 0 }} />
                {/* Al pasar el mouse: los números del mes */}
                <span className="pointer-events-none absolute bottom-full mb-1 hidden whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] shadow-md group-hover:block">
                  <b className="block text-[#0b1f3a]">{monthName(m.from)}</b>
                  <span className="block text-slate-600">{t("collected")}: {money0(m.revenue)}</span>
                  <span className="block text-slate-600">{t("expenses")}: {money0(m.costs)}</span>
                  <span className="block text-slate-600">{t("profit")}: {money0(m.profit)}</span>
                </span>
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-3 px-1">{data.months.map((m) => <span key={m.key} className="flex-1 text-center text-[11.5px] capitalize text-slate-400">{monthName(m.from, "short")}</span>)}</div>
        </div>

        {/* De dónde vino */}
        <div className={card}>
          <p className="text-[14px] font-semibold text-[#0b1f3a]">{t("fromWhere")}</p>
          {data.byType.length === 0 ? <p className="mt-3 text-[13px] text-slate-400">{t("none")}</p> : (
            <ul className="mt-2 divide-y divide-slate-100">
              {data.byType.slice(0, 6).map((x) => (
                <li key={x.name}><Link prefetch={false} href="/dashboard/jobs/reports?tab=pnl" className="flex items-baseline justify-between gap-2 py-1.5 text-[13px] hover:text-[#0b1f3a]">
                  <span className="min-w-0 truncate text-slate-600">{x.name} · {x.jobs}</span><span className="font-semibold tabular-nums" style={{ color: NAVY }}>{money0(x.revenue)}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* Cómo va el servicio */}
        <Link prefetch={false} href="/dashboard/jobs/reports?tab=team" className={`${card} block transition-shadow hover:shadow-[0_8px_20px_rgba(15,40,60,0.08)]`}>
          <p className="text-[14px] font-semibold text-[#0b1f3a]">{t("service")}</p>
          <div className="mt-3 flex justify-around">{ring(data.service.onTimePct, t("onTime"))}{ring(data.service.firstVisitPct, t("firstVisit"))}</div>
          <p className="mt-3 text-center text-[12.5px] text-slate-500">
            {t("jobsAvg", { n: data.service.jobsDone, avg: data.service.avgTicket === null ? "—" : usd(data.service.avgTicket) })} · {t("callbacks", { n: data.service.callbacks })}
          </p>
        </Link>

        {/* Por tipo de trabajo */}
        <div className={card}>
          <p className="text-[14px] font-semibold text-[#0b1f3a]">{t("byType")}</p>
          {totalJobs === 0 ? <p className="mt-3 text-[13px] text-slate-400">{t("none")}</p> : (
            <div className="mt-2 flex items-center gap-4">
              <svg viewBox="0 0 120 120" className="h-28 w-28 shrink-0" role="img" aria-label={t("byType")}>
                {slices.map((s, i) => {
                  const frac = s.jobs / totalJobs, dash = Math.max(0, frac * LEN - 2), off = acc; acc += frac * LEN;
                  return <circle key={s.name} cx="60" cy="60" r={R} fill="none" stroke={TYPE_COLORS[i]} strokeWidth="16" strokeDasharray={`${dash} ${LEN}`} strokeDashoffset={-off} transform="rotate(-90 60 60)"><title>{`${s.name}: ${s.jobs}`}</title></circle>;
                })}
                <text x="60" y="58" textAnchor="middle" className="fill-[#0b1f3a] text-[20px] font-bold">{totalJobs}</text>
                <text x="60" y="74" textAnchor="middle" className="fill-slate-400 text-[11px]">{t("jobs")}</text>
              </svg>
              <ul className="min-w-0 flex-1 space-y-1">
                {slices.map((s, i) => (
                  <li key={s.name} className="flex items-center gap-2 text-[12.5px]"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: TYPE_COLORS[i] }} /><span className="min-w-0 flex-1 truncate text-slate-600">{s.name}</span><span className="font-semibold tabular-nums text-[#0b1f3a]">{s.jobs}</span></li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Ventas por hacer (lo que encontraron los formularios) */}
        <div className={card}>
          <p className="text-[14px] font-semibold text-[#0b1f3a]">{t("toSell")}</p>
          {data.opportunities.length === 0 ? <p className="mt-3 text-[13px] text-slate-400">{t("noSales")}</p> : (
            <ul className="mt-2 divide-y divide-slate-100">
              {data.opportunities.map((o) => (
                <li key={o.key}>
                  <button type="button" onClick={() => setOpenOpp(openOpp === o.key ? null : o.key)} aria-expanded={openOpp === o.key} className="flex w-full items-center justify-between gap-2 py-2 text-left text-[13px]">
                    <span className="text-slate-700">{t(`opp.${o.key}`)}</span>
                    <span className="flex items-center gap-1.5 font-semibold tabular-nums text-[#0b1f3a]">{o.jobs.length}
                      <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 text-slate-400 transition-transform ${openOpp === o.key ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 8 5 5 5-5" /></svg>
                    </span>
                  </button>
                  {openOpp === o.key && (
                    <ul className="mb-2 max-h-48 space-y-0.5 overflow-y-auto">
                      {o.jobs.map((j) => <li key={j.job_id}><Link prefetch={false} href={`/dashboard/jobs/${j.job_id}`} className="flex justify-between gap-2 rounded-lg px-2 py-1 text-[12.5px] hover:bg-slate-50"><span className="truncate text-[#0b1f3a]">{j.customer}</span><span className="shrink-0 text-slate-400">{j.number}</span></Link></li>)}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Por técnico */}
      {data.byPerson.length > 0 && (
        <div className={`${card} mt-3`}>
          <p className="text-[14px] font-semibold text-[#0b1f3a]">{t("byPerson")}</p>
          <ul className="mt-2 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
            {data.byPerson.map((p) => (
              <li key={p.user_id}><Link prefetch={false} href="/dashboard/jobs/reports?tab=team" className="flex items-baseline justify-between gap-2 border-b border-slate-100 py-2 text-[13px] hover:bg-slate-50">
                <span className="min-w-0"><span className="block truncate font-semibold text-[#0b1f3a]">{p.name}</span><span className="block text-[12px] text-slate-400">{t("personLine", { n: p.jobs, pct: p.onTimePct ?? "—" })}</span></span>
                <span className="font-semibold tabular-nums" style={{ color: NAVY }}>{money0(p.revenue)}</span>
              </Link></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
