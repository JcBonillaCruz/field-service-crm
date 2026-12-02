import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import { AdminCompany, accessOfRow, ago } from "@/lib/admin-data";
import { lastDay, usd0 } from "@/lib/billing";
import { StateBadge } from "@/components/admin/AdminCompanies";
import RemindLinks from "@/components/admin/RemindLinks";
import CompanyActions from "@/components/admin/CompanyActions";

type U = { user_id: string; email: string | null; full_name: string | null; role: string; is_active: boolean; last_login: string | null; joined: string };
type P = { id: string; amount: number; months: number; plan: string; method: string | null; note: string | null; paid_on: string; period_to: string | null; recorded_by: string | null };
type D = { user_id: string; label: string | null; last_used_at: string | null; revoked_at: string | null };

export default async function AdminCompanyPage({ params }: { params: { id: string } }) {
  const { db } = await requireAdminPage();
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const [{ data: all }, { data: users }, { data: pays }, settings] = await Promise.all([
    db.rpc("admin_companies"),
    db.rpc("admin_company_users", { p_company: params.id }),
    db.from("billing_payments").select("*").eq("company_id", params.id).order("created_at", { ascending: false }),
    platformSettings(),
  ]);
  const c = ((all ?? []) as AdminCompany[]).find((x) => x.id === params.id);
  if (!c) notFound();
  const a = accessOfRow(c);
  const people = (users ?? []) as U[];
  const { data: devs } = people.length ? await db.from("trusted_devices").select("user_id, label, last_used_at, revoked_at").in("user_id", people.map((u) => u.user_id)).is("revoked_at", null) : { data: [] };
  const devices = (devs ?? []) as D[];
  const card = "rounded-xl border border-slate-200 bg-white p-5";
  const dt = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }) : "—";

  return (
    <>
      <Link href="/admin" className="text-[14px] font-medium text-[#0f766e] hover:underline">← {t("back")}</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-[1.6rem] font-semibold tracking-tight text-[#0b1f3a]">{c.name}</h1>
        <StateBadge a={a} />
      </div>
      <p className="mt-1 text-[14px] text-slate-500">{c.owner_name || "—"} · {c.owner_email || "—"}{c.phone ? ` · ${c.phone}` : ""}{c.email ? ` · ${c.email}` : ""} · {t("since")} {dt(c.created_at)}</p>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-4">
          <section className={card}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-medium text-slate-500">{t("access")}</p>
                <p className="mt-1 text-[22px] font-semibold text-[#0b1f3a]">{a.state === "courtesy" ? t("state.courtesy") : t("daysLeft", { n: a.daysLeft })}</p>
                {a.until && a.state !== "courtesy" && <p className="text-[13.5px] text-slate-500">{t("lastDay")} {lastDay(a.until, locale)} · {t("blocksMidnight")}</p>}
              </div>
              {a.state !== "courtesy" && <RemindLinks name={c.name} phone={c.phone} access={a} prices={settings.prices} locale={locale} />}
            </div>
            <CompanyActions id={c.id} plan={c.plan} suspended={Boolean(c.suspended)} founder={Boolean(c.founder)} notes={c.notes} prices={settings.prices} />
          </section>

          <section className={card}>
            <h2 className="font-semibold text-[#0b1f3a]">{t("payments")} <span className="font-normal text-slate-500">· {usd0(Number(c.paid_total || 0))}</span></h2>
            {((pays ?? []) as P[]).length === 0 ? <p className="mt-2 text-[14px] text-slate-500">{t("noPayments")}</p> : (
              <ul className="mt-3 divide-y divide-slate-100">
                {((pays ?? []) as P[]).map((p) => (
                  <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-[14px]">
                    <span><span className="font-semibold tabular-nums">{usd0(p.amount)}</span> · {t(`plan.${p.plan}`)} · {p.method || "—"}{p.note && <span className="text-slate-500"> · {p.note}</span>}</span>
                    <span className="text-[13px] text-slate-500">{dt(p.paid_on)}{p.period_to && ` → ${lastDay(p.period_to, locale)}`}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-4">
          <section className={card}>
            <h2 className="font-semibold text-[#0b1f3a]">{t("usageTitle")}</h2>
            <div className="mt-3 grid grid-cols-4 gap-2 text-center">
              {[["users", c.members], ["customers", c.customers], ["jobs", c.jobs], ["invoices", c.invoices]].map(([k, v]) => (
                <div key={k as string} className="rounded-lg bg-slate-50 py-2.5"><p className="text-[20px] font-semibold tabular-nums text-[#0b1f3a]">{v as number}</p><p className="text-[12px] text-slate-500">{t(`u.${k}`)}</p></div>
              ))}
            </div>
            <p className="mt-3 text-[13.5px] text-slate-500">{t("lastActivity")}: {ago(c.last_activity, locale)} · {t("lastLogin")}: {ago(c.last_login, locale)}</p>
          </section>

          <section className={card}>
            <h2 className="font-semibold text-[#0b1f3a]">{t("people")}</h2>
            <ul className="mt-2 divide-y divide-slate-100">
              {people.map((u) => {
                const mine = devices.filter((d) => d.user_id === u.user_id);
                return (
                  <li key={u.user_id} className="py-2.5 text-[14px]">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className={u.is_active ? "" : "text-slate-400 line-through"}><span className="font-medium text-[#0b1f3a]">{u.full_name || u.email}</span> <span className="text-slate-500">· {u.role}</span></span>
                      <span className="text-[13px] text-slate-500">{t("lastLogin")}: {ago(u.last_login, locale)}</span>
                    </div>
                    <p className="text-[12.5px] text-slate-500">{u.email}{mine.length > 0 && ` · ${t("devices", { n: mine.length })}: ${mine.map((d) => d.label || "?").join(", ")}`}</p>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
