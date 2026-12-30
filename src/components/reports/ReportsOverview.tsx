"use client";

import Link from "next/link";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CollectPeriod, Overview } from "@/lib/payments-report-server";
import { MethodDot, methodColor, useDay, useMethod, usd } from "@/components/reports/PayBits";
import ReportArt from "@/components/jobs/reports/ReportArt";
import { TAB_COLOR, TAB_HREF, TabArt, type ReportTab } from "@/components/jobs/time/TimeTabs";
import SelectMenu from "@/components/ui/SelectMenu";
import ExpensesArt from "@/components/jobs/time/TabArt";

// =====================================================================
// Paso 10i · Resumen de Reportes.
//   Arriba: Cobrado (con filtro: hoy, semana, mes, 3 meses, año) · Por cobrar · Vencido.
//   Luego: últimos pagos, cómo te pagaron y quién no ha pagado.
//   Abajo: cada reporte con su mini reporte (número y barrita). Todo lleva a su pestaña.
// =====================================================================
export type Minis = {
  pnl: { revenue: number; profit: number; margin: number | null; lossJobs: number } | null;
  team: { jobsDone: number; onTimePct: number | null; people: number };
  parts: { units: number; value: number | null };
  hours: { shiftMin: number; siteMin: number };
  labor: number | null;
  mine: { shiftMin: number };
};
const PERIODS: CollectPeriod[] = ["today", "week", "month", "quarter", "year"];
const hrs = (m: number) => `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`;

export default function ReportsOverview({ ov, minis, canMoney, canPay, spent = null }: {
  spent?: number | null; // Paso F.1: gastos del mes (agencias)
  ov: Overview | null; minis: Minis | null; canMoney: boolean; canPay: boolean }) {
  const t = useTranslations("reportsHome");
  const tt = useTranslations("timeTabs");
  const locale = useLocale();
  const label = useMethod();
  const day = useDay();
  const [per, setPer] = useState<CollectPeriod>("month");
  const P = ov?.periods[per];
  const card = "rounded-2xl border border-slate-200 bg-white";
  const maxW = Math.max(1, ...(ov?.weeks.map((w) => w.total) ?? [1]));
  const monthName = new Date().toLocaleDateString(locale === "es" ? "es-US" : "en-US", { month: "long" });

  const mini = (k: ReportTab): { big: string; sub: string; bar?: number; tone?: string } | null => {
    if (k === "payments" && ov) return { big: usd(ov.periods.month.total), sub: t("m.payments", { n: ov.periods.month.count }), tone: "text-[#047857]" };
    if (!minis) return null;
    if (k === "pnl" && minis.pnl) return { big: usd(minis.pnl.profit), sub: minis.pnl.lossJobs ? t("m.pnlLoss", { n: minis.pnl.lossJobs }) : t("m.pnl", { rev: usd(minis.pnl.revenue) }), bar: minis.pnl.margin ?? 0, tone: minis.pnl.profit < 0 ? "text-rose-600" : "text-[#15803d]" };
    if (k === "team") return { big: t("m.jobs", { n: minis.team.jobsDone }), sub: minis.team.onTimePct == null ? t("m.teamPeople", { n: minis.team.people }) : t("m.onTime", { n: minis.team.onTimePct }), bar: minis.team.onTimePct ?? undefined };
    if (k === "parts") return { big: String(minis.parts.units), sub: minis.parts.value ? t("m.partsValue", { v: usd(minis.parts.value) }) : t("m.parts"), tone: minis.parts.units ? "text-[#b45309]" : undefined };
    if (k === "hours") return { big: hrs(minis.hours.shiftMin), sub: t("m.hours", { site: hrs(minis.hours.siteMin) }), bar: minis.hours.shiftMin ? Math.round((minis.hours.siteMin / minis.hours.shiftMin) * 100) : 0 };
    if (k === "pay" && minis.labor != null) return { big: usd(minis.labor), sub: t("m.pay") };
    if (k === "mine") return { big: hrs(minis.mine.shiftMin), sub: t("m.mine") };
    return null;
  };
  const cards: ReportTab[] = [
    ...(canMoney ? ["payments" as ReportTab] : []), ...(canPay ? ["pnl" as ReportTab] : []),
    "team", "parts", "hours", ...(canPay ? ["pay" as ReportTab] : []), "mine",
  ];
  const tabFor = (p: CollectPeriod) => (p === "year" ? "year" : p === "quarter" ? "quarter" : p === "month" ? "month" : "week");

  return (
    <div className="px-3 pb-24 pt-5 lg:px-6 lg:pb-10">
      <div className="mb-4">
        <h1 className="text-[20px] font-semibold tracking-tight text-[#0b1f3a]">{t("title")}</h1>
        <p className="text-[13px] text-slate-500">{t("intro")}</p>
      </div>

      {canMoney && ov && P && (
        <>
          {/* Fila de 4: Cobrado (angosto y alto, barras delgadas) · Por cobrar y Vencido · Cómo te pagaron · Últimos pagos */}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.25fr)]">
            <div className={`${card} flex flex-col p-4`}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2"><ReportArt kind="revenue" size={30} /><span className="text-[14.5px] font-semibold text-[#0b1f3a]">{t("collected")}</span></span>
                <div className="w-36"><SelectMenu ariaLabel={t("collected")} value={per} onChange={(v) => setPer(v as CollectPeriod)} options={PERIODS.map((p) => ({ value: p, label: t(`per.${p}` as never) }))} /></div>
              </div>
              <Link prefetch={false} href={`/dashboard/jobs/reports?tab=payments&p=${tabFor(per)}`} className="mt-3 block">
                <span className="block text-[30px] font-bold leading-none tabular-nums text-[#047857]">{usd(P.total)}</span>
                <span className="mt-1 block text-[12.5px] text-slate-500">{t("k.monthHint", { n: P.count })} · {t(`per.${per}` as never).toLowerCase()}</span>
              </Link>
              {/* Barras delgadas de las últimas 8 semanas (la de esta semana resaltada) */}
              <div className="mt-auto pt-4">
                <div className="relative flex h-24 items-end justify-between border-b border-slate-200 px-1" aria-hidden="true">
                  <span className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-slate-100" />
                  {ov.weeks.map((w, i) => (
                    <span key={w.from} className="group relative flex h-full w-full flex-col items-center justify-end">
                      <span className="w-2.5 origin-bottom rounded-full animate-[bp-bar-up_0.9s_cubic-bezier(.2,.8,.2,1)_both]"
                        style={{ height: `${Math.max(6, (w.total / maxW) * 100)}%`, background: i === 7 ? "linear-gradient(180deg,#34d399,#059669)" : "#cdeedd", animationDelay: `${i * 70}ms` }} />
                      <span className="pointer-events-none absolute -top-6 whitespace-nowrap rounded-md bg-[#0b1f3a] px-1.5 py-0.5 text-[10.5px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">{usd(w.total)}</span>
                    </span>
                  ))}
                </div>
                <div className="mt-1 flex justify-between px-1 text-[10px] text-slate-400">
                  <span>{new Date(`${ov.weeks[0].from}T12:00:00Z`).toLocaleDateString(locale === "es" ? "es-US" : "en-US", { timeZone: "UTC", month: "short", day: "numeric" })}</span>
                  <span>{t("last8")}</span>
                  <span className="font-semibold text-[#047857]">{t("thisWeek")}</span>
                </div>
              </div>
            </div>
            {/* Por cobrar y vencido, una arriba de la otra */}
            <div className="grid gap-3">
              <a href="#owing" className={`${card} flex items-center gap-3 p-4 transition-all hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(15,40,60,0.07)]`}>
                <ReportArt kind="held" size={42} />
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-medium text-slate-500">{t("k.open")}</span>
                  <span className="block text-[24px] font-bold leading-tight tabular-nums text-[#c2410c]">{usd(ov.open.amount)}</span>
                  <span className="block text-[12px] text-slate-500">{t("k.invoices", { n: ov.open.count })}{ov.partialCount ? ` · ${t("partials", { n: ov.partialCount })}` : ""}</span>
                </span>
              </a>
              <a href="#owing" className={`${card} flex items-center gap-3 p-4 transition-all hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(15,40,60,0.07)] ${ov.overdue.amount > 0 ? "border-rose-200 bg-[#fff8f8]" : ""}`}>
                <ReportArt kind="value" size={42} />
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-medium text-slate-500">{t("k.overdue")}</span>
                  <span className={`block text-[24px] font-bold leading-tight tabular-nums ${ov.overdue.amount > 0 ? "text-rose-600" : "text-[#0b1f3a]"}`}>{usd(ov.overdue.amount)}</span>
                  <span className="block text-[12px] text-slate-500">{t("k.invoices", { n: ov.overdue.count })}</span>
                </span>
              </a>
            </div>
            <section className={`${card} p-4`}>
              <h2 className="text-[15px] font-semibold text-[#0b1f3a]">{t("byMethodP", { p: t(`per.${per}` as never).toLowerCase() })}</h2>
              {P.byMethod.length === 0 ? <p className="mt-3 text-[13px] text-slate-500">{t("noRecent")}</p> : (
                <div className="mt-3 flex flex-col items-center gap-4">
                  <Donut parts={P.byMethod.map((m) => ({ k: m.method, v: m.amount, c: methodColor(m.method) }))} total={P.total} />
                  <ul className="w-full min-w-0 space-y-2">
                    {P.byMethod.map((m) => (
                      <li key={m.method} className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="flex min-w-0 items-center gap-2 text-slate-700"><MethodDot method={m.method} /><span className="truncate">{label(m.method)}</span><span className="text-slate-400">· {m.count}</span></span>
                        <b className="tabular-nums">{usd(m.amount)}</b>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {ov.totals.monthFees > 0 && <p className="mt-3 text-[12px] text-slate-500">{t("fees", { v: usd(ov.totals.monthFees) })}</p>}
            </section>
            <section className={`${card} overflow-hidden`}>
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#0b1f3a]"><TabArt k="payments" size={28} />{t("recent")}</h2>
                <Link href="/dashboard/jobs/reports?tab=payments" prefetch={false} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("seeAll")} →</Link>
              </div>
              {ov.pending.length > 0 && (
                <div className="border-b border-amber-100 bg-amber-50/60 px-4 py-2.5">
                  <p className="text-[12.5px] font-semibold text-[#92400e]">{t("pending", { n: ov.pending.length })} · <span className="font-normal">{t("pendingHint")}</span></p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {ov.pending.slice(0, 4).map((p) => (
                      <Link key={p.id} href={`/dashboard/invoices/${p.invoice_id}`} prefetch={false} className="rounded-lg bg-white px-2.5 py-1 text-[12.5px] ring-1 ring-amber-200 hover:ring-amber-400">
                        <b className="font-semibold text-[#0b1f3a]">{p.customer}</b> · {label(p.how)} · <b>{usd(p.amount)}</b>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              {ov.recent.length === 0 ? <p className="px-4 py-8 text-center text-[13.5px] text-slate-500">{t("noRecent")}</p> : (
                <ul className="divide-y divide-slate-100">
                  {ov.recent.slice(0, 5).map((r) => (
                    <li key={r.id}>
                      <Link href={`/dashboard/invoices/${r.invoice_id}`} prefetch={false} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                        <MethodDot method={r.method} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{r.customer}</span>
                          <span className="block truncate text-[12px] text-slate-500">{[day(r.paid_on, ov.today), label(r.method), r.number].filter(Boolean).join(" · ")}</span>
                        </span>
                        <span className="shrink-0 text-[14.5px] font-bold tabular-nums text-[#0b1f3a]">{usd(r.amount)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section id="owing" className={`${card} mt-3 scroll-mt-24 overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#0b1f3a]"><ReportArt kind="held" size={26} />{t("owing")} <span className="font-normal text-slate-400">· {usd(ov.open.amount)}</span></h2>
              <Link href="/dashboard/invoices" prefetch={false} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("allInvoices")} →</Link>
            </div>
            {ov.owing.length === 0 ? <p className="px-4 py-6 text-center text-[13.5px] text-slate-500">{t("noOwing")}</p> : (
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

      {/* Todos los reportes, cada uno con su mini reporte */}
      <h2 className="mt-6 text-[12.5px] font-semibold uppercase tracking-wide text-slate-400">{t("all")}</h2>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {spent != null && (
          <Link href="/dashboard/expenses?range=month" prefetch={false} className={`${card} group order-2 flex flex-col p-4 transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_10px_28px_rgba(15,40,60,0.08)]`}>
            <span className="flex items-center gap-2.5"><ExpensesArt k="expenses" size={36} /><span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold text-[#0b1f3a]">{t("spent")}</span><span className="text-slate-300 transition-transform group-hover:translate-x-0.5">›</span></span>
            <span className="mt-3 block text-[22px] font-bold leading-none tabular-nums text-[#be123c]">{usd(spent)}</span>
            <span className="mt-1 block truncate text-[12px] text-slate-500">{t("spentHint")}</span>
            <span className="mt-auto pt-3 text-[11.5px] capitalize text-slate-400">{t("thisMonth", { m: monthName })}</span>
          </Link>
        )}
        {cards.map((k, ki) => {
          const m = mini(k);
          return (
            <Link key={k} href={TAB_HREF[k]} prefetch={false} style={{ order: ki < 1 ? 1 : 3 }} className={`${card} group flex flex-col p-4 transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_10px_28px_rgba(15,40,60,0.08)]`}>
              <span className="flex items-center gap-2.5">
                <TabArt k={k} size={36} />
                <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold text-[#0b1f3a]">{tt(k)}</span>
                <span className="text-slate-300 transition-transform group-hover:translate-x-0.5">›</span>
              </span>
              {m ? (
                <>
                  <span className={`mt-3 block text-[22px] font-bold leading-none tabular-nums ${m.tone ?? "text-[#0b1f3a]"}`}>{m.big}</span>
                  <span className="mt-1 block truncate text-[12px] text-slate-500">{m.sub}</span>
                  {m.bar != null && <span className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.max(2, Math.min(100, m.bar))}%`, background: TAB_COLOR[k] }} /></span>}
                </>
              ) : <span className="mt-3 block text-[12.5px] leading-snug text-slate-500">{t(`d.${k}` as never)}</span>}
              <span className="mt-auto pt-3 text-[11.5px] capitalize text-slate-400">{t("thisMonth", { m: monthName })}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function Donut({ parts, total }: { parts: { k: string; v: number; c: string }[]; total: number }) {
  const C = 2 * Math.PI * 15;
  let off = 0;
  return (
    <svg viewBox="0 0 36 36" className="h-24 w-24 shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="18" cy="18" r="15" fill="none" stroke="#eef2f6" strokeWidth="5" />
      {parts.map((p) => {
        const len = (p.v / (total || 1)) * C;
        const el = <circle key={p.k} cx="18" cy="18" r="15" fill="none" stroke={p.c} strokeWidth="5" strokeDasharray={`${len} ${C}`} strokeDashoffset={-off} className="transition-all duration-700" />;
        off += len;
        return el;
      })}
    </svg>
  );
}
