import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { Card, PageTitle, Stat } from "@/components/admin/ui";
import { lastDay, usd0 } from "@/lib/billing";

type P = { id: string; company_id: string; amount: number; plan: string; method: string | null; note: string | null; paid_on: string; period_to: string | null; recorded_by: string | null };

export default async function AdminPayments() {
  const { db } = await requireAdminPage();
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const [{ data }, { data: cos }] = await Promise.all([
    db.from("billing_payments").select("*").order("paid_on", { ascending: false }).order("created_at", { ascending: false }).limit(500),
    db.from("companies").select("id, name"),
  ]);
  const pays = (data ?? []) as P[];
  const name = new Map(((cos ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const now = new Date();
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const sum = (f: (p: P) => boolean) => pays.filter(f).reduce((s, p) => s + Number(p.amount || 0), 0);
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const dt = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" });
  const th = "px-5 py-3 text-[12px] font-semibold uppercase tracking-wide text-slate-400";

  return (
    <>
      <PageTitle title={t("nav.payments")} sub={t("paymentsSub")} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon="trend" tone="teal" label={t("pThisMonth")} value={usd0(sum((p) => p.paid_on.startsWith(ym(now))))} />
        <Stat icon="calendar" label={t("pLastMonth")} value={usd0(sum((p) => p.paid_on.startsWith(ym(prev))))} />
        <Stat icon="cash" tone="orange" label={t("pYear")} value={usd0(sum((p) => p.paid_on.startsWith(String(now.getFullYear()))))} />
        <Stat icon="receipt" label={t("pCount")} value={pays.length} />
      </div>
      <Card className="mt-6">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[14px]">
            <thead><tr className="border-b border-slate-100"><th className={th}>{t("vDate")}</th><th className={th}>{t("col.company")}</th><th className={th}>{t("pPlan")}</th><th className={th}>{t("method")}</th><th className={th}>{t("pCovers")}</th><th className={`${th} text-right`}>{t("amount")}</th></tr></thead>
            <tbody>
              {pays.map((p) => (
                <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50/70">
                  <td className="px-5 py-3 text-slate-500">{dt(p.paid_on)}</td>
                  <td className="px-5 py-3"><Link href={`/admin/companies/${p.company_id}`} className="font-semibold hover:text-[#0f766e]">{name.get(p.company_id) ?? "—"}</Link>{p.note && <span className="block text-[12.5px] text-slate-500">{p.note}</span>}</td>
                  <td className="px-5 py-3">{t(`plan.${p.plan}`)}</td>
                  <td className="px-5 py-3">{p.method ? t(`m.${p.method}`) : "—"}</td>
                  <td className="px-5 py-3 text-slate-500">{p.period_to ? `${t("until")} ${lastDay(p.period_to, locale)}` : "—"}</td>
                  <td className="px-5 py-3 text-right font-semibold tabular-nums text-[#0f766e]">{usd0(p.amount)}</td>
                </tr>
              ))}
              {pays.length === 0 && <tr><td colSpan={6} className="px-5 py-12 text-center text-slate-500">{t("noPaymentsAll")}</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
