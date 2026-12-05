"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

// =====================================================================
// Paso 10h · Reportes: una sola casa para todo (antes "Tiempo y pagos").
//   Resumen · Ganancias y pérdidas · Cobros · Equipo · Piezas · Horas · Nómina · Mi tiempo
// Abre en el Resumen. Pestañas tipo tarjeta con ícono, para saber siempre dónde estás.
// El colaborador sin permisos de oficina no ve pestañas: solo su "Mi hoja de tiempo".
// =====================================================================
export type TimeTab = "overview" | "pnl" | "payments" | "team" | "parts" | "hours" | "pay" | "mine" | "reports";
type Tab = Exclude<TimeTab, "reports">;
const ICON: Record<Tab, string> = {
  overview: "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
  pnl: "M4 19V5M4 19h16M8 15l3.5-4 3 3L20 7",
  payments: "M12 2.5v19M16.6 6.6c-.6-1.6-2.4-2.6-4.6-2.6-2.6 0-4.6 1.3-4.6 3.4 0 4.8 9.4 2.5 9.4 7.4 0 2.1-2.1 3.5-4.8 3.5-2.4 0-4.4-1.1-5-2.9",
  team: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 19a5.5 5.5 0 0 1 11 0M10.5 19a5.5 5.5 0 0 1 11 0",
  parts: "M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9",
  hours: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  pay: "M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v4M18 10v4",
  mine: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
};
const COLOR: Record<Tab, string> = {
  overview: "#0f766e", pnl: "#16a34a", payments: "#0d9488", team: "#2563eb", parts: "#d97706", hours: "#7c3aed", pay: "#db2777", mine: "#475569",
};
const HREF: Record<Tab, string> = {
  overview: "/dashboard/jobs/reports", pnl: "/dashboard/jobs/reports?tab=pnl", payments: "/dashboard/jobs/reports?tab=payments",
  team: "/dashboard/jobs/reports?tab=team", parts: "/dashboard/jobs/reports?tab=parts",
  hours: "/dashboard/jobs/timesheets", pay: "/dashboard/jobs/timesheets?tab=pay", mine: "/dashboard/jobs/my-timesheet",
};

export default function TimeTabs({ tab: raw, canManage = true, canPay, canMoney = canPay }: { tab: TimeTab; canManage?: boolean; canPay: boolean; canMoney?: boolean }) {
  const t = useTranslations("timeTabs");
  if (!canManage) return null;
  const tab: Tab = raw === "reports" ? "team" : raw;
  const tabs: Tab[] = [
    "overview", ...(canMoney ? ["payments" as Tab] : []), ...(canPay ? ["pnl" as Tab] : []),
    "team", "parts", "hours", ...(canPay ? ["pay" as Tab] : []), "mine",
  ];
  return (
    <div className="border-b border-slate-200 bg-white" data-noswipe>
      <nav aria-label={t("aria")} className="flex items-stretch gap-1.5 overflow-x-auto px-3 py-2 lg:px-6 [scrollbar-width:none]">
        {tabs.map((k) => {
          const on = tab === k;
          return (
            <Link key={k} prefetch={false} href={HREF[k]} aria-current={on ? "page" : undefined}
              className={`group flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[13.5px] font-semibold transition-all duration-150 ${on ? "border-[#bfe7de] bg-[#eefaf6] text-[#0b1f3a] shadow-[0_1px_0_rgba(15,118,110,0.06)]" : "border-transparent text-slate-500 hover:-translate-y-0.5 hover:bg-slate-50 hover:text-[#0b1f3a]"}`}>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg transition-colors"
                style={{ background: on ? COLOR[k] : `${COLOR[k]}14`, color: on ? "#fff" : COLOR[k] }}>
                <svg viewBox="0 0 24 24" className="h-[16px] w-[16px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[k]} /></svg>
              </span>
              <span className="whitespace-nowrap">{t(k)}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
