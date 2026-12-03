"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { moduleOf } from "@/lib/admin-data";
import type { SalesLine } from "@/lib/sales";
import { blankLine } from "@/components/sales/LineItems";

// =====================================================================
// Paso 7.1b · Calculadora de limpieza (solo empresas con el módulo Limpieza).
// Precio = máx(mínimo, base + recámaras × $ + baños × $ + pies² × $) + extras − descuento por frecuencia.
// Agrega los renglones a la cotización/factura; los precios los edita la empresa en la pestaña "Precios".
// =====================================================================
const SVCS = ["regular", "deep", "office", "move_in", "move_out", "post", "new", "turnover"] as const;
type Svc = (typeof SVCS)[number];
type Rate = { base: number; bed: number; bath: number; sqft: number; min: number };
type Extra = { name: string; price: number };
type Freq = "once" | "weekly" | "biweekly" | "monthly";
type Prices = { rates: Record<Svc, Rate>; extras: Extra[]; freq: Record<Exclude<Freq, "once">, number> };

const DEFAULTS = (es: boolean): Prices => ({
  rates: {
    regular: { base: 90, bed: 15, bath: 20, sqft: 0, min: 120 },
    deep: { base: 160, bed: 25, bath: 35, sqft: 0, min: 220 },
    office: { base: 0, bed: 0, bath: 25, sqft: 0.12, min: 120 },
    move_in: { base: 180, bed: 30, bath: 40, sqft: 0, min: 250 },
    move_out: { base: 180, bed: 30, bath: 40, sqft: 0, min: 250 },
    post: { base: 0, bed: 0, bath: 0, sqft: 0.3, min: 300 },
    new: { base: 0, bed: 0, bath: 0, sqft: 0.25, min: 300 },
    turnover: { base: 80, bed: 15, bath: 20, sqft: 0, min: 100 },
  },
  extras: (es
    ? [["Horno por dentro", 35], ["Refrigerador por dentro", 35], ["Gabinetes por dentro", 40], ["Ventanas por dentro", 40], ["Baseboards", 30], ["Persianas", 30], ["Lavar y doblar ropa (1 carga)", 20], ["Pelo de mascotas", 20]]
    : [["Inside the oven", 35], ["Inside the fridge", 35], ["Inside cabinets", 40], ["Interior windows", 40], ["Baseboards", 30], ["Blinds", 30], ["Laundry (1 load)", 20], ["Pet hair", 20]]
  ).map(([name, price]) => ({ name: String(name), price: Number(price) })),
  freq: { weekly: 15, biweekly: 10, monthly: 5 },
});
const n = (v: string) => { const x = Number(v.replace(/[^0-9.]/g, "")); return Number.isFinite(x) ? x : 0; };
const money = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fld = "h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white focus:ring-4 focus:ring-[#14a39a]/15";

export default function CleaningCalculator({ companyId, onAdd }: { companyId: string; onAdd: (lines: SalesLine[]) => void }) {
  const t = useTranslations("cleanCalc");
  const [isCleaning, setIsCleaning] = useState(false);
  const [prices, setPrices] = useState<Prices | null>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"calc" | "prices">("calc");
  const [svc, setSvc] = useState<Svc>("regular");
  const [beds, setBeds] = useState("3");
  const [baths, setBaths] = useState("2");
  const [sqft, setSqft] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [freq, setFreq] = useState<Freq>("once");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const sb = createClient();
    let alive = true;
    (async () => {
      const { data: c } = await sb.from("companies").select("industry").eq("id", companyId).maybeSingle();
      if (!alive || moduleOf((c as { industry: string | null } | null)?.industry ?? null) !== "cleaning") return;
      setIsCleaning(true);
      const lang = typeof document !== "undefined" && document.documentElement.lang?.startsWith("es");
      const { data } = await sb.from("cleaning_prices").select("data").eq("company_id", companyId).maybeSingle();
      const base = DEFAULTS(Boolean(lang));
      const saved = (data as { data: Partial<Prices> } | null)?.data ?? {};
      if (alive) setPrices({ rates: { ...base.rates, ...(saved.rates ?? {}) }, extras: saved.extras?.length ? saved.extras : base.extras, freq: { ...base.freq, ...(saved.freq ?? {}) } });
    })().catch(() => null);
    return () => { alive = false; };
  }, [companyId]);

  const calc = useMemo(() => {
    if (!prices) return null;
    const r = prices.rates[svc];
    const service = Math.max(r.min, r.base + n(beds) * r.bed + n(baths) * r.bath + n(sqft) * r.sqft);
    const extras = prices.extras.filter((e) => picked.includes(e.name));
    const pct = freq === "once" ? 0 : prices.freq[freq] || 0;
    const sub = service + extras.reduce((a, e) => a + e.price, 0);
    const disc = Math.round(service * pct) / 100;
    return { service, extras, pct, disc, total: sub - disc, needsSqft: r.sqft > 0 && !n(sqft) };
  }, [prices, svc, beds, baths, sqft, picked, freq]);

  if (!isCleaning || !prices) return null;

  function add() {
    if (!calc) return;
    const details = [n(beds) ? t("bedsN", { n: n(beds) }) : "", n(baths) ? t("bathsN", { n: n(baths) }) : "", n(sqft) ? t("sqftN", { n: n(sqft) }) : "", calc.pct ? t("freqNote", { f: t(`freq.${freq}`), p: calc.pct }) : ""].filter(Boolean).join(" · ");
    const main: SalesLine = { ...blankLine(), name: t(`svc.${svc}`), description: details, quantity: 1, rate: calc.service,
      discount: calc.pct, discount_type: "percent", amount: Math.round((calc.service - calc.disc) * 100) / 100 };
    const extra = calc.extras.map((e): SalesLine => ({ ...blankLine(), name: e.name, description: t("extra"), quantity: 1, rate: e.price, amount: e.price }));
    onAdd([main, ...extra]);
    setOpen(false); setPicked([]);
  }
  async function save() {
    if (!prices) return;
    setBusy(true); setMsg(null);
    const { error } = await createClient().from("cleaning_prices").upsert({ company_id: companyId, data: prices, updated_at: new Date().toISOString() });
    setBusy(false); setMsg(error ? t("saveError") : t("saved"));
  }
  const setRate = (k: keyof Rate, v: string) => setPrices((p) => (p ? { ...p, rates: { ...p.rates, [svc]: { ...p.rates[svc], [k]: n(v) } } } : p));
  const pill = (on: boolean) => `whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors ${on ? "border-[#0f766e] bg-[#e9f7f4] text-[#0f766e]" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`;
  // función (no componente) para que el campo no pierda el foco al escribir
  const stepper = (label: string, value: string, set: (v: string) => void, step = 1) => (
    <label className="block text-[13px] font-semibold text-slate-700">{label}
      <span className="mt-1.5 flex items-center gap-1.5">
        <button type="button" onClick={() => set(String(Math.max(0, n(value) - step)))} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-[18px] text-slate-600 hover:border-[#0f766e]" aria-label="−">−</button>
        <input inputMode="decimal" value={value} onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))} className={`${fld} text-center`} />
        <button type="button" onClick={() => set(String(n(value) + step))} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-[18px] text-slate-600 hover:border-[#0f766e]" aria-label="+">+</button>
      </span>
    </label>
  );

  return (
    <>
      <button type="button" onClick={() => { setOpen(true); setTab("calc"); setMsg(null); }}
        className="group mb-3 inline-flex items-center gap-2 rounded-xl border border-[#bfe6dc] bg-[#f3fbf8] px-3.5 py-2 text-[14px] font-semibold text-[#0f766e] transition-all hover:-translate-y-px hover:border-[#0f766e]">
        <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-hover:rotate-12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="16" height="19" rx="2.5" /><path d="M8 6.5h8M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 18h.01M12 18h4" /></svg>
        {t("open")}
      </button>
      {open && (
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
              <div>
                <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("service")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {SVCS.map((k) => <button key={k} type="button" onClick={() => setSvc(k)} className={pill(svc === k)}>{t(`svc.${k}`)}</button>)}
                </div>
              </div>

              {tab === "calc" && calc && <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {stepper(t("beds"), beds, setBeds)}
                  {stepper(t("baths"), baths, setBaths, 0.5)}
                  <label className="block text-[13px] font-semibold text-slate-700">{t("sqft")}
                    <input inputMode="numeric" value={sqft} onChange={(e) => setSqft(e.target.value.replace(/[^0-9]/g, ""))} placeholder="1800" className={`${fld} mt-1.5`} />
                    {calc.needsSqft && <span className="mt-1 block text-[12px] font-medium text-[#b45309]">{t("needSqft")}</span>}
                  </label>
                </div>
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("extras")}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {prices.extras.map((e) => {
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
                  {freq !== "once" && <p className="mt-2 text-[12.5px] text-slate-500">{t("freqHint")}</p>}
                </div>
                <div className="space-y-2 rounded-xl bg-[#f7f9fa] p-4 text-[14.5px]">
                  <div className="flex justify-between"><span>{t(`svc.${svc}`)}</span><span className="tabular-nums">{money(calc.service)}</span></div>
                  {calc.extras.map((e) => <div key={e.name} className="flex justify-between text-slate-600"><span>{e.name}</span><span className="tabular-nums">{money(e.price)}</span></div>)}
                  {calc.disc > 0 && <div className="flex justify-between text-[#e11d48]"><span>{t("discount", { p: calc.pct })}</span><span className="tabular-nums">−{money(calc.disc)}</span></div>}
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-[17px] font-bold text-[#0b1f3a]"><span>{t("total")}</span><span className="tabular-nums">{money(calc.total)}</span></div>
                  <p className="text-[12px] text-slate-500">{t("taxNote")}</p>
                </div>
              </>}

              {tab === "prices" && <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {(["base", "bed", "bath", "sqft", "min"] as (keyof Rate)[]).map((k) => (
                    <label key={k} className="block text-[12.5px] font-semibold text-slate-700">{t(`rate.${k}`)}
                      <input inputMode="decimal" defaultValue={String(prices.rates[svc][k])} key={`${svc}-${k}`} onChange={(e) => setRate(k, e.target.value)} className={`${fld} mt-1.5`} />
                    </label>
                  ))}
                </div>
                <p className="text-[12.5px] text-slate-500">{t("rateHint")}</p>
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("extras")}</p>
                  <div className="space-y-2">
                    {prices.extras.map((e, i) => (
                      <div key={i} className="flex gap-2">
                        <input value={e.name} onChange={(ev) => setPrices((p) => p ? { ...p, extras: p.extras.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)) } : p)} className={fld} aria-label={t("extraName")} />
                        <input inputMode="decimal" value={String(e.price)} onChange={(ev) => setPrices((p) => p ? { ...p, extras: p.extras.map((x, j) => (j === i ? { ...x, price: n(ev.target.value) } : x)) } : p)} className={`${fld} w-28`} aria-label={t("extraPrice")} />
                        <button type="button" onClick={() => setPrices((p) => p ? { ...p, extras: p.extras.filter((_, j) => j !== i) } : p)} aria-label={t("remove")} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:border-red-200 hover:text-red-600">✕</button>
                      </div>
                    ))}
                    <button type="button" onClick={() => setPrices((p) => p ? { ...p, extras: [...p.extras, { name: "", price: 0 }] } : p)} className="text-[13.5px] font-semibold text-[#0f766e]">+ {t("addExtra")}</button>
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("freqDiscounts")}</p>
                  <div className="grid grid-cols-3 gap-3">
                    {(["weekly", "biweekly", "monthly"] as const).map((f) => (
                      <label key={f} className="block text-[12.5px] font-semibold text-slate-700">{t(`freq.${f}`)} (%)
                        <input inputMode="decimal" value={String(prices.freq[f])} onChange={(e) => setPrices((p) => p ? { ...p, freq: { ...p.freq, [f]: n(e.target.value) } } : p)} className={`${fld} mt-1.5`} />
                      </label>
                    ))}
                  </div>
                </div>
              </>}
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-[#fafbfc] px-5 py-4">
              {msg && <span className="mr-auto text-[13.5px] font-semibold text-[#0f766e]">{msg}</span>}
              {tab === "calc"
                ? <button type="button" onClick={add} className="rounded-xl bg-[#0f766e] px-5 py-2.5 text-[14.5px] font-bold text-white hover:bg-[#0c5f59]">{t("add")}</button>
                : <button type="button" onClick={save} disabled={busy} className="rounded-xl bg-[#0f766e] px-5 py-2.5 text-[14.5px] font-bold text-white hover:bg-[#0c5f59] disabled:opacity-50">{t("savePrices")}</button>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
