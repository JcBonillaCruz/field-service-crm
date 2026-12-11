"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { moduleOf } from "@/lib/admin-data";
import type { SalesLine } from "@/lib/sales";
import { blankLine } from "@/components/sales/LineItems";
import { CleaningPrices, Freq, emptyRate, loadCleaningPrices, num, serviceIds, servicePrice, extrasOf, includesOf } from "@/lib/cleaning-prices";
import CleaningPricesEditor, { useServiceName } from "@/components/jobs/CleaningPricesEditor";
import SelectMenu from "@/components/ui/SelectMenu";

// =====================================================================
// Paso 7.1b/c · Calculadora de limpieza (solo empresas con el módulo Limpieza).
// Usa los precios de Configuración de Trabajos → Precios de limpieza (por pie² o por cuartos).
// Agrega el renglón del servicio (con el descuento por frecuencia) y un renglón por extra.
// =====================================================================
const money = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fld = "h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white focus:ring-4 focus:ring-[#14a39a]/15";

export default function CleaningCalculator({ companyId, onAdd }: { companyId: string; onAdd: (lines: SalesLine[]) => void }) {
  const t = useTranslations("cleanCalc");
  const [isCleaning, setIsCleaning] = useState(false);
  const [prices, setPrices] = useState<CleaningPrices | null>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"calc" | "prices">("calc");
  const nameOf = useServiceName();
  const [svc, setSvc] = useState<string>("regular");
  const [useDisc, setUseDisc] = useState(false);
  const [beds, setBeds] = useState("3");
  const [baths, setBaths] = useState("2");
  const [sqft, setSqft] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [freq, setFreq] = useState<Freq>("once");

  useEffect(() => {
    const sb = createClient();
    let alive = true;
    (async () => {
      const { data: c } = await sb.from("companies").select("industry").eq("id", companyId).maybeSingle();
      if (!alive || moduleOf((c as { industry: string | null } | null)?.industry ?? null) !== "cleaning") return;
      setIsCleaning(true);
      const p = await loadCleaningPrices(sb, companyId, document.documentElement.lang?.startsWith("es") ?? false);
      if (alive) setPrices(p);
    })().catch(() => null);
    return () => { alive = false; };
  }, [companyId]);

  const calc = useMemo(() => {
    if (!prices) return null;
    const rate = prices.rates[svc] ?? emptyRate();
    const service = servicePrice(rate, { sqft: num(sqft), beds: num(beds), baths: num(baths) });
    const extras = extrasOf(prices, svc).filter((e) => picked.includes(e.name));
    const pct = freq === "once" || !useDisc ? 0 : prices.freq[freq] || 0;
    const disc = Math.round(service * pct) / 100;
    return { rate, service, extras, pct, disc, total: service + extras.reduce((a, e) => a + e.price, 0) - disc, needsSqft: rate.method === "sqft" && !num(sqft) };
  }, [prices, svc, beds, baths, sqft, picked, freq, useDisc]);

  if (!isCleaning || !prices) return null;

  function add() {
    if (!calc) return;
    const size = calc.rate.method === "sqft" ? t("sqftN", { n: num(sqft) }) : [t("bedsN", { n: num(beds) }), t("bathsN", { n: num(baths) })].join(" · ");
    const details = [size, freq !== "once" ? (calc.pct ? t("freqNote", { f: t(`freq.${freq}`), p: calc.pct }) : t(`freq.${freq}`)) : ""].filter(Boolean).join(" · ");
    const inc = includesOf(prices!, svc);
    const desc = inc.length ? `${details}\n${t("includesLine")}\n${inc.map((x) => `• ${x}`).join("\n")}` : details;
    const main: SalesLine = { ...blankLine(), name: nameOf(prices!, svc), description: desc, quantity: 1, rate: calc.service,
      discount: calc.pct, discount_type: "percent", amount: Math.round((calc.service - calc.disc) * 100) / 100 };
    const extra = calc.extras.map((e): SalesLine => ({ ...blankLine(), name: e.name, description: t("extra"), quantity: 1, rate: e.price, amount: e.price }));
    onAdd([main, ...extra]);
    setOpen(false); setPicked([]);
  }
  // función (no componente) para que el campo no pierda el foco al escribir
  const stepper = (label: string, value: string, set: (v: string) => void, step = 1) => (
    <label className="block text-[13px] font-semibold text-slate-700">{label}
      <span className="mt-1.5 flex items-center gap-1.5">
        <button type="button" onClick={() => set(String(Math.max(0, num(value) - step)))} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-[18px] text-slate-600 hover:border-[#0f766e]" aria-label="−">−</button>
        <input inputMode="decimal" value={value} onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))} className={`${fld} text-center`} />
        <button type="button" onClick={() => set(String(num(value) + step))} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-[18px] text-slate-600 hover:border-[#0f766e]" aria-label="+">+</button>
      </span>
    </label>
  );

  return (
    <>
      <button type="button" onClick={() => { setOpen(true); setTab("calc"); }}
        className="group mb-3 inline-flex items-center gap-2 rounded-xl border border-[#bfe6dc] bg-[#f3fbf8] px-3.5 py-2 text-[14px] font-semibold text-[#0f766e] transition-all hover:-translate-y-px hover:border-[#0f766e]">
        <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-hover:rotate-12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="16" height="19" rx="2.5" /><path d="M8 6.5h8M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 18h.01M12 18h4" /></svg>
        {t("open")}
      </button>
      {open && calc && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#0b1f3a]/35 sm:items-start sm:p-6 sm:pt-16" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="flex max-h-[92dvh] w-full max-w-[720px] flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_30px_80px_rgba(11,31,58,0.3)] sm:rounded-2xl">
            <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
              <h2 className="flex-1 text-[17px] font-bold text-[#0b1f3a]">{t("title")}</h2>
              <div className="flex rounded-lg bg-slate-100 p-0.5 text-[13px] font-semibold">
                {(["calc", "prices"] as const).map((k) => (
                  <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-md px-3 py-1.5 ${tab === k ? "bg-white text-[#0f766e] shadow-sm" : "text-slate-500"}`}>{t(`tab.${k}`)}</button>
                ))}
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label={t("close")} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition-transform hover:rotate-90 hover:bg-red-50 hover:text-red-600">✕</button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              {tab === "prices" ? (
                <CleaningPricesEditor companyId={companyId} embedded onSaved={(p) => { setPrices(p); setTab("calc"); }} />
              ) : <>
                <div className="max-w-sm">
                  <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("service")}</p>
                  <SelectMenu value={svc} onChange={setSvc} ariaLabel={t("service")}
                    options={serviceIds(prices).map((id) => ({ value: id, label: nameOf(prices, id) }))} />
                </div>
                {calc.rate.method === "sqft" ? (
                  <label className="block max-w-xs text-[13px] font-semibold text-slate-700">{t("sqft")}
                    <input autoFocus inputMode="numeric" value={sqft} onChange={(e) => setSqft(e.target.value.replace(/[^0-9]/g, ""))} placeholder="1200" className={`${fld} mt-1.5`} />
                    <span className="mt-1 block text-[12px] font-medium text-slate-500">{t("perSqft", { p: `$${calc.rate.sqft}` })}{calc.rate.min ? ` · ${t("minIs", { p: money(calc.rate.min) })}` : ""}</span>
                  </label>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {stepper(t("beds"), beds, setBeds)}
                    {stepper(t("baths"), baths, setBaths, 0.5)}
                  </div>
                )}
                {includesOf(prices, svc).length > 0 && (
                  <div className="rounded-xl border border-[#cfeae2] bg-[#f6fbf9] p-3">
                    <p className="mb-1.5 text-[13px] font-bold text-[#0b1f3a]">{t("includesIn", { s: nameOf(prices, svc) })}</p>
                    <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                      {includesOf(prices, svc).map((x) => <li key={x} className="flex items-start gap-2 text-[13px] text-slate-700"><span className="text-[#0f766e]">✓</span><span className="min-w-0">{x}</span></li>)}
                    </ul>
                  </div>
                )}
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("extrasFor", { s: nameOf(prices, svc) })}</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {extrasOf(prices, svc).map((e) => {
                      const on = picked.includes(e.name);
                      return (
                        <label key={e.name} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${on ? "border-[#0f766e] bg-[#f3fbf8]" : "border-slate-200 bg-white hover:border-slate-300"}`}>
                          <input type="checkbox" checked={on} onChange={() => setPicked((l) => (on ? l.filter((x) => x !== e.name) : [...l, e.name]))} className="sr-only" />
                          <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors ${on ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-slate-300 bg-white"}`}>
                            {on && <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[14px] text-[#0b1f3a]">{e.name}</span>
                          <span className="text-[13.5px] font-semibold tabular-nums text-slate-600">{money(e.price)}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="w-full max-w-[16rem]">
                    <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("frequency")}</p>
                    <SelectMenu value={freq} onChange={(v) => setFreq(v as Freq)} ariaLabel={t("frequency")}
                      options={(["once", "weekly", "biweekly", "monthly"] as Freq[]).map((f) => ({ value: f, label: t(`freq.${f}`) }))} />
                  </div>
                  {freq !== "once" && (
                    <button type="button" onClick={() => setUseDisc(!useDisc)} aria-pressed={useDisc}
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-[13.5px] font-semibold transition-colors ${useDisc ? "border-[#0f766e] bg-[#f3fbf8] text-[#0f766e]" : "border-slate-200 bg-white text-slate-600"}`}>
                      <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${useDisc ? "bg-[#0f766e]" : "bg-slate-300"}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${useDisc ? "left-[18px]" : "left-0.5"}`} /></span>
                      {useDisc ? t("withDisc", { p: prices.freq[freq] || 0 }) : t("noDisc")}
                    </button>
                  )}
                </div>
                <div className="space-y-2 rounded-xl bg-[#f7f9fa] p-4 text-[14.5px]">
                  <div className="flex justify-between"><span>{nameOf(prices, svc)}</span><span className="tabular-nums">{money(calc.service)}</span></div>
                  {calc.extras.map((e) => <div key={e.name} className="flex justify-between text-slate-600"><span>{e.name}</span><span className="tabular-nums">{money(e.price)}</span></div>)}
                  {calc.disc > 0 && <div className="flex justify-between text-[#e11d48]"><span>{t("discount", { p: calc.pct })}</span><span className="tabular-nums">−{money(calc.disc)}</span></div>}
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-[17px] font-bold text-[#0b1f3a]"><span>{t("total")}</span><span className="tabular-nums">{money(calc.total)}</span></div>
                  {calc.needsSqft && <p className="text-[12.5px] font-medium text-[#b45309]">{t("needSqft")}</p>}
                  <p className="text-[12px] text-slate-500">{t("taxNote")}</p>
                </div>
              </>}
            </div>

            {tab === "calc" && (
              <div className="flex justify-end border-t border-slate-100 bg-[#fafbfc] px-5 py-4">
                <button type="button" onClick={add} disabled={calc.needsSqft} className="rounded-xl bg-[#0b1f3a] px-5 py-2.5 text-[14.5px] font-bold text-white hover:bg-[#152b4d] disabled:opacity-50">{t("add")}</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
