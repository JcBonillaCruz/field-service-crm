"use client";

import { useLocale, useTranslations } from "next-intl";

// =====================================================================
// Paso 10h · Piezas compartidas de Cobros: etiqueta y color de cada método, ícono de dólar, fechas cortas.
// =====================================================================
export const METHOD_COLOR: Record<string, string> = {
  "Online card": "#0d9488", "Credit Card": "#0f766e", "Debit Card": "#0f766e", Cash: "#16a34a", Check: "#d97706", Zelle: "#7c3aed",
  "Bank Transfer": "#2563eb", Venmo: "#0ea5e9", "Cash App": "#22c55e", PayPal: "#1d4ed8", Other: "#64748b",
};
export const methodColor = (m: string) => METHOD_COLOR[m] ?? "#64748b";

export function useMethod() {
  const t = useTranslations("collections");
  return (m: string) => {
    const k = `m.${m.replace(/\W/g, "")}`;
    return t.has(k as never) ? t(k as never) : m;
  };
}

export function useDay() {
  const t = useTranslations("collections");
  const locale = useLocale();
  return (iso: string, today: string) => {
    if (iso === today) return t("today");
    const y = new Date(`${today}T12:00:00Z`); y.setUTCDate(y.getUTCDate() - 1);
    if (iso === y.toISOString().slice(0, 10)) return t("yesterday");
    return new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale === "es" ? "es-US" : "en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
  };
}

export const usd = (v: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(v) || 0);

export function DollarArt({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden>
      <path d="M12 2.8v18.4M16.4 6.7c-.6-1.5-2.3-2.4-4.4-2.4-2.5 0-4.4 1.3-4.4 3.3 0 4.6 9 2.4 9 7.1 0 2-2 3.3-4.6 3.3-2.3 0-4.2-1-4.8-2.8" />
    </svg>
  );
}

export function MethodDot({ method }: { method: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: methodColor(method) }} />;
}
