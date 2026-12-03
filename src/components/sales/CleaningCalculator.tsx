"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { moduleOf } from "@/lib/admin-data";
import type { SalesLine } from "@/lib/sales";
import { blankLine } from "@/components/sales/LineItems";
import { CleaningPrices, Freq, SVCS, Svc, loadCleaningPrices, num, servicePrice } from "@/lib/cleaning-prices";
import CleaningPricesEditor from "@/components/jobs/CleaningPricesEditor";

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
  const [svc, setSvc] = useState<Svc>("regular");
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
    const rate = prices.rates[svc];
    const service = servicePrice(rate, { sqft: num(sqft), beds: num(beds), baths: num(baths) });
    const extras = prices.extras.filter((e) => picked.includes(e.name));
    const pct = freq === "once" ? 0 : prices.freq[freq] || 0;
    const disc = Math.round(service * pct) / 100;
    return { rate, service, extras, pct, disc, total: service + extras.reduce((a, e) => a + e.price, 0) - disc, needsSqft: rate.method === "sqft" && !num(sqft) };
  }, [prices, svc, beds, baths, sqft, picked, freq]);

  if (!isCleaning || !prices) return null;

  function add() {
    if (!calc) return;
    const size = calc.rate.method === "sqft" ? t("sqftN", { n: num(sqft) }) : [t("bedsN", { n: num(beds) }), t("bathsN", { n: num(baths) })].join(" · ");
    const details = [size, calc.pct ? t("freqNote", { f: t(`freq.${freq}`), p: calc.pct }) : ""].filter(Boolean).join(" · ");
    const main: SalesLine = { ...blankLine(), name: t(`svc.${svc}`), description: details, quantity: 1, rate: calc.service,
      discount: calc.pct, discount_type: "percent", amount: Math.round((calc.service - calc.disc) * 100) / 100 };
    const extra = calc.extras.map((e): SalesLine => ({ ...blankLine(), name: e.name, description: t("extra"), quantity: 1, rate: e.price, amount: e.price }));
    onAdd([main, ...extra]);
    setOpen(false); setPicked([]);
  }
  const pill = (on: boolean) => `whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors ${on ? "border-[#0f766e] bg-[#e9f7f4] text-[#0f766e]" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`;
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
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("service")}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {SVCS.map((k) => <button key={k} type="button" onClick={() => setSvc(k)} className={pill(svc === k)}>{t(`svc.${k}`)}</button>)}
                  </div>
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
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("extras")}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {prices.extras.filter((e) => e.name.trim()).map((e) => {
                      const on = picked.includes(e.name);
                      return <button key={e.name} type="button" onClick={() => setPicked((l) => (on ? l.filter((x) => x !== e.name) : [...l, e.name]))} className={pill(on)}>{on ? "✓ " : "+ "}{e.name} · {money(e.price)}</button>;
                    })}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("frequency")}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(["once", "weekly", "biweekly", "monthly"] as Freq[]).map((f) => (
                      <button key={f} type="button" onClick={() => setFreq(f)} className={pill(freq === f)}>{t(`freq.${f}`)}{f !== "once" && prices.freq[f] ? ` · −${prices.freq[f]}%` : ""}</button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2 rounded-xl bg-[#f7f9fa] p-4 text-[14.5px]">
                  <div className="flex justify-between"><span>{t(`svc.${svc}`)}</span><span className="tabular-nums">{money(calc.service)}</span></div>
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
                <button type="button" onClick={add} disabled={calc.needsSqft} className="rounded-xl bg-[#0f766e] px-5 py-2.5 text-[14.5px] font-bold text-white hover:bg-[#0c5f59] disabled:opacity-50">{t("add")}</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
