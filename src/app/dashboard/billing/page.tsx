import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { accessOf, lastDay, type Billing } from "@/lib/billing";
import { platformSettings } from "@/lib/platform";
import { stripeReady } from "@/lib/stripe";
import { autoPayFor, quoteFor, type PaidPlan } from "@/lib/bp-billing";
import { billingRow, ownedCompanies, pickerFor } from "@/lib/billing-data";
import OwnedCompanies from "@/components/billing/OwnedCompanies";
import { DetailsButton, PlanButtons } from "@/components/billing/SubscriptionActions";

export const dynamic = "force-dynamic";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const card = "rounded-2xl border border-[#e6e9ed] bg-white p-5 sm:p-6";
const kicker = "text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#5b6675]";

// Paso 10.4b · Facturación › Suscripción: tu plan, forma de pago, datos de facturación y lo que usas
export default async function BillingSubscription() {
  const { current, user, companies } = await getSession();
  const t = await getTranslations("billingPage");
  const locale = await getLocale();
  const db = admin();
  if (!current || !db) return null;
  const [row, auto, settings, { count: seats }] = await Promise.all([
    billingRow(db, current.id), autoPayFor(db, current.id), platformSettings(db),
    db.from("company_members").select("user_id", { count: "exact", head: true }).eq("company_id", current.id).eq("is_active", true),
  ]);
  const d = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }) : "—");

  if (!row) return <section className={card}><p className="text-[14px] text-[#5b6675]">{t("notReady")}</p></section>;
  const access = accessOf({ company_id: current.id, plan: row.plan, access_until: row.access_until, suspended: false, suspended_reason: null, founder: false, notes: null, created_at: row.created_at } as Billing);
  const courtesy = row.plan === "courtesy";
  const owned = companies.filter((c) => c.role === "owner").map((c) => ({ id: c.id, name: c.name }));
  const mine = stripeReady() && current.role === "owner" && owned.length > 1 ? await ownedCompanies(db, owned) : [];
  const card$ = stripeReady() && !courtesy;
  const picker = card$ ? await pickerFor(db, current.id, owned.map((c) => c.id)) : null;
  const plan = (auto?.plan ?? null) as PaidPlan | null;
  const q = plan ? await quoteFor(db, current.id, plan, settings) : null;
  const failed = Boolean(auto && (auto.error || auto.status === "past_due"));
  const limit = (settings.included_users ?? 5) + (row.extra_users ?? 0) + (row.gift_users ?? 0);
  const used = seats ?? 0;

  return (
    <>
      <div>
        <h1 className="text-[18px] font-bold text-[#0b1f3a]">{t("nav.subscription")}</h1>
        <p className="mt-1 text-[14px] text-[#5b6675]">{t("subSub")}</p>
      </div>

      {failed && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-[14px] text-red-800">
          <span className="min-w-0 flex-1 font-semibold">{t("failedBanner")}</span>
          <Link href="/dashboard/billing/methods" className="whitespace-nowrap font-bold underline underline-offset-2">{t("updateCard")}</Link>
        </div>
      )}

      {mine.some((m) => m.state !== "courtesy") && <OwnedCompanies rows={mine} currentId={current.id} />}

      <div className="grid gap-4 md:grid-cols-2">
        <section className={card}>
          <div className="flex items-start justify-between gap-3">
            <div><p className={kicker}>{t("yourPlanK")}</p>
              <h2 className="mt-1 text-[15.5px] font-semibold text-[#0b1f3a]">{courtesy ? t("courtesyPlan") : plan ? `BrightPro · ${t(`p.${plan}`)}` : access.unpaid ? t("unpaidPlan") : access.state === "trial" || access.state === "beta" ? t("trialPlan") : t("phonePlan")}</h2></div>
            <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-bold ${failed ? "bg-red-50 text-red-700" : access.state === "expired" ? "bg-red-50 text-red-700" : "bg-[#e9f7f4] text-[#0f766e]"}`}>
              {failed ? t("st.failed") : courtesy ? t("st.courtesy") : access.unpaid ? t("st.unpaid") : t(`st.${access.state}`)}</span>
          </div>
          {courtesy ? <p className="mt-3 text-[14px] text-[#5b6675]">{t("courtesyText")}</p> : <>
            {q && <p className="mt-2.5 text-[19px] font-bold text-[#0b1f3a]">{money(q.total)} <span className="text-[13px] font-medium text-[#5b6675]">{t(`per.${q.plan}`)}</span></p>}
            <p className="mt-1 text-[13.5px] text-[#5b6675]">
              {auto ? (auto.cancelAtEnd ? t("wontRenew", { d: lastDay(row.access_until, locale) }) : t("autoRenews", { d: d(auto.next) }))
                : access.unpaid ? t("unpaidText") : access.until ? (access.state === "trial" || access.state === "beta" ? t("trialEnds", { d: lastDay(access.until, locale), n: access.daysLeft }) : t("paidThrough", { d: lastDay(access.until, locale) })) : ""}
            </p>
            {row.promo_note && <p className="mt-2 inline-block rounded-lg bg-[#fff7ed] px-2.5 py-1 text-[12.5px] font-semibold text-[#c2410c]">{row.promo_note}</p>}
            {picker && <div className="mt-5"><PlanButtons picker={picker} hasAuto={Boolean(auto)} cancelAtEnd={Boolean(auto?.cancelAtEnd)} primaryLabel={auto ? t("changePlan") : t("turnOnAuto")} /></div>}
            {!auto && <p className="mt-3 text-[12.5px] text-[#5b6675]">{t("orPhone", { m: settings.pay_methods, p: settings.pay_phone })}</p>}
          </>}
        </section>

        <section className={card}>
          <div className="flex items-center justify-between"><p className={kicker}>{t("payMethod")}</p>
            {card$ && <Link href="/dashboard/billing/methods" className="text-[13.5px] font-bold text-[#0f766e] hover:underline">{t("change")}</Link>}</div>
          {auto?.last4 ? (
            <div className="mt-4 flex items-center gap-3.5">
              <span className="flex h-[34px] w-[52px] items-center justify-center rounded-[7px] bg-[#1a2a6c] text-[11px] font-extrabold italic text-white">{(auto.brand || "card").toUpperCase().slice(0, 4)}</span>
              <div><p className="text-[16px] font-extrabold text-[#0b1f3a]">{(auto.brand || "Card").replace(/^\w/, (c) => c.toUpperCase())} •••• {auto.last4}</p><p className="text-[13px] text-[#5b6675]">{t("defaultCard")}</p></div>
            </div>
          ) : <p className="mt-4 text-[14px] text-[#5b6675]">{courtesy ? t("noCardNeeded") : picker?.main ? t("canUseMain", { k: `${picker.main.brand.replace(/^\w/, (c) => c.toUpperCase())} •••• ${picker.main.last4}`, c: picker.main.name }) : t("noCard")}</p>}
          {!courtesy && <p className="mt-4 text-[13px] text-[#5b6675]">{t("invoiceByEmail")}</p>}
        </section>
      </div>

      {!courtesy && (
        <section className={card}>
          <div className="flex items-center justify-between gap-3"><h2 className="text-[16px] font-extrabold text-[#0b1f3a]">{t("details")}</h2>
            <DetailsButton name={row.billing_name ?? user.fullName ?? ""} address={row.billing_address ?? ""} /></div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div><p className="text-[13px] font-bold">{t("contact")}</p><p className="mt-0.5 text-[13.5px] text-[#5b6675]">{row.billing_name || user.fullName || "—"}<br />{user.email}</p></div>
            <div><p className="text-[13px] font-bold">{t("address")}</p><p className="mt-0.5 text-[13.5px] text-[#5b6675]">{row.billing_address || "—"}</p></div>
            <div><p className="text-[13px] font-bold">{t("period")}</p><p className="mt-0.5 text-[13.5px] text-[#5b6675]">{plan ? t(`p.${plan}`) : "—"}</p></div>
            <div><p className="text-[13px] font-bold">{t("nextPay")}</p><p className="mt-0.5 text-[13.5px] text-[#5b6675]">{auto && !auto.cancelAtEnd && q ? `${d(auto.next)} · ${money(q.total)}` : "—"}</p></div>
          </div>
        </section>
      )}

      <section className={card}>
        <h2 className="text-[16px] font-extrabold text-[#0b1f3a]">{t("usage")}</h2>
        <div className="mt-4">
          <div className="flex justify-between text-[13.5px]"><span className="font-bold">{t("appUsers")}</span><span className="text-[#5b6675]">{courtesy ? t("usersNoLimit", { n: used }) : t("usedOf", { n: used, max: limit })}</span></div>
          {!courtesy && <div className="mt-2 h-2 rounded-full bg-[#eef1f4]"><div className="h-2 rounded-full bg-[#14a39a]" style={{ width: `${Math.min(100, (used / Math.max(1, limit)) * 100)}%` }} /></div>}
          {!courtesy && <p className="mt-2 text-[12.5px] text-[#5b6675]">{t("usersHint", { inc: settings.included_users ?? 5, extra: row.extra_users ?? 0, gift: row.gift_users ?? 0, v: money(settings.extra_user_price ?? 5) })}</p>}
        </div>
      </section>
    </>
  );
}
