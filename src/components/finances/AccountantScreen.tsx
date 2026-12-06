// Paso 10.5 · Reporte para el contador (dueño y gerente): la misma pantalla en Finanzas y en Trabajos.
// ?p=month|quarter|year|custom & d=un día del periodo · con custom: from & to
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import NoAccess from "@/components/customers/NoAccess";
import AccountantView from "@/components/finances/AccountantView";
import MoneyTabs from "@/components/expenses/MoneyTabs";
import TimeTabs from "@/components/jobs/time/TimeTabs";
import { finRange, isIsoDay, type FinPeriod } from "@/lib/finance-period";
import { canSeeCompanyMoney, financeContext } from "@/lib/payroll-server";
import { loadAccountant } from "@/lib/accountant-server";
import { intlTag } from "@/i18n/config";

export type AccParams = { p?: string; d?: string; from?: string; to?: string };
// La misma pantalla vive en Finanzas (/dashboard/accountant) y en Trabajos (/dashboard/jobs/accountant)
export default async function AccountantScreen({ searchParams, base }: { searchParams?: AccParams; base: string }) {
  const { supabase, current, user, weekStartsOn, today } = await financeContext();
  if (!current) redirect("/dashboard");
  if (!canSeeCompanyMoney(current.role)) return <NoAccess />;
  const tag = intlTag(await getLocale());
  const p = ["month", "quarter", "year", "custom"].includes(searchParams?.p ?? "") ? searchParams!.p! : "month";
  const dShort = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(tag, { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).replace(".", "");
  let from: string, to: string, title: string, prev: string, next: string;
  if (p === "custom") {
    const f = isIsoDay(searchParams?.from) ? searchParams!.from! : `${today.slice(0, 4)}-01-01`;
    const t0 = isIsoDay(searchParams?.to) ? searchParams!.to! : today;
    [from, to] = f <= t0 ? [f, t0] : [t0, f];
    title = `${dShort(from)} – ${dShort(to)}`;
    prev = `${base}?p=custom&from=${from}&to=${to}`; next = prev;
  } else {
    const r = finRange(p as FinPeriod, searchParams?.d ?? today, weekStartsOn, today);
    from = r.from; to = r.to;
    title = p === "month" ? new Date(`${from}T12:00:00Z`).toLocaleDateString(tag, { timeZone: "UTC", month: "long", year: "numeric" }) : r.title;
    prev = `${base}?p=${p}&d=${r.prev}`; next = `${base}?p=${p}&d=${r.next}`;
  }
  const data = await loadAccountant(supabase, current.id, from, to);
  const links = [
    { p: "month", href: `${base}?p=month` }, { p: "quarter", href: `${base}?p=quarter` },
    { p: "year", href: `${base}?p=year` }, { p: "custom", href: `${base}?p=custom&from=${today.slice(0, 4)}-01-01&to=${today}` },
  ];
  const view = <AccountantView data={data} company={current.name} preparedBy={user.fullName || user.email || ""} base={base}
    period={{ p, title: title.charAt(0).toUpperCase() + title.slice(1), from, to, prevHref: prev, nextHref: next, links }} />;
  const canPay = current.role === "owner" || current.role === "manager";
  return base.startsWith("/dashboard/jobs") ? <><TimeTabs tab="accountant" canPay={canPay} canMoney /> {view}</> : <><MoneyTabs active="accountant" canMoney />{view}</>;
}
