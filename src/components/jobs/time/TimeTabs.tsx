"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import Illustrated from "@/components/jobs/time/TabArt";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";

// =====================================================================
// Paso 10h/10i · Reportes: interfaz de pestañas (tab panel).
//   Resumen · Cobros · Ganancias y pérdidas · Equipo · Piezas · Horas · Nómina · Mi tiempo
// La pestaña elegida queda resaltada (fondo oscuro y una flechita que la une al panel de abajo).
// Íconos propios, planos y minimalistas (TabArt). El colaborador sin permisos de oficina no ve pestañas.
// =====================================================================
export type TimeTab = "overview" | "pnl" | "payments" | "team" | "parts" | "hours" | "pay" | "mine" | "accountant" | "reports";
export type ReportTab = Exclude<TimeTab, "reports">;
type Tab = ReportTab;
export const TAB_HREF: Record<Tab, string> = {
  overview: "/dashboard/jobs/reports", pnl: "/dashboard/jobs/reports?tab=pnl", payments: "/dashboard/jobs/reports?tab=payments",
  team: "/dashboard/jobs/reports?tab=team", parts: "/dashboard/jobs/reports?tab=parts",
  hours: "/dashboard/jobs/timesheets", pay: "/dashboard/jobs/timesheets?tab=pay", mine: "/dashboard/jobs/my-timesheet",
  accountant: "/dashboard/jobs/accountant", // Paso 10.5
};
export const TAB_COLOR: Record<Tab, string> = {
  overview: "#0f766e", payments: "#059669", pnl: "#16a34a", team: "#2563eb", parts: "#d97706", hours: "#7c3aed", pay: "#db2777", mine: "#475569", accountant: "#3b7fd1",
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
  const [menu, setMenu] = useState(false);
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
    "team", "parts", "hours", ...(canPay ? ["pay" as Tab] : []), "mine", ...(canMoney ? ["accountant" as Tab] : []),
  ];
  // Solo la pestaña elegida se dibuja como pestaña (azul grisáceo fuerte); las demás son su ícono a color y su nombre.
  // Alineadas a la izquierda, después del menú lateral (a todo lo ancho).
  // La pantalla de cada pestaña se carga al pasar el mouse (HoverPrefetch). Antes se pedían TODAS a la vez al entrar y saturaban la base de datos.
  const desc: Record<Tab, string> = { overview: t("d.overview"), payments: t("d.payments"), pnl: t("d.pnl"), team: t("d.team"), parts: t("d.parts"), hours: t("d.hours"), pay: t("d.pay"), mine: t("d.mine"), accountant: t("d.accountant") };
  return (
    <>
    {/* Paso 10.4b · Celular: un botón grande con el reporte actual que abre una ventana flotante con todos los reportes */}
    <div className="bg-white px-4 pb-3 pt-3 md:hidden" data-noswipe>
      <p className="mb-2 text-[12px] font-bold uppercase tracking-[0.06em] text-slate-500">{t("available", { n: tabs.length })}</p>
      <button type="button" onClick={() => setMenu(true)} aria-haspopup="dialog"
        className="flex w-full items-center gap-3 rounded-2xl border border-[#d7e2df] bg-white px-3.5 py-2.5 text-left shadow-[0_4px_14px_rgba(11,31,58,0.06)] active:scale-[0.99]">
        <Illustrated k={tab} size={44} />
        <span className="min-w-0 flex-1"><b className="block truncate text-[16px] text-[#0b1f3a]">{t(tab)}</b><span className="text-[12.5px] text-slate-500">{t("tapOther")}</span></span>
        {busy ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#14a39a]/30 border-t-[#14a39a]" />
          : <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>}
      </button>
      <FloatModal open={menu} onClose={() => setMenu(false)} label={t("pick")} width={420}>
        <div className="flex items-center justify-between px-4 pb-2 pt-4"><b className="text-[16px] text-[#0b1f3a]">{t("pick")}</b><FloatClose onClick={() => setMenu(false)} label={t("close")} /></div>
        {/* Paso 10.5b · tarjetas compactas: 3 por línea (2 en pantallas muy angostas); el nombre puede ir en dos renglones */}
        <div className="grid grid-cols-2 gap-2 overflow-y-auto px-3.5 pb-4 min-[360px]:grid-cols-3">
          {tabs.map((k) => {
            const on = tab === k;
            return (
              <Link key={k} prefetch={false} href={TAB_HREF[k]} onClick={(e) => { setMenu(false); go(e, k); }} title={desc[k]}
                className={`flex flex-col items-center rounded-xl px-1.5 pb-2 pt-2.5 text-center transition-colors ${on ? "border-2 border-[#14a39a] bg-[#f3fbf8]" : "border border-slate-200 bg-white active:bg-slate-50"}`}>
                <Illustrated k={k} size={34} />
                <b className="mt-1 block text-[12px] font-bold leading-[1.15] text-[#0b1f3a] [text-wrap:balance]">{t(k)}</b>
              </Link>
            );
          })}
        </div>
      </FloatModal>
    </div>
    <div className="relative hidden bg-white pt-2.5 md:block" data-noswipe>
      <span className="absolute inset-x-0 bottom-0 h-px bg-slate-200" />
      {busy && <span className="absolute inset-x-0 bottom-0 z-20 h-0.5 origin-left animate-[bp-load_1.2s_ease-in-out_infinite] bg-[#14a39a]" />}
      <nav role="tablist" aria-label={t("aria")} data-tour="report-tabs" className="relative flex items-end gap-1 overflow-x-auto px-3 [scrollbar-width:none] lg:px-6">
        {tabs.map((k) => {
          const on = tab === k;
          return (
            <Link key={k} role="tab" aria-selected={on} prefetch={false} href={TAB_HREF[k]} onClick={(e) => go(e, k)}
              className={`group relative flex shrink-0 items-center gap-2 rounded-t-xl px-3.5 py-2 text-[13.5px] font-semibold transition-all duration-150 ${on
                ? "z-10 bg-[#334e68] text-white shadow-[0_-4px_14px_rgba(51,78,104,0.25)]"
                : "text-slate-700 hover:text-[#0b1f3a]"}`}>
              <span className={`transition-transform duration-200 ${on ? "" : "group-hover:-translate-y-0.5"}`}><Illustrated k={k} size={26} /></span>
              <span className="whitespace-nowrap">{t(k)}</span>
            </Link>
          );
        })}
      </nav>
    </div>
    </>
  );
}
