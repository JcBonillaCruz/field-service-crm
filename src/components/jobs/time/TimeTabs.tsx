"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

// Paso 7.6b · Hojas de tiempo: pestañas Horas | Pagos (Pagos solo dueño y manager)
export default function TimeTabs({ tab, canPay }: { tab: "hours" | "pay"; canPay: boolean }) {
  const t = useTranslations("timeTabs");
  if (!canPay) return null;
  const item = (k: "hours" | "pay", href: string, d: string) => (
    <Link prefetch={false} href={href} aria-current={tab === k ? "page" : undefined}
      className={`relative flex h-11 items-center gap-2 px-3 text-[14px] font-semibold transition-colors ${tab === k ? "text-[#0f766e]" : "text-slate-500 hover:text-[#0b1f3a]"}`}>
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
      {t(k)}
      {tab === k && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[#0f766e]" />}
    </Link>
  );
  return (
    <div className="flex items-center gap-1 border-b border-slate-200 bg-white px-3 lg:px-6">
      {item("hours", "/dashboard/jobs/timesheets", "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z")}
      {item("pay", "/dashboard/jobs/timesheets?tab=pay", "M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v4M18 10v4")}
    </div>
  );
}
