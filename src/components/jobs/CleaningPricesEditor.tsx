"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { moduleOf } from "@/lib/admin-data";
import { CleaningPrices, Method, Rate, SVCS, Svc, loadCleaningPrices, num, saveCleaningPrices } from "@/lib/cleaning-prices";

const fld = "h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white focus:ring-4 focus:ring-[#14a39a]/15";

// Paso 7.1c · "Precios de limpieza" en Configuración de Trabajos (solo empresas de limpieza).
// Cada servicio: por pie cuadrado o por cuartos, y su mínimo. Más los extras y el descuento por frecuencia.
// `embedded` = dentro de la calculadora (sin título ni tarjeta) · onSaved avisa los precios nuevos.
export default function CleaningPricesEditor({ companyId, embedded = false, onSaved }: { companyId: string; embedded?: boolean; onSaved?: (p: CleaningPrices) => void }) {
  const t = useTranslations("cleanCalc");
  const [ok, setOk] = useState(false);
  const [p, setP] = useState<CleaningPrices | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const sb = createClient();
    let alive = true;
    (async () => {
      const { data: c } = await sb.from("companies").select("industry").eq("id", companyId).maybeSingle();
      if (!alive || moduleOf((c as { industry: string | null } | null)?.industry ?? null) !== "cleaning") return;
      setOk(true);
      const es = document.documentElement.lang?.startsWith("es") ?? false;
      const prices = await loadCleaningPrices(sb, companyId, es);
      if (alive) setP(prices);
    })().catch(() => null);
    return () => { alive = false; };
  }, [companyId]);

  if (!ok || !p) return null;
  const setRate = (k: Svc, patch: Partial<Rate>) => setP((x) => (x ? { ...x, rates: { ...x.rates, [k]: { ...x.rates[k], ...patch } } } : x));
  async function save() {
    if (!p) return;
    setBusy(true); setMsg(null);
    const { error } = await saveCleaningPrices(createClient(), companyId, p);
    setBusy(false);
    setMsg(error ? { ok: false, text: t("saveError") } : { ok: true, text: t("saved") });
    if (!error) onSaved?.(p);
  }
  const numIn = (value: number, onChange: (v: number) => void, label: string) => (
    <label className="block text-[12px] font-semibold text-slate-600">{label}
      <input inputMode="decimal" defaultValue={String(value)} onChange={(e) => onChange(num(e.target.value))} className={`${fld} mt-1`} />
    </label>
  );

  const body = (
    <div className="space-y-5">
      <div className="space-y-2.5">
        {SVCS.map((k) => {
          const r = p.rates[k];
          return (
            <div key={k} className="rounded-xl border border-slate-200 p-3.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="min-w-[150px] flex-1 text-[14.5px] font-semibold text-[#0b1f3a]">{t(`svc.${k}`)}</p>
                <div className="flex rounded-lg bg-slate-100 p-0.5 text-[12.5px] font-semibold">
                  {(["sqft", "rooms"] as Method[]).map((m) => (
                    <button key={m} type="button" onClick={() => setRate(k, { method: m })}
                      className={`whitespace-nowrap rounded-md px-3 py-1.5 transition-colors ${r.method === m ? "bg-white text-[#0f766e] shadow-sm" : "text-slate-500"}`}>{t(`method.${m}`)}</button>
                  ))}
                </div>
              </div>
              <div className={`mt-3 grid gap-2.5 ${r.method === "sqft" ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"}`}>
                {r.method === "sqft"
                  ? <>{numIn(r.sqft, (v) => setRate(k, { sqft: v }), t("rate.sqft"))}{numIn(r.min, (v) => setRate(k, { min: v }), t("rate.min"))}</>
                  : <>{numIn(r.base, (v) => setRate(k, { base: v }), t("rate.base"))}{numIn(r.bed, (v) => setRate(k, { bed: v }), t("rate.bed"))}{numIn(r.bath, (v) => setRate(k, { bath: v }), t("rate.bath"))}{numIn(r.min, (v) => setRate(k, { min: v }), t("rate.min"))}</>}
              </div>
              {r.method === "sqft" && r.sqft > 0 && <p className="mt-2 text-[12px] text-slate-500">{t("example", { s: 1200, p: `$${Math.max(r.min, 1200 * r.sqft).toFixed(2)}` })}</p>}
            </div>
          );
        })}
      </div>
      <div>
        <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("extras")}</p>
        <div className="space-y-2">
          {p.extras.map((e, i) => (
            <div key={i} className="flex gap-2">
              <input value={e.name} onChange={(ev) => setP((x) => x ? { ...x, extras: x.extras.map((y, j) => (j === i ? { ...y, name: ev.target.value } : y)) } : x)} className={fld} aria-label={t("extraName")} />
              <input inputMode="decimal" defaultValue={String(e.price)} onChange={(ev) => setP((x) => x ? { ...x, extras: x.extras.map((y, j) => (j === i ? { ...y, price: num(ev.target.value) } : y)) } : x)} className={`${fld} w-28`} aria-label={t("extraPrice")} />
              <button type="button" onClick={() => setP((x) => x ? { ...x, extras: x.extras.filter((_, j) => j !== i) } : x)} aria-label={t("remove")} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:border-red-200 hover:text-red-600">✕</button>
            </div>
          ))}
          <button type="button" onClick={() => setP((x) => x ? { ...x, extras: [...x.extras, { name: "", price: 0 }] } : x)} className="text-[13.5px] font-semibold text-[#0f766e]">+ {t("addExtra")}</button>
        </div>
      </div>
      <div>
        <p className="mb-2 text-[13px] font-semibold text-slate-700">{t("freqDiscounts")}</p>
        <div className="grid grid-cols-3 gap-2.5">
          {(["weekly", "biweekly", "monthly"] as const).map((f) => (
            <label key={f} className="block text-[12px] font-semibold text-slate-600">{t(`freq.${f}`)} (%)
              <input inputMode="decimal" defaultValue={String(p.freq[f])} onChange={(e) => setP((x) => x ? { ...x, freq: { ...x.freq, [f]: num(e.target.value) } } : x)} className={`${fld} mt-1`} />
            </label>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-end gap-3">
        {msg && <span className={`mr-auto text-[13.5px] font-semibold ${msg.ok ? "text-[#0f766e]" : "text-red-600"}`}>{msg.text}</span>}
        <button type="button" onClick={save} disabled={busy} className="rounded-lg bg-[#0f766e] px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-[#0c5f59] disabled:opacity-50">{t("savePrices")}</button>
      </div>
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
