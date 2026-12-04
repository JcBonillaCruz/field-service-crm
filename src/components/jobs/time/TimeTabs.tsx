"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

// =====================================================================
// Paso 7.6c · "Tiempo y pagos": una sola pantalla con pestañas para no ir de ventana en ventana.
//   Horas (equipo) · Pagos (solo dueño y manager) · Reportes · Mi tiempo
// El colaborador sin permisos de oficina no ve pestañas: solo su "Mi hoja de tiempo".
// =====================================================================
export type TimeTab = "hours" | "pay" | "reports" | "mine";
const ICON: Record<TimeTab, string> = {
  hours: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  pay: "M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v4M18 10v4",
  reports: "M4 4v16h16M8.5 16v-4M12.5 16V8M16.5 16v-6",
  mine: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
};
const HREF: Record<TimeTab, string> = {
  hours: "/dashboard/jobs/timesheets", pay: "/dashboard/jobs/timesheets?tab=pay", reports: "/dashboard/jobs/reports", mine: "/dashboard/jobs/my-timesheet",
};

export default function TimeTabs({ tab, canManage = true, canPay }: { tab: TimeTab; canManage?: boolean; canPay: boolean }) {
  const t = useTranslations("timeTabs");
  if (!canManage) return null;
  const tabs: TimeTab[] = canPay ? ["hours", "pay", "reports", "mine"] : ["hours", "reports", "mine"];
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 lg:px-6" data-noswipe>
      {tabs.map((k) => (
        <Link key={k} prefetch={false} href={HREF[k]} aria-current={tab === k ? "page" : undefined}
          className={`relative flex h-11 shrink-0 items-center gap-2 whitespace-nowrap px-3 text-[14px] font-semibold transition-colors ${tab === k ? "text-[#0f766e]" : "text-slate-500 hover:text-[#0b1f3a]"}`}>
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[k]} /></svg>
          {t(k)}
          {tab === k && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[#0f766e]" />}
        </Link>
      ))}
    </div>
  );
}
