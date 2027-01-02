import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-guard";
import { platformSettings } from "@/lib/platform";
import { AdminCompany, MODULE_ICON, accessOfRow, ago, lastSeen, moduleOf } from "@/lib/admin-data";
import { lastDay, usd0 } from "@/lib/billing";
import { StateBadge } from "@/components/admin/AdminCompanies";
import RefundButton from "@/components/admin/RefundButton";
import RemindLinks from "@/components/admin/RemindLinks";
import { AccessActions, AccountActions, ContactActions, PromoActions } from "@/components/admin/CompanyActions";
import { Card } from "@/components/admin/ui";
import AdminIcon from "@/components/admin/AdminIcon";
import StripeHelp, { StripeHelpAcct, StripeHelpAsk, StripeHelpInvite } from "@/components/admin/StripeHelp";
import { stripeReady } from "@/lib/stripe";
import { StripeInvite, inviteMessage, inviteOk } from "@/lib/stripe-connect";
import { headers } from "next/headers";

type U = { user_id: string; email: string | null; full_name: string | null; role: string; is_active: boolean; last_login: string | null; joined: string };
type P = { id: string; amount: number; refunded: number; months: number; plan: string; method: string | null; note: string | null; paid_on: string; period_to: string | null };
type D = { user_id: string; label: string | null; last_used_at: string | null };
type N = { id: string; title: string; via_app: boolean; via_email: boolean; created_at: string };

export default async function AdminCompanyPage({ params }: { params: { id: string } }) {
  const { db, env } = await requireAdminPage();
  const t = await getTranslations("admin");
  const tr = await getTranslations("adminRefund");
  const locale = await getLocale();
  const [{ data: all }, { data: users }, { data: pays }, { data: notices }, settings] = await Promise.all([
    db.rpc("admin_companies", { p_company: params.id }), // Paso 10.7: solo esta compañía
    db.rpc("admin_company_users", { p_company: params.id }),
    db.from("billing_payments").select("*").eq("company_id", params.id).order("created_at", { ascending: false }),
    db.from("platform_notices").select("id, title, via_app, via_email, created_at").eq("company_id", params.id).order("created_at", { ascending: false }).limit(5),
    platformSettings(db),
  ]);
  // Paso 10.4b: promoción, extras y pago automático de esta empresa (si el SQL aún no corre, no se muestra)
  const { data: promo, error: promoErr } = await db.from("company_billing").select("gift_users, custom_monthly, promo_note, extra_users, stripe_subscription_id, auto_renew, sub_status, sub_plan, card_last4, next_charge_at, cancel_at_period_end, last_charge_error").eq("company_id", params.id).maybeSingle();
  const pr = promoErr ? null : (promo as { gift_users: number; custom_monthly: number | null; promo_note: string | null; extra_users: number; stripe_subscription_id: string | null; auto_renew: boolean; sub_status: string | null; sub_plan: string | null; card_last4: string | null; next_charge_at: string | null; cancel_at_period_end: boolean; last_charge_error: string | null } | null);
  const c = ((all ?? []) as AdminCompany[]).find((x) => x.id === params.id);
  if (!c) notFound();
  const a = accessOfRow(c);
  const people = (users ?? []) as U[];
  const { data: devs } = people.length ? await db.from("trusted_devices").select("user_id, label, last_used_at").in("user_id", people.map((u) => u.user_id)).is("revoked_at", null) : { data: [] };
  const devices = (devs ?? []) as D[];
  // Paso 10.6: cuenta de Stripe de la empresa y su enlace de registro vigente (si el SQL aún no corre, no se muestra)
  const [{ data: sa }, { data: invs, error: invErr }, { data: asks }] = await Promise.all([
    db.from("stripe_accounts").select("status, charges_enabled, payouts_enabled, due_count, due_items, updated_at, live").eq("company_id", params.id).maybeSingle(),
    db.from("stripe_invites").select("*").eq("company_id", params.id).order("created_at", { ascending: false }).limit(1),
    db.from("stripe_help_requests").select("name, phone, best_time, note, created_at").eq("company_id", params.id).is("handled_at", null).order("created_at", { ascending: false }).limit(1),
  ]);
  const stripeAcct: StripeHelpAcct = sa ? { ...(sa as Omit<NonNullable<StripeHelpAcct>, "due_items">), due_items: Array.isArray((sa as { due_items?: unknown }).due_items) ? ((sa as { due_items: string[] }).due_items) : [] } : null;
  const lastInv = ((invs ?? []) as StripeInvite[])[0];
  const h = headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "app.brightproapp.com";
  const origin = `${h.get("x-forwarded-proto") || "https"}://${host}`;
  const dt = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }) : "—";

  // El último pago se devolvió completo pero la cuenta sigue con ese plan: se puede regresar al plan anterior, si sigue pagado
  const plist = (pays ?? []) as P[];
  const old = plist.slice(1).find((x) => x.period_to && Number(x.refunded) < Number(x.amount));
  const fixable = (p: P) => plist[0]?.id === p.id && Boolean(old?.period_to && a.until && pr?.sub_plan === p.plan && pr.stripe_subscription_id && new Date(old.period_to).getTime() > Date.now() + 2 * 86400000 && new Date(old.period_to) < new Date(a.until));

  return (
    <>
      <Link href="/admin/companies" className="inline-flex items-center gap-1.5 text-[14px] font-medium text-slate-500 hover:text-[#0f766e]"><AdminIcon name="back" size={16} />{t("back")}</Link>

      {/* Paso 10.6b: encabezado que se lee bien en el celular — nombre arriba, datos abajo, botón abajo a la derecha */}
      <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex items-start gap-3 sm:gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#fff1e8] text-[#e8713a] sm:h-14 sm:w-14 sm:rounded-2xl"><AdminIcon name={MODULE_ICON[moduleOf(c.industry)]} size={22} strokeWidth={1.6} /></span>
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-[1.2rem] font-semibold leading-tight tracking-tight sm:text-[1.45rem]">{c.name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <StateBadge a={a} />
              {c.founder && <span className="inline-flex items-center gap-1 rounded-full bg-[#fff1e8] px-2.5 py-0.5 text-[12px] font-semibold text-[#c2571f]"><AdminIcon name="star" size={13} />{t("founder")}</span>}
            </div>
          </div>
        </div>
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-[13px] text-slate-500 sm:grid-cols-2 sm:text-[13.5px]">
          <div className="flex min-w-0 gap-1.5"><dt className="sr-only">Industry</dt><AdminIcon name="briefcase" size={15} className="mt-0.5" /><dd className="min-w-0 truncate">{c.industry || "—"}</dd></div>
          <div className="flex min-w-0 gap-1.5"><dt className="sr-only">Owner</dt><AdminIcon name="users" size={15} className="mt-0.5" /><dd className="min-w-0 truncate">{c.owner_name || "—"}</dd></div>
          <div className="flex min-w-0 gap-1.5"><dt className="sr-only">Email</dt><AdminIcon name="mail" size={15} className="mt-0.5" /><dd className="min-w-0 break-all">{c.owner_email || "—"}</dd></div>
          {c.phone && <div className="flex min-w-0 gap-1.5"><dt className="sr-only">Phone</dt><AdminIcon name="message" size={15} className="mt-0.5" /><dd className="min-w-0 truncate">{c.phone}</dd></div>}
          <div className="flex min-w-0 gap-1.5"><dt className="sr-only">Since</dt><AdminIcon name="calendar" size={15} className="mt-0.5" /><dd className="min-w-0 truncate">{t("since")} {dt(c.created_at)}</dd></div>
        </dl>
        <div className="mt-3 flex justify-end border-t border-slate-100 pt-3">
          <Link href={`/admin/companies/${c.id}/view`} className="flex items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 px-3.5 py-2 text-[13.5px] font-semibold hover:border-[#14a39a] hover:text-[#0f766e]"><AdminIcon name="eye" size={16} />{t("viewAccount")}</Link>
        </div>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.15fr_1fr]">
        <div className="space-y-5">
          <Card title={t("access")} icon="calendar">
            <div className="p-5">
              <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-2">
                <p className="text-[17px] font-semibold leading-none tabular-nums">{a.state === "courtesy" ? <AdminIcon name="infinity" size={24} className="text-[#0f766e]" /> : t("daysLeft", { n: a.daysLeft })}</p>
                {a.until && a.state !== "courtesy" && <p className="text-[13.5px] text-slate-500">{t("lastDay")} {lastDay(a.until, locale)} · {t("blocksMidnight")}</p>}
              </div>
              <AccessActions id={c.id} lifetime={a.state === "courtesy"} prices={settings.prices} />
            </div>
          </Card>

          {pr && (
            <Card title={t("x.promoTitle")} icon="star">
              <div className="p-5"><PromoActions id={c.id} giftUsers={pr.gift_users} customMonthly={pr.custom_monthly} promoNote={pr.promo_note} included={settings.included_users ?? 5} extraUsers={pr.extra_users}
                seats={people.filter((u) => u.is_active).length}
                auto={pr.stripe_subscription_id && !["canceled", "incomplete_expired", "incomplete"].includes(pr.sub_status || "") ? { on: pr.auto_renew, plan: pr.sub_plan, last4: pr.card_last4, next: pr.next_charge_at, cancelAtEnd: pr.cancel_at_period_end, failed: Boolean(pr.last_charge_error) || pr.sub_status === "past_due" } : null} /></div>
            </Card>
          )}
          <Card title={t("payments")} icon="receipt" action={<span className="text-[14px] font-semibold tabular-nums text-[#0f766e]">{usd0(Number(c.paid_total || 0))}</span>}>
            {((pays ?? []) as P[]).length === 0 ? <p className="px-5 py-6 text-[14px] text-slate-500">{t("noPayments")}</p> : (
              <ul className="divide-y divide-slate-100">
                {((pays ?? []) as P[]).map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[14px]">
                    <span><span className="font-semibold tabular-nums">{usd0(p.amount)}</span> · {t(`plan.${p.plan}`)} · {p.method || "—"}{p.note && <span className="text-slate-500"> · {p.note}</span>}{Number(p.refunded) > 0 && <span className="font-semibold text-[#c03434]"> · {tr("back", { a: usd0(p.refunded) })}</span>}</span>
                    <span className="flex items-center gap-3 text-[13px] text-slate-500">{dt(`${p.paid_on}T18:00:00Z`)}{p.period_to && ` → ${lastDay(p.period_to, locale)}`}{(Number(p.refunded) < Number(p.amount) || fixable(p)) && <RefundButton id={p.id} company={c.name} fix={Number(p.refunded) >= Number(p.amount)} />}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={t("people")} icon="users">
            <ul className="divide-y divide-slate-100">
              {people.map((u) => {
                const mine = devices.filter((d) => d.user_id === u.user_id);
                return (
                  <li key={u.user_id} className="px-5 py-3 text-[14px]">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className={u.is_active ? "" : "text-slate-400 line-through"}><span className="font-semibold">{u.full_name || u.email}</span> <span className="text-slate-500">· {u.role}</span></span>
                      <span className="text-[13px] text-slate-500">{t("lastLogin")}: {ago(u.last_login, locale)}</span>
                    </div>
                    <p className="text-[12.5px] text-slate-500">{u.email}{mine.length > 0 && ` · ${t("devices", { n: mine.length })}: ${mine.map((d) => d.label || "?").join(", ")}`}</p>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        <div className="space-y-5">
          {!invErr && (() => {
            const dl = (iso: string, l: string) => new Date(iso).toLocaleDateString(l, { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
            const inv: StripeHelpInvite = inviteOk(lastInv) ? {
              url: `${origin}/connect/${lastInv.token}`, lang: lastInv.lang, expires: dl(lastInv.expires_at, locale), until: dl(lastInv.expires_at, lastInv.lang),
              opened: lastInv.open_count, lastOpened: lastInv.last_opened_at ? ago(lastInv.last_opened_at, locale) : null,
              message: inviteMessage(lastInv.lang, { name: c.owner_name || c.name, url: `${origin}/connect/${lastInv.token}`, until: dl(lastInv.expires_at, lastInv.lang) }),
            } : null;
            return (
              <div id="stripe" className="scroll-mt-20">
                <Card title={t("stripeTitle")} icon="card">
                  <div className="p-5"><StripeHelp ask={((asks ?? []) as { name: string | null; phone: string | null; best_time: string | null; note: string | null; created_at: string }[]).map((r): StripeHelpAsk => ({ ago: ago(r.created_at, locale), phone: r.phone, best: r.best_time || "any", note: r.note, name: r.name }))[0] ?? null} id={c.id} acct={stripeAcct} invite={inv} phone={c.phone} email={c.owner_email} ownerLang={c.owner_language === "en" ? "en" : "es"}
                    blocked={!stripeReady() ? "none" : env !== "prod" ? "beta" : null} /></div>
                </Card>
              </div>
            );
          })()}
          <Card title={t("contact")} icon="send">
            <div className="space-y-3 p-5">
              <ContactActions id={c.id} />
              <div className="border-t border-slate-100 pt-3"><RemindLinks name={c.name} phone={c.phone} access={a} prices={settings.prices} locale={locale} /></div>
              {((notices ?? []) as N[]).length > 0 && (
                <ul className="space-y-1 border-t border-slate-100 pt-3 text-[13px] text-slate-500">
                  {((notices ?? []) as N[]).map((n) => <li key={n.id} className="flex items-center gap-2"><AdminIcon name={n.via_email ? "mail" : "bell"} size={14} /><span className="truncate">{n.title}</span><span className="ml-auto whitespace-nowrap">{ago(n.created_at, locale)}</span></li>)}
                </ul>
              )}
            </div>
          </Card>

          <Card title={t("usageTitle")} icon="trend">
            <div className="grid grid-cols-4 gap-1.5 p-4 text-center sm:gap-2 sm:p-5">
              {([["users", c.members], ["customers", c.customers], ["jobs", c.jobs], ["invoices", c.invoices]] as const).map(([k, v]) => (
                <div key={k} className="min-w-0 rounded-lg bg-slate-50 px-1 py-2"><p className="text-[15px] font-semibold tabular-nums">{v}</p><p className="truncate text-[11px] text-slate-500">{t(`u.${k}`)}</p></div>
              ))}
            </div>
            <p className="px-4 pb-4 text-[13px] text-slate-500 sm:px-5 sm:pb-5">{t("lastActivity")}: {ago(lastSeen(c), locale)}</p>
          </Card>

          <Card title={t("accountTitle")} icon="settings">
            <div className="p-5"><AccountActions id={c.id} industry={c.industry} language={c.owner_language} founder={Boolean(c.founder)} suspended={Boolean(c.suspended)} notes={c.notes} /></div>
          </Card>
        </div>
      </div>
    </>
  );
}
