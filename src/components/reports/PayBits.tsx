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
    const k = `m.${m.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\W/g, "")}`;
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
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3.5v17M15.8 7.4c-.6-1.3-2-2-3.8-2-2.2 0-3.8 1.1-3.8 2.8 0 4 7.8 2.1 7.8 6.2 0 1.8-1.7 3-4 3-2 0-3.6-.9-4.1-2.4" />
    </svg>
  );
}

// Paso 10i: moneda con brillo para los encabezados de Cobros y el aviso de pago
export function CoinArt({ size = 36, tone = "green" }: { size?: number; tone?: "green" | "amber" }) {
  const [a, b, ring] = tone === "green" ? ["#34d399", "#047857", "#a7f3d0"] : ["#fcd34d", "#d97706", "#fde68a"];
  const id = `coin-${tone}`;
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className="shrink-0" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient></defs>
      <circle cx="24" cy="24" r="22" fill={`url(#${id})`} />
      <circle cx="24" cy="24" r="17" fill="none" stroke={ring} strokeOpacity=".55" strokeWidth="1.6" />
      <path d="M17 12.5a14 14 0 0 1 10-2.3" stroke="#fff" strokeOpacity=".55" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d="M24 14.5v19M28.2 18.6c-.7-1.4-2.2-2.2-4.2-2.2-2.4 0-4.2 1.2-4.2 3.1 0 4.4 8.6 2.3 8.6 6.8 0 2-1.9 3.3-4.4 3.3-2.2 0-4-1-4.5-2.6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function MethodDot({ method }: { method: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: methodColor(method) }} />;
}
