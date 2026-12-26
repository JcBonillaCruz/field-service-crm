"use client";

import { CrewPicker, useCrews } from "@/components/jobs/crews/CrewPicker";
import { crewAppIds } from "@/lib/crews";
import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import NewSiteBox, { EMPTY_SITE, NewSite, insertSite, siteBlank, siteReady } from "@/components/jobs/NewSiteBox";
import { inputClass } from "@/components/customers/ui";
import { FormHeader, FormRow, SaveBar, SectionTitle } from "@/components/catalog/FormBits";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import PayerPicker from "@/components/expenses/PayerPicker";
import type { PayerOption } from "@/components/expenses/ExpensesWorkspace";
import { TechDot } from "@/components/jobs/EventBar";
import { ARRIVAL_WINDOWS, JobSettings, JobType, TeamMember, addressLine, durationLabel, isoDay, receivesJobs, timeToMin } from "@/lib/jobs";
import { askConfirm } from "@/lib/confirm";
import { CLEANING_PRESETS, FreqPreset, HORIZON_DAYS, Plan, PlanBilling, PlanService, cleaningFreq, freqFromPreset, presetOf } from "@/lib/maintenance";
import { useCompanyModule } from "@/components/AppShell";
import { useSubscriptionsOn } from "@/components/module-ctx";
import JobCleaningPrice, { CalcState, FreqOption, JobPriceLine, PriceResult, serviceForType, useCleaningPrices } from "@/components/jobs/JobCleaningPrice";
import { PriceModal, PriceSummary } from "@/components/jobs/PriceModal";

import { useTranslations } from "next-intl";
import { useJobsTx } from "@/i18n/useJobsTx";
import { usePlanTx } from "@/i18n/usePlanTx";
type Addr = { id: string; label: string | null; street: string | null; unit: string | null; city: string | null; state: string | null; zip: string | null };
type Service = { id: string; name: string; unit: string | null; description: string | null; price: number | null };
type Sub = { id: string; number: string; profile_name: string | null; status: string };

const TIMES = Array.from({ length: 96 }, (_, i) => i * 15);
const DURATIONS = [30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480];
const seg = (on: boolean) => `rounded-lg border px-3 py-1.5 text-[13.5px] font-medium transition-all ${on ? "border-[#0f766e] bg-[#f3fbf8] text-[#0b1f3a]" : "border-slate-200 text-slate-600 hover:border-slate-300"}`;

// Jobs → Maintenance plans → New / Edit (Paso 5.11). Siempre en ventana flotante.
export default function PlanForm({ companyId, actor, settings, types, team, customers: initialCustomers, initial, defaults, modal }: {
  companyId: string; actor: string; settings: JobSettings; types: JobType[]; team: TeamMember[]; customers: PayerOption[]; initial?: Plan; defaults?: { customer?: string; start?: string; weekly?: boolean; duration?: number; tech?: string };
  modal: { onClose: () => void; onSaved: (planId: string) => void }; // siempre en ventana flotante (NewJobHost)
}) {
  const t = useTranslations("planForm");
  const tj = useTranslations("jobForm");
  const jt = useJobsTx();
  const { usd, arrival: arrivalLabel } = jt;
  const timeLabel = (m: number) => jt.time(new Date(2000, 0, 1, 0, m));
  const px = usePlanTx();
  const { planError } = px;
  const editing = Boolean(initial);
  // Paso 7.3: en Limpieza el plan es una "Limpieza recurrente": precio con la calculadora y visita especial (ej. Deep cada 4 visitas)
  const cleaning = useCompanyModule() === "cleaning";
  // Paso C.0m: "Cubierto por una suscripción" solo en marketing / SEO (o si este plan ya lo tenía)
  const subsOn = useSubscriptionsOn();
  const MONTHS = px.months, BILLING = px.billing.filter((b) => b.value !== "subscription" || subsOn || initial?.billing === "subscription");
  const FREQ_PRESETS = cleaning ? px.presets.filter((p) => CLEANING_PRESETS.includes(p.value)) : px.presets;
  const [customers, setCustomers] = useState(initialCustomers);
  const [customerId, setCustomerId] = useState<string | null>(initial?.customer_id ?? defaults?.customer ?? null);
  const [typed, setTyped] = useState("");
  const [addresses, setAddresses] = useState<Addr[]>([]);
  const [addressId, setAddressId] = useState(initial?.address_id ?? "");
  const [newSite, setNewSite] = useState<NewSite | null>(null);
  const [typeId, setTypeId] = useState(initial?.job_type_id ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [nameTouched, setNameTouched] = useState(editing);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [techNotes, setTechNotes] = useState(initial?.tech_notes ?? "");

  const [preset, setPreset] = useState<FreqPreset>(initial ? presetOf(initial) : defaults?.weekly ? "weekly" : cleaning ? "biweekly" : "n_months");
  const [everyN, setEveryN] = useState(String(initial ? initial.every_n : 6));
  const [months, setMonths] = useState<number[]>(initial?.season_months?.length ? initial.season_months : [4, 10]);
  const [startDate, setStartDate] = useState(initial?.start_date ?? defaults?.start ?? isoDay(new Date()));
  const [startMin, setStartMin] = useState(initial?.start_min ?? Math.max(timeToMin(settings.day_start), 9 * 60));
  const [duration, setDuration] = useState(initial?.duration_min ?? defaults?.duration ?? settings.default_duration_min);
  const [arrival, setArrival] = useState(initial?.arrival_window_min ?? settings.default_arrival_window_min);
  const [skipClosed, setSkipClosed] = useState(initial?.skip_closed_days ?? true);
  const [techIds, setTechIds] = useState<string[]>(initial?.tech_ids ?? (defaults?.tech ? [defaults.tech] : []));
  // Paso 7.4: la misma cuadrilla en cada visita (solo Limpieza). Sus miembros con app quedan como colaboradores.
  const crews = useCrews(companyId);
  const [crewId, setCrewId] = useState(initial?.crew_id ?? "");
  function pickCrew(id: string) {
    setCrewId(id);
    const c = crews.find((x) => x.id === id);
    if (c) setTechIds(crewAppIds(c, new Set(team.filter((m) => receivesJobs(m)).map((m) => m.user_id))));
  }
  const [endKind, setEndKind] = useState<"never" | "count" | "date">(initial?.end_kind ?? "never");
  const [endCount, setEndCount] = useState(String(initial?.end_count ?? 2));
  const [endDate, setEndDate] = useState(initial?.end_date ?? "");

  const [billing, setBilling] = useState<PlanBilling>(initial?.billing ?? "per_visit");
  const [subs, setSubs] = useState<Sub[]>([]);
  const [subId, setSubId] = useState(initial?.subscription_id ?? "");
  const [catalog, setCatalog] = useState<Service[]>([]);
  const [services, setServices] = useState<PlanService[]>(initial?.services ?? []);
  const [price, setPrice] = useState(initial ? String(initial.price || "") : "");
  const [priceTouched, setPriceTouched] = useState(editing);

  // Calculadora (visita normal) y visita especial
  // Al editar, el precio guardado del plan vale aunque no se abra la ventana
  const [calcRes, setCalcRes] = useState<PriceResult | null>(initial?.lines?.length ? { total: Number(initial.price) || 0, lines: initial.lines as JobPriceLine[], svc: "", coupon: null } : null);
  const [calcState, setCalcState] = useState<CalcState | null>((initial?.calc as CalcState | null | undefined) ?? null);
  const [altOn, setAltOn] = useState(Boolean(initial?.alt_every));
  const [altEvery, setAltEvery] = useState(String(initial?.alt_every ?? 4));
  const [altFirst, setAltFirst] = useState(initial?.alt_every ? (initial.alt_offset ?? 0) === 0 : true);
  const [altTypeId, setAltTypeId] = useState(initial?.alt_type_id ?? "");
  const [altDuration, setAltDuration] = useState<number | null>(initial?.alt_duration_min ?? null);
  const [altRes, setAltRes] = useState<PriceResult | null>(initial?.alt_lines?.length ? { total: Number(initial.alt_price) || 0, lines: initial.alt_lines as JobPriceLine[], svc: "", coupon: null } : null);
  const [altState, setAltState] = useState<CalcState | null>((initial?.alt_calc as CalcState | null | undefined) ?? null);
  const [altPrice, setAltPrice] = useState(initial?.alt_price ? String(initial.alt_price) : "");

  // Paso 7.3b · Ventana emergente de precio y cobro: se abre sola al elegir el tipo; Cancelar regresa todo como estaba
  const [cleanPrices, setCleanPrices] = useCleaningPrices(companyId);
  const [priceOpen, setPriceOpen] = useState(false);
  type Snap = { calcRes: typeof calcRes; calcState: CalcState | null; altOn: boolean; altEvery: string; altFirst: boolean; altTypeId: string; altDuration: number | null;
    altRes: typeof altRes; altState: CalcState | null; altPrice: string; price: string; billing: PlanBilling; subId: string; preset: FreqPreset; everyN: string };
  const snap = useRef<Snap | null>(null);
  // Toda empresa de limpieza: al elegir cualquier tipo se abre la ventana (el servicio se puede cambiar dentro)
  const hasCalc = (id: string) => Boolean(cleanPrices && id);
  function takeSnap(over?: Partial<Snap>) {
    snap.current = { calcRes, calcState, altOn, altEvery, altFirst, altTypeId, altDuration, altRes, altState, altPrice, price, billing, subId, preset, everyN, ...over };
  }
  function openPrice() { takeSnap(); setPriceOpen(true); }
  // Guardar precio: si se eligió otro servicio, el tipo de trabajo del plan cambia al que le corresponde
  function savePrice() {
    setPriceOpen(false);
    const svc = calcRes?.svc;
    if (!svc || !cleanPrices) return;
    const cur = types.find((x) => x.id === typeId);
    if (cur && serviceForType(cur.name, cleanPrices) === svc) return;
    const match = types.filter((x) => x.is_active).find((x) => serviceForType(x.name, cleanPrices) === svc);
    if (match) { setTypeId(match.id); if (!editing) setDuration(match.default_duration_min); }
  }
  function cancelPrice() {
    const s0 = snap.current;
    if (s0) {
      setCalcRes(s0.calcRes); setCalcState(s0.calcState); setAltOn(s0.altOn); setAltEvery(s0.altEvery); setAltFirst(s0.altFirst); setAltTypeId(s0.altTypeId);
      setAltDuration(s0.altDuration); setAltRes(s0.altRes); setAltState(s0.altState); setAltPrice(s0.altPrice); setPrice(s0.price); setBilling(s0.billing); setSubId(s0.subId); setPreset(s0.preset); setEveryN(s0.everyN);
    }
    setPriceOpen(false);
  }

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const customer = customers.find((c) => c.id === customerId) ?? null;
  const activeTypes = types.filter((x) => x.is_active || x.id === typeId);
  const techs = useMemo(() => team.filter((m) => receivesJobs(m) || techIds.includes(m.user_id)), [team, techIds]);
  const [techQ, setTechQ] = useState("");
  const manyTechs = techs.length > 8;
  const techShown = useMemo(() => {
    if (!manyTechs) return techs;
    const q = techQ.trim().toLowerCase();
    return [...techs.filter((m) => techIds.includes(m.user_id)), ...techs.filter((m) => !techIds.includes(m.user_id) && (!q || m.full_name.toLowerCase().includes(q))).slice(0, q ? 12 : 6)];
  }, [manyTechs, techs, techQ, techIds]);

  // Job Sites y suscripciones del cliente elegido
  useEffect(() => {
    setNewSite(null);
    if (!customerId) { setAddresses([]); setSubs([]); return; }
    let alive = true;
    const sb = createClient();
    sb.from("customer_addresses").select("id, label, street, unit, city, state, zip, is_primary").eq("customer_id", customerId)
      .order("is_primary", { ascending: false }).order("created_at").then(({ data }) => {
        if (!alive) return;
        const list = (data ?? []) as Addr[];
        setAddresses(list);
        setNewSite((s) => (list.length ? null : s ?? EMPTY_SITE)); // sin dirección no hay ruta: se pide aquí mismo
        setAddressId((cur) => (cur && list.some((a) => a.id === cur) ? cur : list[0]?.id ?? ""));
      });
    sb.from("subscriptions").select("id, number, profile_name, status").eq("company_id", companyId).eq("customer_id", customerId).order("created_at", { ascending: false }).limit(50)
      .then(({ data }) => { if (alive) setSubs(((data ?? []) as Sub[]).filter((s) => s.status !== "cancelled" || s.id === subId)); }, () => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId, companyId]);
  // Servicios del catálogo (los mismos que se agregan a un trabajo)
  useEffect(() => {
    createClient().rpc("tech_services", { p_company: companyId }).then(({ data }) => setCatalog(((data as { items?: Service[] } | null)?.items ?? []) as Service[]), () => undefined);
  }, [companyId]);

  // Nombre sugerido: "Tune-Up · every 6 months"
  const every = Math.max(1, Math.round(Number(everyN) || 1));
  const freq = freqFromPreset(preset, every);
  const freqText = preset === "seasonal" ? (months.length ? [...months].sort((a, b) => a - b).map((m) => MONTHS[m - 1]).join(t("and")) : t("fBySeason"))
    : preset === "weekly" ? t("fWeek") : preset === "biweekly" ? t("f2Weeks") : preset === "four_weeks" ? t("f4Weeks") : preset === "monthly" ? t("fMonth") : preset === "n_months" ? t("fNMonths", { n: freq.every_n }) : t("fNDays", { n: freq.every_n });
  const typeName = types.find((x) => x.id === typeId)?.name ?? "";
  const altTypeName = types.find((x) => x.id === altTypeId)?.name ?? "";
  const defName = cleaning ? t("cleaning") : t("maintenance");
  useEffect(() => { if (!nameTouched) setName(`${typeName || defName} · ${freqText}`); }, [nameTouched, typeName, freqText, defName]);
  // Precio sugerido: la suma de los servicios (si la persona puede ver precios)
  const servicesTotal = services.reduce((a, s) => a + (Number(catalog.find((c) => c.id === s.item_id)?.price) || 0) * s.qty, 0);
  useEffect(() => { if (!priceTouched && servicesTotal > 0) setPrice(servicesTotal.toFixed(2)); }, [priceTouched, servicesTotal]);
  // La calculadora manda el precio de cada visita
  useEffect(() => { if (calcRes) setPrice(calcRes.total.toFixed(2)); }, [calcRes]);
  useEffect(() => { if (altRes) setAltPrice(altRes.total.toFixed(2)); }, [altRes]);
  // Frecuencias de la ventana de precio = las del plan (al cambiarla ahí, cambia "Se repite" del formulario)
  const freqOpts: FreqOption[] = FREQ_PRESETS.map((o) => ({ value: o.value, label: o.label, disc: cleaningFreq(o.value) }));
  function pickFreq(v: string) { const p = v as FreqPreset; setPreset(p); if (p === "n_days" && !(Number(everyN) > 0)) setEveryN("10"); }
  const altN = Math.min(52, Math.max(2, Math.round(Number(altEvery) || 4)));
  function pickAltType(id: string) {
    setAltTypeId(id);
    const ty = types.find((x) => x.id === id);
    if (ty) setAltDuration(ty.default_duration_min);
  }

  function pickType(id: string) {
    if (cleaning && id !== typeId) {
      setCalcRes(null);
      if (hasCalc(id)) { takeSnap({ calcRes: null }); setPriceOpen(true); }
    }
    setTypeId(id);
    const ty = types.find((x) => x.id === id);
    if (ty && !editing) setDuration(ty.default_duration_min);
  }
  const toggleTech = (id: string) => setTechIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const makeLead = (id: string) => setTechIds((l) => [id, ...l.filter((x) => x !== id)]);
  const addService = (id: string) => { const s = catalog.find((c) => c.id === id); if (s && !services.some((x) => x.item_id === id)) setServices((l) => [...l, { item_id: s.id, name: s.name, qty: 1 }]); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!customerId) return setError(t("eCustomer"));
    if (!name.trim()) return setError(t("eName"));
    if (!startDate) return setError(t("eStart"));
    if (preset === "seasonal" && !months.length) return setError(t("eMonth"));
    if (billing === "subscription" && !subId) return setError(t("eSub"));
    if (endKind === "count" && !(Number(endCount) >= 1)) return setError(t("eCount"));
    if (endKind === "date" && (!endDate || endDate < startDate)) return setError(t("eEnd"));
    if (cleaning && altOn && !altTypeId) return setError(t("eAltType"));
    if (editing && !(await askConfirm({ title: t("saveQ"), message: t("saveMsg"), confirmLabel: t("savePlan"), tone: "teal" }))) return;
    // La caja se abre sola si el cliente no tiene dirección; en blanco se puede guardar igual
    const addSite = newSite && !siteBlank(newSite) ? newSite : null;
    if (addSite && !siteReady(addSite)) return setError(tj("eSite"));
    setSaving(true); setError("");
    let site = addressId || null;
    if (addSite) {
      site = await insertSite(createClient(), companyId, customerId, addSite, tj("jobSiteLabel"), addresses.length === 0);
      if (!site) { setSaving(false); return setError(tj("eSiteSave")); }
      // Ya quedó en el cliente: si algo más falla y se vuelve a guardar, no se repite
      const made = { id: site, label: tj("jobSiteLabel"), ...addSite };
      setAddresses((l) => [...l, made]); setAddressId(site); setNewSite(null);
    }
    const { data, error: err } = await createClient().rpc("maintenance_plan_save", {
      p_company: companyId, p_id: initial?.id ?? null,
      p: {
        name: name.trim(), customer_id: customerId, address_id: site, job_type_id: typeId || null, description: description.trim(), tech_notes: techNotes.trim(),
        price: Number(price) || 0, services, ...freq, season_months: preset === "seasonal" ? months : [], start_date: startDate, start_min: startMin, duration_min: duration,
        arrival_window_min: arrival, tech_ids: techIds, crew_id: crewId || null, skip_closed_days: skipClosed, end_kind: endKind, end_count: endKind === "count" ? Math.round(Number(endCount)) : null,
        end_date: endKind === "date" ? endDate : null, billing, subscription_id: billing === "subscription" ? subId : null, actor,
        ...(cleaning ? {
          lines: calcRes?.lines ?? [], calc: calcState,
          alt_every: altOn ? altN : null, alt_offset: altFirst ? 0 : altN - 1, alt_type_id: altOn ? altTypeId || null : null,
          alt_price: altOn ? (altRes ? altRes.total : Number(altPrice) || 0) : 0, alt_lines: altOn ? altRes?.lines ?? [] : [], alt_calc: altOn ? altState : null,
          alt_duration_min: altOn ? altDuration ?? duration : null,
        } : {}),
      },
    });
    if (err || !data) { setSaving(false); return setError(planError(err)); }
    // Paso 7.3c: el código de la limpieza recurrente cuenta UNA vez (todas sus visitas son el mismo uso)
    if (cleaning) {
      const sb = createClient();
      const code = calcState?.on !== false ? calcState?.coupon?.code : null;
      if (code && calcRes) await sb.rpc("coupon_apply", { p_company: companyId, p_code: code, p_kind: "plan", p_ref: data, p_amount: calcRes.coupon?.off ?? 0 }).then(() => null, () => null);
      else await sb.rpc("coupon_release", { p_company: companyId, p_kind: "plan", p_ref: data }).then(() => null, () => null);
    }
    modal.onSaved(String(data));
  }

  const timeOpts = TIMES.map((m) => ({ value: String(m), label: timeLabel(m) }));
  const durOpts = Array.from(new Set([...DURATIONS, duration])).sort((a, b) => a - b).map((m) => ({ value: String(m), label: durationLabel(m) }));
  const canAdd = catalog.filter((c) => !services.some((s) => s.item_id === c.id));

  // Bloques que se usan en el formulario (HVAC) o dentro de la ventana de precio (Limpieza)
  const priceInput = (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">$</span>
      <input id="p-price" inputMode="decimal" value={price} onChange={(e) => { setPrice(e.target.value.replace(/[^\d.]/g, "")); setPriceTouched(true); }} placeholder="0.00" className={`${inputClass} pl-7`} />
    </div>
  );
  const servicesBlock = (<>
            {services.length > 0 && (
              <ul className="mb-2.5 divide-y divide-slate-100 rounded-xl border border-slate-200">
                {services.map((s) => (
                  <li key={s.item_id} className="flex items-center gap-2 px-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-[14px] text-[#0b1f3a]">{s.name}</span>
                    <input inputMode="decimal" aria-label={t("qtyOf", { name: s.name })} value={String(s.qty)} onChange={(e) => { const q = Number(e.target.value.replace(/[^\d.]/g, "")); setServices((l) => l.map((x) => (x.item_id === s.item_id ? { ...x, qty: q || 0 } : x))); }}
                      onBlur={() => setServices((l) => l.map((x) => (x.item_id === s.item_id && !(x.qty > 0) ? { ...x, qty: 1 } : x)))} className="w-14 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center text-[13.5px] focus:border-[#0f766e] focus:bg-white focus:outline-none" />
                    <button type="button" aria-label={t("removeX", { name: s.name })} onClick={() => setServices((l) => l.filter((x) => x.item_id !== s.item_id))} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-[#fff1f2] hover:text-[#be123c]">
                      <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" /></svg>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {catalog.length === 0 ? (services.length === 0 && <p className="pt-2 text-[13.5px] text-slate-500">{t("noCatalog")}</p>)
              : canAdd.length > 0 && <SelectMenu value="" ariaLabel={t("addService")} placeholder={t("addServicePh")} options={canAdd.slice(0, 300).map((c) => ({ value: c.id, label: c.price != null ? `${c.name} · ${usd(Number(c.price))}` : c.name }))} onChange={addService} />}
  </>);
  const billingBlock = (<>
            <div className="grid gap-2">
              {BILLING.map((b) => (
                <label key={b.value} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition-all ${billing === b.value ? "border-[#0f766e] bg-[#f3fbf8]" : "border-slate-200 hover:border-slate-300"}`}>
                  <input type="radio" name="billing" checked={billing === b.value} onChange={() => setBilling(b.value)} className="mt-0.5 h-4 w-4 accent-[#0f766e]" />
                  <span className="min-w-0"><span className="block text-[14px] font-semibold text-[#0b1f3a]">{b.label}</span><span className="block text-[12.5px] text-slate-500">{b.hint}</span></span>
                </label>
              ))}
            </div>
            {billing === "subscription" && (
              <div className="mt-2.5 animate-[bp-fade_0.2s_ease-out]">
                {!customerId ? <p className="text-[13px] text-slate-500">{t("customerFirst")}</p>
                  : subs.length === 0 ? <p className="rounded-xl border border-[#fcd38d] bg-[#fffbf3] px-3.5 py-2.5 text-[13px] text-[#92400e]">{t("noSub", { name: customer?.display_name ?? t("thisCustomer") })}</p>
                  : <SelectMenu value={subId} ariaLabel={t("subscription")} placeholder={t("chooseSub")} options={subs.map((s) => ({ value: s.id, label: `${s.number}${s.profile_name ? ` · ${s.profile_name}` : ""}` }))} onChange={setSubId} />}
              </div>
            )}
  </>);
  const altBlock = (<>
              <button type="button" onClick={() => setAltOn(!altOn)} aria-pressed={altOn} className="flex w-full items-center gap-3 text-left">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f3fbf8] text-[#0f766e] ring-1 ring-[#cfeae2]">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l2.3 4.7 5.2.8-3.8 3.6.9 5.2L12 14.9l-4.6 2.4.9-5.2L4.5 8.5l5.2-.8z" /></svg>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold text-[#0b1f3a]">{t("altTitle")}</span>
                  <span className="block text-[12.5px] text-slate-500">{t("altHint")}</span>
                </span>
                <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${altOn ? "bg-[#0f766e]" : "bg-slate-300"}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${altOn ? "left-[18px]" : "left-0.5"}`} /></span>
              </button>
              {altOn && (
                <div className="mt-4 space-y-4 animate-[bp-fade_0.2s_ease-out]">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("altEvery")}</p>
                      <SelectMenu value={String(altN)} ariaLabel={t("altEvery")} onChange={setAltEvery}
                        options={Array.from({ length: 11 }, (_, i) => i + 2).map((n) => ({ value: String(n), label: t("altEveryN", { n }) }))} />
                    </div>
                    <div>
                      <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("altType")}</p>
                      <SelectMenu value={altTypeId} ariaLabel={t("altType")} placeholder={t("chooseType")}
                        options={activeTypes.filter((x) => x.id !== typeId || x.id === altTypeId).map((x) => ({ value: x.id, label: x.name }))} onChange={pickAltType} />
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-start gap-2.5 text-[14px] text-slate-700">
                    <input type="checkbox" checked={altFirst} onChange={(e) => setAltFirst(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#0f766e]" />
                    {t("altFirst")}
                  </label>
                  {altTypeId && (
                    <div className="max-w-[260px]">
                      <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("duration")}</p>
                      <SelectMenu value={String(altDuration ?? duration)} ariaLabel={t("duration")}
                        options={Array.from(new Set([...DURATIONS, altDuration ?? duration])).sort((a, b) => a - b).map((m) => ({ value: String(m), label: durationLabel(m) }))} onChange={(v) => setAltDuration(Number(v))} />
                    </div>
                  )}
                  <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-[13px] text-slate-600">
                    {altTypeName ? t("altExample", { type: altTypeName, n: altN, first: altFirst ? t("altExFirst") : t("altExLast", { n: altN }) }) : t("altPick")}
                  </p>
                  {altTypeId && (
                    <div className="rounded-2xl border border-[#cfeae2] bg-[#f6fbf9] p-4">
                      <JobCleaningPrice key={altTypeId} companyId={companyId} typeName={altTypeName} onChange={setAltRes} hidePromo freqOptions={freqOpts} freqValue={preset} onFreq={pickFreq} prices={cleanPrices} onPrices={setCleanPrices} embedded
                        initial={altState} onState={setAltState}
                        title={t("altPrice", { type: altTypeName })} note={t("altPriceNote")} />
                    </div>
                  )}
                  {altTypeId && !altRes && (
                    <div className="max-w-[220px]">
                      <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("altPriceManual")}</p>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">$</span>
                        <input inputMode="decimal" value={altPrice} onChange={(e) => setAltPrice(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0.00" className={`${inputClass} pl-7`} />
                      </div>
                    </div>
                  )}
                </div>
              )}
  </>);

  return (
    <form onSubmit={submit} noValidate autoComplete="off" className={`flex min-w-0 flex-col overflow-x-hidden bg-white h-full overflow-y-auto overscroll-contain`}>
      <FormHeader title={cleaning ? (editing ? t("editTitleC") : t("newTitleC")) : editing ? t("editTitle") : t("newTitle")} onClose={modal.onClose} />

      <div className="space-y-6 border-b border-slate-200 px-5 py-7 sm:px-8">
        <div className="grid max-w-[1000px] grid-cols-[minmax(0,1fr)] gap-6">
          <FormRow label={t("customer")} required hint={t("customerHint")} alignTop width="max-w-[560px]">
            <PayerPicker companyId={companyId} people={customers} customerId={customerId} name={typed}
              onPick={(c) => setCustomerId(c?.id ?? null)} onType={setTyped}
              onCreated={(c) => { setCustomers((l) => [c, ...l]); setCustomerId(c.id); }} hint={t("pickerHint")} />
          </FormRow>
          {customerId && (
            <FormRow label={t("site")} hint={t("siteHint")} alignTop width="max-w-[560px]">
              {newSite ? <NewSiteBox value={newSite} onChange={setNewSite} onCancel={() => setNewSite(null)} /> : <div className="flex gap-2"><div className="min-w-0 flex-1">
              <SelectMenu value={addressId} ariaLabel={t("siteAria")} placeholder={addresses.length ? t("chooseSite") : t("noAddr")}
                options={addresses.map((a) => ({ value: a.id, label: `${a.label ? `${a.label} · ` : ""}${addressLine(a)}` }))} onChange={setAddressId} /></div>
                <button type="button" onClick={() => setNewSite(EMPTY_SITE)} className="shrink-0 rounded-lg border border-[#0f766e]/30 bg-[#e9f7f4] px-3 text-[13.5px] font-semibold text-[#0f766e] transition-colors hover:border-[#0f766e]">{tj("addSite")}</button></div>}
            </FormRow>
          )}
          <FormRow label={t("type")} hint={cleaning ? t("typeHintC") : t("typeHint")} width="max-w-[340px]">
            <SelectMenu value={typeId} ariaLabel={t("type")} placeholder={t("chooseType")}
              options={[{ value: "", label: t("noType") }, ...activeTypes.map((x) => ({ value: x.id, label: `${x.name}${!cleaning && x.form_kind === "tune_up" ? t("tuneForm") : ""}` }))]} onChange={pickType} />
          </FormRow>
          <FormRow label={t("name")} required htmlFor="p-name" hint={t("nameHint")} width="max-w-[560px]">
            <input id="p-name" value={name} onChange={(e) => { setName(e.target.value); setNameTouched(true); }} maxLength={120} placeholder={cleaning ? t("namePhC") : t("namePh")} className={inputClass} />
          </FormRow>
          <FormRow label={t("included")} htmlFor="p-desc" alignTop width="max-w-[560px]">
            <textarea id="p-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder={t("includedPh")} className={`${inputClass} resize-y`} />
          </FormRow>
          <FormRow label={t("techNotes")} htmlFor="p-tech" alignTop width="max-w-[560px]">
            <textarea id="p-tech" value={techNotes} onChange={(e) => setTechNotes(e.target.value)} rows={2} placeholder={cleaning ? t("techNotesPhC") : t("techNotesPh")} className={`${inputClass} resize-y`} />
          </FormRow>
        </div>
      </div>

      {/* Cada cuánto */}
      <div className="border-b border-slate-200 px-5 py-7 sm:px-8">
        <div className="grid max-w-[1000px] grid-cols-[minmax(0,1fr)] gap-6">
          <SectionTitle>{t("visits")}</SectionTitle>
          <FormRow label={t("repeats")} alignTop width="max-w-[560px]">
            <SelectMenu value={preset} ariaLabel={t("repeats")} options={FREQ_PRESETS} onChange={(v) => { const p = v as FreqPreset; setPreset(p); if (p === "n_months" && every < 2) setEveryN("6"); if (p === "n_days") setEveryN("10"); }} />
            {(preset === "n_months" || preset === "n_days") && (
              <div className="mt-2.5 flex items-center gap-2 text-[14px] text-slate-600 animate-[bp-fade_0.2s_ease-out]">
                {t("every")}
                <input inputMode="numeric" aria-label={preset === "n_months" ? t("monthsA") : t("daysA")} value={everyN} onChange={(e) => setEveryN(e.target.value.replace(/\D/g, "").slice(0, 3))} className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-center text-[15px] focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15" />
                {preset === "n_months" ? t("months") : t("days")}
              </div>
            )}
            {preset === "seasonal" && (
              <div className="mt-2.5 animate-[bp-fade_0.2s_ease-out]">
                <div className="grid grid-cols-6 gap-1.5 sm:max-w-[420px]">
                  {MONTHS.map((m, i) => { const on = months.includes(i + 1); return (
                    <button key={m} type="button" aria-pressed={on} onClick={() => setMonths((l) => (on ? l.filter((x) => x !== i + 1) : [...l, i + 1]))}
                      className={`rounded-lg border py-1.5 text-[13px] font-medium transition-all ${on ? "border-[#0f766e] bg-[#f3fbf8] text-[#0b1f3a]" : "border-slate-200 text-slate-500 hover:border-slate-300"}`}>{m}</button>
                  ); })}
                </div>
                <p className="mt-1.5 text-[12px] text-slate-400">{t("seasonHint")}</p>
              </div>
            )}
          </FormRow>
          <FormRow label={t("first")} hint={t("firstHint")} width="max-w-[260px]"><DatePicker value={startDate} onChange={setStartDate} /></FormRow>
          <FormRow label={t("time")} width="max-w-[460px]">
            <div className="flex items-center gap-2">
              <div className="flex-1"><SelectMenu value={String(startMin)} ariaLabel={t("startTime")} options={timeOpts} onChange={(v) => setStartMin(Number(v))} /></div>
              <span className="text-slate-400">{t("for")}</span>
              <div className="flex-1"><SelectMenu value={String(duration)} ariaLabel={t("duration")} options={durOpts} onChange={(v) => setDuration(Number(v))} /></div>
            </div>
          </FormRow>
          <FormRow label={t("arrival")} hint={t("arrivalHint")} width="max-w-[560px]">
            <div className="flex flex-wrap gap-2">
              {ARRIVAL_WINDOWS.map((m) => <button key={m} type="button" onClick={() => setArrival(m)} className={seg(arrival === m)}>{arrivalLabel(m)}</button>)}
            </div>
          </FormRow>
          <FormRow label={t("closed")} width="max-w-[560px]">
            <label className="flex cursor-pointer items-start gap-2.5 text-[14px] text-slate-700">
              <input type="checkbox" checked={skipClosed} onChange={(e) => setSkipClosed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#0f766e]" />
              {t("closedText")}
            </label>
          </FormRow>
          {crews.length > 0 && (
            <FormRow label={t("crew")} hint={t("crewHint")} alignTop width="max-w-[640px]">
              <CrewPicker crews={crews} value={crewId} onChange={pickCrew} />
            </FormRow>
          )}
          <FormRow label={t("collabs")} hint={t("collabsHint")} alignTop width="max-w-[640px]">
            {techs.length === 0 ? <p className="pt-2 text-[13.5px] text-slate-500">{t("noCollabs")}</p> : (
              <div className="flex flex-wrap gap-2">
                {manyTechs && <input value={techQ} onChange={(e) => setTechQ(e.target.value)} placeholder={t("searchCollabs", { n: techs.length })} className={`${inputClass} mb-1 w-full`} />}
                {techShown.map((m) => {
                  const i = techIds.indexOf(m.user_id), on = i >= 0;
                  return (
                    <div key={m.user_id} className={`flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-[13.5px] transition-all ${on ? "border-transparent text-[#0b1f3a] shadow-sm" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}
                      style={on ? { background: `${m.color}18`, boxShadow: `inset 0 0 0 1.5px ${m.color}` } : undefined}>
                      <button type="button" onClick={() => toggleTech(m.user_id)} className="flex items-center gap-2" aria-pressed={on}>
                        <TechDot t={m} size={26} ring={false} /><span className="font-medium">{m.full_name}</span>
                      </button>
                      {on && (i === 0 ? <span className="rounded-full bg-white px-1.5 text-[10.5px] font-semibold" style={{ color: m.color }}>{t("lead")}</span>
                        : <button type="button" onClick={() => makeLead(m.user_id)} className="rounded-full px-1.5 text-[10.5px] font-semibold text-slate-400 hover:bg-white hover:text-[#0f766e]">{t("makeLead")}</button>)}
                    </div>
                  );
                })}
              </div>
            )}
          </FormRow>
          <FormRow label={t("ends")} alignTop width="max-w-[560px]">
            <div className="flex flex-wrap gap-2">
              {([["never", t("never")], ["count", t("afterN")], ["date", t("onDate")]] as const).map(([v, l]) => <button key={v} type="button" onClick={() => setEndKind(v)} className={seg(endKind === v)}>{l}</button>)}
            </div>
            {endKind === "count" && (
              <div className="mt-2.5 flex items-center gap-2 text-[14px] text-slate-600 animate-[bp-fade_0.2s_ease-out]">
                <input inputMode="numeric" aria-label={t("nVisits")} value={endCount} onChange={(e) => setEndCount(e.target.value.replace(/\D/g, "").slice(0, 3))} className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-center text-[15px] focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15" />{t("inTotal")}
              </div>
            )}
            {endKind === "date" && <div className="mt-2.5 max-w-[260px] animate-[bp-fade_0.2s_ease-out]"><DatePicker value={endDate} onChange={setEndDate} minDate={startDate || undefined} /></div>}
          </FormRow>
        </div>
      </div>

      {/* Servicios y cobro */}
      <div className="px-5 py-7 sm:px-8">
        <div className="grid max-w-[1000px] grid-cols-[minmax(0,1fr)] gap-6">
          <SectionTitle>{cleaning ? t("priceBill") : t("servBill")}</SectionTitle>
          {cleaning ? (
            <>
              {/* Paso 7.3b: en el formulario solo queda la tarjeta; todo el precio y cobro va en la ventana emergente */}
              <PriceSummary total={calcRes ? calcRes.total : Number(price) > 0 ? Number(price) : null} lines={calcRes?.lines ?? []} onEdit={openPrice}
                emptyText={typeId ? t("sumNoPrice") : t("sumPickType")}
                extra={[altOn && altTypeName ? t("sumAlt", { type: altTypeName, n: altN, p: usd(altRes ? altRes.total : Number(altPrice) || 0) }) : "", BILLING.find((b) => b.value === billing)?.label ?? ""]} />
              <PriceModal open={priceOpen} title={t("priceBill")} subtitle={typeName || undefined} onClose={cancelPrice} onSave={savePrice}
                canSave={!(hasCalc(typeId) && calcState?.on && !calcRes)} saveHint={t("needSqft")}>
                {hasCalc(typeId) && (
                  <JobCleaningPrice companyId={companyId} typeName={typeName} onChange={setCalcRes} couponRef={initial ? { kind: "plan", ref: initial.id } : null} freqOptions={freqOpts} freqValue={preset} onFreq={pickFreq} prices={cleanPrices} onPrices={setCleanPrices} embedded
                    initial={calcState} onState={setCalcState} title={t("visitPrice")} note={t("visitPriceNote")} />
                )}
                {(!hasCalc(typeId) || calcState?.on === false) && (
                  <div className="max-w-[240px]">
                    <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("price")}</p>
                    {priceInput}
                  </div>
                )}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                  {altBlock}
                </div>
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("how")}</p>
                  {billingBlock}
                </div>
              </PriceModal>
            </>
          ) : (
            <>
              <FormRow label={t("services")} hint={t("servicesHint")} alignTop width="max-w-[560px]">
                {servicesBlock}
              </FormRow>
              <FormRow label={t("price")} htmlFor="p-price" hint={t("priceHint")} width="max-w-[220px]">
                {priceInput}
              </FormRow>
              <FormRow label={t("how")} alignTop width="max-w-[560px]">
                {billingBlock}
              </FormRow>
            </>
          )}
          <p className="max-w-[760px] rounded-xl bg-slate-50 px-4 py-3 text-[13px] leading-relaxed text-slate-600">
            {t("footer", { n: HORIZON_DAYS })}
          </p>
        </div>
      </div>
      <SaveBar saving={saving} onCancel={modal.onClose} error={error} saveLabel={editing ? t("savePlan") : t("createPlan")} />
    </form>
  );
}
