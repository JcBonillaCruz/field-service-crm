"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { FinPeriod, FinRange } from "@/lib/finance-period";
import type { Received } from "@/lib/payments-report-server";
import { DollarArt, MethodDot, methodColor, useDay, useMethod, usd } from "@/components/reports/PayBits";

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
  return (
    <div className={`min-h-[calc(100dvh-4rem)] bg-[#f4f6f8] px-3 pb-24 pt-4 lg:px-6 lg:pb-8 lg:pt-5 ${pending ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0d9488] text-white shadow-[0_6px_18px_rgba(13,148,136,0.35)]"><DollarArt /></span>
          <div className="min-w-0">
            <h1 className="text-[19px] font-semibold tracking-tight text-[#0b1f3a] lg:text-[21px]">{t("title")}</h1>
            <p className="text-[13px] text-slate-500">{t("intro")}</p>
          </div>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
          {PERIODS.map((p) => (
            <button key={p} type="button" onClick={() => go(p, today)}
              className={`rounded-lg px-2.5 py-1.5 text-[13px] font-semibold ${range.period === p ? "bg-[#0f766e] text-white" : "text-slate-500 hover:text-[#0b1f3a]"}`}>{t(`p.${p}` as never)}</button>
          ))}
        </div>
        <button type="button" onClick={exportCsv} disabled={!list.length}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-[13.5px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3v9M6.5 8.5 10 12l3.5-3.5M4 15.5h12" /></svg>{t("export")}
        </button>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <button type="button" onClick={() => go(range.period, range.prev)} aria-label={t("prev")} className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">‹</button>
        <span className="min-w-0 truncate text-[15px] font-semibold capitalize text-[#0b1f3a]">{rangeTitle}</span>
        <button type="button" onClick={() => go(range.period, range.next)} aria-label={t("next")} className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">›</button>
        {!range.isCurrent && <button type="button" onClick={() => go(range.period, today)} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("current")}</button>}
      </div>

      {/* Totales */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          [t("k.total"), usd(all), "text-[#0f766e]"],
          [t("k.count"), String(rows.length), "text-[#0b1f3a]"],
          [t("k.fees"), usd(rows.reduce((s, r) => s + r.fee, 0)), "text-rose-600"],
          [t("k.net"), usd(all - rows.reduce((s, r) => s + r.fee, 0)), "text-[#0b1f3a]"],
        ].map(([k, v, c]) => (
          <div key={k} className={`${card} px-4 py-3`}>
            <span className="block text-[12px] font-medium text-slate-500">{k}</span>
            <span className={`mt-0.5 block text-[21px] font-bold tabular-nums ${c}`}>{v}</span>
          </div>
        ))}
      </div>

      {/* Por método: barra apilada + filtros */}
      {methods.length > 0 && (
        <div className={`${card} mt-3 p-4`}>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
            {methods.map((m) => <span key={m.method} style={{ width: `${(m.amount / (all || 1)) * 100}%`, background: methodColor(m.method) }} title={`${label(m.method)} · ${usd(m.amount)}`} />)}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => setOnly("")} className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold ${!only ? "border-[#0f766e] bg-[#eefaf6] text-[#0f766e]" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{t("allMethods")}</button>
            {methods.map((m) => (
              <button key={m.method} type="button" onClick={() => setOnly(only === m.method ? "" : m.method)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-semibold ${only === m.method ? "border-[#0f766e] bg-[#eefaf6] text-[#0b1f3a]" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                <MethodDot method={m.method} />{label(m.method)} <span className="tabular-nums text-slate-500">{usd(m.amount)} · {m.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 flex items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")}
          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[14px] placeholder:text-slate-400 focus:border-[#0f766e] focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15 sm:w-72" />
        {(only || words.length > 0) && <span className="shrink-0 text-[13px] text-slate-500">{t("shown", { n: list.length, total: usd(total) })}</span>}
      </div>

      {!ok ? (
        <div className={`${card} mt-4 px-5 py-10 text-center text-[14px] text-slate-500`}>{t("err")}</div>
      ) : !list.length ? (
        <div className={`${card} mt-4 px-5 py-12 text-center`}>
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400"><DollarArt /></span>
          <p className="mt-3 text-[15px] font-semibold text-[#0b1f3a]">{t("empty")}</p>
          <p className="mt-1 text-[13px] text-slate-500">{t("emptyHint")}</p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {groups.map(([d, items]) => (
            <div key={d} className={`${card} overflow-hidden`}>
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2">
                <span className="text-[13px] font-bold capitalize text-[#0b1f3a]">{day(d, today)}</span>
                <span className="text-[13px] font-semibold tabular-nums text-[#0f766e]">{usd(items.reduce((s, r) => s + r.amount, 0))}</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {items.map((r) => (
                  <li key={r.id}>
                    <Link href={`/dashboard/invoices/${r.invoice_id}`} prefetch={false} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: methodColor(r.method) }}><DollarArt className="h-[18px] w-[18px]" /></span>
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
    </div>
  );
}
