import { getTranslations } from "next-intl/server";
import SignOutButton from "@/components/SignOutButton";
import { Access, PAID_PLANS, PLAN_MONTHS, PlatformSettings, lastDay, perMonth, phoneDigits, savingPct, usd0 } from "@/lib/billing";
import SwitchCompanyLinks from "@/components/billing/SwitchCompanyLinks";
import type { AutoPay } from "@/lib/bp-billing";
import { PlanPickerButton, type PickerData } from "@/components/billing/PlanPicker";

// =====================================================================
// Paso 6.25 · Pantalla "Activa tu plan" cuando la prueba o el plan vencieron (o la cuenta está pausada).
// Sus datos NO se borran: al pagar, el superusuario activa y todo vuelve tal cual.
// =====================================================================
export default async function PlanLock({ access, settings, companyName, isOwner, others, card = false, auto = null, picker = null }: {
  access: Access; settings: PlatformSettings; companyName: string; isOwner: boolean; others: { id: string; name: string }[];
  card?: boolean; auto?: AutoPay | null; picker?: PickerData | null; // Paso 10.4b: pagar con tarjeta desde "Elige tu plan"
}) {
  const t = await getTranslations("planLock");
  const p = settings.prices;
  const text = encodeURIComponent(t("smsText", { company: companyName }));
  const digits = phoneDigits(settings.pay_phone);
  const title = access.state === "suspended" ? t("pausedTitle") : access.plan === "trial" || access.plan === "beta" ? t("trialTitle") : t("planTitle");

  return (
    <main data-bp-ready className="min-h-screen bg-[#f4f6f8] px-4 py-10">
      <div className="mx-auto max-w-[880px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-brightpro.png" alt="BrightPro" width={150} height={40} className="h-8 w-auto" />
        <div className="mt-6 rounded-2xl bg-white p-6 shadow-[0_12px_40px_rgba(15,40,60,0.08)] sm:p-10">
          <p className="text-[13px] font-semibold uppercase tracking-wide text-[#e8713a]">{companyName}</p>
          <h1 className="mt-1 text-[1.75rem] font-semibold tracking-tight text-[#0b1f3a]">{title}</h1>
          <p className="mt-2 max-w-[60ch] text-[15.5px] text-slate-600">
            {access.state === "suspended" ? t("pausedSub") : t("expiredSub", { date: access.until ? lastDay(access.until) : "" })} {t("dataSafe")}
          </p>

          {isOwner && card && picker && access.state !== "suspended" ? (
            <>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <PlanPickerButton data={picker} label={auto ? t("updateCardPlan") : t("chooseAndPay")} className="whitespace-nowrap rounded-xl bg-[#0b1f3a] px-5 py-3 text-[15px] font-bold text-white hover:bg-[#152b4d]" />
                {auto && <a href="/dashboard/billing/methods" className="whitespace-nowrap rounded-xl border border-slate-200 px-5 py-3 text-[15px] font-bold text-[#0b1f3a]">{t("changeCard")}</a>}
              </div>
              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:flex sm:items-center sm:justify-between sm:gap-6">
                <p className="text-[14px] text-slate-600">{t("howToPay")} {settings.pay_methods} · <b className="tabular-nums text-[#0b1f3a]">{settings.pay_phone}</b></p>
                <div className="mt-3 flex flex-wrap gap-2 sm:mt-0">
                  <a href={`sms:+${digits}?&body=${text}`} className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[14px] font-semibold text-[#0b1f3a] hover:border-slate-300">{t("sendText")}</a>
                  <a href={`https://wa.me/${digits}?text=${text}`} target="_blank" rel="noreferrer" className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[14px] font-semibold text-[#0b1f3a] hover:border-slate-300">WhatsApp</a>
                </div>
              </div>
            </>
          ) : isOwner ? (
            <>
              <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {PAID_PLANS.map((k) => {
                  const save = savingPct(p, k);
                  const best = k === "annual";
                  return (
                    <div key={k} className={`relative rounded-xl border p-4 ${best ? "border-[#14a39a] bg-[#f3fbf8] ring-2 ring-[#14a39a]/20" : "border-slate-200"}`}>
                      {best && <span className="absolute -top-2.5 left-4 rounded-full bg-[#0f766e] px-2 py-0.5 text-[11px] font-semibold text-white">{t("best")}</span>}
                      <p className="text-[14px] font-semibold text-[#0b1f3a]">{t(`plan.${k}`)}</p>
                      <p className="mt-2 text-[21px] font-semibold tabular-nums text-[#0b1f3a]">{usd0(p[k])}</p>
                      <p className="text-[13px] text-slate-500">{PLAN_MONTHS[k] > 1 ? t("perMonth", { v: usd0(Math.round(perMonth(p, k))) }) : t("everyMonth")}</p>
                      {save > 0 && <p className="mt-1.5 text-[12.5px] font-semibold text-[#0f766e]">{t("save", { n: save })}</p>}
                    </div>
                  );
                })}
              </div>

              <div className="mt-7 rounded-xl bg-[#0b1f3a] p-5 text-white sm:flex sm:items-center sm:justify-between sm:gap-6">
                <div>
                  <p className="text-[15px] font-semibold">{t("howToPay")}</p>
                  <p className="mt-1 text-[14px] text-white/75">{settings.pay_methods}</p>
                  <p className="mt-2 text-[22px] font-semibold tabular-nums tracking-wide">{settings.pay_phone}</p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 sm:mt-0">
                  <a href={`sms:+${digits}?&body=${text}`} className="whitespace-nowrap rounded-lg bg-white px-4 py-2.5 text-[14.5px] font-semibold text-[#0b1f3a] hover:bg-slate-100">{t("sendText")}</a>
                  <a href={`https://wa.me/${digits}?text=${text}`} target="_blank" rel="noreferrer" className="whitespace-nowrap rounded-lg border border-white/30 px-4 py-2.5 text-[14.5px] font-semibold text-white hover:bg-white/10">WhatsApp</a>
                </div>
              </div>
              <p className="mt-3 text-[13.5px] text-slate-500">{t("afterPay")}</p>
            </>
          ) : (
            <p className="mt-6 rounded-xl bg-slate-50 px-4 py-3 text-[15px] text-slate-600">{t("askOwner")}</p>
          )}

          <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
            {others.length > 0 && <SwitchCompanyLinks companies={others} label={t("goTo")} />}
            <div className="ml-auto"><SignOutButton /></div>
          </div>
        </div>
      </div>
    </main>
  );
}
