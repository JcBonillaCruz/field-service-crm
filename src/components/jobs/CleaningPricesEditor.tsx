"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { moduleOf } from "@/lib/admin-data";
import { CleaningPrices, Method, OTHER_ROOMS, Rate, emptyRate, isBuiltIn, loadCleaningPrices, num, saveCleaningPrices, serviceIds } from "@/lib/cleaning-prices";

// Renglones de "Qué incluye" y "Extras": compactos (texto de párrafo) y la X roja chiquita de las cotizaciones
const fldSm = "h-8 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:ring-2 focus:ring-[#14a39a]/15";
const xBtn = "group/x flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-red-200 text-red-400 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600";
const xIcon = <svg viewBox="0 0 20 20" className="h-3 w-3 transition-transform duration-300 group-hover/x:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m6.5 6.5 7 7M13.5 6.5l-7 7" strokeLinecap="round" /></svg>;
const fld = "h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white focus:ring-4 focus:ring-[#14a39a]/15";
const usd = (v: number) => `$${v.toFixed(v < 1 ? 2 : 2)}`;

// Hook: nombre visible de un servicio (los de fábrica traducidos, los propios con su nombre)
export function useServiceName() {
  const t = useTranslations("cleanCalc");
  return (p: CleaningPrices, id: string) => (isBuiltIn(id) ? t(`svc.${id}`) : p.custom.find((c) => c.id === id)?.name || t("newService"));
}

// Paso 7.1d · "Precios de limpieza" en Configuración de Trabajos (solo empresas de limpieza).
// Tarjetas que se abren una a la vez; el botón Guardar sale en cuanto cambias algo.
// `embedded` = dentro de la calculadora · onSaved avisa los precios nuevos.
export default function CleaningPricesEditor({ companyId, embedded = false, onSaved, initialOpen }: { companyId: string; embedded?: boolean; onSaved?: (p: CleaningPrices) => void; initialOpen?: string }) {
  const t = useTranslations("cleanCalc");
  const tw = useTranslations("walk");
  const nameOf = useServiceName();
  const [ok, setOk] = useState(false);
  const [p, setP] = useState<CleaningPrices | null>(null);
  const [saved, setSaved] = useState("");
  const [open, setOpen] = useState<string>(initialOpen ?? "regular");
  // Al abrir otra tarjeta, la de arriba se cierra: se corrige el scroll para que la tarjeta tocada
  // se quede donde estaba y se abra hacia abajo (no "brinque" hacia arriba).
  const heads = useRef<Record<string, HTMLButtonElement | null>>({});
  const anchor = useRef<{ id: string; top: number } | null>(null);
  function toggle(id: string, isOpen: boolean) {
    const el = heads.current[id];
    anchor.current = el ? { id, top: el.getBoundingClientRect().top } : null;
    setOpen(isOpen ? "" : id);
  }
  useLayoutEffect(() => {
    const a = anchor.current; anchor.current = null;
    const el = a && heads.current[a.id];
    if (!a || !el) return;
    const diff = el.getBoundingClientRect().top - a.top;
    if (Math.abs(diff) < 1) return;
    let box: HTMLElement | null = el.parentElement;
    while (box && !(box.scrollHeight > box.clientHeight && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    if (box) box.scrollTop += diff; else window.scrollBy(0, diff);
  }, [open]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const sb = createClient();
    let alive = true;
    (async () => {
      const { data: c } = await sb.from("companies").select("industry").eq("id", companyId).maybeSingle();
      if (!alive || moduleOf((c as { industry: string | null } | null)?.industry ?? null) !== "cleaning") return;
      setOk(true);
      const prices = await loadCleaningPrices(sb, companyId, document.documentElement.lang?.startsWith("es") ?? false);
      if (alive) { setP(prices); setSaved(JSON.stringify(prices)); }
    })().catch(() => null);
    return () => { alive = false; };
  }, [companyId]);
  const dirty = useMemo(() => Boolean(p) && JSON.stringify(p) !== saved, [p, saved]);

  if (!ok || !p) return null;
  const setRate = (id: string, patch: Partial<Rate>) => { setMsg(null); setP((x) => (x ? { ...x, rates: { ...x.rates, [id]: { ...x.rates[id], ...patch } } } : x)); };
  async function save() {
    if (!p) return;
    const rates: Record<string, Rate> = {};
    for (const [id, r] of Object.entries(p.rates)) rates[id] = { ...r, includes: (r.includes ?? []).map((x) => x.trim()).filter(Boolean), extras: (r.extras ?? []).filter((e) => e.name.trim()) };
    const clean = { ...p, rates, custom: p.custom.filter((c) => c.name.trim()), extras: p.extras.filter((e) => e.name.trim()) };
    setBusy(true); setMsg(null);
    const { error } = await saveCleaningPrices(createClient(), companyId, clean);
    setBusy(false);
    if (error) { setMsg({ ok: false, text: t("saveError") }); return; }
    setP(clean); setSaved(JSON.stringify(clean)); setMsg({ ok: true, text: t("saved") });
    onSaved?.(clean);
  }
  function addService() {
    const id = `c_${Date.now().toString(36)}`;
    setMsg(null);
    setP((x) => (x ? { ...x, custom: [...x.custom, { id, name: "" }], rates: { ...x.rates, [id]: { ...emptyRate(), includes: [], extras: [] } } } : x));
    setOpen(id);
  }
  function removeService(id: string) {
    setP((x) => { if (!x) return x; const rates = { ...x.rates }; delete rates[id]; return { ...x, custom: x.custom.filter((c) => c.id !== id), rates }; });
    setOpen("regular");
  }
  const numIn = (key: string, value: number, onChange: (v: number) => void, label: string) => (
    <label key={key} className="block text-[12px] font-semibold text-slate-600">{label}
      <input inputMode="decimal" defaultValue={value ? String(value) : ""} placeholder="0" onChange={(e) => onChange(num(e.target.value))} className={`${fld} mt-1`} />
    </label>
  );
  const summary = (r: Rate) => r.method === "sqft"
    ? `${t("perSqft", { p: usd(r.sqft) })}${r.min ? ` · ${t("minIs", { p: usd(r.min) })}` : ""}`
    : `${t("rate.base")} ${usd(r.base)} · ${usd(r.bed)}/${t("bedShort")} · ${usd(r.bath)}/${t("bathShort")}`;
  const saveBtn = (cls = "") => (
    <button type="button" onClick={save} disabled={busy} className={`rounded-lg bg-[#0b1f3a] px-4 py-2 text-[13.5px] font-semibold text-white transition-all hover:bg-[#152b4d] disabled:opacity-50 ${cls}`}>{busy ? t("saving") : t("savePrices")}</button>
  );

  const body = (
    <div className="space-y-5">
      <div className="space-y-2">
        {serviceIds(p).map((id) => {
          const r = p.rates[id] ?? emptyRate();
          const isOpen = open === id;
          const custom = !isBuiltIn(id);
          return (
            <div key={id} className={`overflow-hidden rounded-xl border transition-all duration-150 ${isOpen
              ? "border-[#0f766e] bg-white shadow-[0_8px_24px_rgba(15,118,110,0.14)] ring-1 ring-[#0f766e]/20"
              : "border-[#dfe5eb] bg-[#f3f6f9] hover:-translate-y-px hover:border-[#b9c6d2] hover:bg-[#eef2f6] hover:shadow-sm"}`}>
              <button type="button" ref={(el) => { heads.current[id] = el; }} onClick={() => toggle(id, isOpen)} aria-expanded={isOpen}
                className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${isOpen ? "bg-[#ecf8f4]" : ""}`}>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${isOpen ? "bg-[#0f766e] text-white" : "bg-white text-[#0f766e] ring-1 ring-[#dfe5eb]"}`}>
                  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 3.5l6 6M17.5 6.5 9 15" /><path d="M9 15l-4.5 1.5L3 21l4.5-1.5L9 15zM4.5 9.5l1-2 2-1-2-1-1-2-1 2-2 1 2 1z" /></svg>
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[14.5px] font-bold ${isOpen ? "text-[#0f766e]" : "text-[#0b1f3a]"}`}>{nameOf(p, id)}</span>
                  <span className="block truncate text-[12.5px] font-medium text-slate-600">{summary(r)}</span>
                </span>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors ${isOpen ? "bg-white text-[#0f766e] shadow-sm" : "bg-white/70 text-slate-500"}`}>
                  <svg viewBox="0 0 20 20" className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`} fill="currentColor" aria-hidden="true"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
                </span>
              </button>
              {isOpen && (
                <div className="space-y-3 border-t border-[#cfeae2] px-4 pb-4 pt-3">
                  {custom && (
                    <label className="block text-[12px] font-semibold text-slate-600">{t("serviceName")}
                      <input autoFocus value={p.custom.find((c) => c.id === id)?.name ?? ""} placeholder={t("serviceNamePh")}
                        onChange={(e) => { const v = e.target.value; setMsg(null); setP((x) => x ? { ...x, custom: x.custom.map((c) => (c.id === id ? { ...c, name: v } : c)) } : x); }} className={`${fld} mt-1`} />
                    </label>
                  )}
                  <div className="flex rounded-lg bg-slate-100 p-0.5 text-[13px] font-semibold sm:w-fit">
                    {(["sqft", "rooms"] as Method[]).map((m) => (
                      <button key={m} type="button" onClick={() => setRate(id, { method: m })}
                        className={`flex-1 whitespace-nowrap rounded-md px-4 py-1.5 transition-colors ${r.method === m ? "bg-white text-[#0f766e] shadow-sm" : "text-slate-500"}`}>{t(`method.${m}`)}</button>
                    ))}
                  </div>
                  <div className={`grid gap-2.5 ${r.method === "sqft" ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"}`}>
                    {r.method === "sqft"
                      ? [numIn(`${id}-s`, r.sqft, (v) => setRate(id, { sqft: v }), t("rate.sqft")), numIn(`${id}-m`, r.min, (v) => setRate(id, { min: v }), t("rate.min"))]
                      : [numIn(`${id}-b`, r.base, (v) => setRate(id, { base: v }), t("rate.base")), numIn(`${id}-r`, r.bed, (v) => setRate(id, { bed: v }), t("rate.bed")),
                         numIn(`${id}-t`, r.bath, (v) => setRate(id, { bath: v }), t("rate.bath")), numIn(`${id}-m2`, r.min, (v) => setRate(id, { min: v }), t("rate.min"))]}
                  </div>
                  {/* Paso 7.6d · Por cuartos: también cocina, sala, comedor… (la revisión de la casa los cuenta solos) */}
                  {r.method === "rooms" && (
                    <div className="rounded-xl border border-slate-200 bg-[#f8fafb] p-3">
                      <p className="text-[13px] font-bold text-[#0b1f3a]">{t("roomPrices")}</p>
                      <p className="mb-2 text-[12px] text-slate-500">{t("roomPricesHint")}</p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {OTHER_ROOMS.map((k) => (
                          <label key={`${id}-room-${k}`} className="block text-[12px] font-semibold text-slate-600">{tw(`room.${k}`)}
                            <span className="relative mt-1 block"><span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] text-slate-400">$</span>
                              <input inputMode="decimal" defaultValue={r.room?.[k] ? String(r.room[k]) : ""} placeholder="0"
                                onChange={(e) => setRate(id, { room: { ...(r.room ?? {}), [k]: num(e.target.value) } })} className={`${fldSm} pl-5 text-right tabular-nums`} /></span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                  {r.method === "sqft" && r.sqft > 0 && <p className="text-[12px] text-slate-500">{t("example", { s: 1200, p: usd(Math.max(r.min, 1200 * r.sqft)) })}</p>}

                  {/* Paso 7.3e · Qué incluye este servicio (sin precio: sale en la cotización y la factura) */}
                  <div className="rounded-xl border border-[#cfeae2] bg-[#f6fbf9] p-3">
                    <p className="text-[13px] font-bold text-[#0b1f3a]">{t("includesTitle")}</p>
                    <p className="mb-2 text-[12px] text-slate-500">{t("includesHint")}</p>
                    <div className="space-y-1">
                      {(r.includes ?? []).map((x, i) => (
                        <div key={`${id}-inc-${i}`} className="flex items-center gap-1.5">
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#0f766e] text-white"><svg viewBox="0 0 20 20" className="h-2.5 w-2.5" fill="currentColor" aria-hidden="true"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg></span>
                          <input value={x} onChange={(e) => setRate(id, { includes: (r.includes ?? []).map((y, j) => (j === i ? e.target.value : y)) })} placeholder={t("includePh")} aria-label={t("includePh")} className={fldSm} />
                          <button type="button" onClick={() => setRate(id, { includes: (r.includes ?? []).filter((_, j) => j !== i) })} aria-label={t("remove")} title={t("remove")} className={xBtn}>{xIcon}</button>
                        </div>
                      ))}
                    </div>
                    <button type="button" onClick={() => setRate(id, { includes: [...(r.includes ?? []), ""] })} className="mt-2 text-[13px] font-semibold text-[#0f766e]">+ {t("addInclude")}</button>
                  </div>

                  {/* Extras de este servicio (con precio, se cobran aparte) */}
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-[13px] font-bold text-[#0b1f3a]">{t("extrasTitle")}</p>
                    <p className="mb-2 text-[12px] text-slate-500">{t("extrasHint")}</p>
                    <div className="space-y-1">
                      {(r.extras ?? []).map((e, i) => (
                        <div key={`${id}-ex-${i}`} className="flex items-center gap-1.5">
                          <input value={e.name} onChange={(ev) => setRate(id, { extras: (r.extras ?? []).map((y, j) => (j === i ? { ...y, name: ev.target.value } : y)) })} className={`${fldSm} flex-1`} aria-label={t("extraName")} placeholder={t("extraName")} />
                          <span className="relative w-[4.75rem] shrink-0">
                            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[12px] text-slate-400">$</span>
                            <input inputMode="decimal" defaultValue={String(e.price)} onChange={(ev) => setRate(id, { extras: (r.extras ?? []).map((y, j) => (j === i ? { ...y, price: num(ev.target.value) } : y)) })} className={`${fldSm} pl-5 text-right tabular-nums`} aria-label={t("extraPrice")} />
                          </span>
                          <button type="button" onClick={() => setRate(id, { extras: (r.extras ?? []).filter((_, j) => j !== i) })} aria-label={t("remove")} title={t("remove")} className={xBtn}>{xIcon}</button>
                        </div>
                      ))}
                    </div>
                    <button type="button" onClick={() => setRate(id, { extras: [...(r.extras ?? []), { name: "", price: 0 }] })} className="mt-2 text-[13px] font-semibold text-[#0f766e]">+ {t("addExtra")}</button>
                  </div>
                  <div className="flex items-center gap-2">
                    {custom && <button type="button" onClick={() => removeService(id)} className="rounded-lg px-3 py-2 text-[13px] font-semibold text-red-600 hover:bg-red-50">{t("removeService")}</button>}
                    {dirty && <span className="ml-auto">{saveBtn()}</span>}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        <button type="button" onClick={addService} className="w-full rounded-xl border border-dashed border-slate-300 px-4 py-2.5 text-[14px] font-semibold text-[#0f766e] hover:border-[#0f766e] hover:bg-[#f3fbf8]">+ {t("newService")}</button>
      </div>

      {/* Paso 7.6d · Cuánto más se cobra por cuarto según qué tan sucio esté (sale aparte en la cotización) */}
      <div>
        <p className="text-[13px] font-semibold text-slate-700">{t("dirtTitle")}</p>
        <p className="mb-2 text-[12px] text-slate-500">{t("dirtHint")}</p>
        <div className="grid grid-cols-3 gap-2.5">
          <label className="block text-[12px] font-semibold text-slate-600">{tw("level.light")} (%)
            <input value="0" disabled className={`${fld} mt-1 opacity-60`} /></label>
          {(["medium", "very_heavy"] as const).map((k) => (
            <label key={k} className="block text-[12px] font-semibold text-slate-600">{tw(`level.${k}`)} (%)
              <input inputMode="decimal" defaultValue={String(p.dirt?.[k] ?? 0)} onChange={(e) => { setMsg(null); setP((x) => x ? { ...x, dirt: { ...x.dirt, [k]: num(e.target.value) } } : x); }} className={`${fld} mt-1`} />
            </label>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("freqDiscounts")}</p>
        <div className="grid grid-cols-3 gap-2.5">
          {(["weekly", "biweekly", "monthly"] as const).map((f) => (
            <label key={f} className="block text-[12px] font-semibold text-slate-600">{t(`freq.${f}`)} (%)
              <input inputMode="decimal" defaultValue={String(p.freq[f])} onChange={(e) => { setMsg(null); setP((x) => x ? { ...x, freq: { ...x.freq, [f]: num(e.target.value) } } : x); }} className={`${fld} mt-1`} />
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-[12px] text-slate-500">{t("freqOptional")}</p>
      </div>

      {(dirty || msg) && (
        <div className="sticky bottom-0 z-10 -mx-1 flex items-center gap-3 rounded-xl border border-[#bfe6dc] bg-white/95 px-4 py-3 shadow-[0_-6px_20px_rgba(11,31,58,0.08)] backdrop-blur">
          <span className={`flex-1 text-[13.5px] font-semibold ${msg ? (msg.ok ? "text-[#0f766e]" : "text-red-600") : "text-slate-600"}`}>{msg ? msg.text : t("unsaved")}</span>
          {dirty && saveBtn()}
        </div>
      )}
    </div>
  );
  if (embedded) return body;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{t("settingsTitle")}</h2>
      <p className="mb-4 text-[13px] text-slate-500">{t("settingsText")}</p>
      {body}
    </section>
  );
}
