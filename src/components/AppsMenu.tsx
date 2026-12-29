"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ConstructionArt, FinanceArt, InventoryArt, JobsArt, MarketingArt, QrArt } from "@/components/AppIcons";
import { useCompanyModule, useSubscriptionsOn } from "@/components/module-ctx";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { Role } from "@/lib/types";

// Apps por CATEGORÍA (no cada función suelta). Cada app abre su propio menú lateral.
//   · Finances: Home, clientes, ventas, catálogo, entradas de dinero y gastos
//   · QR Studio: códigos QR con tu marca
//   · Inventory: productos por código de barras, bodega y vans
// Cuando salga Jobs (trabajos/seguimiento), se agrega aquí como app nueva.
type App = { id: "finance" | "qr" | "inventory" | "jobs" | "construction" | "marketing"; label: string; href: string; icon: string; tone: [string, string, string]; hint: string; parts: string[] };
export const APPS: App[] = [
  // Paso M.5a: solo agencias de marketing / SEO / diseño web
  { id: "marketing", label: "Marketing", href: "/dashboard/marketing", icon: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z",
    tone: ["#fff3ea", "#ffe2cc", "#b34a17"], hint: "Your SEO clients and this month's work", parts: ["Work desk", "Clients", "Month plan", "Packages", "Connections"] },
  // Paso C.1: solo empresas de construcción (remodelación, pintura, gabinetes…)
  { id: "construction", label: "Construction", href: "/dashboard/construction", icon: "M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5",
    tone: ["#fff3ea", "#ffe2cc", "#c2410c"], hint: "Projects by stages and payments by stage", parts: ["Projects", "Stage templates", "Payment schedule"] },
  { id: "finance", label: "Finances", href: "/dashboard", icon: "M12 2.5v19M16.6 6.6c-.6-1.6-2.4-2.6-4.6-2.6-2.6 0-4.6 1.3-4.6 3.4 0 4.8 9.4 2.5 9.4 7.4 0 2.1-2.1 3.5-4.8 3.5-2.4 0-4.4-1.1-5-2.9",
    tone: ["#e6f6f2", "#c9ede3", "#0f766e"], hint: "Sales, customers and your money", parts: ["Customers", "Quotes", "Invoices", "Catalog", "Money In", "Expenses"] },
  { id: "qr", label: "QR Studio", href: "/dashboard/tools/qr", icon: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2v2h-2zM18 14h2v2h-2z",
    tone: ["#eef2ff", "#dfe4ff", "#4f46e5"], hint: "Branded QR codes for vans, flyers and reviews", parts: ["Website", "Reviews", "WhatsApp", "Wi-Fi"] },
  { id: "inventory", label: "Inventory", href: "/dashboard/inventory/dashboard", icon: "M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9",
    tone: ["#fff7e6", "#fde7c2", "#d97706"], hint: "Parts by barcode, per warehouse and per van", parts: ["Items", "Scan", "Vans", "Alerts"] },
  { id: "jobs", label: "Jobs", href: "/dashboard/jobs", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
    tone: ["#eef4ff", "#dbe7ff", "#2563eb"], hint: "Schedule, dispatch and your technicians in the field", parts: ["Schedule", "Dispatch", "Technicians", "Timesheets"] },
];

export function AppsGrid({ role, onPick, layout = "grid" }: { role?: Role | null; onPick?: () => void; layout?: "grid" | "wide" | "stack" }) {
  const t = useTranslations("apps");
  const stack = layout === "stack";
  const path = usePathname() || "";
  const mod = useCompanyModule();
  const subs = useSubscriptionsOn();
  const current = path.startsWith("/dashboard/marketing") ? "marketing" : path.startsWith("/dashboard/construction") ? "construction" : path.startsWith("/dashboard/tools/qr") ? "qr" : path.startsWith("/dashboard/inventory") ? "inventory" : path.startsWith("/dashboard/pipeline") && subs ? "marketing" : path.startsWith("/dashboard/jobs") ? (subs && role !== "technician" ? "marketing" : "jobs") : "finance";
  return (
    <div className={`grid ${stack ? "gap-2" : "gap-3"} ${layout === "wide" ? "grid-cols-2" : stack ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}>
      {/* El técnico solo ve Inventory (y Jobs cuando salga): nada de finanzas ni QR */}
      {APPS.filter((a) => role !== "technician" || a.id === "inventory" || a.id === "jobs" || a.id === "construction").filter((a) => a.id !== "construction" || mod === "construction").filter((a) => a.id !== "marketing" || subs).filter((a) => a.id !== "jobs" || !subs || role === "technician").map((a, i) => {
        const on = current === a.id;
        return (
          <Link prefetch={false} key={a.id} href={a.href} onClick={() => onPick?.()} style={{ animationDelay: `${i * 40}ms` }}
            className={`group/app flex items-start ${stack ? "gap-2.5 p-2.5" : "gap-3.5 p-4"} rounded-2xl border text-left transition-all duration-200 animate-[bp-fade_0.35s_ease-out_both] hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(15,40,60,0.10)] active:scale-[0.98] ${on ? "border-[#0f766e] bg-[#f3fbf8]" : "border-slate-200 bg-white hover:border-[#14a39a]"}`}>
            <span className="flex shrink-0 items-center justify-center transition-transform duration-300 group-hover/app:-rotate-3 group-hover/app:scale-105">
              {a.id === "marketing" ? <MarketingArt size={stack ? 40 : 56} /> : a.id === "construction" ? <ConstructionArt size={stack ? 40 : 56} /> : a.id === "finance" ? <FinanceArt size={stack ? 40 : 56} /> : a.id === "inventory" ? <InventoryArt size={stack ? 40 : 56} /> : a.id === "jobs" ? <JobsArt size={stack ? 40 : 56} /> : <QrArt size={stack ? 40 : 56} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-[15px] font-semibold text-[#0b1f3a]">{t(`${a.id}.label`)}{on && <span className="rounded-full bg-[#0f766e] px-2 py-0.5 text-[10px] font-semibold text-white">{t("open")}</span>}</span>
              <span className="mt-0.5 block text-[12.5px] leading-snug text-slate-500">{t(`${a.id}.hint`)}</span>
              <span className={`mt-2 flex-wrap gap-1 ${stack ? "hidden" : "flex"}`}>
                {a.parts.map((p, pi) => !(subs && a.id === "finance" && p === "Customers") && <span key={p} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-500">{t(`${a.id}.parts.${pi}`)}</span>)}
              </span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

// Escritorio: botón de 9 puntos que abre un súper menú horizontal de lado a lado, debajo de la barra de arriba
export default function AppsMenu({ role }: { role: Role | null }) {
  const t = useTranslations("apps");
  return (
    <Popover>
      <PopoverButton aria-label={t("allApps")}
        className="group flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 focus:outline-none data-[open]:bg-[#e9f7f4] data-[open]:text-[#0f766e]">
        <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform duration-500 group-hover:rotate-45 group-data-[open]:rotate-90" fill="currentColor" aria-hidden="true">
          {[5, 12, 19].map((cy) => [5, 12, 19].map((cx) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.8" />))}
        </svg>
      </PopoverButton>
      {/* Panel horizontal pegado a la derecha: las apps por categoría, una al lado de la otra */}
      <PopoverPanel anchor="bottom end" transition
        className="z-50 mt-2 w-[min(40rem,calc(100vw-2rem))] origin-top-right rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_24px_60px_rgba(15,40,60,0.2)] transition duration-200 ease-out data-[closed]:scale-95 data-[closed]:opacity-0">
        {({ close }) => (
          <>
            <div className="flex items-center justify-between px-1 pb-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t("allApps")}</p>
              <span className="text-[11px] text-slate-400">Bright<b className="text-[#e8713a]">Pro</b></span>
            </div>
            <AppsGrid role={role} layout="wide" onPick={() => close()} />
          </>
        )}
      </PopoverPanel>
    </Popover>
  );
}
