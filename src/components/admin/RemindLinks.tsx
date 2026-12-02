"use client";

import { useTranslations } from "next-intl";
import { Access, Prices, lastDay, phoneDigits } from "@/lib/billing";
import AdminIcon from "@/components/admin/AdminIcon";

// "Recordar por texto": abre el SMS o WhatsApp del celular con el mensaje ya escrito
export default function RemindLinks({ name, phone, access, prices, locale, compact = false }: { name: string; phone: string | null; access: Access; prices: Prices; locale: string; compact?: boolean }) {
  const t = useTranslations("admin");
  if (!phone) return <span className="text-[12.5px] text-slate-400">{t("noPhone")}</span>;
  const date = access.until ? lastDay(access.until, locale) : "";
  const key = access.state === "expired" || access.state === "suspended" ? "msgExpired" : access.state === "trial" || access.state === "beta" ? "msgTrial" : "msgRenew";
  const body = encodeURIComponent(t(key, { name, date, m: prices.monthly, y: prices.annual }));
  const d = phoneDigits(phone);
  const cls = `flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white font-semibold text-[#0b1f3a] transition-colors hover:border-[#14a39a] hover:text-[#0f766e] ${compact ? "px-2.5 py-1.5 text-[12.5px]" : "px-3.5 py-2 text-[14px]"}`;
  return (
    <div className="flex gap-1.5">
      <a href={`sms:+${d}?&body=${body}`} className={cls}><AdminIcon name="message" size={compact ? 14 : 16} />{t("text")}</a>
      <a href={`https://wa.me/${d}?text=${body}`} target="_blank" rel="noreferrer" className={cls}><AdminIcon name="whatsapp" size={compact ? 14 : 16} />WhatsApp</a>
    </div>
  );
}
