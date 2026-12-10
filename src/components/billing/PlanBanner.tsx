import { getLocale, getTranslations } from "next-intl/server";
import { Access, lastDay, phoneDigits } from "@/lib/billing";
import type { AutoPay } from "@/lib/bp-billing";

// Paso 6.25: aviso arriba de cada pantalla cuando faltan 7 días o menos (prueba o plan)
export default async function PlanBanner({ access, canPay, phone, company, auto = null }: { access: Access; canPay: boolean; phone: string; company: string; auto?: AutoPay | null }) {
  if (access.state === "courtesy" || access.daysLeft > 7 || !access.until) return null;
  // Paso 10.4: con cobro automático activo no se le pide pagar; si la tarjeta falló, el aviso es rojo
  const failed = Boolean(auto && (auto.error || auto.status === "past_due"));
  if (auto?.on && !failed) return null;
  const t = await getTranslations("billing");
  if (failed && canPay) return (
    <div className="px-3 pt-3 sm:px-6"><div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[14.5px] text-red-800">
      <span className="min-w-0 flex-1">{t("cardFailed")}</span>
      <a href="/dashboard/billing/methods" className="whitespace-nowrap font-semibold underline underline-offset-2">{t("updateCard")}</a>
    </div></div>
  );
  const locale = await getLocale();
  const date = lastDay(access.until, locale);
  const msg = access.daysLeft <= 1 ? t("bannerToday", { date }) : t("bannerDays", { days: access.daysLeft, date });
  return (
    <div className="px-3 pt-3 sm:px-6"><div className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-3 text-[14.5px] ${access.daysLeft <= 1 ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
      <span className="min-w-0 flex-1">{msg} {canPay ? t("bannerPay", { phone }) : t("askOwner")}</span>
      {canPay && <a href={`sms:+${phoneDigits(phone)}?&body=${encodeURIComponent(t("smsText", { company }))}`} className="whitespace-nowrap font-semibold underline underline-offset-2">{t("sendText")}</a>}
    </div></div>
  );
}
