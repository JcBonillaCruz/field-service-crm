"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import SectionTabs from "@/components/ui/SectionTabs";
import TabArt from "@/components/jobs/time/TabArt";
import { JobsArt, TeamAppArt } from "@/components/AppIcons";
import { OffArt } from "@/components/jobs/time-off/OffTodayStrip";
import { ConfirmArt } from "@/components/jobs/Confirmations";

// =====================================================================
// Paso 10k · Menús unificados: menos renglones en el menú de Trabajos.
//   Equipo · Nómina · Días libres              (Días libres salió del menú de Trabajos; Nómina, de Dinero y de Reportes — Paso N.1b)
//   Operaciones · Confirmaciones · Cancelados  (Confirmaciones y Cancelados salieron del menú)
// =====================================================================
function CancelArt({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className="shrink-0">
      <circle cx="24" cy="25" r="20" fill="#ffe9ec" />
      <rect x="10" y="12" width="24" height="26" rx="3" fill="#fff" stroke="#fda4af" strokeWidth="1.6" />
      <path d="M15 19h14M15 24h10M15 29h12" stroke="#fecdd3" strokeWidth="2" strokeLinecap="round" />
      <circle cx="34" cy="33" r="8" fill="#e11d48" />
      <path d="M30.8 29.8l6.4 6.4M37.2 29.8l-6.4 6.4" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

// canPay: Nómina solo la ven dueño y manager
export function TeamTabs({ active, showOff = true, canPay = false }: { active: "team" | "payroll" | "off"; showOff?: boolean; canPay?: boolean }) {
  const t = useTranslations("mergedTabs");
  const path = usePathname() || "";
  const base = path.startsWith("/dashboard/team") ? "/dashboard/team" : "/dashboard/jobs/team";
  if (!showOff) return null;
  return <SectionTabs aria={t("team")} active={active} tabs={[
    { key: "team", href: base, label: t("team"), art: <TeamAppArt size={26} /> },
    ...(canPay ? [{ key: "payroll", href: "/dashboard/team/payroll", label: t("payroll"), art: <TabArt k="pay" size={26} /> }] : []),
    { key: "off", href: "/dashboard/jobs/time-off", label: t("off"), art: <OffArt size={26} /> },
  ]} />;
}

export function OpsTabs({ active }: { active: "ops" | "conf" | "cancel" }) {
  const t = useTranslations("mergedTabs");
  return <SectionTabs aria={t("ops")} active={active} tabs={[
    { key: "ops", href: "/dashboard/jobs/operations", label: t("ops"), art: <JobsArt size={26} /> },
    { key: "conf", href: "/dashboard/jobs/confirmations", label: t("conf"), art: <ConfirmArt size={26} /> },
    { key: "cancel", href: "/dashboard/jobs/cancelled", label: t("cancel"), art: <CancelArt /> },
  ]} />;
}
