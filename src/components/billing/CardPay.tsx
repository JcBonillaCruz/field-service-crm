"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PAID_PLANS, PLAN_MONTHS, Prices, lastDay, perMonth, savingPct, usd0 } from "@/lib/billing";
import type { AutoPay } from "@/lib/bp-billing";

type Plan = (typeof PAID_PLANS)[number];

// Pide la URL a la API y abre Stripe (Checkout o portal)
async function openStripe(path: string, body?: unknown) {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }).catch(() => null);
  const j = (await r?.json().catch(() => ({}))) as { url?: string; error?: string };
  if (r?.ok && j.url) { window.location.href = j.url; return null; }
  return j.error || "Something went wrong. Try again.";
}

const Spinner = () => <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />;

function CardIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" fill="#e9f7f4" stroke="currentColor" strokeWidth="1.6" />
      <path d="M2.5 9.5h19" stroke="currentColor" strokeWidth="1.6" /><path d="M6 15h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

// Paso 10.4 · Escoger plan y pagar con tarjeta (cobro automático). Círculos que se llenan, compactos.
export function CardPlans({ prices, until, wide = false }: { prices: Prices; until: string | null; wide?: boolean }) {
  const t = useTranslations("billing");
  const locale = useLocale();
  const [plan, setPlan] = useState<Plan>("monthly");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const deferred = until && new Date(until).getTime() - 86400000 - Date.now() > 3 * 86400000;
  const chargeDay = until ? lastDay(new Date(new Date(until).getTime() - 86400000).toISOString(), locale) : "";

  async function pay() {
    setBusy(true); setErr(null);
    const e = await openStripe("/api/billing/subscribe", { plan });
    if (e) { setErr(e); setBusy(false); }
  }

  return (
    <div>
      <div className={`grid gap-2 ${wide ? "sm:grid-cols-2 lg:grid-cols-4" : ""}`} role="radiogroup" aria-label={t("payCard")}>
        {PAID_PLANS.map((k) => {
          const on = plan === k;
          const save = savingPct(prices, k);
          return (
            <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setPlan(k)}
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${on ? "border-[#14a39a] bg-[#f3fbf8]" : "border-slate-200 bg-white hover:border-slate-300"}`}>
              <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#0f766e] bg-[#0f766e]" : "border-slate-300"}`}>
                {on && <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden><path d="M2.5 6.2l2.3 2.3 4.7-5" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-semibold text-[#0b1f3a]">{t(`plan.${k}`)}</span>
                {save > 0 && <span className="block text-[11.5px] font-semibold text-[#0f766e]">{t("save", { n: save })}</span>}
              </span>
              <span className="whitespace-nowrap text-right">
                <span className="block text-[14px] font-semibold tabular-nums text-[#0b1f3a]">{usd0(prices[k])}</span>
                {PLAN_MONTHS[k] > 1 && <span className="block text-[11px] text-slate-400">{usd0(Math.round(perMonth(prices, k)))}/{t("mo")}</span>}
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" onClick={pay} disabled={busy}
        className="mt-3 inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0f766e] px-4 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#0c5f59] disabled:opacity-70 sm:w-auto">
        {busy ? <Spinner /> : <CardIcon />}{busy ? t("opening") : t("payCard")}
      </button>
      <p className="mt-2 text-[12.5px] text-slate-500">{deferred ? t("firstCharge", { date: chargeDay }) : t("payCardSub")}</p>
      {err && <p className="mt-1.5 text-[12.5px] font-medium text-red-600">{err}</p>}
    </div>
  );
}

// Estado del cobro automático: tarjeta, próximo cobro, no se renovará o cobro rechazado
export function AutoPayBox({ auto, until }: { auto: AutoPay; until: string | null }) {
  const t = useTranslations("billing");
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale, { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" }) : "");
  const failed = Boolean(auto.error) || auto.status === "past_due" || auto.status === "unpaid";
  const brand = auto.brand ? auto.brand.charAt(0).toUpperCase() + auto.brand.slice(1) : "Card";

  async function manage() {
    setBusy(true); setErr(null);
    const e = await openStripe("/api/billing/portal");
    if (e) { setErr(e); setBusy(false); }
  }

  return (
    <div className={`rounded-xl border px-3.5 py-3 ${failed ? "border-red-200 bg-red-50/60" : "border-slate-200 bg-white"}`} style={{ borderLeft: `3px solid ${failed ? "#dc2626" : auto.cancelAtEnd ? "#e8713a" : "#14a39a"}` }}>
      <p className={`text-[13.5px] font-semibold ${failed ? "text-red-700" : "text-[#0b1f3a]"}`}>{failed ? t("cardFailed") : auto.cancelAtEnd ? t("willEnd", { date: until ? lastDay(until, locale) : "" }) : t("autoOn")}</p>
      <p className="mt-0.5 text-[12.5px] text-slate-500">
        {auto.last4 && <span className="mr-2 inline-flex items-center gap-1 text-slate-600"><CardIcon />{t("autoCard", { brand, last4: auto.last4 })}</span>}
        {!failed && !auto.cancelAtEnd && auto.next && t("nextCharge", { date: date(auto.next) })}
      </p>
      <button type="button" onClick={manage} disabled={busy}
        className={`mt-2.5 inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-colors disabled:opacity-70 ${failed ? "bg-red-600 text-white hover:bg-red-700" : "border border-slate-200 text-[#0b1f3a] hover:border-slate-300"}`}>
        {busy && <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" aria-hidden />}
        {failed ? t("updateCard") : auto.cancelAtEnd ? t("reactivate") : t("manageCard")}
      </button>
      {err && <p className="mt-1.5 text-[12.5px] font-medium text-red-600">{err}</p>}
    </div>
  );
}
