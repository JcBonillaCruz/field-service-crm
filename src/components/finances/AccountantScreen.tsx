// Paso 10.5 · Reporte para el contador (dueño y gerente): la misma pantalla en Finanzas y en Trabajos.
// ?m=YYYY-MM & n=1|3|6|12 (meses hasta ese mes) · o ?p=custom & from & to
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import NoAccess from "@/components/customers/NoAccess";
import AccountantView from "@/components/finances/AccountantView";
import MoneyTabs from "@/components/expenses/MoneyTabs";
import TimeTabs from "@/components/jobs/time/TimeTabs";
import { isIsoDay } from "@/lib/finance-period";
import { canSeeCompanyMoney, financeContext } from "@/lib/payroll-server";
import { loadAccountant } from "@/lib/accountant-server";
import { intlTag } from "@/i18n/config";

export type AccParams = { p?: string; d?: string; from?: string; to?: string; m?: string; n?: string };
// Paso 10.5j · Periodo: el mes que se elija en el calendario (?m=2026-12) y cuántos meses hacia atrás (?n=1|3|6|12),
// o fechas libres (?p=custom&from&to). Hasta el mes elegido completo.
const SPANS = [1, 3, 6, 12];
const addMonths = (ym: string, k: number) => { const [y, mo] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, mo - 1 + k, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
const lastDay = (ym: string) => { const [y, mo] = ym.split("-").map(Number); return `${ym}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`; };
// La misma pantalla vive en Finanzas (/dashboard/accountant) y en Trabajos (/dashboard/jobs/accountant)
export default async function AccountantScreen({ searchParams, base }: { searchParams?: AccParams; base: string }) {
  const { supabase, current, user, today } = await financeContext();
  if (!current) redirect("/dashboard");
  if (!canSeeCompanyMoney(current.role)) return <NoAccess />;
  const tag = intlTag(await getLocale());
  const custom = searchParams?.p === "custom";
  const dShort = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(tag, { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).replace(".", "");
  const mName = (ym: string, withYear: boolean) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString(tag, { timeZone: "UTC", month: "long", ...(withYear ? { year: "numeric" } : {}) });
  const curMonth = today.slice(0, 7);
  const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(searchParams?.m ?? "") ? searchParams!.m! : curMonth;
  const n = SPANS.includes(Number(searchParams?.n)) ? Number(searchParams!.n) : 1;
  let from: string, to: string, title: string, prev: string, next: string;
  if (custom) {
    const f = isIsoDay(searchParams?.from) ? searchParams!.from! : `${today.slice(0, 4)}-01-01`;
    const t0 = isIsoDay(searchParams?.to) ? searchParams!.to! : today;
    [from, to] = f <= t0 ? [f, t0] : [t0, f];
    title = `${dShort(from)} – ${dShort(to)}`;
    prev = `${base}?p=custom&from=${from}&to=${to}`; next = prev;
  } else {
    const first = addMonths(m, -(n - 1));
    from = `${first}-01`; to = lastDay(m);
    title = n === 1 ? mName(m, true) : first.slice(0, 4) === m.slice(0, 4) ? `${mName(first, false)} – ${mName(m, true)}` : `${mName(first, true)} – ${mName(m, true)}`;
    prev = `${base}?m=${addMonths(m, -n)}&n=${n}`; next = `${base}?m=${addMonths(m, n)}&n=${n}`;
  }
  const data = await loadAccountant(supabase, current.id, from, to);
  const links = SPANS.map((k) => ({ p: String(k), href: `${base}?m=${m}&n=${k}` }))
    .concat([{ p: "custom", href: `${base}?p=custom&from=${custom ? from : `${addMonths(m, -(n - 1))}-01`}&to=${custom ? to : lastDay(m)}` }]);
  const view = <AccountantView data={data} company={current.name} preparedBy={user.fullName || user.email || ""} base={base}
    period={{ p: custom ? "custom" : String(n), m, n, title: title.charAt(0).toUpperCase() + title.slice(1), from, to, prevHref: prev, nextHref: next, links }} />;
  const canPay = current.role === "owner" || current.role === "manager";
  return base.startsWith("/dashboard/jobs") ? <><TimeTabs tab="accountant" canPay={canPay} canMoney /> {view}</> : <><MoneyTabs active="accountant" canMoney />{view}</>;
}
