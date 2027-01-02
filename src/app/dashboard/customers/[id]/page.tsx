import { companyTz } from "@/lib/company-day";
import Link from "next/link";
import Nickname from "@/components/customers/Nickname";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { Address, CURRENCIES, Customer, canDeleteCustomers, canManageCustomers, phoneDisplay, phoneHref } from "@/lib/customers";
import Avatar from "@/components/Avatar";
import AddressManager from "@/components/customers/AddressManager";
import DeleteCustomerButton from "@/components/customers/DeleteCustomerButton";
import NoAccess from "@/components/customers/NoAccess";
import CustomerDetailActions from "@/components/customers/CustomerDetailActions";
import Accordion, { PencilLink } from "@/components/customers/Accordion";
import RecentLogger from "@/components/RecentLogger";
import { loadProfit } from "@/lib/job-costing";
import { CustomerProfitPanel } from "@/components/expenses/ProfitPanels";
import SiteEquipment from "@/components/jobs/forms/SiteEquipment";
import { cityLine } from "@/lib/customers";
import { canManageJobs } from "@/lib/jobs";
import { canManageSales } from "@/lib/sales";
import { Plan, loadPlans } from "@/lib/maintenance";
import CustomerPlansList from "@/components/customers/CustomerPlansList";
import { getLocale, getTranslations } from "next-intl/server";
import { intlTag } from "@/i18n/config";
import { leadLabel } from "@/lib/lead-sources";
import { TaxRate, TaxSetting, certExpired, loadTaxRates, rateLabel, defaultRate } from "@/lib/tax";

const TABS = ["overview", "comments", "transactions", "mails", "statement"];
const MOBILE_TABS = ["details", "transactions", "comments"];

export default async function CustomerPage({
  params, searchParams,
}: {
  params: { id: string };
  searchParams: { warn?: string };
}) {
  const { supabase, current } = await getSession();
  if (!current) redirect("/dashboard");
  // Paso 6.2b2: textos en el idioma de quien lo ve
  const [t, tl, locale, tLead] = await Promise.all([getTranslations("custDetail"), getTranslations("custLib"), getLocale(), getTranslations("lead")]);
  const tPros = await getTranslations("prospects");
  const tTax = await getTranslations("tax");
  const tag = intlTag(locale);
  const lk = (g: string, v: string) => { const k = `${g}.${v.replace(/[^A-Za-z0-9]/g, "")}`; return tl.has(k as never) ? tl(k as never) : v; };
  if (!canManageCustomers(current.role)) return <NoAccess />;

  const { data: customer } = await supabase
    .from("customers")
    .select("*")
    .eq("id", params.id).eq("company_id", current.id).maybeSingle();

  if (!customer) notFound();
  const c = customer as Customer;
  const editHref = `/dashboard/customers/${c.id}/edit`;

  const [{ data: addrRows }, { data: phoneRows }, { data: emailRows }, profit, planList, lead] = await Promise.all([
    supabase.from("customer_addresses").select("*") // Paso 6.9: con el impuesto de cada Job Site
      .eq("customer_id", c.id).order("is_primary", { ascending: false }).order("created_at"),
    supabase.from("customer_phones").select("id, label, country, dial_code, number, is_primary").eq("customer_id", c.id).order("position"),
    supabase.from("customer_emails").select("id, label, email, is_primary").eq("customer_id", c.id).order("position"),
    // Rentabilidad de este cliente (todo el tiempo): cobrado vs. gastos, y por trabajo
    loadProfit(supabase, current.id, c.id).catch(() => null),
    // Paso 5.11: planes de mantenimiento de este cliente (solo dueño, manager y oficina; sin el SQL nuevo, nada)
    canManageJobs(current.role) ? loadPlans(supabase, current.id).catch(() => ({ plans: [] as Plan[], needsSql: true })) : Promise.resolve({ plans: [] as Plan[], needsSql: true }),
    // Paso 6.8: lead source, quién lo refirió y a quiénes refirió (sin el SQL nuevo, nada)
    Promise.all([
      c.lead_source_id ? supabase.from("lead_sources").select("code, name").eq("id", c.lead_source_id).maybeSingle() : Promise.resolve({ data: null }),
      c.referred_by_id ? supabase.from("customers").select("id, display_name").eq("id", c.referred_by_id).maybeSingle() : Promise.resolve({ data: null }),
      "referred_by_id" in c ? supabase.from("customers").select("id, display_name, created_at").eq("referred_by_id", c.id).order("created_at", { ascending: false }).limit(50) : Promise.resolve({ data: [] }),
    ]).then(([s, r, l]) => ({
      source: s.data as { code: string | null; name: string | null } | null,
      referrer: r.data as { id: string; display_name: string } | null,
      referrals: ((l.data ?? []) as { id: string; display_name: string; created_at: string }[]),
    })).catch(() => ({ source: null, referrer: null, referrals: [] as { id: string; display_name: string; created_at: string }[] })),
  ]);
  // Paso P.2: prospecto(s) de donde viene este cliente
  const { data: qRows } = canManageSales(current.role) ? await supabase.from("sales_docs").select("id, number, status, total, doc_date").eq("company_id", current.id).eq("customer_id", c.id).eq("kind", "quote").order("created_at", { ascending: false }).limit(20) : { data: [] };
  const quotes = (qRows ?? []) as { id: string; number: string; status: string; total: number; doc_date: string }[];
  const { data: fromLeads } = await supabase.from("leads").select("id, name, created_at, converted_at").eq("company_id", current.id).eq("customer_id", c.id).order("created_at", { ascending: false }).limit(10);
  const origins = (fromLeads ?? []) as { id: string; name: string; created_at: string; converted_at: string | null }[];
  const tz = await companyTz(supabase, current.id); // el servidor vive en hora universal
  const day = (iso: string) => new Date(iso).toLocaleDateString(tag, { month: "short", day: "numeric", year: "numeric", timeZone: tz });
  const plans = planList.plans.filter((p) => p.customer_id === c.id);
  // Paso 6.9: impuesto del cliente y Job Sites con impuesto propio (sin el SQL nuevo, nada)
  const taxRates: TaxRate[] = "tax_mode" in c ? (await loadTaxRates(supabase, current.id)).rates : [];
  const taxText = (x: TaxSetting) => {
    if (x.tax_mode === "exempt") return [tTax("exempt"), x.tax_exempt_reason ? tTax(`r.${x.tax_exempt_reason}`) : "", x.tax_cert_number ? tTax("certShort", { cert: x.tax_cert_number }) : "",
      x.tax_cert_expires ? tTax("expiresOn", { date: new Date(`${x.tax_cert_expires}T12:00:00`).toLocaleDateString(tag, { month: "short", day: "numeric", year: "numeric" }) }) : ""].filter(Boolean).join(" · ");
    const d = defaultRate(taxRates);
    return d ? tTax("taxableRate", { rate: rateLabel(d) }) : tTax("taxable");
  };
  const siteTaxes = ((addrRows ?? []) as (TaxSetting & { id: string; label: string | null; street: string })[])
    .filter((a) => a.tax_mode === "exempt").map((a) => ({ id: a.id, name: a.label || a.street, text: taxText(a), expired: a.tax_mode === "exempt" && certExpired(a.tax_cert_expires) }));
  const phones = phoneRows ?? [];
  const emails = emailRows ?? [];
  const addresses = (addrRows ?? []).map((a) => ({
    ...a, label: a.label ?? "", unit: a.unit ?? "", zip: a.zip ?? "", state: a.state ?? "", country: a.country ?? "US",
  })) as (Address & { id: string })[];

  const contact = [c.salutation, c.first_name, c.last_name].filter(Boolean).join(" ");
  const callMobile = phones.find((p) => /mobile|cell|celular|m[oó]vil/i.test(p.label));
  const callWork = phones.find((p) => p !== callMobile && /office|work|main|trabajo|oficina/i.test(p.label)) ?? phones.find((p) => p !== callMobile) ?? null;
  const primaryEmail = emails.find((e) => e.is_primary) ?? emails[0] ?? null;
  const since = new Date(c.created_at).toLocaleDateString(tag, { month: "long", day: "numeric", year: "numeric", timeZone: tz });
  const money = (v: number) => { try { return new Intl.NumberFormat(tag, { style: "currency", currency: c.currency || "USD" }).format(v); } catch { return `$${v.toFixed(2)}`; } };
  const sinceShort = new Date(c.created_at).toLocaleDateString(tag, { month: "short", day: "numeric", year: "numeric", timeZone: tz });
  const typeLabel = lk("type", c.customer_type);

  return (
    <div className="flex min-h-full flex-col">
      <RecentLogger id={c.id} name={c.display_name} />
      {/* Barra de la ficha */}
      <div className="lg:sticky lg:top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link prefetch={false} href="/dashboard/customers" aria-label={t("back")} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 15 7 10l5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </Link>
          <Avatar name={c.display_name} url={null} seed={c.id} size={40} />
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight text-[#0b1f3a] sm:text-xl">{c.display_name}</h1>
            <p className="truncate text-xs text-slate-500">
              {typeLabel}{c.customer_type === "commercial" && contact ? ` · ${contact}` : ""}
            </p>
            <Nickname text={c.nickname} />
          </div>
        </div>
        <CustomerDetailActions customerId={c.id} />
      </div>

      {/* Pestañas — escritorio (5) */}
      <div className="hidden lg:sticky lg:top-[65px] z-10 lg:flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4 sm:px-6">
        {TABS.slice(0, 1).map((k, i) => i === 0 ? (
          <span key={k} className="whitespace-nowrap border-b-2 border-[#0f766e] px-3 py-3 text-sm font-semibold text-[#0f766e]">{t(`tab_${k}` as never)}</span>
        ) : (
          <span key={k} title={t("comingSoon")} className="flex items-center gap-1.5 whitespace-nowrap px-3 py-3 text-sm text-slate-400">
            {t(`tab_${k}` as never)}<span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium">{t("soon")}</span>
          </span>
        ))}
      </div>
      {/* Pestañas — móvil (3, como Zoho) */}
      <div className="grid grid-cols-1 border-b border-slate-200 bg-white lg:hidden">
        {MOBILE_TABS.slice(0, 1).map((k, i) => i === 0 ? (
          <span key={k} className="relative flex items-center justify-center py-3 text-[13px] font-semibold uppercase tracking-wide text-[#0f766e]">
            {t(`tab_${k}` as never)}<span className="absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-[#0f766e]" />
          </span>
        ) : (
          <span key={k} title={t("comingSoon")} className="flex min-w-0 flex-col items-center justify-center py-2 text-[13px] uppercase tracking-wide text-slate-400">
            <span className="truncate">{t(`tab_${k}` as never)}</span><span className="text-[9px] font-medium normal-case leading-tight">{t("soon")}</span>
          </span>
        ))}
      </div>

      <div className="min-w-0 flex-1 px-3 py-4 sm:px-6 sm:py-6">
        {searchParams.warn === "addresses" && (
          <p className="mb-5 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">{t("warnAddr")}</p>
        )}

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(340px,400px)_minmax(0,1fr)]">
          {/* IZQUIERDA: toda la info del cliente en un solo panel (como Zoho) */}
          <div className="min-w-0 self-start overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="bg-[#f8fafb] px-5 py-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 pt-1">
                  <p className="text-[15px] font-medium text-[#0b1f3a]">{contact || c.display_name}</p>
                  <Nickname text={c.nickname} className="mt-0.5" />
                </div>
                <PencilLink href={editHref} />
              </div>
              <div className="hidden lg:block">
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-slate-500">{phones.length > 1 ? t("phones") : t("phone")}</dt>
                  {phones.length === 0 && <dd className="mt-0.5 text-slate-400">{t("notAdded")}</dd>}
                  {phones.map((p) => (
                    <dd key={p.id} className="mt-1 flex flex-wrap items-center gap-x-2">
                      <a href={phoneHref(p)} className="font-medium text-[#0f766e] hover:underline">{phoneDisplay(p)}</a>
                      <span className="text-xs text-slate-500">{lk("phone", p.label)}</span>
                      {p.is_primary && phones.length > 1 && <span className="rounded-full bg-[#d6f3ec] px-2 py-0.5 text-[11px] font-medium text-[#0f766e]">{t("primary")}</span>}
                    </dd>
                  ))}
                </div>
                <div>
                  <dt className="text-slate-500">{emails.length > 1 ? t("emails") : t("email")}</dt>
                  {emails.length === 0 && <dd className="mt-0.5 text-slate-400">{t("notAdded")}</dd>}
                  {emails.map((e) => (
                    <dd key={e.id} className="mt-1 flex flex-wrap items-center gap-x-2">
                      <a href={`mailto:${e.email}`} className="break-all font-medium text-[#0f766e] hover:underline">{e.email}</a>
                      <span className="text-xs text-slate-500">{lk("email", e.label)}</span>
                      {e.is_primary && emails.length > 1 && <span className="rounded-full bg-[#d6f3ec] px-2 py-0.5 text-[11px] font-medium text-[#0f766e]">{t("primary")}</span>}
                    </dd>
                  ))}
                </div>
              </dl>
              </div>
              {/* ===== Contacto en móvil (estilo Zoho) ===== */}
              <div className="mt-2 lg:hidden">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0" strokeLinecap="round" /></svg>
                  </span>
                  <div className="min-w-0">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="truncate text-[16px] font-semibold text-[#0b1f3a]">{contact || c.display_name}</span>
                      <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-slate-500">USD</span>
                    </div>
                    <Nickname text={c.nickname} />
                  </div>
                </div>
                <div className="mt-3 min-w-0 space-y-2 pl-1 text-[14px]">
                  {primaryEmail && <a href={`mailto:${primaryEmail.email}`} className="block break-all text-slate-700">{primaryEmail.email}</a>}
                  {phones[0] && (
                    <div className="flex items-center gap-2 text-slate-700">
                      <svg viewBox="0 0 24 24" className="h-4 w-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M5 4h3l1.5 4-2 1.5a11 11 0 0 0 5 5l1.5-2 4 1.5v3a1 1 0 0 1-1 1A14 14 0 0 1 4 5a1 1 0 0 1 1-1z" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      {phoneDisplay(phones[0])}
                    </div>
                  )}
                </div>
                <div className="mt-5 flex items-start justify-around gap-2 border-t border-slate-100 pt-5">
                  <CallButton label={t("mobile")} href={callMobile ? phoneHref(callMobile) : undefined} kind="mobile" />
                  <CallButton label={t("workPhone")} href={callWork ? phoneHref(callWork) : undefined} kind="phone" />
                  <CallButton label={t("email")} href={primaryEmail ? `mailto:${primaryEmail.email}` : undefined} kind="mail" />
                </div>
              </div>

            </div>

            <Accordion flat title={t("address")} count={addresses.length}>
              <AddressManager customerId={c.id} companyId={current.id} addresses={addresses} />
            </Accordion>

            {/* Paso 5.5: equipos guardados en cada Job Site (marca, modelo, serie y garantía) */}
            <Accordion flat title={t("equipment")}>
              <SiteEquipment variant="customer" companyId={current.id} customerId={c.id}
                sites={addresses.map((a, i) => ({ id: a.id, label: a.label || [a.street, cityLine(a)].filter(Boolean).join(", ") || t("addressN", { n: i + 1 }) }))} />
            </Accordion>

            {/* Paso 5.11: planes de mantenimiento del cliente */}
            {!planList.needsSql && (
              <Accordion flat title={t("plans")} count={plans.length}
                action={<Link prefetch={false} href={`/dashboard/jobs/plans/new?customer=${c.id}`} className="rounded-lg px-2 py-1 text-[12.5px] font-semibold text-[#0f766e] hover:bg-[#e9f7f4]">{t("newPlan")}</Link>}>
                <CustomerPlansList plans={plans} />
              </Accordion>
            )}

            <Accordion flat title={t("otherDetails")} action={<PencilLink href={editHref} />}>
              <dl className="grid grid-cols-[minmax(0,10rem)_1fr] gap-x-4 gap-y-3 text-sm">
                <dt className="text-slate-500">{t("custType")}</dt><dd className="text-slate-800">{typeLabel}</dd>
                <dt className="text-slate-500">{t("currency")}</dt><dd className="text-slate-800">{c.currency || "USD"}</dd>
                <dt className="text-slate-500">{t("terms")}</dt><dd className="text-slate-800">{lk("term", c.payment_terms || "Due on Receipt")}</dd>
                <dt className="text-slate-500">{t("portal")}</dt>
                <dd className={c.portal_enabled ? "text-[#0f766e]" : "text-red-500"}>{c.portal_enabled ? t("enabled") : t("disabled")}</dd>
                <dt className="text-slate-500">{t("lang")}</dt><dd className="text-slate-800">{lk("lang", c.language || "English")}</dd>
                {"lead_source_id" in c && <><dt className="text-slate-500">{tLead("label")}</dt>
                  <dd className={lead.source ? "text-slate-800" : "text-slate-400"}>{lead.source ? leadLabel(tLead, lead.source) : t("notAdded")}</dd></>}
                {lead.referrer && <><dt className="text-slate-500">{tLead("referredBy")}</dt>
                  <dd><Link prefetch={false} href={`/dashboard/customers/${lead.referrer.id}`} className="font-medium text-[#0f766e] hover:underline">{lead.referrer.display_name}</Link></dd></>}
                {"tax_mode" in c && <><dt className="text-slate-500">{tTax("label")}</dt>
                  <dd className="text-slate-800">
                    <span className={c.tax_mode === "exempt" ? "font-medium text-[#b45309]" : ""}>{taxText(c)}</span>
                    {c.tax_mode === "exempt" && certExpired(c.tax_cert_expires) && <span className="mt-0.5 block text-[12.5px] font-medium text-[#b45309]">{tTax("certExpiredShort")}</span>}
                    {siteTaxes.map((x) => (
                      <span key={x.id} className="mt-1 block text-[12.5px] text-slate-500"><b className="font-medium text-slate-600">{x.name}:</b> {x.text}{x.expired ? ` · ${tTax("certExpiredShort")}` : ""}</span>
                    ))}
                  </dd></>}
                {c.billing_attention && <><dt className="text-slate-500">{t("billAttn")}</dt><dd className="text-slate-800">{c.billing_attention}</dd></>}
                {c.shipping_attention && <><dt className="text-slate-500">{t("shipAttn")}</dt><dd className="text-slate-800">{c.shipping_attention}</dd></>}
              </dl>
            </Accordion>

            {quotes.length > 0 && (
              <Accordion flat title={tPros("quotes")} count={quotes.length}>
                <ul className="space-y-1">
                  {quotes.map((q) => <li key={q.id}><Link prefetch={false} href={`/dashboard/quotes/${q.id}`} className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-[#f0faf7]">
                    <span className="min-w-0"><span className="block font-medium text-[#0f766e]">{q.number}</span><span className="block text-[12.5px] text-slate-500">{day(`${q.doc_date}T12:00:00`)}</span></span>
                    <span className="font-semibold tabular-nums text-[#0b1f3a]">{Number(q.total).toLocaleString("en-US", { style: "currency", currency: c.currency || "USD" })}</span></Link></li>)}
                </ul>
              </Accordion>
            )}

            {/* Paso P.2: su historia como prospecto (notas, archivos y seguimiento siguen ahí) */}
            {origins.length > 0 && (
              <Accordion flat title={tPros("origin")} count={origins.length}>
                <ul className="space-y-1">
                  {origins.map((o) => <li key={o.id}><Link prefetch={false} href={`/dashboard/prospects/${o.id}`} className="block rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-[#f0faf7]">
                    <span className="block font-medium text-[#0f766e]">{o.name}</span>
                    <span className="block text-[12.5px] text-slate-500">{tPros("originHint", { a: day(o.created_at), b: day(o.converted_at ?? c.created_at) })}</span></Link></li>)}
                </ul>
              </Accordion>
            )}

            {/* Paso 6.8: clientes que este cliente nos refirió */}
            {lead.referrals.length > 0 && (
              <Accordion flat title={tLead("referrals")} count={lead.referrals.length}>
                <ul className="space-y-1">
                  {lead.referrals.map((r) => (
                    <li key={r.id}>
                      <Link prefetch={false} href={`/dashboard/customers/${r.id}`} className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-[#f0faf7]">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#fff4ec] text-[12px] font-bold text-[#e8713a]">{r.display_name.slice(0, 1).toUpperCase()}</span>
                        <span className="min-w-0 flex-1 truncate font-medium text-[#0b1f3a] group-hover:text-[#0f766e]">{r.display_name}</span>
                        <span className="shrink-0 text-xs text-slate-400">{new Date(r.created_at).toLocaleDateString(tag, { month: "short", day: "numeric", year: "numeric", timeZone: tz })}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Accordion>
            )}

            <Accordion flat title={t("contacts")}>
              <p className="py-2 text-center text-sm text-slate-400">{t("noContacts")}</p>
            </Accordion>

            <Accordion flat title={t("remarks")} action={<PencilLink href={editHref} />}>
              <p className="whitespace-pre-wrap text-sm text-slate-600">{c.notes || <span className="text-slate-400">{t("noRemarks")}</span>}</p>
            </Accordion>

            <Accordion flat title={t("recordInfo")} defaultOpen={false}>
              <dl className="grid grid-cols-[minmax(0,10rem)_1fr] gap-x-4 gap-y-3 text-sm">
                <dt className="text-slate-500">{t("since")}</dt><dd className="text-slate-800">{since}</dd>
              </dl>
            </Accordion>

            {canDeleteCustomers(current.role) && (
              <div className="border-t border-slate-200 px-5 py-4">
                <DeleteCustomerButton id={c.id} name={c.display_name} />
              </div>
            )}
          </div>

          {/* DERECHA: historial de actividad */}
          <div className="min-w-0 space-y-6">
          {profit && <CustomerProfitPanel p={profit} customerId={c.id} currency={c.currency || "USD"} />}
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <p className="text-sm text-slate-500">{t("duePeriod")}</p>
            <p className="mt-0.5 text-[15px] text-[#0b1f3a]">{lk("term", c.payment_terms || "Due on Receipt")}</p>
            <h2 className="mt-6 text-base font-semibold text-[#0b1f3a]">{t("receivables")}</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[420px] text-sm">
                <thead><tr className="border-y border-slate-200 bg-[#f8fafb] text-left text-xs font-semibold text-slate-500">
                  <th className="px-4 py-2.5">{t("currency")}</th><th className="px-4 py-2.5 text-right">{t("outstanding")}</th><th className="px-4 py-2.5 text-right">{t("credits")}</th>
                </tr></thead>
                <tbody><tr className="border-b border-slate-100">
                  <td className="px-4 py-3 text-slate-800">{CURRENCIES.find((x) => x.value === (c.currency || "USD"))?.label ?? c.currency}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-800">{money(profit?.outstanding ?? 0)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-800">{money(0)}</td>
                </tr></tbody>
              </table>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-base font-semibold text-[#0b1f3a]">{t("activity")}</h2>
            <ol className="mt-5 space-y-5">
              <li className="relative flex gap-4 pl-1">
                <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#14a39a] ring-4 ring-[#e9f7f4]" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#0b1f3a]">{t("created")}</p>
                  <p className="text-xs text-slate-500">{sinceShort}</p>
                </div>
              </li>
            </ol>
            <div className="mt-6 rounded-xl bg-[#f6fbfa] px-4 py-5 text-center">
              <p className="text-sm text-slate-500">{t("activityEmpty")}</p>
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const ICONS: Record<string, React.ReactNode> = {
  mobile: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M10.5 18.5h3" strokeLinecap="round" /></>,
  phone: <path d="M5 4h3l1.5 4-2 1.5a11 11 0 0 0 5 5l1.5-2 4 1.5v3a1 1 0 0 1-1 1A14 14 0 0 1 4 5a1 1 0 0 1 1-1z" strokeLinecap="round" strokeLinejoin="round" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" strokeLinecap="round" strokeLinejoin="round" /></>,
};

function CallButton({ label, href, kind }: { label: string; href?: string; kind: "mobile" | "phone" | "mail" }) {
  const inner = (
    <>
      <span className={`flex h-12 w-12 items-center justify-center rounded-full transition-transform ${href ? "bg-[#0f766e] text-white shadow-sm shadow-[#0f766e]/30 active:scale-95" : "bg-[#e9f7f4] text-[#a9ddd4]"}`}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">{ICONS[kind]}</svg>
      </span>
      <span className={`text-[12px] font-medium ${href ? "text-[#0f766e]" : "text-[#a9ddd4]"}`}>{label}</span>
    </>
  );
  const box = "flex min-w-0 flex-1 flex-col items-center gap-1.5";
  return href ? <a href={href} className={box}>{inner}</a> : <div className={box}>{inner}</div>;
}
