"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ToolsArt } from "./ToolBits";

// Paso 7.6h · En Inventario → Reportes: acceso directo a los reportes de herramientas
export default function ToolReportsLink() {
  const t = useTranslations("tools");
  return (
    <Link prefetch={false} href="/dashboard/inventory/tools?reports=1"
      className="group mb-5 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 transition-all hover:-translate-y-0.5 hover:border-[#14a39a] hover:shadow-[0_10px_24px_rgba(15,40,60,0.07)]">
      <span className="transition-transform group-hover:scale-105"><ToolsArt size={36} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-[#0b1f3a]">{t("rep.linkTitle")}</span>
        <span className="block truncate text-[12.5px] text-slate-500">{t("rep.linkSub")}</span>
      </span>
      <span className="shrink-0 rounded-lg bg-[#0b1f3a] px-2.5 py-1 text-[12.5px] font-semibold text-white">PDF</span>
    </Link>
  );
}
