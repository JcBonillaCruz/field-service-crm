"use client";
import { useOnNavy } from "@/components/header-tone";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { Access, Prices, lastDay, phoneDigits } from "@/lib/billing";
import type { AutoPay } from "@/lib/bp-billing";

// Paso 10.4: card = el servidor tiene Stripe; auto = cobro automático de esta empresa
export type PayInfo = { prices: Prices; phone: string; methods: string; card?: boolean; auto?: AutoPay | null };

const panel = "z-50 mt-2 origin-top-right rounded-xl border border-slate-200 bg-white p-4 shadow-[0_16px_50px_rgba(15,40,60,0.18)] transition duration-200 ease-out data-[closed]:scale-95 data-[closed]:opacity-0";

// Paso 6.25 → 10.4b: en la barra de arriba solo lo necesario. Con el pago automático al día no se muestra nada;
// lo demás (plan, tarjeta, facturas) vive en el apartado Facturación.
export default function HeaderPlan({ access, pay, canPay, company }: { access: Access; pay: PayInfo; canPay: boolean; company: string }) {
  const navy = useOnNavy(); // Paso M.0: letras claras sobre la barra azul marino
  const t = useTranslations("billing");
  const locale = useLocale();
  if (access.state === "courtesy" || access.state === "expired") return null; // vencida: el aviso grande de arriba ya lo dice (ReadOnlyGate)
  const auto = pay.auto ?? null;
  if (auto?.on && !auto.error && auto.status !== "past_due") return null;
  const trial = access.state === "trial" || access.state === "beta";
  const soon = access.daysLeft <= 7;
  const label = trial
    ? t(access.state === "beta" ? "betaLeft" : "trialLeft", { days: access.daysLeft })
    : t("paidUntil", { date: access.until ? lastDay(access.until, locale) : "" });
  const cta = <span className="font-semibold text-[#e8713a]">{trial ? t("subscribe") : t("renew")}</span>;
  const shown = <span className={`hidden xl:inline ${soon ? (navy ? "font-medium text-amber-300" : "font-medium text-[#b45309]") : navy ? "text-white/70" : "text-slate-500"}`}>{label}</span>;

  if (canPay && pay.card) {
    return <Link href="/dashboard/billing" prefetch={false} className={`mr-1 flex items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm ${navy ? "hover:bg-white/10" : "hover:bg-white/70"}`}>{shown}{cta}</Link>;
  }
  const digits = phoneDigits(pay.phone);
  const text = encodeURIComponent(t("smsText", { company }));
  return (
    <Popover className="relative">
      <PopoverButton className={`mr-1 flex items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm focus:outline-none ${navy ? "hover:bg-white/10" : "hover:bg-white/70"}`}>{shown}{cta}</PopoverButton>
      <PopoverPanel anchor="bottom end" transition className={`${panel} w-[20rem]`}>
        <p className="font-semibold text-[#0b1f3a]">{label}</p>
        {canPay ? <>
          <p className="mt-3 text-[13px] text-slate-500">{t("howToPay")} {pay.methods}</p>
          <p className="text-[17px] font-semibold tabular-nums text-[#0b1f3a]">{pay.phone}</p>
          <div className="mt-3 flex gap-2">
            <a href={`sms:+${digits}?&body=${text}`} className="flex-1 whitespace-nowrap rounded-lg bg-[#0b1f3a] px-3 py-2 text-center text-[14px] font-semibold text-white hover:bg-[#16325a]">{t("textUs")}</a>
            <a href={`https://wa.me/${digits}?text=${text}`} target="_blank" rel="noreferrer" className="flex-1 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-center text-[14px] font-semibold text-[#0b1f3a] hover:border-slate-300">WhatsApp</a>
          </div>
        </> : <p className="mt-2 text-sm text-slate-500">{t("askOwner")}</p>}
      </PopoverPanel>
    </Popover>
  );
}
