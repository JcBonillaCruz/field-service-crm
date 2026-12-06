"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

// Paso 10.4b · Apartado Facturación: menú propio (Suscripción · Historial de pago · Formas de pago), como Hostinger.
// Computadora: menú a la izquierda. Celular: 3 pestañas arriba.
const ITEMS = [
  { href: "/dashboard/billing", key: "subscription", d: "M3 8l4.5 3L12 5l4.5 6L21 8l-2 11H5z" },
  { href: "/dashboard/billing/history", key: "history", d: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" },
  { href: "/dashboard/billing/methods", key: "methods", d: "M2.5 5h19v14h-19zM2.5 10h19M6.5 15h4" },
] as const;

export default function BillingShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("billingPage");
  const path = usePathname() || "";
  const on = (h: string) => (h === "/dashboard/billing" ? path === h : path.startsWith(h));
  return (
    <div className="bg-[#f4f6f8] lg:flex lg:min-h-[calc(100dvh-64px)] lg:items-stretch">
      <nav aria-label={t("title")} className="hidden w-[240px] shrink-0 flex-col gap-1 self-stretch border-r border-[#e6e9ed] bg-[#eef1f4] px-3 py-6 lg:flex">
        <p className="mb-3 px-3 text-[15px] font-extrabold text-[#0b1f3a]">{t("title")}</p>
        {ITEMS.map((i) => (
          <Link key={i.key} href={i.href} prefetch={false}
            className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[14px] transition-colors ${on(i.href) ? "bg-white font-bold text-[#0f766e] shadow-[0_1px_3px_rgba(11,31,58,0.06)]" : "font-semibold text-[#334155] hover:bg-white/60"}`}>
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={i.d} /></svg>
            {t(`nav.${i.key}`)}
          </Link>
        ))}
      </nav>
      <div className="flex border-b border-[#e6e9ed] bg-white lg:hidden">
        {ITEMS.map((i) => (
          <Link key={i.key} href={i.href} prefetch={false} className={`flex-1 whitespace-nowrap border-b-[3px] py-3 text-center text-[14px] ${on(i.href) ? "border-[#0f766e] font-extrabold text-[#0f766e]" : "border-transparent font-semibold text-[#5b6675]"}`}>{t(`tab.${i.key}`)}</Link>
        ))}
      </div>
      <main className="min-w-0 flex-1 px-4 py-5 sm:px-8 sm:py-8"><div className="mx-auto max-w-[1000px] space-y-4">{children}</div></main>
    </div>
  );
}
