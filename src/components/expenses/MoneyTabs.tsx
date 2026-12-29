"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import SectionTabs from "@/components/ui/SectionTabs";
import TabArt from "@/components/jobs/time/TabArt";

// =====================================================================
// Paso 10l · Dinero: un solo menú con pestañas (antes 6 renglones en el menú de Finanzas).
//   Entradas de dinero · Gastos (con Gastos fijos adentro) · Financiamiento · Nómina · Reportes
// =====================================================================
export type MoneyTab = "income" | "expenses" | "payroll" | "financing" | "reports" | "accountant";

export default function MoneyTabs({ active, canMoney, sub }: { active: MoneyTab; canMoney: boolean; sub?: "one" | "recurring" }) {
  const t = useTranslations("moneyTabs");
  const tabs = [
    { key: "income", href: "/dashboard/income", label: t("income"), art: <TabArt k="income" size={26} /> },
    { key: "expenses", href: "/dashboard/expenses", label: t("expenses"), art: <TabArt k="expenses" size={26} /> },
    ...(canMoney ? [
      { key: "financing", href: "/dashboard/financing", label: t("financing"), art: <TabArt k="financing" size={26} /> }, // Paso F.1: junto a Gastos
      { key: "payroll", href: "/dashboard/payroll", label: t("payroll"), art: <TabArt k="pay" size={26} /> },
      { key: "reports", href: "/dashboard/reports", label: t("reports"), art: <TabArt k="pnl" size={26} /> },
      { key: "accountant", href: "/dashboard/accountant", label: t("accountant"), art: <TabArt k="accountant" size={26} /> }, // Paso 10.5
    ] : []),
  ];
  return (
    <>
      <SectionTabs aria={t("aria")} active={active} tabs={tabs} />
      {/* Gastos y gastos recurrentes son lo mismo: un interruptor dentro de la pestaña Gastos */}
      {sub && (
        <div className="flex px-3 pt-3 lg:px-6">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-[13px] font-semibold">
            <Link prefetch={false} href="/dashboard/expenses" className={`rounded-lg px-3 py-1.5 transition-colors ${sub === "one" ? "bg-[#334e68] text-white" : "text-slate-600 hover:bg-slate-50"}`}>{t("oneTime")}</Link>
            <Link prefetch={false} href="/dashboard/recurring" className={`rounded-lg px-3 py-1.5 transition-colors ${sub === "recurring" ? "bg-[#334e68] text-white" : "text-slate-600 hover:bg-slate-50"}`}>{t("recurring")}</Link>
          </div>
        </div>
      )}
    </>
  );
}
