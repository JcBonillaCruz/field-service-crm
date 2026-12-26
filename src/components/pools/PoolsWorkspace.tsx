"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { useEquipText } from "@/i18n/useFormTx";
import { useJobError } from "@/i18n/useFmt";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { useLive } from "@/lib/live";
import { WARRANTY_META, warrantyOf } from "@/lib/job-forms";
import { PHOTO_SLOTS, Pool, PoolCost, PoolRow, PoolSettings, equipAge, equipYear, siteLine } from "@/lib/pools";
import { Draft, EquipmentEditor, blankEquip, toDraft } from "@/components/jobs/forms/SiteEquipment";
import { Toast } from "@/components/sales/SalesBits";
import { PoolArt, PoolTabs, pBtn, pCard, pH2, pPri } from "@/components/pools/PoolBits";
import { LastReading, Repeats } from "@/components/pools/PoolHistory";
import FormulaChoice from "@/components/pools/FormulaChoice";

// =====================================================================
// Paso M.3a · Lista de albercas + ficha. En la computadora se ven juntas; en el celular primero la lista y luego la ficha.
// Todo llega con la página (pool_page); aquí no se vuelve a pedir nada.
// =====================================================================
type Props = { companyId: string; boss: boolean; list: PoolRow[]; pool: Pool | null; settings: PoolSettings; urls: Record<string, string>; opened: boolean; cost?: PoolCost | null };
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function PoolsWorkspace({ companyId, boss, list, pool, settings, urls, opened, cost = null }: Props) {
  const t = useTranslations("pools");
  const router = useRouter();
  const tag = intlTag(useLocale());
  const [q, setQ] = useState("");
  useLive(["pools", "pool_visits"], () => router.refresh());
  const shown = useMemo(() => { const s = fold(q.trim()); return s ? list.filter((p) => fold(`${p.customer} ${p.name ?? ""} ${p.street ?? ""} ${p.city ?? ""}`).includes(s)) : list; }, [list, q]);
  if (!list.length) return (
    <>
      <PoolTabs active="pools" />
      <div className="px-4 py-6 sm:px-8">
        <div className={`${pCard} flex flex-col items-center px-6 py-14 text-center`}>
          <PoolArt size={72} />
          <h1 className="mt-3 text-[18px] font-bold text-[#0b1f3a]">{t("emptyTitle")}</h1>
          <p className="mt-1 max-w-md text-[14.5px] text-slate-600">{t("emptyText")}</p>
          <Link prefetch={false} href="/dashboard/jobs/pools/new" className={`${pPri} mt-5`}>{t("new")}</Link>
        </div>
      </div>
      {boss && settings.formula_mode === null && <FormulaChoice companyId={companyId} />}
    </>
  );
  return (
    <>
      <div className={opened ? "hidden md:block" : ""}><PoolTabs active="pools" /></div>
      <div className="grid grid-cols-1 items-start gap-5 px-4 py-5 sm:px-7 lg:grid-cols-[290px_minmax(0,1fr)]">
        <aside className={`${opened ? "hidden lg:block" : ""} overflow-hidden rounded-2xl border border-slate-200 bg-white lg:sticky lg:top-4`}>
          <div className="flex gap-2 border-b border-slate-200 p-3">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search")} placeholder={t("search")}
              className="h-11 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-[16px] outline-none placeholder:text-slate-500 focus:border-[#0f766e] lg:text-[14px]" />
            <Link prefetch={false} href="/dashboard/jobs/pools/new" aria-label={t("new")} title={t("new")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#0b1f3a] text-white hover:bg-[#152b4d]">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></Link>
          </div>
          <ul className="divide-y divide-slate-100 lg:max-h-[calc(100dvh-230px)] lg:overflow-y-auto">
            {shown.map((p) => {
              const on = p.id === pool?.id;
              return (
                <li key={p.id}><Link prefetch={false} href={`/dashboard/jobs/pools/${p.id}`} aria-current={on ? "page" : undefined} className={`block px-4 py-3 transition-colors hover:bg-slate-50 ${on ? "lg:bg-[#eef6ff] lg:hover:bg-[#eef6ff]" : ""}`}>
                  <b className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{p.customer}{p.name ? ` · ${p.name}` : ""}</b>
                  <span className="block truncate text-[13px] text-slate-600">{t("rowSub", { gal: p.gallons.toLocaleString(tag), water: t(`water.${p.water}`).toLowerCase() })}{p.city ? ` · ${p.city}` : ""}</span>
                </Link></li>
              );
            })}
            {!shown.length && <li className="px-4 py-6 text-center text-[14px] text-slate-600">{t("noMatch")}</li>}
          </ul>
        </aside>
        {pool && <div className={`min-w-0 ${opened ? "" : "hidden lg:block"}`}><PoolSheet key={pool.id} companyId={companyId} boss={boss} pool={pool} settings={settings} urls={urls} cost={cost} /></div>}
      </div>
      {boss && settings.formula_mode === null && <FormulaChoice companyId={companyId} />}
    </>
  );
}

function PoolSheet({ companyId, boss, pool: p, settings, urls, cost }: Pick<Props, "companyId" | "boss" | "settings" | "urls" | "cost"> & { pool: Pool }) {
  const t = useTranslations("pools");
  const te = useTranslations("equipment");
  const tc = useTranslations("common");
  const eq = useEquipText();
  const jobErr = useJobError();
  const router = useRouter();
  const tag = intlTag(useLocale());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toast, setToast] = useState("");
  const [zoom, setZoom] = useState<string | null>(null);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast((x) => (x === m ? "" : x)), 2800); };
  const title = `${p.customer}${p.name ? ` · ${p.name}` : ""}`;
  const billing = p.chem_billing ?? settings.chem_billing;
  const old = settings.old_alert ? p.equipment.filter((e) => e.is_active && (equipAge(e) ?? 0) >= settings.old_years) : [];
  const photos = PHOTO_SLOTS.filter((k) => p.photos[k] && urls[p.photos[k]!]);
  const access = [
    { k: "gate", main: p.gate_code || p.gate_note, sub: p.gate_code ? p.gate_note || t("gateCode") : t("gateCode"), d: "M20.5 3.5l-9 9M16 8l3 3M8 20.5a5 5 0 1 0 0-10 5 5 0 0 0 0 10z" },
    { k: "dog", main: p.dog, sub: t("dog"), d: "M5 10 4 5l4 2h6l4-2-1 5v5a5 5 0 0 1-5 5 5 5 0 0 1-5-5zM9.5 11.5h.01M14.5 11.5h.01M11 15h2l-1 1.2z" },
    { k: "note", main: p.note, sub: t("note"), d: "M5 4h14v12l-4 4H5zM15 20v-4h4M8 8.5h8M8 12h5" },
  ].filter((x) => x.main);
  async function del() {
    if (!(await confirmDelete({ title: t("delQ", { name: title }), message: t("delMsg") }))) return;
    const sb = createClient(), files = Object.values(p.photos).filter(Boolean) as string[];
    const { data, error } = await sb.from("pools").delete().eq("id", p.id).select("id");
    if (error || !data?.length) return flash(error ? jobErr(error) : tc("cantSave"));
    if (files.length) await sb.storage.from("job-photos").remove(files);
    router.push("/dashboard/jobs/pools"); router.refresh();
  }
  return (
    <div>
      <Link prefetch={false} href="/dashboard/jobs/pools" className="mb-2 inline-flex h-11 items-center gap-1 text-[14px] font-semibold text-[#0f766e] lg:hidden">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>{t("tabPools")}</Link>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-64"><h1 className="text-[20px] font-bold leading-tight text-[#0b1f3a]">{title}</h1><p className="text-[14px] text-slate-600">{siteLine(p.site) || t("noSite")}</p></div>
        <div className="flex flex-wrap gap-2">
          <Link prefetch={false} href={`/dashboard/customers/${p.customer_id}`} className={pBtn}>{t("seeCustomer")}</Link>
          <Link prefetch={false} href={`/dashboard/jobs/pools/${p.id}/edit`} className={pBtn}>{tc("edit")}</Link>
          <Link prefetch={false} href={`/dashboard/jobs/new?customer=${p.customer_id}${p.address_id ? `&site=${p.address_id}` : ""}`} className={pPri}>{t("newJob")}</Link>
        </div>
      </div>
      <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 sm:grid-cols-4">
        {[[t("size"), t("galN", { gal: p.gallons.toLocaleString(tag) })], [t("waterType"), t(`water.${p.water}`)], [t("surface"), p.surface ? t(`surf.${p.surface}` as never) : t("notSet")], [t("chemicals"), t(`bill.${billing}`)]].map(([a, b]) => (
          <div key={a} className="min-w-0"><dt className="text-[13px] text-slate-600">{a}</dt><dd className="text-[15.5px] font-bold text-[#0b1f3a]">{b}</dd></div>
        ))}
      </dl>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          {boss && cost && <PoolCostCard c={cost} tag={tag} />}
          <LastReading pool={p} settings={settings} />
          <section className={pCard}>
            <div className="mb-2 flex items-center justify-between gap-3"><h2 className={pH2}>{t("equipment")}</h2>
              {p.address_id && <button type="button" onClick={() => setDraft(blankEquip(p.address_id!, eq.kindOptions[0].value))} className="h-10 rounded-lg px-3 text-[14px] font-semibold text-[#0f766e] hover:bg-[#e9f7f4]">{te("addEquip")}</button>}</div>
            {!p.address_id ? <p className="text-[14px] text-slate-600">{t("needSite")}</p> : !p.equipment.length ? <p className="text-[14px] text-slate-600">{t("noEquip")}</p> : (
              <ul className="divide-y divide-slate-100">
                {p.equipment.map((e) => {
                  const w = warrantyOf(e), y = equipYear(e), age = equipAge(e), isOld = old.includes(e);
                  return (
                    <li key={e.id}><button type="button" onClick={() => setDraft(toDraft(e))} className={`-mx-2 grid w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-lg px-2 py-3 text-left hover:bg-slate-50 sm:grid-cols-[110px_minmax(0,1fr)_auto] ${e.is_active ? "" : "opacity-60"}`}>
                      <span className="col-span-2 text-[13px] font-semibold text-slate-600 sm:col-span-1">{eq.kindLabel(e.kind)}</span>
                      <span className="min-w-0"><b className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{[e.brand, e.model].filter(Boolean).join(" ") || t("noBrand")}</b>
                        <span className="block truncate text-[13px] text-slate-600">{e.serial ? `S/N ${e.serial}` : te("noSerial")}</span></span>
                      <span className="text-right text-[13px]">{!e.is_active ? <span className="font-semibold text-slate-600">{te("replaced")}</span> : <>
                        {y && <span className={`block ${isOld ? "font-bold text-[#be123c]" : "text-[#0b1f3a]"}`}>{isOld ? t("yearOld", { y: String(y), n: age! }) : y}</span>}
                        {w.status !== "unknown" && <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[12px] font-semibold ${WARRANTY_META[w.status].cls}`}>{eq.warranty(w.status)}</span>}</>}</span>
                    </button></li>
                  );
                })}
              </ul>
            )}
            {old.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-4 py-3">
                <p className="min-w-0 flex-1 basis-56 text-[14px] text-[#0b1f3a]">{t("oldNote", { list: old.map((e) => eq.kindLabel(e.kind).toLowerCase()).join(", "), n: old.length, years: settings.old_years })}</p>
                <Link prefetch={false} href={`/dashboard/quotes/new?customer=${p.customer_id}`} className={pBtn}>{t("quoteNew")}</Link>
              </div>
            )}
          </section>
          {photos.length > 0 && (
            <section className={pCard}><h2 className={`${pH2} mb-3`}>{t("photos")}</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{photos.map((k) => (
                <figure key={k}><button type="button" onClick={() => setZoom(urls[p.photos[k]!])} aria-label={t("seePhoto", { name: t(`photo.${k}`) })} className="block w-full overflow-hidden rounded-xl bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urls[p.photos[k]!]} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" /></button><figcaption className="mt-1 text-[13px] text-slate-600">{t(`photo.${k}`)}</figcaption></figure>
              ))}</div></section>
          )}
        </div>
        <div className="contents xl:grid xl:gap-4"><section className={`${pCard} order-first xl:order-none`}>
          <h2 className={pH2}>{t("access")}</h2>
          {!access.length ? <p className="mt-2 text-[14px] text-slate-600">{t("noAccessYet")}</p> : access.map((a, i) => (
            <div key={a.k} className={`flex gap-3 py-3 ${i ? "border-t border-slate-100" : ""}`}>
              <svg viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={a.d} /></svg>
              <div className="min-w-0"><b className="block whitespace-pre-line break-words text-[14.5px] font-semibold text-[#0b1f3a]">{a.main}</b><span className="block text-[13px] text-slate-600">{a.sub}</span></div>
            </div>
          ))}
        </section>
        <Repeats pool={p} settings={settings} /></div>
      </div>
      {boss && <button type="button" onClick={del} className="mt-5 h-11 rounded-lg px-3 text-[14px] font-semibold text-[#be123c] hover:bg-[#fff1f2]">{t("del")}</button>}
      {draft && <EquipmentEditor draft={draft} setDraft={setDraft} companyId={companyId} customerId={p.customer_id} poolId={p.id} sites={[]} canDelete onDone={(m) => { setDraft(null); flash(m); router.refresh(); }} />}
      {zoom && <button type="button" aria-label={tc("close")} onClick={() => setZoom(null)} className="fixed inset-0 z-[95] flex items-center justify-center bg-black/85 p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={zoom} alt="" className="max-h-full max-w-full rounded-xl object-contain" /></button>}
      <Toast text={toast} />
    </div>
  );
}

// Paso M.3d · Costo por alberca (dueño y gerente): químicos + tiempo contra lo que paga el cliente, últimos 3 meses.
function PoolCostCard({ c, tag }: { c: PoolCost; tag: string }) {
  const t = useTranslations("pools");
  const usd = (v: number) => new Intl.NumberFormat(tag, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Math.round(v));
  const usd2 = (v: number) => new Intl.NumberFormat(tag, { style: "currency", currency: "USD" }).format(v);
  const hrs = c.minutes >= 60 ? t("hrs", { h: (c.minutes / 60).toFixed(1) }) : t("mins", { m: c.minutes });
  const profit = c.revenue != null ? Math.round((c.revenue - c.cost) * 100) / 100 : null;
  const loss = profit != null && profit < 0;
  return (
    <section className={pCard}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className={pH2}>{t("costTitle")}</h2>
        <span className="text-[12.5px] text-slate-500">{t("costSub", { n: c.visits })}</span>
      </div>
      {c.visits === 0 ? (
        <p className="text-[14px] text-slate-600">{t("costEmpty")}</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="block text-[12px] font-medium text-slate-500">{t("costChem")}</span>
              <span className="block text-[17px] font-bold tabular-nums text-[#0b1f3a]">{usd2(c.chem)}</span>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="block text-[12px] font-medium text-slate-500">{t("costTime")}</span>
              <span className="block text-[17px] font-bold tabular-nums text-[#0b1f3a]">{c.labor != null ? usd2(c.labor) : hrs}</span>
              {c.labor != null && <span className="block text-[11px] text-slate-400">{hrs}</span>}
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="block text-[12px] font-medium text-slate-500">{t("costRevenue")}</span>
              <span className="block text-[17px] font-bold tabular-nums text-[#0b1f3a]">{c.revenue != null ? usd(c.revenue) : "—"}</span>
              <span className="block text-[11px] text-slate-400">{c.has_plan ? t(c.per_visit ? "costPerVisit" : "costMonthly") : t("costNoPlan")}</span>
            </div>
          </div>
          {profit != null && (
            <div className={`mt-3 flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 ${loss ? "bg-[#fff1f2]" : "bg-[#eafaf1]"}`}>
              <span className={`text-[14px] font-semibold ${loss ? "text-[#be123c]" : "text-[#15803d]"}`}>{t(loss ? "costLoss" : "costProfit")}</span>
              <span className={`text-[20px] font-bold tabular-nums ${loss ? "text-[#be123c]" : "text-[#15803d]"}`}>{usd2(Math.abs(profit))}</span>
            </div>
          )}
          {c.labor == null && <p className="mt-2 text-[12px] text-slate-500">{t("costNoRate")}</p>}
        </>
      )}
    </section>
  );
}
