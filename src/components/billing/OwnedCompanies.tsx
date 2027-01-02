import { getLocale, getTranslations } from "next-intl/server";
import { lastDay } from "@/lib/billing";
import type { OwnedRow } from "@/lib/billing-data";
import { PlanButtons } from "@/components/billing/SubscriptionActions";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Paso N.7 · Todas las compañías del dueño y lo que paga por cada una. Se activan y se manejan desde aquí, con la misma tarjeta.
export default async function OwnedCompanies({ rows, currentId }: { rows: OwnedRow[]; currentId: string }) {
  const t = await getTranslations("billingPage");
  const locale = await getLocale();
  const d = (iso: string) => new Date(iso).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
  const paying = rows.filter((r) => r.monthly > 0), sum = paying.reduce((a, r) => a + r.monthly, 0);
  return (
    <section className="rounded-2xl border border-[#e6e9ed] bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-4 sm:px-6">
        <h2 className="text-[16px] font-extrabold text-[#0b1f3a]">{t("mine.title", { n: rows.length })}</h2>
        {sum > 0 && <p className="text-[14px] text-[#5b6675]">{t(paying.every((r) => r.plan === "monthly") ? "mine.total" : "mine.totalAvg")} <b className="text-[17px] tabular-nums text-[#0b1f3a]">{money(sum)}</b></p>}
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-[#f1f3f5] px-5 py-4 sm:px-6">
            <div className="min-w-[200px] flex-1">
              <p className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-[#0b1f3a]">{r.name}
                {r.main && <span className="rounded-full bg-[#eef1f4] px-2 py-0.5 text-[11.5px] font-bold text-[#334155]">{t("mine.main")}</span>}
                {r.id === currentId && <span className="text-[12px] font-semibold text-[#0f766e]">{t("mine.here")}</span>}</p>
              <p className={`mt-0.5 text-[13.5px] ${r.failed || r.state === "expired" ? "font-semibold text-red-700" : "text-[#5b6675]"}`}>
                {r.state === "courtesy" ? t("st.courtesy") : r.failed ? t("st.failed") : r.next ? t("mine.next", { d: d(r.next) }) : r.cancelAtEnd && r.until ? t("wontRenew", { d: lastDay(r.until, locale) })
                  : r.unpaid ? t("mine.unpaid") : r.state === "expired" ? t("st.expired") : r.until ? t(r.state === "trial" || r.state === "beta" ? "mine.trial" : "paidThrough", { d: lastDay(r.until, locale) }) : ""}
                {r.last4 && ` · ${(r.brand || "card").replace(/^\w/, (c) => c.toUpperCase())} •••• ${r.last4}`}</p>
              <p className="mt-0.5 text-[13px] text-[#5b6675]">{r.maxUsers ? t("mine.users", { n: r.users, max: r.maxUsers }) : t("usersNoLimit", { n: r.users })}</p>
            </div>
            {r.state !== "courtesy" && <p className="text-right text-[16px] font-bold tabular-nums text-[#0b1f3a]">{money(r.total)}<span className="block text-[12.5px] font-medium text-[#5b6675]">{t(`per.${r.plan ?? "monthly"}`)}</span></p>}
            {r.picker && <PlanButtons picker={r.picker} hasAuto={Boolean(r.plan)} cancelAtEnd={r.cancelAtEnd} primaryLabel={r.plan ? t("changePlan") : r.unpaid ? t("mine.pay", { v: money(r.total) }) : t("mine.activate")} />}
          </li>
        ))}
      </ul>
      {rows.filter((r) => r.last4).length > 0 && <p className="border-t border-[#f1f3f5] px-5 py-3 text-[13px] text-[#5b6675] sm:px-6">{t("mine.note")}</p>}
    </section>
  );
}
