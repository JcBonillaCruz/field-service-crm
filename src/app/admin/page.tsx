import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import { AdminCompany, accessOfRow } from "@/lib/admin-data";
import { usd0 } from "@/lib/billing";
import AdminCompanies from "@/components/admin/AdminCompanies";

export default async function AdminHome() {
  const { db } = await requireAdminPage();
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const monthStart = new Date(); monthStart.setDate(1);
  const [{ data }, settings, { data: pays }] = await Promise.all([
    db.rpc("admin_companies"),
    platformSettings(),
    db.from("billing_payments").select("amount, paid_on").gte("paid_on", monthStart.toISOString().slice(0, 10)),
  ]);
  const rows = (data ?? []) as AdminCompany[];
  const acc = rows.map((c) => ({ c, a: accessOfRow(c) }));
  const count = (f: (x: (typeof acc)[number]) => boolean) => acc.filter(f).length;
  const income = ((pays ?? []) as { amount: number }[]).reduce((s, p) => s + Number(p.amount || 0), 0);
  const live = (x: (typeof acc)[number]) => x.a.state !== "courtesy" && x.a.state !== "expired" && x.a.state !== "suspended";
  const renew30 = acc.filter((x) => live(x) && x.a.daysLeft <= 30);
  const expected = renew30.reduce((s, x) => s + (x.a.state === "active" && x.c.plan && x.c.plan in settings.prices ? settings.prices[x.c.plan as keyof typeof settings.prices] : settings.prices.monthly), 0);

  const cards = [
    { k: "today", v: count((x) => live(x) && x.a.daysLeft <= 1), tone: "red" },
    { k: "expired", v: count((x) => x.a.state === "expired"), tone: "red" },
    { k: "week", v: count((x) => live(x) && x.a.daysLeft <= 7), tone: "amber" },
    { k: "trials", v: count((x) => x.a.state === "trial" || x.a.state === "beta"), tone: "slate" },
    { k: "paying", v: count((x) => x.a.state === "active"), tone: "teal" },
    { k: "income", v: usd0(income), tone: "teal" },
    { k: "expected", v: usd0(expected), tone: "slate" },
  ];
  const tone: Record<string, string> = { red: "text-red-700", amber: "text-amber-700", slate: "text-[#0b1f3a]", teal: "text-[#0f766e]" };

  return (
    <>
      <h1 className="text-[1.6rem] font-semibold tracking-tight text-[#0b1f3a]">{t("companiesTitle", { n: rows.length })}</h1>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {cards.map((c) => (
          <div key={c.k} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-[12.5px] font-medium text-slate-500">{t(`card.${c.k}`)}</p>
            <p className={`mt-1 text-[24px] font-semibold tabular-nums ${tone[c.tone]}`}>{c.v}</p>
          </div>
        ))}
      </div>
      <AdminCompanies rows={rows} locale={locale} prices={settings.prices} />
    </>
  );
}
