"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { Overview } from "@/lib/payments-report-server";
import { DollarArt, MethodDot, methodColor, useDay, useMethod, usd } from "@/components/reports/PayBits";

// =====================================================================
// Paso 10h · Resumen de Reportes: lo primero que ves al entrar.
//   Arriba: cuánto entró hoy, esta semana y este mes, lo que falta cobrar y lo vencido.
//   Al centro: los últimos pagos (quién, cuándo, cómo) y los avisos "ya pagué" por registrar.
//   Abajo: una tarjeta por cada reporte (Ganancias y pérdidas primero).
// =====================================================================
type Card = { key: string; href: string; color: string; icon: string };
const CARDS: Card[] = [
  { key: "payments", href: "/dashboard/jobs/reports?tab=payments", color: "#0d9488", icon: "M12 2.5v19M16.6 6.6c-.6-1.6-2.4-2.6-4.6-2.6-2.6 0-4.6 1.3-4.6 3.4 0 4.8 9.4 2.5 9.4 7.4 0 2.1-2.1 3.5-4.8 3.5-2.4 0-4.4-1.1-5-2.9" },
  { key: "pnl", href: "/dashboard/jobs/reports?tab=pnl", color: "#16a34a", icon: "M4 19V5M4 19h16M8 15l3.5-4 3 3L20 7" },
  { key: "team", href: "/dashboard/jobs/reports?tab=team", color: "#2563eb", icon: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 19a5.5 5.5 0 0 1 11 0M10.5 19a5.5 5.5 0 0 1 11 0" },
  { key: "parts", href: "/dashboard/jobs/reports?tab=parts", color: "#d97706", icon: "M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9" },
  { key: "hours", href: "/dashboard/jobs/timesheets", color: "#7c3aed", icon: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" },
  { key: "pay", href: "/dashboard/jobs/timesheets?tab=pay", color: "#db2777", icon: "M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v4M18 10v4" },
  { key: "mine", href: "/dashboard/jobs/my-timesheet", color: "#475569", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" },
];

export default function ReportsOverview({ ov, canMoney, canPay }: { ov: Overview | null; canMoney: boolean; canPay: boolean }) {
  const t = useTranslations("reportsHome");
  const tt = useTranslations("timeTabs");
  const locale = useLocale();
  const label = useMethod();
  const day = useDay();
  const card = "rounded-2xl border border-slate-200 bg-white";
  const cards = CARDS.filter((c) => (c.key === "pnl" || c.key === "pay" ? canPay : c.key === "payments" ? canMoney : true));
  const monthName = ov ? new Date(`${ov.monthFrom}T12:00:00Z`).toLocaleDateString(locale === "es" ? "es-US" : "en-US", { timeZone: "UTC", month: "long" }) : "";
  const maxM = Math.max(1, ...(ov?.byMethod.map((m) => m.amount) ?? [1]));

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#f4f6f8] px-3 pb-24 pt-4 lg:px-6 lg:pb-8 lg:pt-5">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0f766e] text-white shadow-[0_6px_18px_rgba(15,118,110,0.3)]">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4v16h16M8.5 16v-4M12.5 16V8M16.5 16v-6" /></svg>
        </span>
        <div className="min-w-0">
          <h1 className="text-[19px] font-semibold tracking-tight text-[#0b1f3a] lg:text-[21px]">{t("title")}</h1>
          <p className="text-[13px] text-slate-500">{t("intro")}</p>
        </div>
      </div>

      {canMoney && ov && (
        <>
          {/* Dinero que entró */}
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              { k: t("k.today"), v: usd(ov.totals.today), c: "text-[#0f766e]", href: "/dashboard/jobs/reports?tab=payments&p=week" },
              { k: t("k.week"), v: usd(ov.totals.week), c: "text-[#0b1f3a]", href: "/dashboard/jobs/reports?tab=payments&p=week" },
              { k: t("k.month", { m: monthName }), v: usd(ov.totals.month), c: "text-[#0b1f3a]", hint: t("k.monthHint", { n: ov.totals.monthCount }), href: "/dashboard/jobs/reports?tab=payments&p=month" },
              { k: t("k.open"), v: usd(ov.open.amount), c: "text-[#0b1f3a]", hint: t("k.invoices", { n: ov.open.count }), href: "/dashboard/invoices" },
              { k: t("k.overdue"), v: usd(ov.overdue.amount), c: ov.overdue.amount > 0 ? "text-rose-600" : "text-[#0b1f3a]", hint: t("k.invoices", { n: ov.overdue.count }), href: "/dashboard/invoices" },
            ].map((x) => (
              <Link key={x.k} href={x.href} prefetch={false} className={`${card} px-4 py-3 transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(15,40,60,0.08)]`}>
                <span className="block truncate text-[12px] font-medium capitalize text-slate-500">{x.k}</span>
                <span className={`mt-0.5 block text-[21px] font-bold tabular-nums ${x.c}`}>{x.v}</span>
                {x.hint && <span className="block text-[11.5px] text-slate-400">{x.hint}</span>}
              </Link>
            ))}
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-[1.6fr_1fr]">
            {/* Últimos pagos */}
            <section className={`${card} overflow-hidden`}>
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#0b1f3a]"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0d9488] text-white"><DollarArt className="h-4 w-4" /></span>{t("recent")}</h2>
                <Link href="/dashboard/jobs/reports?tab=payments" prefetch={false} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("seeAll")} →</Link>
              </div>
              {ov.recent.length === 0 ? <p className="px-4 py-8 text-center text-[13.5px] text-slate-500">{t("noRecent")}</p> : (
                <ul className="divide-y divide-slate-100">
                  {ov.recent.map((r) => (
                    <li key={r.id}>
                      <Link href={`/dashboard/invoices/${r.invoice_id}`} prefetch={false} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                        <MethodDot method={r.method} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{r.customer}</span>
                          <span className="block truncate text-[12px] capitalize text-slate-500">{[day(r.paid_on, ov.today), label(r.method), r.number].filter(Boolean).join(" · ")}</span>
                        </span>
                        <span className="shrink-0 text-[14.5px] font-bold tabular-nums text-[#0b1f3a]">{usd(r.amount)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="space-y-3">
              {/* Avisos "ya pagué" por registrar */}
              {ov.pending.length > 0 && (
                <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <h2 className="text-[14px] font-semibold text-[#7c2d12]">{t("pending", { n: ov.pending.length })}</h2>
                  <p className="text-[12.5px] text-amber-800">{t("pendingHint")}</p>
                  <ul className="mt-2 space-y-1.5">
                    {ov.pending.slice(0, 5).map((p) => (
                      <li key={p.id}>
                        <Link href={`/dashboard/invoices/${p.invoice_id}`} prefetch={false} className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-amber-200 hover:ring-amber-400">
                          <span className="min-w-0 truncate text-[13.5px] font-semibold text-[#0b1f3a]">{p.customer} <span className="font-normal text-slate-500">· {label(p.how)}</span></span>
                          <span className="shrink-0 text-[13.5px] font-bold tabular-nums">{usd(p.amount)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {/* Por método este mes */}
              <section className={`${card} p-4`}>
                <h2 className="text-[14px] font-semibold capitalize text-[#0b1f3a]">{t("byMethod", { m: monthName })}</h2>
                {ov.byMethod.length === 0 ? <p className="mt-2 text-[13px] text-slate-500">{t("noRecent")}</p> : (
                  <ul className="mt-3 space-y-2.5">
                    {ov.byMethod.map((m) => (
                      <li key={m.method}>
                        <div className="flex items-center justify-between text-[13px]"><span className="flex items-center gap-2 font-medium text-slate-700"><MethodDot method={m.method} />{label(m.method)} <span className="text-slate-400">· {m.count}</span></span><span className="font-semibold tabular-nums">{usd(m.amount)}</span></div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${(m.amount / maxM) * 100}%`, background: methodColor(m.method) }} /></div>
                      </li>
                    ))}
                  </ul>
                )}
                {ov.totals.monthFees > 0 && <p className="mt-3 text-[12px] text-slate-500">{t("fees", { v: usd(ov.totals.monthFees) })}</p>}
              </section>
            </div>
          </div>
          {/* Quién no ha pagado: vencidas primero; pagos parciales muestran lo pagado y lo que falta */}
          <section id="owing" className={`${card} mt-3 scroll-mt-24 overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <h2 className="text-[15px] font-semibold text-[#0b1f3a]">{t("owing")} <span className="font-normal text-slate-400">· {usd(ov.open.amount)}</span></h2>
              <Link href="/dashboard/invoices" prefetch={false} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("allInvoices")} →</Link>
            </div>
            {ov.owing.length === 0 ? <p className="px-4 py-8 text-center text-[13.5px] text-slate-500">{t("noOwing")}</p> : (
              <ul className="divide-y divide-slate-100">
                {ov.owing.map((o) => (
                  <li key={o.id}>
                    <Link href={`/dashboard/invoices/${o.id}`} prefetch={false} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${o.overdue ? "bg-rose-500" : o.paid > 0 ? "bg-amber-500" : "bg-slate-300"}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{o.customer} <span className="font-normal text-slate-400">· {o.number}</span></span>
                        <span className="block truncate text-[12px] text-slate-500">
                          {o.paid > 0 ? t("partialRow", { paid: usd(o.paid), total: usd(o.total) }) : t("unpaidRow", { total: usd(o.total) })}
                          {o.due ? ` · ${o.overdue ? t("overdueSince", { d: day(o.due, ov.today) }) : t("dueOn", { d: day(o.due, ov.today) })}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className={`block text-[14.5px] font-bold tabular-nums ${o.overdue ? "text-rose-600" : "text-[#0b1f3a]"}`}>{usd(o.balance)}</span>
                        <span className="block text-[11px] text-slate-400">{t("owes")}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {/* Todos los reportes */}
      <h2 className="mt-6 text-[13px] font-semibold uppercase tracking-wide text-slate-400">{t("all")}</h2>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <Link key={c.key} href={c.href} prefetch={false} className={`${card} group flex items-start gap-3 p-4 transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_10px_28px_rgba(15,40,60,0.08)]`}>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white transition-transform group-hover:scale-105" style={{ background: c.color }}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={c.icon} /></svg>
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-[#0b1f3a]">{tt(c.key as never)}</span>
              <span className="mt-0.5 block text-[12.5px] leading-snug text-slate-500">{t(`d.${c.key}` as never)}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
