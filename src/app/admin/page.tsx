import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import { AdminCompany, accessOfRow, ago, idleDays, live, lastSeen } from "@/lib/admin-data";
import { lastDay, usd0 } from "@/lib/billing";
import { Card, PageTitle, Stat } from "@/components/admin/ui";
import { StateBadge } from "@/components/admin/AdminCompanies";
import AdminIcon from "@/components/admin/AdminIcon";

export default async function AdminHome() {
  const { db } = await requireAdminPage();
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const monthStart = new Date(); monthStart.setDate(1);
  const [{ data }, settings, { data: pays }, { data: recent }] = await Promise.all([
    db.rpc("admin_companies"),
    platformSettings(),
    db.from("billing_payments").select("amount").gte("paid_on", monthStart.toISOString().slice(0, 10)),
    db.from("billing_payments").select("id, company_id, amount, plan, method, paid_on, created_at").order("created_at", { ascending: false }).limit(6),
  ]);
  const rows = ((data ?? []) as AdminCompany[]).filter((c) => !c.is_demo);
  const acc = rows.map((c) => ({ c, a: accessOfRow(c) }));
  const name = new Map(rows.map((c) => [c.id, c.name]));
  const income = ((pays ?? []) as { amount: number }[]).reduce((s, p) => s + Number(p.amount || 0), 0);
  const priceOf = (plan: string | null) => (plan && plan in settings.prices ? settings.prices[plan as keyof typeof settings.prices] : settings.prices.monthly);
  const due30 = acc.filter((x) => live(x.a) && x.a.daysLeft <= 30);
  const expected = due30.reduce((s, x) => s + priceOf(x.a.state === "active" ? x.c.plan : null), 0);
  const attention = acc.filter((x) => x.a.state !== "courtesy" && (!live(x.a) || x.a.daysLeft <= 7)).sort((a, b) => a.a.daysLeft - b.a.daysLeft);
  const idle = acc.filter((x) => idleDays(x.c) >= 7).sort((a, b) => idleDays(b.c) - idleDays(a.c));
  const activeWeek = acc.filter((x) => idleDays(x.c) < 7).length;

  return (
    <>
      <PageTitle title={t("overview.title")} sub={t("overview.sub", { n: rows.length })} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon="calendar" tone="orange" label={t("overview.toCollect")} value={usd0(expected)} hint={t("overview.toCollectHint", { n: due30.length })} />
        <Stat icon="trend" tone="teal" label={t("overview.collected")} value={usd0(income)} />
        <Stat icon="users" label={t("overview.activeWeek")} value={`${activeWeek} / ${rows.length}`} />
        <Stat icon="clock" tone="amber" label={t("overview.idle")} value={idle.length} />
        <Stat icon="flask" label={t("overview.trials")} value={acc.filter((x) => x.a.state === "trial" || x.a.state === "beta").length} />
        <Stat icon="alert" tone="red" label={t("overview.blocked")} value={acc.filter((x) => x.a.state === "expired" || x.a.state === "suspended").length} />
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card title={t("overview.attention")} icon="alert" action={<Link href="/admin/companies" className="text-[13.5px] font-medium text-[#0f766e] hover:underline">{t("overview.seeAll")}</Link>}>
          {attention.length === 0 ? <p className="px-5 py-8 text-center text-[14.5px] text-slate-500">{t("overview.allGood")}</p> : (
            <ul className="divide-y divide-slate-100">
              {attention.map(({ c, a }) => (
                <li key={c.id}>
                  <Link href={`/admin/companies/${c.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{c.name}</p>
                      <p className="truncate text-[13px] text-slate-500">{c.owner_name || c.owner_email} · {a.until ? `${t("lastDay")} ${lastDay(a.until, locale)}` : ""}</p>
                    </div>
                    <StateBadge a={a} />
                    <span className="w-16 text-right text-[15px] font-semibold tabular-nums">{a.daysLeft}<span className="ml-1 text-[12px] font-normal text-slate-400">{t("d")}</span></span>
                    <AdminIcon name="back" size={16} className="rotate-180 text-slate-300" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-5">
          <Card title={t("overview.recentPayments")} icon="cash" action={<Link href="/admin/payments" className="text-[13.5px] font-medium text-[#0f766e] hover:underline">{t("overview.seeAll")}</Link>}>
            {((recent ?? []) as { id: string; company_id: string; amount: number; plan: string; method: string | null; paid_on: string }[]).length === 0
              ? <p className="px-5 py-6 text-[14px] text-slate-500">{t("noPayments")}</p>
              : <ul className="divide-y divide-slate-100">{((recent ?? []) as { id: string; company_id: string; amount: number; plan: string; method: string | null; paid_on: string }[]).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3 text-[14px]">
                    <span className="min-w-0 truncate"><span className="font-medium">{name.get(p.company_id) ?? "—"}</span> <span className="text-slate-500">· {t(`plan.${p.plan}`)} · {p.method}</span></span>
                    <span className="whitespace-nowrap font-semibold tabular-nums text-[#0f766e]">{usd0(p.amount)}</span>
                  </li>))}</ul>}
          </Card>
          <Card title={t("overview.idleTitle")} icon="clock">
            {idle.length === 0 ? <p className="px-5 py-6 text-[14px] text-slate-500">{t("overview.noIdle")}</p> : (
              <ul className="divide-y divide-slate-100">{idle.slice(0, 6).map(({ c }) => (
                <li key={c.id}><Link href={`/admin/companies/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-[14px] hover:bg-slate-50">
                  <span className="truncate font-medium">{c.name}</span><span className="whitespace-nowrap text-slate-500">{ago(lastSeen(c), locale)}</span>
                </Link></li>))}</ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
