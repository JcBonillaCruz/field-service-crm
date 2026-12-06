"use client";

import { useLocale, useTranslations } from "next-intl";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { Access, PAID_PLANS, PLAN_MONTHS, Prices, lastDay, perMonth, phoneDigits, savingPct, usd0 } from "@/lib/billing";
import type { AutoPay } from "@/lib/bp-billing";
import { AutoPayBox, CardPlans } from "@/components/billing/CardPay";

// Paso 10.4: card = el servidor tiene Stripe (se puede pagar con tarjeta); auto = cobro automático de esta empresa
export type PayInfo = { prices: Prices; phone: string; methods: string; card?: boolean; auto?: AutoPay | null };

const panel = "z-50 mt-2 origin-top-right rounded-xl border border-slate-200 bg-white p-4 shadow-[0_16px_50px_rgba(15,40,60,0.18)] transition duration-200 ease-out data-[closed]:scale-95 data-[closed]:opacity-0";

// Paso 6.25: en la barra de arriba, días que quedan de la prueba o hasta cuándo está pagado, y cómo pagar
export default function HeaderPlan({ access, pay, canPay, company }: { access: Access; pay: PayInfo; canPay: boolean; company: string }) {
  const t = useTranslations("billing");
  const locale = useLocale();
  if (access.state === "courtesy") return null;
  const trial = access.state === "trial" || access.state === "beta";
  const soon = access.daysLeft <= 7;
  const label = trial
    ? t(access.state === "beta" ? "betaLeft" : "trialLeft", { days: access.daysLeft })
    : t("paidUntil", { date: access.until ? lastDay(access.until, locale) : "" });
  const text = encodeURIComponent(t("smsText", { company }));
  const digits = phoneDigits(pay.phone);
  const auto = pay.auto ?? null;
  const autoOk = Boolean(auto?.on && !auto.error && auto.status !== "past_due");

  return (
    <Popover className="relative">
      <PopoverButton className="mr-1 flex items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm hover:bg-white/70 focus:outline-none">
        <span className={`hidden xl:inline ${soon ? "font-medium text-[#b45309]" : "text-slate-500"}`}>{label}</span>
        {autoOk ? <span className="h-2 w-2 rounded-full bg-[#14a39a]" aria-label={t("autoOn")} /> : <span className="font-semibold text-[#e8713a]">{trial ? t("subscribe") : t("renew")}</span>}
      </PopoverButton>
      <PopoverPanel anchor="bottom end" transition className={`${panel} w-[23rem] max-w-[calc(100vw-1rem)]`}>
        <p className="font-semibold text-[#0b1f3a]">{label}</p>
        {canPay && auto ? (
          <div className="mt-3"><AutoPayBox auto={auto} until={access.until} /></div>
        ) : canPay && pay.card ? (
          <>
            <div className="mt-3"><CardPlans prices={pay.prices} until={access.until} /></div>
            <div className="mt-3 border-t border-slate-100 pt-3">
              <p className="text-[12.5px] text-slate-500">{t("orPhone")} {pay.methods} · <span className="font-semibold tabular-nums text-[#0b1f3a]">{pay.phone}</span></p>
              <div className="mt-2 flex gap-2">
                <a href={`sms:+${digits}?&body=${text}`} className="flex-1 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-center text-[13px] font-semibold text-[#0b1f3a] hover:border-slate-300">{t("textUs")}</a>
                <a href={`https://wa.me/${digits}?text=${text}`} target="_blank" rel="noreferrer" className="flex-1 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-center text-[13px] font-semibold text-[#0b1f3a] hover:border-slate-300">WhatsApp</a>
              </div>
            </div>
          </>
        ) : canPay ? (
          <>
            <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {PAID_PLANS.map((k) => {
                const save = savingPct(pay.prices, k);
                return (
                  <li key={k} className="flex items-center justify-between gap-3 px-3 py-2 text-[14px]">
                    <span className="text-slate-700">{t(`plan.${k}`)}{save > 0 && <span className="ml-2 text-[12px] font-semibold text-[#0f766e]">{t("save", { n: save })}</span>}</span>
                    <span className="whitespace-nowrap font-semibold tabular-nums text-[#0b1f3a]">{usd0(pay.prices[k])}{PLAN_MONTHS[k] > 1 && <span className="ml-1 text-[12px] font-normal text-slate-400">({usd0(Math.round(perMonth(pay.prices, k)))}/{t("mo")})</span>}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-[13px] text-slate-500">{t("howToPay")} {pay.methods}</p>
            <p className="text-[17px] font-semibold tabular-nums text-[#0b1f3a]">{pay.phone}</p>
            <div className="mt-3 flex gap-2">
              <a href={`sms:+${digits}?&body=${text}`} className="flex-1 whitespace-nowrap rounded-lg bg-[#0b1f3a] px-3 py-2 text-center text-[14px] font-semibold text-white hover:bg-[#16325a]">{t("sendText")}</a>
              <a href={`https://wa.me/${digits}?text=${text}`} target="_blank" rel="noreferrer" className="flex-1 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-center text-[14px] font-semibold text-[#0b1f3a] hover:border-slate-300">WhatsApp</a>
            </div>
          </>
        ) : <p className="mt-2 text-sm text-slate-500">{t("askOwner")}</p>}
      </PopoverPanel>
    </Popover>
  );
}
