"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { FinPeriod, FinRange } from "@/lib/finance-period";
import type { Received } from "@/lib/payments-report-server";
import { MethodDot, methodColor, useDay, useMethod, usd } from "@/components/reports/PayBits";
import ReportArt, { type ReportArtKind } from "@/components/jobs/reports/ReportArt";
import { TabArt } from "@/components/jobs/time/TimeTabs";
import SelectMenu from "@/components/ui/SelectMenu";
import PeriodPick from "@/components/ui/PeriodPick";

// =====================================================================
// Paso 10h · Reporte de Cobros: cada pago que entró, quién pagó, cuándo, cuánto y cómo.
// Agrupado por día ("Hoy", "Ayer"...), filtro por método y búsqueda, totales y exportar a CSV.
// =====================================================================
const PERIODS: FinPeriod[] = ["week", "month", "quarter", "year"];

export default function PaymentsReport({ rows, range, today, ok }: { rows: Received[]; range: FinRange; today: string; ok: boolean }) {
  const t = useTranslations("collections");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const label = useMethod();
  const day = useDay();
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<string>("");

  const go = (p: FinPeriod, d: string) => start(() => router.push(`/dashboard/jobs/reports?tab=payments&p=${p}&d=${d}`));
  const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale === "es" ? "es-US" : "en-US", { timeZone: "UTC", ...o });
  const rangeTitle = range.period === "year" ? range.from.slice(0, 4)
    : range.period === "month" ? fmt(range.from, { month: "long", year: "numeric" })
    : `${fmt(range.from, { month: "short", day: "numeric" })} – ${fmt(range.to, { month: "short", day: "numeric", year: "numeric" })}`;

  const methods = useMemo(() => {
    const m = new Map<string, { amount: number; count: number }>();
    for (const r of rows) { const v = m.get(r.method) ?? { amount: 0, count: 0 }; v.amount += r.amount; v.count++; m.set(r.method, v); }
    return Array.from(m.entries()).map(([method, v]) => ({ method, ...v })).sort((a, b) => b.amount - a.amount);
  }, [rows]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = rows.filter((r) => (!only || r.method === only) && words.every((w) => `${r.customer} ${r.number} ${label(r.method)} ${r.detail ?? ""}`.toLowerCase().includes(w)));
  const total = list.reduce((s, r) => s + r.amount, 0);
  const fees = list.reduce((s, r) => s + r.fee, 0);
  const all = rows.reduce((s, r) => s + r.amount, 0);
  const groups = useMemo(() => {
    const g = new Map<string, Received[]>();
    for (const r of list) { const a = g.get(r.paid_on) ?? []; a.push(r); g.set(r.paid_on, a); }
    return Array.from(g.entries());
  }, [list]);

  const exportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const head = [t("csv.date"), t("csv.customer"), t("csv.invoice"), t("csv.method"), t("csv.detail"), t("csv.amount"), t("csv.fee"), t("csv.net")];
    const body = list.map((r) => [r.paid_on, r.customer, r.number, label(r.method), r.detail ?? "", r.amount.toFixed(2), r.fee.toFixed(2), (r.amount - r.fee).toFixed(2)]);
    const csv = [head, ...body].map((l) => l.map(esc).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
    a.download = `cobros-${range.from}-${range.to}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  const card = "rounded-2xl border border-slate-200 bg-white";
  const allFees = rows.reduce((s, r) => s + r.fee, 0);
  const kpi = (art: ReportArtKind, title: string, value: string, hint: string, tone = "text-[#0b1f3a]") => (
    <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(15,40,60,0.08)]">
      <ReportArt kind={art} size={44} />
      <span className="min-w-0">
        <span className="block truncate text-[12px] font-medium text-slate-500">{title}</span>
        <span className={`block text-[20px] font-semibold leading-tight tabular-nums ${tone}`}>{value}</span>
        <span className="block truncate text-[11.5px] text-slate-400">{hint}</span>
      </span>
    </div>
  );
  return (
    <div className={`px-3 pb-24 pt-5 lg:px-6 lg:pb-10 ${pending ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto flex min-w-0 items-center gap-3">
          <TabArt k="payments" size={44} />
          <div className="min-w-0">
            <h1 className="text-[20px] font-semibold tracking-tight text-[#0b1f3a]">{t("title")}</h1>
            <p className="text-[13px] text-slate-500">{t("intro")}</p>
          </div>
        </div>
        <div className="w-40"><SelectMenu ariaLabel={t("periodLabel")} value={range.period} onChange={(v) => go(v as FinPeriod, today)} options={PERIODS.map((p) => ({ value: p, label: t(`p.${p}` as never) }))} /></div>
        <button type="button" onClick={exportCsv} disabled={!list.length}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-[13.5px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3v9M6.5 8.5 10 12l3.5-3.5M4 15.5h12" /></svg>{t("export")}
        </button>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={() => go(range.period, range.prev)} aria-label={t("prev")} className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">‹</button>
        <PeriodPick period={range.period} from={range.from} to={range.to} today={today} label={rangeTitle} periods={PERIODS} weekStartsOn={range.weekStartsOn} onPick={go} className="border border-slate-200 bg-white" />
        <button type="button" onClick={() => go(range.period, range.next)} aria-label={t("next")} className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">›</button>
        {!range.isCurrent && <button type="button" onClick={() => go(range.period, today)} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("current")}</button>}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpi("revenue", t("k.total"), usd(all), t("kh.total", { n: rows.length }), "text-[#047857]")}
        {kpi("done", t("k.count"), String(rows.length), t("kh.count", { n: new Set(rows.map((r) => r.customer)).size }))}
        {kpi("value", t("k.fees"), usd(allFees), t("kh.fees"), allFees > 0 ? "text-[#be123c]" : "text-[#0b1f3a]")}
        {kpi("profit", t("k.net"), usd(all - allFees), t("kh.net"))}
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <section className={`${card} p-4`}>
          <h2 className="text-[15px] font-semibold text-[#0b1f3a]">{t("howPaid")}</h2>
          {!methods.length ? <p className="mt-3 text-[13px] text-slate-500">{t("empty")}</p> : (
            <div className="mt-3 flex items-center gap-4">
              <svg viewBox="0 0 36 36" className="h-24 w-24 shrink-0 -rotate-90" aria-hidden="true">
                <circle cx="18" cy="18" r="15" fill="none" stroke="#eef2f6" strokeWidth="5" />
                {(() => { const C = 2 * Math.PI * 15; let off = 0; return methods.map((m) => { const len = (m.amount / (all || 1)) * C; const el = <circle key={m.method} cx="18" cy="18" r="15" fill="none" stroke={methodColor(m.method)} strokeWidth="5" strokeDasharray={`${len} ${C}`} strokeDashoffset={-off} className="transition-all duration-700" />; off += len; return el; }); })()}
              </svg>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <button type="button" onClick={() => setOnly("")} className={`flex items-center justify-between rounded-lg px-2 py-1.5 text-[13px] ${!only ? "bg-[#eefaf6] font-semibold text-[#0b1f3a]" : "text-slate-600 hover:bg-slate-50"}`}><span>{t("allMethods")}</span><b className="tabular-nums">{usd(all)}</b></button>
                {methods.map((m) => (
                  <button key={m.method} type="button" onClick={() => setOnly(only === m.method ? "" : m.method)}
                    className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[13px] ${only === m.method ? "bg-[#eefaf6] font-semibold text-[#0b1f3a]" : "text-slate-600 hover:bg-slate-50"}`}>
                    <span className="flex min-w-0 items-center gap-2"><MethodDot method={m.method} /><span className="truncate">{label(m.method)}</span><span className="text-slate-400">· {m.count}</span></span>
                    <b className="tabular-nums">{usd(m.amount)}</b>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className={`${card} overflow-hidden`}>
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3">
            <h2 className="mr-auto text-[15px] font-semibold text-[#0b1f3a]">{t("list")}</h2>
            {(only || words.length > 0) && <span className="text-[12.5px] text-slate-500">{t("shown", { n: list.length, total: usd(total) })}</span>}
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")}
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13.5px] placeholder:text-slate-400 focus:border-[#0f766e] focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15 sm:w-64" />
          </div>
      {!ok ? (
        <div className="px-5 py-10 text-center text-[14px] text-slate-500">{t("err")}</div>
      ) : !list.length ? (
        <div className="px-5 py-12 text-center">
          <span className="mx-auto inline-flex"><ReportArt kind="revenue" size={52} /></span>
          <p className="mt-3 text-[15px] font-semibold text-[#0b1f3a]">{t("empty")}</p>
          <p className="mt-1 text-[13px] text-slate-500">{t("emptyHint")}</p>
        </div>
      ) : (
        <div>
          {groups.map(([d, items]) => (
            <div key={d}>
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2">
                <span className="text-[13px] font-bold capitalize text-[#0b1f3a]">{day(d, today)}</span>
                <span className="text-[13px] font-semibold tabular-nums text-[#0f766e]">{usd(items.reduce((s, r) => s + r.amount, 0))}</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {items.map((r) => (
                  <li key={r.id}>
                    <Link href={`/dashboard/invoices/${r.invoice_id}`} prefetch={false} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold" style={{ background: `${methodColor(r.method)}1a`, color: methodColor(r.method) }}>{(r.customer || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{r.customer || t("noCustomer")}</span>
                        <span className="block truncate text-[12.5px] text-slate-500">{[r.number, label(r.method), r.detail].filter(Boolean).join(" · ")}{r.refunded > 0 ? ` · ${t("refunded", { v: usd(r.refunded) })}` : ""}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[15px] font-bold tabular-nums text-[#0b1f3a]">{usd(r.amount)}</span>
                        {r.fee > 0 && <span className="block text-[11.5px] tabular-nums text-slate-400">{t("feeShort", { v: usd(r.fee) })}</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
        </section>
      </div>
    </div>
  );
}
