"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { moduleOf } from "@/lib/admin-data";
import { CleaningPrices, Freq, emptyRate, loadCleaningPrices, num, servicePrice } from "@/lib/cleaning-prices";
import { useServiceName } from "@/components/jobs/CleaningPricesEditor";
import SelectMenu from "@/components/ui/SelectMenu";

// =====================================================================
// Paso 7.1e · Calculadora de precio dentro de "Nuevo trabajo" (solo empresas de limpieza).
// Usa los mismos precios de Configuración → Precios de limpieza y los cupones del Catálogo.
// El tipo de trabajo elige el servicio (Deep cleaning → Deep): pide pies² o recámaras/baños,
// extras, frecuencia con descuento opcional y código promocional. Devuelve los renglones
// (servicio + extras) que se guardan en el trabajo y luego pasan a la factura.
// =====================================================================
export type JobPriceLine = { kind: "service"; name: string; description: string; quantity: number; rate: number; discount: number; discount_type: "percent" | "flat"; amount: number };
type Coupon = { code: string; name: string | null; discount_type: string; discount_value: number };
// Lo que la persona escribió en la calculadora (se guarda en el plan recurrente para poder editarlo después)
export type CalcState = { on: boolean; sqft: string; beds: string; baths: string; picked: string[]; useDisc: boolean; coupon: Coupon | null };

const money = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const r2 = (v: number) => Math.round(v * 100) / 100;
const fld = "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15";

// Tipo de trabajo → servicio de limpieza (por nombre, en inglés o español)
export function serviceForType(typeName: string, p: CleaningPrices): string | null {
  const n = typeName.toLowerCase().trim();
  if (!n) return null;
  const own = p.custom.find((c) => c.name.toLowerCase().trim() === n);
  if (own) return own.id;
  const rules: [string, RegExp][] = [
    ["turnover", /airbnb|turnover|hu[eé]sped/], ["move_in", /move.?in/], ["move_out", /move.?out/],
    ["post", /post.?constr|despu[eé]s de (la )?obra/], ["new", /new.?constr|nueva constr|obra nueva/],
    ["office", /office|oficina/], ["deep", /deep|profund/], ["regular", /regular|standard|est[aá]ndar|b[aá]sic/],
  ];
  return rules.find(([, re]) => re.test(n))?.[0] ?? null;
}

// Paso 7.3: en Limpiezas recurrentes la frecuencia la pone el plan (fixedFreq), se puede abrir con lo guardado (initial)
// y avisa lo escrito (onState) para guardarlo con el plan.
// Precios de limpieza de la empresa (null si la empresa no es de limpieza o todavía carga)
export function useCleaningPrices(companyId: string) {
  const [prices, setPrices] = useState<CleaningPrices | null>(null);
  useEffect(() => {
    const sb = createClient();
    let alive = true;
    (async () => {
      const { data: c } = await sb.from("companies").select("industry").eq("id", companyId).maybeSingle();
      if (!alive || moduleOf((c as { industry: string | null } | null)?.industry ?? null) !== "cleaning") return;
      const p = await loadCleaningPrices(sb, companyId, document.documentElement.lang?.startsWith("es") ?? false);
      if (alive) setPrices(p);
    })().catch(() => null);
    return () => { alive = false; };
  }, [companyId]);
  return prices;
}

export default function JobCleaningPrice({ companyId, typeName, onChange, fixedFreq, initial, onState, title, note, prices: given, embedded }: {
  companyId: string; typeName: string;
  onChange: (v: { total: number; lines: JobPriceLine[] } | null) => void;
  fixedFreq?: Freq; initial?: CalcState | null; onState?: (s: CalcState) => void; title?: string; note?: string;
  prices?: CleaningPrices | null; embedded?: boolean; // embedded: dentro de la ventana emergente (sin margen ni marco)
}) {
  const t = useTranslations("cleanCalc");
  const nameOf = useServiceName();
  const [loaded, setPrices] = useState<CleaningPrices | null>(null);
  const prices = given ?? loaded;
  const [on, setOn] = useState(initial?.on ?? true);
  const [sqft, setSqft] = useState(initial?.sqft ?? "");
  const [beds, setBeds] = useState(initial?.beds ?? "3");
  const [baths, setBaths] = useState(initial?.baths ?? "2");
  const [picked, setPicked] = useState<string[]>(initial?.picked ?? []);
  const [ownFreq, setFreq] = useState<Freq>("once");
  const freq: Freq = fixedFreq ?? ownFreq;
  const [useDisc, setUseDisc] = useState(initial?.useDisc ?? true);
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState<Coupon | null>(initial?.coupon ?? null);
  useEffect(() => { onState?.({ on, sqft, beds, baths, picked, useDisc, coupon }); }, [on, sqft, beds, baths, picked, useDisc, coupon]); // eslint-disable-line react-hooks/exhaustive-deps
  const [codeMsg, setCodeMsg] = useState("");
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (given !== undefined) return;
    const sb = createClient();
    let alive = true;
    (async () => {
      const { data: c } = await sb.from("companies").select("industry").eq("id", companyId).maybeSingle();
      if (!alive || moduleOf((c as { industry: string | null } | null)?.industry ?? null) !== "cleaning") return;
      const p = await loadCleaningPrices(sb, companyId, document.documentElement.lang?.startsWith("es") ?? false);
      if (alive) setPrices(p);
    })().catch(() => null);
    return () => { alive = false; };
  }, [companyId, given]);

  const svc = prices ? serviceForType(typeName, prices) : null;

  const calc = useMemo(() => {
    if (!prices || !svc) return null;
    const rate = prices.rates[svc] ?? emptyRate();
    const needsSqft = rate.method === "sqft" && !num(sqft);
    const service = servicePrice(rate, { sqft: num(sqft), beds: num(beds), baths: num(baths) });
    const extras = prices.extras.filter((e) => e.name.trim() && picked.includes(e.name));
    const extrasSum = extras.reduce((a, e) => a + e.price, 0);
    const pct = freq === "once" || !useDisc ? 0 : prices.freq[freq] || 0;
    const freqOff = r2((service * pct) / 100);
    const base = service - freqOff + extrasSum;
    const cpOff = !coupon ? 0 : r2(Math.min(base, coupon.discount_type === "percent" ? (base * Number(coupon.discount_value)) / 100 : Number(coupon.discount_value)));
    return { rate, service, extras, pct, freqOff, cpOff, needsSqft, total: r2(Math.max(0, base - cpOff)) };
  }, [prices, svc, sqft, beds, baths, picked, freq, useDisc, coupon]);

  // Avisa al formulario: total y renglones (o null si no aplica / apagada / faltan pies²)
  useEffect(() => {
    if (!prices || !svc || !calc || !on || calc.needsSqft) { onChange(null); return; }
    const size = calc.rate.method === "sqft" ? t("sqftN", { n: num(sqft) }) : [t("bedsN", { n: num(beds) }), t("bathsN", { n: num(baths) })].join(" · ");
    const notes = [size,
      freq !== "once" ? (calc.pct ? t("freqNote", { f: t(`freq.${freq}`), p: calc.pct }) : t(`freq.${freq}`)) : "",
      coupon ? t("codeNote", { c: coupon.code, v: coupon.discount_type === "percent" ? `${+coupon.discount_value}%` : money(Number(coupon.discount_value)) }) : "",
    ].filter(Boolean).join(" · ");
    // El descuento del cupón va en el renglón del servicio, junto con el de frecuencia (en $)
    const off = r2(calc.freqOff + calc.cpOff);
    const main: JobPriceLine = { kind: "service", name: nameOf(prices, svc), description: notes, quantity: 1, rate: calc.service,
      discount: coupon ? off : calc.pct, discount_type: coupon ? "flat" : "percent", amount: r2(calc.service - off) };
    const extras = calc.extras.map((e): JobPriceLine => ({ kind: "service", name: e.name, description: t("extra"), quantity: 1, rate: e.price, discount: 0, discount_type: "percent", amount: e.price }));
    onChange({ total: calc.total, lines: [main, ...extras] });
  }, [calc, on]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!prices || !svc || !calc) return null;

  async function applyCode() {
    const c = code.trim();
    if (!c) return;
    setChecking(true); setCodeMsg("");
    const { data } = await createClient().from("coupons").select("code, name, discount_type, discount_value, is_active, expires_on, max_redemptions, redemptions")
      .eq("company_id", companyId).ilike("code", c).limit(1).maybeSingle();
    setChecking(false);
    const row = data as (Coupon & { is_active: boolean; expires_on: string | null; max_redemptions: number | null; redemptions: number | null }) | null;
    const today = new Date().toISOString().slice(0, 10);
    if (!row) return setCodeMsg(t("codeBad"));
    if (!row.is_active || (row.expires_on && row.expires_on < today)) return setCodeMsg(t("codeOld"));
    if (row.max_redemptions && (row.redemptions ?? 0) >= row.max_redemptions) return setCodeMsg(t("codeUsed"));
    setCoupon({ code: row.code, name: row.name, discount_type: row.discount_type, discount_value: Number(row.discount_value) });
    setCode("");
  }

  const stepper = (label: string, value: string, set: (v: string) => void, step = 1) => (
    <label className="block text-[13px] font-semibold text-slate-700">{label}
      <span className="mt-1.5 flex items-center gap-1.5">
        <button type="button" onClick={() => set(String(Math.max(0, num(value) - step)))} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[18px] text-slate-600 hover:border-[#0f766e]" aria-label="−">−</button>
        <input inputMode="decimal" value={value} onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))} className={`${fld} text-center`} />
        <button type="button" onClick={() => set(String(num(value) + step))} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[18px] text-slate-600 hover:border-[#0f766e]" aria-label="+">+</button>
      </span>
    </label>
  );

  return (
    <div className={embedded ? "" : "max-w-[640px] rounded-2xl lg:ml-[12rem] border border-[#cfeae2] bg-[#f6fbf9] p-4 sm:p-5 animate-[bp-pop-in_0.2s_ease-out]"}>
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#0f766e] shadow-sm ring-1 ring-[#cfeae2]">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="16" height="19" rx="2.5" /><path d="M8 6.5h8M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 18h.01M12 18h4" /></svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-[#0b1f3a]">{title ?? t("jobTitle")}</p>
          <p className="truncate text-[12.5px] text-slate-500">{nameOf(prices, svc)} · {calc.rate.method === "sqft" ? t("perSqft", { p: `$${calc.rate.sqft}` }) : t("method.rooms")}</p>
        </div>
        <button type="button" onClick={() => setOn(!on)} aria-pressed={on}
          className="flex shrink-0 items-center gap-2 text-[13px] font-semibold text-slate-600">
          <span className={`relative h-5 w-9 rounded-full transition-colors ${on ? "bg-[#0f766e]" : "bg-slate-300"}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} /></span>
          {on ? t("useCalc") : t("manual")}
        </button>
      </div>

      {on && <div className="mt-4 space-y-4">
        {calc.rate.method === "sqft" ? (
          <label className="block max-w-[14rem] text-[13px] font-semibold text-slate-700">{t("sqft")}
            <input inputMode="numeric" value={sqft} onChange={(e) => setSqft(e.target.value.replace(/[^0-9]/g, ""))} placeholder="1200" className={`${fld} mt-1.5`} />
            {calc.rate.min > 0 && <span className="mt-1 block text-[12px] font-medium text-slate-500">{t("minIs", { p: money(calc.rate.min) })}</span>}
          </label>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {stepper(t("beds"), beds, setBeds)}
            {stepper(t("baths"), baths, setBaths, 0.5)}
          </div>
        )}

        {prices.extras.some((e) => e.name.trim()) && (
          <div>
            <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("extras")}</p>
            <div className="grid grid-cols-2 gap-2">
              {prices.extras.filter((e) => e.name.trim()).map((e) => {
                const sel = picked.includes(e.name);
                return (
                  <label key={e.name} className={`flex min-w-0 cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors ${sel ? "border-[#0f766e] bg-white" : "border-slate-200 bg-white hover:border-slate-300"}`}>
                    <input type="checkbox" checked={sel} onChange={() => setPicked((l) => (sel ? l.filter((x) => x !== e.name) : [...l, e.name]))} className="sr-only" />
                    <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border-2 transition-colors ${sel ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-slate-300"}`}>
                      {sel && <svg viewBox="0 0 20 20" className="h-3 w-3" fill="currentColor" aria-hidden="true"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13.5px] text-[#0b1f3a]">{e.name}</span>
                    <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-slate-500">{money(e.price)}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("frequency")}</p>
            {fixedFreq ? (
              <span className="flex h-10 items-center rounded-lg border border-slate-200 bg-white px-3 text-[14.5px] text-[#0b1f3a]">{t(`freq.${fixedFreq}`)}{fixedFreq !== "once" ? ` · −${prices.freq[fixedFreq] || 0}%` : ""}</span>
            ) : (
            <SelectMenu value={freq} onChange={(v) => setFreq(v as Freq)} ariaLabel={t("frequency")}
              options={(["once", "weekly", "biweekly", "monthly"] as Freq[]).map((f) => ({ value: f, label: f === "once" ? t(`freq.${f}`) : `${t(`freq.${f}`)} · −${prices.freq[f as Exclude<Freq, "once">] || 0}%` }))} />
            )}
            {freq !== "once" && (
              <button type="button" onClick={() => setUseDisc(!useDisc)} aria-pressed={useDisc}
                className="mt-2 flex items-center gap-2 text-[13px] font-semibold text-slate-600">
                <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${useDisc ? "bg-[#0f766e]" : "bg-slate-300"}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${useDisc ? "left-[18px]" : "left-0.5"}`} /></span>
                {useDisc ? t("withDisc", { p: prices.freq[freq] || 0 }) : t("noDisc")}
              </button>
            )}
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("promo")}</p>
            {coupon ? (
              <span className="flex h-10 items-center gap-2 rounded-lg border border-[#14a39a] bg-white px-3 text-[14px]">
                <b className="text-[#0f766e]">{coupon.code}</b>
                <span className="text-slate-500">{coupon.discount_type === "percent" ? `−${+coupon.discount_value}%` : `−${money(Number(coupon.discount_value))}`}</span>
                <button type="button" onClick={() => setCoupon(null)} aria-label={t("remove")} className="ml-auto text-slate-400 transition-transform hover:rotate-90 hover:text-red-600">✕</button>
              </span>
            ) : (
              <div className="flex gap-2">
                <input value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setCodeMsg(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void applyCode(); } }}
                  placeholder={t("promoPh")} className={`${fld} min-w-0 uppercase`} />
                <button type="button" onClick={applyCode} disabled={checking || !code.trim()}
                  className="shrink-0 rounded-lg border border-[#0f766e]/30 bg-white px-3 text-[13.5px] font-semibold text-[#0f766e] hover:border-[#0f766e] disabled:opacity-50">{t("apply")}</button>
              </div>
            )}
            {codeMsg && <p className="mt-1 text-[12.5px] font-medium text-[#e11d48]">{codeMsg}</p>}
          </div>
        </div>

        <div className="space-y-1.5 rounded-xl bg-white p-3.5 text-[14px] ring-1 ring-[#e3efeb]">
          <div className="flex justify-between gap-3"><span className="truncate">{nameOf(prices, svc)}</span><span className="tabular-nums">{money(calc.service)}</span></div>
          {calc.extras.map((e) => <div key={e.name} className="flex justify-between gap-3 text-slate-600"><span className="truncate">{e.name}</span><span className="tabular-nums">{money(e.price)}</span></div>)}
          {calc.freqOff > 0 && <div className="flex justify-between gap-3 text-[#e11d48]"><span>{t("discount", { p: calc.pct })}</span><span className="tabular-nums">−{money(calc.freqOff)}</span></div>}
          {calc.cpOff > 0 && <div className="flex justify-between gap-3 text-[#e11d48]"><span>{t("codeLine", { c: coupon!.code })}</span><span className="tabular-nums">−{money(calc.cpOff)}</span></div>}
          <div className="flex justify-between border-t border-slate-100 pt-2 text-[16.5px] font-bold text-[#0b1f3a]"><span>{t("total")}</span><span className="tabular-nums">{money(calc.total)}</span></div>
          {calc.needsSqft && <p className="text-[12.5px] font-medium text-[#b45309]">{t("needSqft")}</p>}
          <p className="text-[12px] text-slate-500">{note ?? t("jobNote")}</p>
        </div>
      </div>}
    </div>
  );
}
