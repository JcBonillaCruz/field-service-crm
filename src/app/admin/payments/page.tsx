import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage, showsTestCompanies } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import { AdminCompany, accessOfRow, live } from "@/lib/admin-data";
import { PAID_PLANS, lastDay, usd0 } from "@/lib/billing";
import { Card, PageTitle, Stat } from "@/components/admin/ui";
import RegisterPayment from "@/components/admin/RegisterPayment";
import RemindLinks from "@/components/admin/RemindLinks";
import PaymentsTable from "@/components/admin/PaymentsTable";

type P = { id: string; company_id: string; amount: number; refunded: number; plan: string; method: string | null; note: string | null; paid_on: string; period_to: string | null };

// Paso 6.27 · Payments: totales, renovaciones que vienen, planes vendidos e historial con filtro por forma de pago
export default async function AdminPayments() {
  const { db, env } = await requireAdminPage();
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const [{ data }, { data: cos }, settings] = await Promise.all([
    db.from("billing_payments").select("id, company_id, amount, refunded, plan, method, note, paid_on, period_to").order("paid_on", { ascending: false }).order("created_at", { ascending: false }).limit(500),
    db.rpc("admin_companies"),
    platformSettings(db),
  ]);
  const pays = (data ?? []) as P[];
  const rows = ((cos ?? []) as AdminCompany[]).filter((c) => showsTestCompanies(env) || !c.is_demo);
  const name = Object.fromEntries(rows.map((c) => [c.id, c.name]));
  const now = new Date();
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const sum = (f: (p: P) => boolean) => pays.filter(f).reduce((s, p) => s + Number(p.amount || 0) - Number(p.refunded || 0), 0);
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const priceOf = (plan: string | null) => (plan && plan in settings.prices ? settings.prices[plan as keyof typeof settings.prices] : settings.prices.monthly);
  const upcoming = rows.map((c) => ({ c, a: accessOfRow(c) })).filter((x) => live(x.a) && x.a.state !== "courtesy" && x.a.daysLeft <= 30).sort((a, b) => a.a.daysLeft - b.a.daysLeft);
  const expected = upcoming.reduce((s, x) => s + priceOf(x.a.state === "active" ? x.c.plan : null), 0);
  const overdue = rows.map((c) => accessOfRow(c)).filter((a) => a.state === "expired").length;
  const sold = PAID_PLANS.map((p) => ({ p, n: pays.filter((x) => x.plan === p).length }));
  const maxSold = Math.max(1, ...sold.map((s) => s.n));

  return (
    <>
      <PageTitle title={t("nav.payments")} sub={t("x.paymentsSub")}
        action={<RegisterPayment companies={rows.map((c) => ({ id: c.id, name: c.name }))} prices={settings.prices} primary />} />
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-5">
        <Stat icon="trend" tone="teal" valueTone label={t("pThisMonth")} value={usd0(sum((p) => p.paid_on.startsWith(ym(now))))} hint={now.toLocaleDateString(locale, { month: "long" })} />
        <Stat icon="calendar" label={t("pLastMonth")} value={usd0(sum((p) => p.paid_on.startsWith(ym(prev))))} hint={prev.toLocaleDateString(locale, { month: "long" })} />
        <Stat icon="cash" tone="blue" label={t("pYear")} value={usd0(sum((p) => p.paid_on.startsWith(String(now.getFullYear()))))} hint={String(now.getFullYear())} />
        <Stat icon="clock" tone="orange" valueTone label={t("x.expected30")} value={usd0(expected)} hint={t("overview.toCollectHint", { n: upcoming.length })} />
        <Stat icon="alert" tone="red" valueTone label={t("x.blockedAccounts")} value={overdue} hint={overdue ? t("x.needCall") : t("x.allOpen")} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Card title={t("x.upcoming")} action={<span className="text-[12px] text-[#5b6675]">{t("x.next30")} · {usd0(expected)}</span>}>
          {upcoming.length === 0 ? <p className="px-5 py-8 text-center text-[14px] text-[#5b6675]">{t("x.noUpcoming")}</p> : (
            <ul className="divide-y divide-[#f1f3f5]">
              {upcoming.map(({ c, a }) => {
                const d = a.until ? new Date(a.until) : null;
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3 transition-colors hover:bg-[#f7faf9]">
                    <div className="w-[46px] rounded-[10px] bg-[#f6f7f9] py-1.5 text-center">
                      <p className="text-[10px] font-bold uppercase text-[#5b6675]">{d?.toLocaleDateString(locale, { month: "short", timeZone: "America/Chicago" })}</p>
                      <p className="text-[16px] font-extrabold leading-tight">{d?.toLocaleDateString(locale, { day: "numeric", timeZone: "America/Chicago" })}</p>
                    </div>
                    <Link href={`/admin/companies?open=${c.id}`} prefetch={false} className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-bold">{c.name}</p>
                      <p className="text-[12px] text-[#5b6675]">{t(`state.${a.state}`)} · {a.until ? `${t("lastDay")} ${lastDay(a.until, locale)}` : ""}</p>
                    </Link>
                    <b className="text-[14px]">{usd0(priceOf(a.state === "active" ? c.plan : null))}</b>
                    <RemindLinks name={c.name} phone={c.phone} access={a} prices={settings.prices} locale={locale} compact />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card title={t("x.plansSold")}>
          <div className="space-y-3.5 p-5">
            {sold.map(({ p, n }) => (
              <div key={p} className="flex items-center gap-3">
                <span className="w-24 text-[13px] font-semibold">{t(`plan.${p}`)}</span>
                <div className="h-2 flex-1 rounded-full bg-[#eef1f4]"><div className="h-2 rounded-full bg-[#0f766e]" style={{ width: `${(n / maxSold) * 100}%` }} /></div>
                <span className="w-24 text-right text-[12.5px] text-[#5b6675]">{usd0(settings.prices[p])} · {n}</span>
              </div>
            ))}
            <p className="pt-1 text-[12px] text-[#5b6675]">{t("x.pricesFrom")}</p>
          </div>
        </Card>
      </div>

      <PaymentsTable pays={pays} names={name} locale={locale} />
    </>
  );
}
