"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { moduleOf } from "@/lib/admin-data";
import { CleaningPrices, Freq, emptyRate, extrasOf, includesOf, loadCleaningPrices, num, serviceIds, servicePrice } from "@/lib/cleaning-prices";
import CleaningPricesEditor, { useServiceName } from "@/components/jobs/CleaningPricesEditor";
import SelectMenu from "@/components/ui/SelectMenu";

// =====================================================================
// Paso 7.1e · Calculadora de precio (solo empresas de limpieza). Va dentro de la ventana emergente
// de "Nuevo trabajo" y de "Limpiezas recurrentes".
// Paso 7.3c: se puede cambiar el servicio arriba, la frecuencia, editar los precios ahí mismo
// y elegir el código promocional de la lista de cupones (con su estado y cuántas veces se ha usado).
// Devuelve los renglones (servicio + extras) que se guardan en el trabajo y luego pasan a la factura.
// =====================================================================
export type JobPriceLine = { kind: "service"; name: string; description: string; quantity: number; rate: number; discount: number; discount_type: "percent" | "flat"; amount: number };
export type PriceResult = { total: number; lines: JobPriceLine[]; svc: string; coupon: { code: string; off: number } | null };
type Coupon = { code: string; name: string | null; discount_type: string; discount_value: number };
type ListCoupon = Coupon & { expires_on: string | null; max: number | null; used: number; state: "active" | "inactive" | "expired" | "maxed" };
// Lo que la persona escribió en la calculadora (se guarda en el plan recurrente para poder editarlo después)
export type CalcState = { on: boolean; sqft: string; beds: string; baths: string; picked: string[]; useDisc: boolean; coupon: Coupon | null; svc?: string | null; freq?: Freq };
// Frecuencias que manda el formulario (Limpiezas recurrentes): cada opción dice qué descuento usa
export type FreqOption = { value: string; label: string; disc: Freq };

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
  return [prices, setPrices] as const;
}

export default function JobCleaningPrice({ companyId, typeName, onChange, initial, onState, title, note, prices: given, onPrices, embedded,
  freqOptions, freqValue, onFreq, hidePromo, couponRef }: {
  companyId: string; typeName: string;
  onChange: (v: PriceResult | null) => void;
  initial?: CalcState | null; onState?: (s: CalcState) => void; title?: string; note?: string;
  prices?: CleaningPrices | null; onPrices?: (p: CleaningPrices) => void; embedded?: boolean; // embedded: dentro de la ventana emergente
  freqOptions?: FreqOption[]; freqValue?: string; onFreq?: (v: string) => void; // la frecuencia la controla el formulario (plan)
  hidePromo?: boolean; couponRef?: { kind: "job" | "plan"; ref: string } | null; // si este trabajo/plan ya tiene el código, se puede seguir usando
}) {
  const t = useTranslations("cleanCalc");
  const nameOf = useServiceName();
  const [loaded, setLoaded] = useState<CleaningPrices | null>(null);
  const [edited, setEdited] = useState<CleaningPrices | null>(null);
  const prices = edited ?? given ?? loaded;
  const [on, setOn] = useState(initial?.on ?? true);
  const [sqft, setSqft] = useState(initial?.sqft ?? "");
  const [beds, setBeds] = useState(initial?.beds ?? "3");
  const [baths, setBaths] = useState(initial?.baths ?? "2");
  const [picked, setPicked] = useState<string[]>(initial?.picked ?? []);
  const [ownFreq, setFreq] = useState<Freq>(initial?.freq ?? "once");
  const [useDisc, setUseDisc] = useState(initial?.useDisc ?? true);
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState<Coupon | null>(initial?.coupon ?? null);
  const [codeMsg, setCodeMsg] = useState("");
  const [checking, setChecking] = useState(false);
  const [svcPick, setSvcPick] = useState<string | null>(initial?.svc ?? null);
  const [editing, setEditing] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [list, setList] = useState<ListCoupon[] | null>(null);
  const promoBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (given !== undefined) return;
    const sb = createClient();
    let alive = true;
    (async () => {
      const { data: c } = await sb.from("companies").select("industry").eq("id", companyId).maybeSingle();
      if (!alive || moduleOf((c as { industry: string | null } | null)?.industry ?? null) !== "cleaning") return;
      const p = await loadCleaningPrices(sb, companyId, document.documentElement.lang?.startsWith("es") ?? false);
      if (alive) setLoaded(p);
    })().catch(() => null);
    return () => { alive = false; };
  }, [companyId, given]);

  // Cerrar la lista de códigos al tocar fuera
  useEffect(() => {
    if (!listOpen) return;
    const close = (e: MouseEvent) => { if (promoBox.current && !promoBox.current.contains(e.target as Node)) setListOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [listOpen]);

  // El servicio: el que se eligió arriba, si no el que corresponde al tipo de trabajo
  const typeSvc = prices ? serviceForType(typeName, prices) : null;
  const svc = prices && svcPick && serviceIds(prices).includes(svcPick) ? svcPick : typeSvc;
  const planFreq = freqOptions?.find((o) => o.value === freqValue);
  const freq: Freq = planFreq ? planFreq.disc : ownFreq;
  const freqText = planFreq ? planFreq.label : t(`freq.${freq}`);

  useEffect(() => { onState?.({ on, sqft, beds, baths, picked, useDisc, coupon, svc: svcPick, freq: ownFreq }); }, [on, sqft, beds, baths, picked, useDisc, coupon, svcPick, ownFreq]); // eslint-disable-line react-hooks/exhaustive-deps

  const calc = useMemo(() => {
    if (!prices || !svc) return null;
    const rate = prices.rates[svc] ?? emptyRate();
    const needsSqft = rate.method === "sqft" && !num(sqft);
    const service = servicePrice(rate, { sqft: num(sqft), beds: num(beds), baths: num(baths) });
    const extras = extrasOf(prices, svc).filter((e) => picked.includes(e.name));
    const extrasSum = extras.reduce((a, e) => a + e.price, 0);
    const pct = freq === "once" || !useDisc ? 0 : prices.freq[freq] || 0;
    const freqOff = r2((service * pct) / 100);
    const base = service - freqOff + extrasSum;
    const cpOff = !coupon ? 0 : r2(Math.min(base, coupon.discount_type === "percent" ? (base * Number(coupon.discount_value)) / 100 : Number(coupon.discount_value)));
    return { rate, service, extras, pct, freqOff, cpOff, needsSqft, total: r2(Math.max(0, base - cpOff)) };
  }, [prices, svc, sqft, beds, baths, picked, freq, useDisc, coupon]);

  // Avisa al formulario: total, renglones, servicio y código (o null si no aplica / apagada / faltan pies²)
  useEffect(() => {
    if (!prices || !svc || !calc || !on || calc.needsSqft) { onChange(null); return; }
    const size = calc.rate.method === "sqft" ? t("sqftN", { n: num(sqft) }) : [t("bedsN", { n: num(beds) }), t("bathsN", { n: num(baths) })].join(" · ");
    const notes = [size,
      freq !== "once" ? (calc.pct ? t("freqNote", { f: freqText, p: calc.pct }) : freqText) : "",
      coupon ? t("codeNote", { c: coupon.code, v: coupon.discount_type === "percent" ? `${+coupon.discount_value}%` : money(Number(coupon.discount_value)) }) : "",
    ].filter(Boolean).join(" · ");
    // El descuento del cupón va en el renglón del servicio, junto con el de frecuencia (en $)
    const off = r2(calc.freqOff + calc.cpOff);
    // Lo que incluye el servicio va en la descripción (sin precios): así sale en la cotización y la factura
    const inc = includesOf(prices, svc);
    const desc = inc.length ? `${notes}\n${t("includesLine")}\n${inc.map((x) => `• ${x}`).join("\n")}` : notes;
    const main: JobPriceLine = { kind: "service", name: nameOf(prices, svc), description: desc, quantity: 1, rate: calc.service,
      discount: coupon ? off : calc.pct, discount_type: coupon ? "flat" : "percent", amount: r2(calc.service - off) };
    const extras = calc.extras.map((e): JobPriceLine => ({ kind: "service", name: e.name, description: t("extra"), quantity: 1, rate: e.price, discount: 0, discount_type: "percent", amount: e.price }));
    onChange({ total: calc.total, lines: [main, ...extras], svc, coupon: coupon ? { code: coupon.code, off: calc.cpOff } : null });
  }, [calc, on, freqText]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!prices) return null;

  async function loadList() {
    const { data } = await createClient().rpc("coupon_list", { p_company: companyId });
    setList(((data ?? []) as ListCoupon[]).map((c) => ({ ...c, discount_value: Number(c.discount_value), used: Number(c.used) || 0 })));
  }
  function openList() { setListOpen(true); if (!list) void loadList(); }

  async function applyCode(raw?: string) {
    const c = (raw ?? code).trim();
    if (!c) return;
    setChecking(true); setCodeMsg("");
    const { data, error } = await createClient().rpc("coupon_check", { p_company: companyId, p_code: c, p_kind: couponRef?.kind ?? null, p_ref: couponRef?.ref ?? null });
    setChecking(false);
    const r = data as { ok: boolean; reason?: string; code?: string; name?: string | null; discount_type?: string; discount_value?: number } | null;
    if (error || !r) return setCodeMsg(t("codeBad"));
    if (!r.ok) return setCodeMsg(r.reason === "maxed" ? t("codeUsed") : r.reason === "not_found" ? t("codeBad") : t("codeOld"));
    setCoupon({ code: r.code!, name: r.name ?? null, discount_type: r.discount_type!, discount_value: Number(r.discount_value) });
    setCode(""); setListOpen(false);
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
  const q = code.trim().toLowerCase();
  const shown = (list ?? []).filter((c) => !q || c.code.toLowerCase().includes(q) || (c.name ?? "").toLowerCase().includes(q));
  const stateCls: Record<ListCoupon["state"], string> = {
    active: "bg-[#e7f6f1] text-[#0f766e]", expired: "bg-[#fff1f2] text-[#be123c]", inactive: "bg-slate-100 text-slate-500", maxed: "bg-[#fff6e6] text-[#b45309]",
  };

  return (
    <div className={embedded ? "space-y-4" : "max-w-[640px] space-y-4 rounded-2xl border border-[#cfeae2] bg-[#f6fbf9] p-4 sm:p-5 lg:ml-[12rem] animate-[bp-pop-in_0.2s_ease-out]"}>
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#0f766e] shadow-sm ring-1 ring-[#cfeae2]">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="16" height="19" rx="2.5" /><path d="M8 6.5h8M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 18h.01M12 18h4" /></svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-[#0b1f3a]">{title ?? t("jobTitle")}</p>
          {calc && <p className="truncate text-[12.5px] text-slate-500">{calc.rate.method === "sqft" ? t("perSqft", { p: `$${calc.rate.sqft}` }) : t("method.rooms")}{calc.rate.min ? ` · ${t("minIs", { p: money(calc.rate.min) })}` : ""}</p>}
        </div>
        <button type="button" onClick={() => setOn(!on)} aria-pressed={on}
          className="flex shrink-0 items-center gap-2 text-[13px] font-semibold text-slate-600">
          <span className={`relative h-5 w-9 rounded-full transition-colors ${on ? "bg-[#0f766e]" : "bg-slate-300"}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} /></span>
          {on ? t("useCalc") : t("manual")}
        </button>
      </div>

      {on && <>
        {/* Servicio: libre para cambiarlo aquí mismo */}
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("service")}</p>
            <SelectMenu value={svc ?? ""} onChange={(v) => setSvcPick(v)} ariaLabel={t("service")} placeholder={t("pickService")}
              options={serviceIds(prices).map((id) => ({ value: id, label: nameOf(prices, id) }))} />
          </div>
          <button type="button" onClick={() => setEditing(!editing)} aria-expanded={editing}
            className={`inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-[13.5px] font-semibold transition-colors ${editing ? "border-[#0f766e] bg-[#f3fbf8] text-[#0f766e]" : "border-slate-200 bg-white text-slate-600 hover:border-[#0f766e] hover:text-[#0f766e]"}`}>
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 6h8M14.5 6h2M3.5 14h2M8.5 14h8" /><circle cx="13" cy="6" r="1.8" /><circle cx="7" cy="14" r="1.8" /></svg>
            {t("editPrices")}
          </button>
        </div>
        {editing && (
          <div className="rounded-xl border border-slate-200 bg-white p-3 animate-[bp-fade_0.2s_ease-out]">
            <CleaningPricesEditor companyId={companyId} embedded initialOpen={svc ?? undefined} onSaved={(p) => { setEdited(p); onPrices?.(p); setEditing(false); }} />
          </div>
        )}

        {!svc || !calc ? <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-[13px] text-slate-600">{t("pickServiceHint")}</p> : <>
          {calc.rate.method === "sqft" ? (
            <label className="block max-w-[14rem] text-[13px] font-semibold text-slate-700">{t("sqft")}
              <input inputMode="numeric" value={sqft} onChange={(e) => setSqft(e.target.value.replace(/[^0-9]/g, ""))} placeholder="1200" className={`${fld} mt-1.5`} />
            </label>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {stepper(t("beds"), beds, setBeds)}
              {stepper(t("baths"), baths, setBaths, 0.5)}
            </div>
          )}

          {includesOf(prices, svc).length > 0 && (
            <div className="rounded-xl border border-[#cfeae2] bg-white p-3">
              <p className="mb-1.5 text-[13px] font-bold text-[#0b1f3a]">{t("includesIn", { s: nameOf(prices, svc) })}</p>
              <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                {includesOf(prices, svc).map((x) => (
                  <li key={x} className="flex items-start gap-2 text-[13px] text-slate-700">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#e7f6f1] text-[#0f766e]"><svg viewBox="0 0 20 20" className="h-2.5 w-2.5" fill="currentColor" aria-hidden="true"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg></span>
                    <span className="min-w-0">{x}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {extrasOf(prices, svc).length > 0 && (
            <div>
              <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("extrasFor", { s: nameOf(prices, svc) })}</p>
              <div className="grid grid-cols-2 gap-2">
                {extrasOf(prices, svc).map((e) => {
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

          <div className={`grid gap-3 ${hidePromo ? "" : "sm:grid-cols-2"}`}>
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("frequency")}</p>
              {freqOptions ? (
                <SelectMenu value={freqValue ?? ""} onChange={(v) => onFreq?.(v)} ariaLabel={t("frequency")}
                  options={freqOptions.map((o) => ({ value: o.value, label: o.disc === "once" ? o.label : `${o.label} · −${prices.freq[o.disc as Exclude<Freq, "once">] || 0}%` }))} />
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
            {!hidePromo && (
              <div ref={promoBox} className="relative">
                <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("promo")}</p>
                {coupon ? (
                  <span className="flex h-10 items-center gap-2 rounded-lg border border-[#14a39a] bg-white px-3 text-[14px]">
                    <b className="text-[#0f766e]">{coupon.code}</b>
                    <span className="text-slate-500">{coupon.discount_type === "percent" ? `−${+coupon.discount_value}%` : `−${money(Number(coupon.discount_value))}`}</span>
                    <button type="button" onClick={() => { setCoupon(null); setList(null); }} aria-label={t("remove")} className="ml-auto text-slate-400 transition-transform hover:rotate-90 hover:text-red-600">✕</button>
                  </span>
                ) : (
                  <div className="flex gap-2">
                    <input value={code} onFocus={openList} onClick={openList} onChange={(e) => { setCode(e.target.value.toUpperCase()); setCodeMsg(""); setListOpen(true); }}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void applyCode(); } }}
                      placeholder={t("promoPh")} className={`${fld} min-w-0 uppercase`} />
                    <button type="button" onClick={() => applyCode()} disabled={checking || !code.trim()}
                      className="shrink-0 rounded-lg border border-[#0f766e]/30 bg-white px-3 text-[13.5px] font-semibold text-[#0f766e] hover:border-[#0f766e] disabled:opacity-50">{t("apply")}</button>
                  </div>
                )}
                {codeMsg && <p className="mt-1 text-[12.5px] font-medium text-[#e11d48]">{codeMsg}</p>}
                {/* Lista de códigos de la empresa: activos primero; vencidos, inactivos o agotados se ven pero no se pueden usar */}
                {listOpen && !coupon && (
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-[17rem] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-[0_12px_32px_rgba(11,31,58,0.14)] animate-[bp-fade_0.15s_ease-out] sm:-left-24">
                    {!list ? <p className="px-3 py-2.5 text-[13px] text-slate-500">{t("loading")}</p>
                      : shown.length === 0 ? <p className="px-3 py-2.5 text-[13px] text-slate-500">{list.length ? t("noCodeMatch") : t("noCodes")}</p>
                      : shown.map((c) => {
                        const ok = c.state === "active";
                        return (
                          <button key={c.code} type="button" disabled={!ok} onClick={() => applyCode(c.code)}
                            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${ok ? "hover:bg-[#f3fbf8]" : "cursor-not-allowed opacity-60"}`}>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5"><b className="text-[13.5px] text-[#0b1f3a]">{c.code}</b>
                                <span className="text-[12.5px] font-semibold text-[#0f766e]">{c.discount_type === "percent" ? `−${+c.discount_value}%` : `−${money(c.discount_value)}`}</span></span>
                              <span className="block truncate text-[12px] text-slate-500">
                                {[c.name, c.max ? t("usedOf", { n: c.used, max: c.max }) : t("usedN", { n: c.used }), c.expires_on ? t("expiresOn", { d: c.expires_on }) : t("noExpiry")].filter(Boolean).join(" · ")}
                              </span>
                            </span>
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${stateCls[c.state]}`}>{t(`cState.${c.state}`)}</span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            )}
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
        </>}
      </>}
    </div>
  );
}
