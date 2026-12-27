"use client";

import { useTranslations } from "next-intl";
import type { SupabaseClient } from "@supabase/supabase-js";
import { inputClass } from "@/components/customers/ui";
import StreetAutocomplete from "@/components/customers/StreetAutocomplete";

// Agregar la dirección del cliente sin salir del formulario (trabajo y plan)
export type NewSite = { street: string; unit: string; city: string; state: string; zip: string };
export const EMPTY_SITE: NewSite = { street: "", unit: "", city: "", state: "TX", zip: "" };
// La caja se abre sola si el cliente no tiene dirección; en blanco se puede guardar igual
export const siteBlank = (s: NewSite) => ![s.street, s.unit, s.city, s.zip].some((x) => x.trim());
export const siteReady = (s: NewSite) => Boolean(s.street.trim() && s.city.trim());
export async function insertSite(sb: SupabaseClient, companyId: string, customerId: string, s: NewSite, label: string, primary: boolean): Promise<string | null> {
  const { data, error } = await sb.from("customer_addresses").insert({
    customer_id: customerId, company_id: companyId, label, street: s.street.trim(), unit: s.unit.trim() || null,
    city: s.city.trim(), state: s.state.trim().toUpperCase() || null, zip: s.zip.trim() || null, country: "US", is_primary: primary,
  }).select("id").single();
  return error || !data ? null : (data.id as string);
}
export default function NewSiteBox({ value: v, onChange, onCancel, narrow }: { narrow?: boolean; value: NewSite; onChange: (fn: (s: NewSite | null) => NewSite | null) => void; onCancel: () => void }) {
  const t = useTranslations("jobForm");
  const tc = useTranslations("common");
  const set = (p: Partial<NewSite>) => onChange((s) => (s ? { ...s, ...p } : s));
  return (
    <div className="rounded-xl border border-[#bfe7de] bg-[#f6fbfa] p-3.5 animate-[bp-pop-in_0.2s_ease-out]">
      {/* narrow: en una columna angosta la calle va sola en su renglón, para que se lea completa y la lista de Google no se corte */}
      {narrow && <p className="mb-2 text-[13.5px] font-semibold text-[#0b1f3a]">{t("siteTitle")}</p>}
      <div className={narrow ? "grid grid-cols-6 gap-2.5" : "grid gap-2.5 sm:grid-cols-6"}>
        {/* Paso 6.8: sugerencias de Google al escribir la calle */}
        <div className={narrow ? "col-span-6" : "sm:col-span-4"}>
          <StreetAutocomplete autoFocus value={v.street} country="US" placeholder={t("street")} className={inputClass} inputProps={{ autoComplete: "bp-off", "data-lpignore": "true", "data-1p-ignore": "true" }}
            onChange={(street) => set({ street })}
            onPick={(p) => onChange((s) => (s ? { street: p.street || s.street, unit: p.unit || s.unit, city: p.city || s.city, state: (p.state || s.state).slice(0, 2).toUpperCase(), zip: (p.zip || s.zip).slice(0, 10) } : s))} />
        </div>
        <input value={v.unit} onChange={(e) => set({ unit: e.target.value })} placeholder={t("unit")} className={`${inputClass} ${narrow ? "order-1 col-span-6" : "sm:col-span-2"}`} />
        <input value={v.city} onChange={(e) => set({ city: e.target.value })} placeholder={t("city")} className={`${inputClass} ${narrow ? "col-span-6" : "sm:col-span-3"}`} />
        <input value={v.state} onChange={(e) => set({ state: e.target.value })} placeholder={t("state")} maxLength={2} className={`${inputClass} uppercase ${narrow ? "col-span-2" : "sm:col-span-1"}`} />
        <input value={v.zip} onChange={(e) => set({ zip: e.target.value })} placeholder={t("zip")} inputMode="numeric" className={`${inputClass} ${narrow ? "col-span-4" : "sm:col-span-2"}`} />
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <span className="text-[12px] text-slate-500">{t("savedToCustomer")}</span>
        <button type="button" onClick={onCancel} className="ml-auto rounded-lg px-3 py-1.5 text-[13px] font-medium text-slate-500 hover:bg-white">{tc("cancel")}</button>
      </div>
    </div>
  );
}
