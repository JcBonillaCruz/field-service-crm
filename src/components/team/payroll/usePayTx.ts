import { useTranslations } from "next-intl";
import { useFinTx } from "@/i18n/useFinTx";
import { PayL, needsPayrollSql } from "@/lib/payroll";

// Paso 6.2b: Payroll en el idioma de quien lo ve (los cálculos llegan como datos y aquí se escriben)
export function usePayTx() {
  const t = useTranslations("payroll");
  const tl = useTranslations("payLib");
  const fx = useFinTx();
  const L: PayL = { t: tl as unknown as PayL["t"], money: fx.money, span: fx.span };
  const dayText = (key: string) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(fx.tag, { weekday: "short", month: "short", day: "numeric" }); };
  const shortDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(fx.tag, { month: "short", day: "numeric" }) : "—");
  // Errores de la base (o el que mandó el servidor en inglés)
  const err = (e: { message?: string; code?: string; hint?: string } | string | null | undefined) => {
    if (!e) return "";
    if (typeof e === "string") return /payroll\.sql/.test(e) ? tl("eSql") : /permission/.test(e) ? tl("eNoAccess") : /went wrong/.test(e) ? tl("eGeneric") : e;
    if (needsPayrollSql(e)) return tl("eSql");
    const m = e.message ?? "";
    if (m.includes("NO_ACCESS")) return tl("eNoAccess");
    if (m.includes("CHANGED")) return tl("eChanged");
    return e.hint && fx.locale === "en" ? e.hint : tl("eGeneric");
  };
  return { t, tl, fx, L, money: fx.money, dayText, shortDate, err };
}
