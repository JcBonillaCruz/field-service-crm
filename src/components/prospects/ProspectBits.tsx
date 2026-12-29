"use client";

import { useTranslations } from "next-intl";
import { ProspectStage, STAGE_TONE } from "@/lib/prospects";

export function StagePill({ s }: { s: ProspectStage }) {
  const t = useTranslations("prospects");
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${STAGE_TONE[s]}`}>{t(`st.${s}`)}</span>;
}
// Dibujo del módulo: persona con lupa (alguien que todavía estamos conociendo)
export function ProspectArt({ size = 46 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className="shrink-0">
      <defs><linearGradient id="pa-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fb923c" /><stop offset="1" stopColor="#e8713a" /></linearGradient><linearGradient id="pa-b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1f4272" /><stop offset="1" stopColor="#0b1f3a" /></linearGradient></defs>
      <rect x="2.5" y="2.5" width="43" height="43" rx="13" fill="#fff5ee" stroke="#fbdcc8" />
      <circle cx="20" cy="18" r="6" fill="url(#pa-b)" /><path d="M9.5 35c.8-6.2 5-9.5 10.5-9.5 2.5 0 4.7.7 6.4 2" fill="none" stroke="#0b1f3a" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="31" cy="31" r="6.6" fill="#fff" stroke="url(#pa-a)" strokeWidth="3" /><path d="m36 36 4 4" stroke="#e8713a" strokeWidth="3.6" strokeLinecap="round" />
    </svg>
  );
}
export const mapsUrl = (a: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`;
