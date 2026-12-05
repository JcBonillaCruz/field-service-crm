"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import Illustrated from "@/components/jobs/time/TabArt";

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

// Paso 10j: íconos ilustrados (mismo estilo que los de las apps)
export function TabArt({ k, size = 26 }: { k: Tab; size?: number; on?: boolean }) {
  return <Illustrated k={k} size={size} />;
}

export default function TimeTabs({ tab: raw, canManage = true, canPay, canMoney = canPay }: { tab: TimeTab; canManage?: boolean; canPay: boolean; canMoney?: boolean }) {
  const t = useTranslations("timeTabs");
  const router = useRouter();
  const [busy, start] = useTransition();
  const [want, setWant] = useState<Tab | null>(null);
  useEffect(() => setWant(null), [raw]);
  if (!canManage) return null;
  // La pestaña que tocas se marca al instante; la pantalla llega enseguida (ya estaba precargada)
  const tab: Tab = want ?? (raw === "reports" ? "team" : raw);
  const go = (e: React.MouseEvent, k: Tab) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault(); setWant(k); start(() => router.push(TAB_HREF[k]));
  };
  const tabs: Tab[] = [
    "overview", ...(canMoney ? ["payments" as Tab] : []), ...(canPay ? ["pnl" as Tab] : []),
    "team", "parts", "hours", ...(canPay ? ["pay" as Tab] : []), "mine",
  ];
  // Pestañas tipo carpeta: la elegida tiene el mismo fondo que el panel de abajo (se ve "unida"), con una línea de color arriba;
  // las demás quedan grises, como apagadas. Alineadas a la izquierda, después del menú lateral (a todo lo ancho).
  // prefetch: la pantalla de cada pestaña se carga por adelantado, así el cambio es inmediato.
  return (
    <div className="relative bg-white pt-2.5" data-noswipe>
      <span className="absolute inset-x-0 bottom-0 h-px bg-slate-200" />
      {busy && <span className="absolute inset-x-0 bottom-0 z-20 h-0.5 origin-left animate-[bp-load_1.2s_ease-in-out_infinite] bg-[#14a39a]" />}
      <nav role="tablist" aria-label={t("aria")} className="relative flex items-end gap-1 overflow-x-auto px-3 [scrollbar-width:none] lg:px-6">
        {tabs.map((k) => {
          const on = tab === k;
          return (
            <Link key={k} role="tab" aria-selected={on} prefetch href={TAB_HREF[k]} onClick={(e) => go(e, k)}
              className={`group relative flex shrink-0 items-center gap-2 rounded-t-xl border px-3.5 py-2 text-[13.5px] font-semibold transition-all duration-150 ${on
                ? "z-10 border-slate-200 border-b-[#f4f6f8] bg-[#f4f6f8] text-[#0b1f3a]"
                : "border-transparent border-b-slate-200 bg-slate-50 text-slate-400 hover:bg-slate-100 hover:text-slate-700"}`}>
              {on && <span className="absolute inset-x-3 top-0 h-[3px] rounded-b-full" style={{ background: TAB_COLOR[k] }} />}
              <span className={`transition-all duration-200 ${on ? "" : "opacity-60 grayscale group-hover:opacity-100 group-hover:grayscale-0"}`}><Illustrated k={k} size={26} /></span>
              <span className="whitespace-nowrap">{t(k)}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
