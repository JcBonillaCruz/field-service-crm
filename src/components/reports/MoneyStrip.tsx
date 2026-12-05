"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { Overview } from "@/lib/payments-report-server";
import { DollarArt, MethodDot, useDay, useMethod, usd } from "@/components/reports/PayBits";

// =====================================================================
// Paso 10h · Cobros en los paneles (Trabajos y Finanzas): lo que entró hoy/semana, lo que falta cobrar,
// los últimos pagos y los clientes que dicen que ya pagaron. Todo se puede tocar y lleva a su lugar.
// Se refresca solo cuando entra un pago (escucha el aviso de pago) y cada minuto.
// =====================================================================
export default function MoneyStrip({ className = "" }: { className?: string }) {
  const t = useTranslations("moneyStrip");
  const label = useMethod();
  const day = useDay();
  const [ov, setOv] = useState<Overview | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/reports/money", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((r) => { if (live && r && !r.error) setOv(r as Overview); }).catch(() => null);
    load();
    const iv = setInterval(load, 60000);
    const onShow = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { live = false; clearInterval(iv); document.removeEventListener("visibilitychange", onShow); };
  }, []);
  if (!ov) return null;

  const tile = "flex min-w-0 flex-col rounded-xl px-3 py-2.5 transition-colors hover:bg-slate-50";
  const recent = ov.recent.slice(0, 4);
  return (
    <section aria-label={t("title")} className={`overflow-hidden rounded-2xl border border-slate-200 bg-white ${className}`}>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3 lg:px-5">
        <Link prefetch={false} href="/dashboard/jobs/reports?tab=payments" className="group mr-auto flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-[0_6px_16px_rgba(5,150,105,0.35)]"><DollarArt className="h-5 w-5" /></span>
          <span><span className="block text-[16px] font-semibold leading-tight text-[#0b1f3a] group-hover:text-[#0f766e]">{t("title")}</span>
            <span className="block text-[12.5px] text-slate-500">{t("sub")}</span></span>
        </Link>
        <Link prefetch={false} href="/dashboard/jobs/reports" className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("reports")} →</Link>
      </div>

      <div className="grid grid-cols-2 gap-1 p-2 md:grid-cols-4 lg:px-3">
        <Link prefetch={false} href="/dashboard/jobs/reports?tab=payments&p=week" className={tile}>
          <span className="text-[12px] font-medium text-slate-500">{t("today")}</span>
          <span className="text-[20px] font-bold tabular-nums text-emerald-700">{usd(ov.totals.today)}</span>
        </Link>
        <Link prefetch={false} href="/dashboard/jobs/reports?tab=payments&p=week" className={tile}>
          <span className="text-[12px] font-medium text-slate-500">{t("week")}</span>
          <span className="text-[20px] font-bold tabular-nums text-[#0b1f3a]">{usd(ov.totals.week)}</span>
        </Link>
        <Link prefetch={false} href="/dashboard/jobs/reports#owing" className={tile}>
          <span className="text-[12px] font-medium text-slate-500">{t("open")}</span>
          <span className="text-[20px] font-bold tabular-nums text-[#0b1f3a]">{usd(ov.open.amount)}</span>
          <span className="text-[11.5px] text-slate-400">{t("invoices", { n: ov.open.count })}{ov.partialCount ? ` · ${t("partial", { n: ov.partialCount })}` : ""}</span>
        </Link>
        <Link prefetch={false} href="/dashboard/jobs/reports#owing" className={tile}>
          <span className="text-[12px] font-medium text-slate-500">{t("overdue")}</span>
          <span className={`text-[20px] font-bold tabular-nums ${ov.overdue.amount > 0 ? "text-rose-600" : "text-[#0b1f3a]"}`}>{usd(ov.overdue.amount)}</span>
          <span className="text-[11.5px] text-slate-400">{t("invoices", { n: ov.overdue.count })}</span>
        </Link>
      </div>

      {(ov.pending.length > 0 || recent.length > 0) && (
        <div className="grid gap-2 border-t border-slate-100 p-2 lg:grid-cols-2 lg:px-3">
          {ov.pending.length > 0 && (
            <div className="rounded-xl bg-amber-50 p-2.5 ring-1 ring-amber-200">
              <p className="px-1 text-[12.5px] font-semibold text-[#7c2d12]">{t("pending", { n: ov.pending.length })}</p>
              {ov.pending.slice(0, 3).map((p) => (
                <Link key={p.id} prefetch={false} href={`/dashboard/invoices/${p.invoice_id}`} className="mt-1 flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[13px] hover:ring-1 hover:ring-amber-300">
                  <span className="min-w-0 truncate font-semibold text-[#0b1f3a]">{p.customer} <span className="font-normal text-slate-500">· {label(p.how)}</span></span>
                  <span className="shrink-0 font-bold tabular-nums">{usd(p.amount)}</span>
                </Link>
              ))}
            </div>
          )}
          {recent.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {recent.map((r) => (
                <li key={r.id}>
                  <Link prefetch={false} href={`/dashboard/invoices/${r.invoice_id}`} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                    <MethodDot method={r.method} />
                    <span className="min-w-0 flex-1 truncate text-[13px]"><span className="font-semibold text-[#0b1f3a]">{r.customer}</span> <span className="capitalize text-slate-500">· {day(r.paid_on, ov.today)} · {label(r.method)}</span></span>
                    <span className="shrink-0 text-[13.5px] font-bold tabular-nums">{usd(r.amount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
