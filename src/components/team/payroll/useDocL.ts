import { useTranslations } from "next-intl";
import { useFinTx } from "@/i18n/useFinTx";
import type { DocL } from "@/lib/payroll-pdf";

export type CoInfo = { id: string; name: string; logo: string | null; address: string };
// Paso N.1b · Textos, dinero y fechas de los PDF de nómina en el idioma de quien los ve
export function useDocL(co: CoInfo): DocL {
  const t = useTranslations("payDoc"), fx = useFinTx();
  return { t: t as unknown as DocL["t"], lang: fx.locale === "es" ? "es" : "en", money: fx.money, pay: fx.pay, company: co.name, logo: co.logo, address: co.address,
    date: (d) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString(fx.tag, { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) };
}
