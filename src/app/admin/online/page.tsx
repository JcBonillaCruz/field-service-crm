import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { usd0 } from "@/lib/billing";
import { feePercent, stripeLive, stripeReady } from "@/lib/stripe";
import { Card, PageTitle, Stat } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

type Acct = { company_id: string; status: string; charges_enabled: boolean; payouts_enabled: boolean; due_count: number; live: boolean; updated_at: string };
type Pay = { company_id: string; amount: number; fee: number; app_fee: number; refunded: number; status: string; created_at: string };
type Auto = { company_id: string; sub_plan: string | null; sub_status: string | null; card_brand: string | null; card_last4: string | null; cancel_at_period_end: boolean; next_charge_at: string | null; last_charge_error: string | null; auto_renew: boolean; stripe_subscription_id: string | null };

const pill = (tone: "teal" | "amber" | "slate" | "red", text: string) => {
  const c = { teal: "bg-[#e2f3ef] text-[#0f766e]", amber: "bg-amber-50 text-amber-700", slate: "bg-[#eef1f5] text-[#475569]", red: "bg-[#fdecec] text-[#c03434]" }[tone];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${c}`}>{text}</span>;
};

// =====================================================================
// Paso 10.4 · Cobros en línea: cuentas Stripe conectadas de cada empresa (lo que cobran, tarifas, comisión de BrightPro)
// y los planes de BrightPro con pago automático. Lee la base que se esté viendo (Producción o Beta).
// =====================================================================
export default async function AdminOnline() {
  const { db } = await requireAdminPage();
  const t = await getTranslations("adminOnline");
  const ta = await getTranslations("admin");
  const locale = await getLocale();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const yearStart = new Date(now.getFullYear(), 0, 1).toISOString();

  const [{ data: accts }, { data: pays }, { data: autos }, { data: cos }, { data: asks }] = await Promise.all([
    db.from("stripe_accounts").select("company_id, status, charges_enabled, payouts_enabled, due_count, live, updated_at"),
    db.from("stripe_payments").select("company_id, amount, fee, app_fee, refunded, status, created_at").in("status", ["succeeded", "partially_refunded", "refunded"]).order("created_at", { ascending: false }).limit(5000),
    db.from("company_billing").select("company_id, sub_plan, sub_status, card_brand, card_last4, cancel_at_period_end, next_charge_at, last_charge_error, auto_renew, stripe_subscription_id").not("stripe_subscription_id", "is", null),
    db.from("companies").select("id, name"),
    db.from("stripe_help_requests").select("company_id").is("handled_at", null),
  ]);
  const asked = new Set(((asks ?? []) as { company_id: string }[]).map((r) => r.company_id));
  const name = new Map(((cos ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const A = (accts ?? []) as Acct[];
  const P = (pays ?? []) as Pay[];
  const U = ((autos ?? []) as Auto[]).filter((a) => !["canceled", "incomplete_expired", "incomplete"].includes(a.sub_status || ""));
  const net = (p: Pay) => Number(p.amount || 0) - Number(p.refunded || 0);
  const sum = (xs: Pay[], f: (p: Pay) => number) => xs.reduce((s, p) => s + f(p), 0);
  const month = P.filter((p) => p.created_at >= monthStart);
  const year = P.filter((p) => p.created_at >= yearStart);
  const active = A.filter((a) => a.charges_enabled).length;
  const failed = U.filter((a) => a.last_charge_error || a.sub_status === "past_due").length;
  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale, { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" }) : "—");

  const rows = A.map((a) => {
    const mine = P.filter((p) => p.company_id === a.company_id);
    return { a, n: name.get(a.company_id) ?? "—", m: sum(mine.filter((p) => p.created_at >= monthStart), net), total: sum(mine, net), fees: sum(mine, (p) => Number(p.fee || 0)), comm: sum(mine, (p) => Number(p.app_fee || 0)), last: mine[0]?.created_at ?? null };
  }).sort((x, y) => y.total - x.total || x.n.localeCompare(y.n));

  const mode = !stripeReady() ? t("none") : stripeLive() ? t("live") : t("test");
  const th = "px-4 py-2.5 text-left text-[11.5px] font-bold uppercase tracking-wide text-[#6b7583]";
  const td = "px-4 py-3 text-[13px] tabular-nums";

  return (
    <>
      <PageTitle title={t("title")} sub={t("sub")}
        action={<div className="flex flex-wrap gap-2">{pill(stripeLive() ? "teal" : "amber", t("mode", { m: mode }))}{pill("slate", t("fee", { n: feePercent() }))}</div>} />

      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-5">
        <Stat icon="card" tone="teal" label={t("sActive")} value={active} hint={t("sActiveHint", { n: A.length })} />
        <Stat icon="cash" tone="blue" label={t("sMonth")} value={usd0(Math.round(sum(month, net)))} hint={t("sMonthHint", { n: month.length })} />
        <Stat icon="receipt" label={t("sFees")} value={usd0(Math.round(sum(month, (p) => Number(p.fee || 0)) * 100) / 100)} hint={t("sFeesHint")} />
        <Stat icon="trend" tone="orange" valueTone label={t("sCommission")} value={usd0(Math.round(sum(month, (p) => Number(p.app_fee || 0)) * 100) / 100)} hint={t("sCommissionHint", { v: usd0(Math.round(sum(year, (p) => Number(p.app_fee || 0)) * 100) / 100) })} />
        <Stat icon="calendar" tone={failed ? "red" : "purple"} label={t("sAuto")} value={U.filter((a) => a.auto_renew).length} hint={t("sAutoHint", { n: failed })} />
      </div>

      <Card title={t("accounts")} icon="card" className="mt-4">
        {rows.length === 0 ? <p className="px-5 py-8 text-center text-[14px] text-[#5b6675]">{t("noAccounts")}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead className="border-b border-[#eef1f4] bg-[#fafbfc]"><tr>
                <th className={th}>{t("colCompany")}</th><th className={th}>{t("colStatus")}</th><th className={th}>{t("colCharges")}</th><th className={th}>{t("colPayouts")}</th>
                <th className={`${th} text-right`}>{t("colMonth")}</th><th className={`${th} text-right`}>{t("colTotal")}</th><th className={`${th} text-right`}>{t("colFees")}</th><th className={`${th} text-right`}>{t("colCommission")}</th><th className={th}>{t("colLast")}</th>
              </tr></thead>
              <tbody className="divide-y divide-[#f1f3f5]">
                {rows.map(({ a, n, m, total, fees, comm, last }) => (
                  <tr key={a.company_id} className="transition-colors hover:bg-[#f7faf9]">
                    <td className="px-4 py-3"><Link href={`/admin/companies?open=${a.company_id}`} prefetch={false} className="text-[13.5px] font-semibold text-[#0b1f3a] hover:text-[#0f766e]">{n}</Link>{!a.live && <span className="ml-2">{pill("amber", t("test"))}</span>}</td>
                    <td className="px-4 py-3">{a.status === "active" ? pill("teal", t("activeSt")) : a.status === "restricted" ? pill("amber", t("review")) : pill("slate", t("pending"))}{a.due_count > 0 && <span className="ml-1.5 text-[11.5px] text-[#c25a26]">{t("dueN", { n: a.due_count })}</span>}</td>
                    <td className={td}>{a.charges_enabled ? t("yes") : t("no")}</td>
                    <td className={td}>{a.payouts_enabled ? t("yes") : t("no")}</td>
                    <td className={`${td} text-right`}>{usd0(Math.round(m * 100) / 100)}</td>
                    <td className={`${td} text-right font-semibold`}>{usd0(Math.round(total * 100) / 100)}</td>
                    <td className={`${td} text-right text-[#5b6675]`}>{usd0(Math.round(fees * 100) / 100)}</td>
                    <td className={`${td} text-right text-[#c25a26]`}>{usd0(Math.round(comm * 100) / 100)}</td>
                    <td className={`${td} text-[#5b6675]`}>{day(last)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {(() => {
        // Paso 10.6: empresas que aún no cobran con tarjeta → ayudar a conectar desde su ficha
        const byId = new Map(A.map((a) => [a.company_id, a]));
        const todo = ((cos ?? []) as { id: string; name: string }[]).filter((c) => !byId.get(c.id)?.charges_enabled).sort((x, y) => Number(asked.has(y.id)) - Number(asked.has(x.id)) || x.name.localeCompare(y.name));
        if (!todo.length) return null;
        return (
          <Card title={t("todoTitle", { n: todo.length })} icon="alert" className="mt-4">
            <ul className="divide-y divide-[#f1f3f5]">
              {todo.map((c) => {
                const a = byId.get(c.id);
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{c.name}</span>
                    {asked.has(c.id) && pill("red", t("helpPill"))}
                    {!a ? pill("slate", t("notStarted")) : a.due_count > 0 ? pill("amber", t("dueN", { n: a.due_count })) : pill("slate", t("review"))}
                    <Link href={`/admin/companies/${c.id}#stripe`} prefetch={false} className="rounded-lg bg-[#e2f3ef] px-2.5 py-1.5 text-[12px] font-semibold text-[#0f766e] hover:bg-[#cfece5]">{t("help")}</Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })()}

      <Card title={t("autoTitle")} icon="calendar" className="mt-4">
        {U.length === 0 ? <p className="px-5 py-8 text-center text-[14px] text-[#5b6675]">{t("noAuto")}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="border-b border-[#eef1f4] bg-[#fafbfc]"><tr>
                <th className={th}>{t("colCompany")}</th><th className={th}>{t("colPlan")}</th><th className={th}>{t("colCard")}</th><th className={th}>{t("colNext")}</th><th className={th}>{t("colStatus")}</th>
              </tr></thead>
              <tbody className="divide-y divide-[#f1f3f5]">
                {U.map((a) => {
                  const fail = Boolean(a.last_charge_error) || a.sub_status === "past_due";
                  return (
                    <tr key={a.company_id} className="transition-colors hover:bg-[#f7faf9]">
                      <td className="px-4 py-3"><Link href={`/admin/companies?open=${a.company_id}`} prefetch={false} className="text-[13.5px] font-semibold text-[#0b1f3a] hover:text-[#0f766e]">{name.get(a.company_id) ?? "—"}</Link></td>
                      <td className={td}>{a.sub_plan ? ta(`plan.${a.sub_plan}`) : "—"}</td>
                      <td className={td}>{a.card_last4 ? `${a.card_brand ?? ""} •••• ${a.card_last4}` : "—"}</td>
                      <td className={td}>{a.cancel_at_period_end ? "—" : day(a.next_charge_at)}</td>
                      <td className="px-4 py-3">{fail ? pill("red", t("stFail")) : a.cancel_at_period_end ? pill("amber", t("stEnd")) : a.sub_status === "trialing" ? pill("slate", t("stTrial")) : pill("teal", t("stOn"))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-[#f1f3f5] px-5 py-3 text-[12px] text-[#5b6675]">{t("billingFee")}</p>
      </Card>
    </>
  );
}
