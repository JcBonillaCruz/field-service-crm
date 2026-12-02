"use client";

import { useTranslations } from "next-intl";
import { Access, Prices, lastDay, phoneDigits } from "@/lib/billing";

// Paso 6.25: "Recordar por texto" — abre el SMS o WhatsApp del celular de Juan con el mensaje ya escrito
export default function RemindLinks({ name, phone, access, prices, locale, compact = false }: { name: string; phone: string | null; access: Access; prices: Prices; locale: string; compact?: boolean }) {
  const t = useTranslations("admin");
  if (!phone) return <span className="text-[12.5px] text-slate-400">{t("noPhone")}</span>;
  const date = access.until ? lastDay(access.until, locale) : "";
  const key = access.state === "expired" || access.state === "suspended" ? "msgExpired" : access.state === "trial" || access.state === "beta" ? "msgTrial" : "msgRenew";
  const body = encodeURIComponent(t(key, { name, date, m: prices.monthly, y: prices.annual }));
  const d = phoneDigits(phone);
  const cls = compact ? "whitespace-nowrap rounded-md border border-slate-200 px-2 py-1 text-[12.5px] font-semibold text-[#0b1f3a] hover:border-[#14a39a]"
    : "whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-[14px] font-semibold text-[#0b1f3a] hover:border-[#14a39a]";
  return (
    <div className="flex gap-1.5">
      <a href={`sms:+${d}?&body=${body}`} className={cls}>{t("text")}</a>
      <a href={`https://wa.me/${d}?text=${body}`} target="_blank" rel="noreferrer" className={cls}>WhatsApp</a>
    </div>
  );
}
