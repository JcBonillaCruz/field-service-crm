import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage, showsTestCompanies } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import { ALL_MODULES, AdminCompany, accessOfRow, ago, idleDays, live, lastSeen, moduleOf } from "@/lib/admin-data";
import { PAID_PLANS, lastDay, perMonth, usd0 } from "@/lib/billing";
import { Card, PageTitle, Stat } from "@/components/admin/ui";
import RegisterPayment from "@/components/admin/RegisterPayment";
import RemindLinks from "@/components/admin/RemindLinks";
import QuickDays from "@/components/admin/QuickDays";
import AdminIcon from "@/components/admin/AdminIcon";

type Pay = { id: string; company_id: string; amount: number; plan: string; method: string | null; paid_on: string; created_at: string; refunded: number };
const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

// Paso 6.27 · Overview: números del negocio, cobros por mes, estados, lo urgente y lo que pasa en vivo
export default async function AdminHome() {
  const { db, env } = await requireAdminPage();
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 4, 1);
  const [{ data }, settings, { data: payData }] = await Promise.all([
    db.rpc("admin_companies"),
    platformSettings(db),
    db.from("billing_payments").select("id, company_id, amount, refunded, plan, method, paid_on, created_at").gte("paid_on", ym(from) + "-01").order("created_at", { ascending: false }),
  ]);
  const rows = ((data ?? []) as AdminCompany[]).filter((c) => showsTestCompanies(env) || !c.is_demo);
  const pays = (payData ?? []) as Pay[];
  const acc = rows.map((c) => ({ c, a: accessOfRow(c) }));
  const name = new Map(rows.map((c) => [c.id, c.name]));
  const priceOf = (plan: string | null) => (plan && plan in settings.prices ? settings.prices[plan as keyof typeof settings.prices] : settings.prices.monthly);

  // Cobrado por mes (5 meses atrás + este) y renovaciones esperadas (este mes y el que sigue)
  const months = Array.from({ length: 6 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 4 + i, 1));
  const collected = months.map((m) => pays.filter((p) => p.paid_on.startsWith(ym(m))).reduce((s, p) => s + Number(p.amount || 0) - Number(p.refunded || 0), 0));
  const renewing = acc.filter((x) => live(x.a) && x.a.state !== "courtesy" && x.a.until);
  const expected = months.map((m, i) => (i < 4 ? 0 : renewing.filter((x) => x.a.until!.startsWith(ym(m))).reduce((s, x) => s + priceOf(x.a.state === "active" ? x.c.plan : null), 0)));
  const due30 = renewing.filter((x) => x.a.daysLeft <= 30);
  const expected30 = due30.reduce((s, x) => s + priceOf(x.a.state === "active" ? x.c.plan : null), 0);
  const income = collected[4];
  const paying = acc.filter((x) => x.a.state === "active" && (PAID_PLANS as readonly string[]).includes(x.c.plan || ""));
  const mrr = paying.reduce((s, x) => s + perMonth(settings.prices, x.c.plan as (typeof PAID_PLANS)[number]), 0);
  const activeWeek = acc.filter((x) => idleDays(x.c) < 7).length;
  const trials = acc.filter((x) => x.a.state === "trial" || x.a.state === "beta");
  const blockedN = acc.filter((x) => x.a.state === "expired" || x.a.state === "suspended").length;
  const attention = acc.filter((x) => x.a.state !== "courtesy" && (!live(x.a) || x.a.daysLeft <= 14)).sort((a, b) => a.a.daysLeft - b.a.daysLeft).slice(0, 6);
  const idle = acc.filter((x) => idleDays(x.c) >= 7).sort((a, b) => idleDays(b.c) - idleDays(a.c)).slice(0, 5);
  const nextTrialEnd = trials.map((x) => x.a.until).filter(Boolean).sort()[0];

  // Estados (dona)
  const parts = [
    { k: "courtesy", n: acc.filter((x) => x.a.state === "courtesy").length, c: "#0f766e" },
    { k: "trial", n: trials.length, c: "#e8713a" },
    { k: "active", n: acc.filter((x) => x.a.state === "active").length, c: "#3b82c4" },
    { k: "expired", n: blockedN, c: "#c03434" },
  ];
  const total = Math.max(1, rows.length);
  let off = 25;
  const arcs = parts.filter((p) => p.n > 0).map((p) => { const len = (p.n / total) * 100; const a = { ...p, len, off }; off = (off - len + 100) % 100; return a; });

  // Industria
  const inds = ALL_MODULES.map((k, i) => ({ k, n: rows.filter((c) => moduleOf(c.industry) === k).length, c: ["#0f766e", "#2563eb", "#f59e0b", "#14a39a", "#e8713a", "#3b82c4", "#65a30d", "#0891b2", "#cbd2da"][i] }));

  // Actividad en vivo: pagos, empresas nuevas y uso de la app
  type Ev = { at: string; who: string; what: string; tone: string };
  const evs: Ev[] = [
    ...pays.slice(0, 10).map((p) => ({ at: p.created_at, who: name.get(p.company_id) ?? "—", what: t("x.evPaid", { a: usd0(p.amount), p: t(`plan.${p.plan}`) }), tone: "teal" })),
    ...rows.map((c) => ({ at: c.created_at, who: c.name, what: t("x.evJoined"), tone: "orange" })),
    ...rows.filter((c) => c.last_activity).map((c) => ({ at: c.last_activity!, who: c.name, what: t("x.evActive"), tone: "blue" })),
    ...rows.filter((c) => c.last_login).map((c) => ({ at: c.last_login!, who: c.name, what: t("x.evLogin"), tone: "purple" })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  const toneCls: Record<string, string> = { teal: "bg-[#e2f3ef] text-[#0f766e]", orange: "bg-[#fdeee6] text-[#c25a26]", blue: "bg-[#e9f1fb] text-[#2f6db0]", purple: "bg-[#f3eefc] text-[#6d4bb8]" };
  const ini = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  const maxBar = Math.max(1, ...collected, ...expected);
  const mLabel = (d: Date) => d.toLocaleDateString(locale, { month: "short" });
  const today = now.toLocaleDateString(locale, { weekday: "long", month: "short", day: "numeric" });

  return (
    <>
      <PageTitle title={t("overview.title")} sub={`${today} · ${t("overview.sub", { n: rows.length })} · ${t("x.onTrialN", { n: trials.length })}`}
        action={<>
          <RegisterPayment companies={rows.map((c) => ({ id: c.id, name: c.name }))} prices={settings.prices} />
          <Link href="/admin/messages" prefetch={false} className="inline-flex items-center gap-2 whitespace-nowrap rounded-[10px] bg-[#0b1f3a] px-4 py-2.5 text-[13px] font-bold text-white transition-transform hover:-translate-y-px hover:bg-[#152b4d]"><AdminIcon name="send" size={15} />{t("x.sendMessage")}</Link>
        </>} />

      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon="trend" tone="teal" label={t("x.mrr")} value={usd0(Math.round(mrr))} hint={t("x.payingN", { n: paying.length })} />
        <Stat icon="cash" tone="blue" label={t("overview.collected")} value={usd0(income)} hint={income ? mLabel(now) : t("noPayments")} spark={collected.slice(0, 5)} />
        <Stat icon="calendar" tone="orange" valueTone label={t("overview.toCollect")} value={usd0(expected30)} hint={t("overview.toCollectHint", { n: due30.length })} />
        <Stat icon="users" tone="teal" label={t("overview.activeWeek")} value={`${activeWeek} / ${rows.length}`} hint={t("x.pctAccounts", { n: Math.round((activeWeek / total) * 100) })} />
        <Stat icon="flask" tone="purple" label={t("overview.trials")} value={trials.length} hint={nextTrialEnd ? t("x.nextEnds", { d: lastDay(nextTrialEnd, locale) }) : "—"} />
        <Stat icon="alert" tone="red" valueTone label={t("x.blockedAccounts")} value={blockedN} hint={blockedN ? t("x.needCall") : t("x.allOpen")} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
            <h2 className="flex-1 text-[15px] font-bold">{t("x.revenueTitle")}</h2>
            <span className="flex gap-4 text-[12px] text-[#5b6675]"><span><b className="text-[#0f766e]">■</b> {t("x.collectedL")}</span><span><b className="text-[#c8d6d3]">■</b> {t("x.expectedL")}</span></span>
          </div>
          {/* Paso 6.29: gráfica con texto de tamaño normal (antes el SVG agrandaba los números) */}
          <div className="flex gap-3 px-5 pb-4 pt-3">
            <div className="flex h-[210px] flex-col justify-between pb-6 text-right text-[11px] tabular-nums text-[#6b7583]">
              {[3, 2, 1, 0].map((i) => <span key={i}>{usd0(Math.round((maxBar * i) / 3))}</span>)}
            </div>
            <div className="relative flex h-[210px] flex-1 items-end gap-2">
              <div className="pointer-events-none absolute inset-x-0 bottom-6 top-0 flex flex-col justify-between">
                {[0, 1, 2, 3].map((i) => <span key={i} className="border-t border-[#eef1f4]" />)}
              </div>
              {months.map((m, i) => (
                <div key={i} className="group relative flex h-full flex-1 flex-col items-center justify-end">
                  <div className="flex h-[calc(100%-24px)] w-full max-w-[64px] items-end justify-center gap-1">
                    <div className="w-1/2 max-w-[26px] rounded-t-md bg-[#0f766e] transition-all" style={{ height: `${(collected[i] / maxBar) * 100}%` }} title={`${t("x.collectedL")}: ${usd0(collected[i])}`} />
                    {expected[i] > 0 && <div className="w-1/2 max-w-[26px] rounded-t-md bg-[#dbe6e3]" style={{ height: `${(expected[i] / maxBar) * 100}%` }} title={`${t("x.expectedL")}: ${usd0(expected[i])}`} />}
                  </div>
                  <span className={`mt-2 h-4 text-[12px] ${i === 4 ? "font-bold text-[#0b1f3a]" : "text-[#5b6675]"}`}>{mLabel(m)}</span>
                  {(collected[i] > 0 || expected[i] > 0) && (
                    <span className="pointer-events-none absolute -top-1 z-10 hidden whitespace-nowrap rounded-lg border border-[#cfe9e2] bg-white px-2 py-1 text-[11.5px] shadow-sm group-hover:block">
                      {usd0(collected[i])}{expected[i] > 0 ? ` · ${t("x.expectedL")} ${usd0(expected[i])}` : ""}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </Card>
        <Card title={t("x.byStatus")}>
          <div className="flex flex-wrap items-center gap-5 p-5">
            <svg width="140" height="140" viewBox="0 0 42 42" role="img" aria-label={t("x.byStatus")}>
              <circle cx="21" cy="21" r="15.9" fill="none" stroke="#eef1f4" strokeWidth="5" />
              {arcs.map((a) => <circle key={a.k} cx="21" cy="21" r="15.9" fill="none" stroke={a.c} strokeWidth="5" strokeDasharray={`${a.len} ${100 - a.len}`} strokeDashoffset={a.off} />)}
              <text x="21" y="22" textAnchor="middle" fontSize="7" fontWeight="800" fill="#0b1f3a">{rows.length}</text>
              <text x="21" y="27.5" textAnchor="middle" fontSize="3" fill="#5b6675">{t("x.companiesWord")}</text>
            </svg>
            <ul className="min-w-[150px] flex-1 space-y-2.5 text-[13px]">
              {parts.map((p) => (
                <li key={p.k} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: p.c }} /><span className="flex-1">{t(`state.${p.k}`)}</span><b>{p.n}</b></li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card title={t("overview.attention")} action={<Link href="/admin/companies" prefetch={false} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("overview.seeAll")}</Link>}>
          {attention.length === 0 ? <p className="px-5 py-8 text-center text-[14px] text-[#5b6675]">{t("overview.allGood")}</p> : (
            <ul className="divide-y divide-[#f1f3f5]">
              {attention.map(({ c, a }) => {
                const pct = Math.max(4, Math.min(100, (a.daysLeft / 14) * 100));
                return (
                  <li key={c.id} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-[#f7faf9]">
                    <Link href={`/admin/companies?open=${c.id}`} prefetch={false} className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold">{c.name}</p>
                      <p className="truncate text-[12px] text-[#5b6675]">{t(`state.${a.state}`)} · {a.until ? `${t("lastDay")} ${lastDay(a.until, locale)}` : ""} · {t("x.daysLeftN", { n: Math.max(0, a.daysLeft) })}</p>
                      <div className="mt-1.5 h-[5px] rounded-full bg-[#eef1f4]"><div className="h-[5px] rounded-full" style={{ width: `${live(a) ? pct : 100}%`, background: !live(a) || idleDays(c) > 14 ? "#c03434" : "#e8713a" }} /></div>
                    </Link>
                    <QuickDays id={c.id} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title={t("x.liveActivity")} action={<span className="text-[12px] font-semibold text-[#0f766e]">● Live</span>}>
          {evs.length === 0 ? <p className="px-5 py-8 text-center text-[14px] text-[#5b6675]">—</p> : (
            <ul className="py-1">
              {evs.map((e, i) => (
                <li key={i} className="flex items-start gap-3 px-5 py-2.5 transition-colors hover:bg-[#f7faf9]">
                  <span className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${toneCls[e.tone]}`}>{ini(e.who)}</span>
                  <div className="min-w-0 flex-1 text-[13px] leading-snug"><b className="font-semibold">{e.who}</b> {e.what}<p className="text-[11.5px] text-[#6b7583]">{ago(e.at, locale)}</p></div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={t("overview.idleTitle")} action={<span className="text-[12px] text-[#5b6675]">{t("x.noLogin7")}</span>}>
          {idle.length === 0 ? <p className="px-5 py-6 text-[14px] text-[#5b6675]">{t("overview.noIdle")}</p> : (
            <ul className="divide-y divide-[#f1f3f5]">
              {idle.map(({ c, a }) => (
                <li key={c.id} className="flex items-center gap-2.5 px-5 py-2.5">
                  <Link href={`/admin/companies?open=${c.id}`} prefetch={false} className="min-w-0 flex-1 truncate text-[13.5px] font-semibold hover:text-[#0f766e]">{c.name}</Link>
                  <span className={`whitespace-nowrap text-[12px] font-semibold ${idleDays(c) > 14 ? "text-[#c03434]" : "text-[#c25a26]"}`}>{ago(lastSeen(c), locale)}</span>
                  <RemindLinks name={c.name} phone={c.phone} access={a} prices={settings.prices} locale={locale} compact />
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-[#f1f3f5] px-5 py-4">
            <h3 className="mb-2.5 text-[13px] font-bold">{t("x.byIndustry")}</h3>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-[#eef1f4]">
              {inds.filter((i) => i.n).map((i) => <span key={i.k} style={{ width: `${(i.n / total) * 100}%`, background: i.c }} />)}
            </div>
            <div className="mt-2 flex flex-wrap gap-3.5 text-[12px] text-[#5b6675]">
              {inds.filter((i) => i.n).map((i) => <span key={i.k}>{t(`mod.${i.k}`)} {i.n}</span>)}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
