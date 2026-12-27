"use client";

import Link from "next/link";
import { onLive } from "@/lib/live";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { type Overview, loadOverview } from "@/lib/payments-report-server";
import { dayKeyIn, safeTz } from "@/lib/finance-period";
import { createClient } from "@/lib/supabase/client";
import { CoinArt, MethodDot, useDay, useMethod, usd } from "@/components/reports/PayBits";

// =====================================================================
// Paso 10h · Cobros en los paneles (Trabajos y Finanzas): lo que entró hoy/semana, lo que falta cobrar,
// los últimos pagos y los clientes que dicen que ya pagaron. Todo se puede tocar y lleva a su lugar.
// Se refresca solo cuando entra un pago (escucha el aviso de pago) y cada minuto.
// 26 dic 2026: el navegador lo pide DIRECTO a la base (con los permisos de la persona). Antes pasaba por Vercel:
// era de lo que más procesador gastaba (~0.3 s cada vez) y tardaba casi medio segundo.
// =====================================================================
const days = new Map<string, Promise<{ tz: string; week: number }>>(); // zona y primer día de la semana: se leen una vez por compañía
function companyDays(companyId: string) {
  let p = days.get(companyId);
  if (!p) {
    p = Promise.resolve(createClient().from("job_settings").select("timezone, week_starts_on").eq("company_id", companyId).maybeSingle()).then(({ data, error }) => {
      if (error) throw error;
      return { tz: safeTz(data?.timezone as string | undefined, Intl.DateTimeFormat().resolvedOptions().timeZone), week: Number(data?.week_starts_on ?? 0) || 0 };
    });
    p.catch(() => days.delete(companyId));
    days.set(companyId, p);
  }
  return p;
}
export default function MoneyStrip({ companyId, className = "", compact = false }: { companyId: string; className?: string; compact?: boolean }) {
  const t = useTranslations("moneyStrip");
  const label = useMethod();
  const day = useDay();
  const [ov, setOv] = useState<Overview | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => companyDays(companyId).then(({ tz, week }) => loadOverview(createClient(), companyId, dayKeyIn(tz)(new Date()), week)).then((r) => { if (live && r.ok) setOv(r); }).catch(() => null);
    load();
    const iv = setInterval(() => { if (document.visibilityState === "visible") load(); }, 180000);
    const onShow = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onShow);
    let tm: ReturnType<typeof setTimeout> | undefined;
    const off = onLive(["sales_payments"], () => { clearTimeout(tm); tm = setTimeout(load, 1200); });
    return () => { off(); clearTimeout(tm); live = false; clearInterval(iv); document.removeEventListener("visibilitychange", onShow); };
  }, [companyId]);
  const recent = ov ? ov.recent.slice(0, 4) : [];
  if (!ov) return compact ? <div className={`h-48 animate-pulse rounded-2xl bg-white ${className}`} /> : null;
  // Paso 10i: tarjeta pequeña (va en la fila del Panel de Trabajos, junto a Equipo hoy y Necesita atención)
  if (compact) return (
    <section aria-label={t("title")} className={`flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-3.5 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <Link prefetch={false} href="/dashboard/jobs/reports?tab=payments" className="group flex min-w-0 items-center gap-2.5"><CoinArt size={30} />
          <span className="truncate text-[14.5px] font-semibold text-[#0b1f3a] group-hover:text-[#0f766e]">{t("title")}</span></Link>
        <Link prefetch={false} href="/dashboard/jobs/reports" className="shrink-0 text-[12.5px] font-semibold text-[#0f766e] hover:underline">{t("reports")} →</Link>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link prefetch={false} href="/dashboard/jobs/reports?tab=payments&p=week" className="rounded-xl bg-slate-50 px-3 py-2 hover:bg-slate-100">
          <span className="block text-[11.5px] font-medium text-slate-500">{t("week")}</span><span className="block text-[18px] font-bold tabular-nums text-emerald-700">{usd(ov.totals.week)}</span>
          <span className="block text-[11px] text-slate-400">{t("todayShort", { v: usd(ov.totals.today) })}</span>
        </Link>
        <Link prefetch={false} href="/dashboard/jobs/reports#owing" className="rounded-xl bg-slate-50 px-3 py-2 hover:bg-slate-100">
          <span className="block text-[11.5px] font-medium text-slate-500">{t("open")}</span><span className="block text-[18px] font-bold tabular-nums text-[#0b1f3a]">{usd(ov.open.amount)}</span>
          <span className={`block text-[11px] ${ov.overdue.amount > 0 ? "font-semibold text-rose-600" : "text-slate-400"}`}>{t("overdueShort", { v: usd(ov.overdue.amount) })}</span>
        </Link>
      </div>
      {ov.pending.length > 0 && (
        <Link prefetch={false} href={`/dashboard/invoices/${ov.pending[0].invoice_id}`} className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] font-semibold text-[#92400e] ring-1 ring-amber-200 hover:bg-amber-100">{t("pending", { n: ov.pending.length })}</Link>
      )}
      <ul className="mt-2 flex flex-col">
        {recent.slice(0, 3).map((r) => (
          <li key={r.id}>
            <Link prefetch={false} href={`/dashboard/invoices/${r.invoice_id}`} className="flex items-center gap-2 rounded-lg px-1.5 py-1.5 hover:bg-slate-50">
              <MethodDot method={r.method} />
              <span className="min-w-0 flex-1 truncate text-[12.5px]"><span className="font-semibold text-[#0b1f3a]">{r.customer}</span> <span className="text-slate-500">· {label(r.method)} · {day(r.paid_on, ov.today)}</span></span>
              <span className="shrink-0 text-[13px] font-bold tabular-nums">{usd(r.amount)}</span>
            </Link>
          </li>
        ))}
        {!recent.length && <li className="px-1.5 py-2 text-[12.5px] text-slate-500">{t("noneYet")}</li>}
      </ul>
    </section>
  );

  const tile = "flex min-w-0 flex-col rounded-xl px-3 py-2.5 transition-colors hover:bg-slate-50";
  return (
    <section aria-label={t("title")} className={`overflow-hidden rounded-2xl border border-slate-200 bg-white ${className}`}>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3 lg:px-5">
        <Link prefetch={false} href="/dashboard/jobs/reports?tab=payments" className="group mr-auto flex items-center gap-3">
          <CoinArt size={38} />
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
