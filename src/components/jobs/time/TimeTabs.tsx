"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

// =====================================================================
// Paso 10h/10i · Reportes: interfaz de pestañas (tab panel).
//   Resumen · Cobros · Ganancias y pérdidas · Equipo · Piezas · Horas · Nómina · Mi tiempo
// La pestaña elegida queda resaltada (fondo oscuro y una flechita que la une al panel de abajo).
// Íconos propios, planos y minimalistas (TabArt). El colaborador sin permisos de oficina no ve pestañas.
// =====================================================================
export type TimeTab = "overview" | "pnl" | "payments" | "team" | "parts" | "hours" | "pay" | "mine" | "reports";
export type ReportTab = Exclude<TimeTab, "reports">;
type Tab = ReportTab;
export const TAB_HREF: Record<Tab, string> = {
  overview: "/dashboard/jobs/reports", pnl: "/dashboard/jobs/reports?tab=pnl", payments: "/dashboard/jobs/reports?tab=payments",
  team: "/dashboard/jobs/reports?tab=team", parts: "/dashboard/jobs/reports?tab=parts",
  hours: "/dashboard/jobs/timesheets", pay: "/dashboard/jobs/timesheets?tab=pay", mine: "/dashboard/jobs/my-timesheet",
};
export const TAB_COLOR: Record<Tab, string> = {
  overview: "#0f766e", payments: "#059669", pnl: "#16a34a", team: "#2563eb", parts: "#d97706", hours: "#7c3aed", pay: "#db2777", mine: "#475569",
};

// Íconos de dos tonos: un fondo suave del color y el trazo encima. Sin sombras (planos, no "levantados").
export function TabArt({ k, size = 22, on = false }: { k: Tab; size?: number; on?: boolean }) {
  const c = on ? "#fff" : TAB_COLOR[k];
  const soft = on ? "rgba(255,255,255,.28)" : `${TAB_COLOR[k]}26`;
  const p = { fill: "none", stroke: c, strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="shrink-0">
      {k === "overview" && <><rect x="3.5" y="3.5" width="7" height="7" rx="2" fill={soft} /><rect x="3.5" y="3.5" width="7" height="7" rx="2" {...p} /><rect x="13.5" y="3.5" width="7" height="4.5" rx="1.6" {...p} /><rect x="13.5" y="11" width="7" height="9.5" rx="2" fill={soft} /><rect x="13.5" y="11" width="7" height="9.5" rx="2" {...p} /><rect x="3.5" y="13.5" width="7" height="7" rx="2" {...p} /></>}
      {k === "payments" && <><circle cx="12" cy="12" r="8.5" fill={soft} /><circle cx="12" cy="12" r="8.5" {...p} /><path d="M12 7v10M14.6 9.2c-.4-.8-1.4-1.3-2.6-1.3-1.5 0-2.6.8-2.6 1.9 0 2.8 5.3 1.4 5.3 4.2 0 1.1-1.2 2-2.8 2-1.3 0-2.4-.6-2.8-1.5" {...p} /></>}
      {k === "pnl" && <><path d="M7 16.5l4-4.5 3 2.6 5.5-6.6V20H7z" fill={soft} /><path d="M4 20V5M4 20h16.5" {...p} /><path d="M7 16.5l4-4.5 3 2.6 5.5-6.6" {...p} /><path d="M16.5 8h3v3" {...p} /></>}
      {k === "team" && <><circle cx="9" cy="8.5" r="3.2" fill={soft} /><circle cx="9" cy="8.5" r="3.2" {...p} /><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0" {...p} /><circle cx="16.5" cy="9.5" r="2.5" {...p} /><path d="M15.5 14.2a4.6 4.6 0 0 1 5 4.3" {...p} /></>}
      {k === "parts" && <><path d="M12 3.5 19.5 7.6v8.8L12 20.5l-7.5-4.1V7.6z" fill={soft} /><path d="M12 3.5 19.5 7.6v8.8L12 20.5l-7.5-4.1V7.6z" {...p} /><path d="M4.5 7.6 12 11.8l7.5-4.2M12 11.8v8.7" {...p} /></>}
      {k === "hours" && <><circle cx="12" cy="12.5" r="8" fill={soft} /><circle cx="12" cy="12.5" r="8" {...p} /><path d="M12 8.2v4.6l3 1.9M9.5 2.8h5" {...p} /></>}
      {k === "pay" && <><rect x="2.8" y="6" width="18.4" height="12" rx="2.4" fill={soft} /><rect x="2.8" y="6" width="18.4" height="12" rx="2.4" {...p} /><circle cx="12" cy="12" r="2.6" {...p} /><path d="M6.2 9.4v5.2M17.8 9.4v5.2" {...p} /></>}
      {k === "mine" && <><circle cx="12" cy="8.3" r="3.8" fill={soft} /><circle cx="12" cy="8.3" r="3.8" {...p} /><path d="M4.8 20.2a7.2 7.2 0 0 1 14.4 0" {...p} /></>}
    </svg>
  );
}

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
      <nav role="tablist" aria-label={t("aria")} className="mx-auto flex max-w-[1400px] items-end gap-1 overflow-x-auto px-3 pt-3 [scrollbar-width:none] lg:px-6">
        {tabs.map((k) => {
          const on = tab === k;
          return (
            <Link key={k} role="tab" aria-selected={on} prefetch={false} href={TAB_HREF[k]}
              className={`relative flex shrink-0 items-center gap-2 rounded-t-xl px-3.5 pb-3 pt-2.5 text-[13.5px] font-semibold transition-colors duration-150 ${on
                ? "bg-[#0b1f3a] text-white"
                : "text-slate-600 hover:bg-slate-50 hover:text-[#0b1f3a]"}`}>
              <TabArt k={k} on={on} />
              <span className="whitespace-nowrap">{t(k)}</span>
              {on && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#14b8a6]" />}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
