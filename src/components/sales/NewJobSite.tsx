"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Address, EMPTY_ADDRESS } from "@/lib/customers";
import { cleanPostal, postalPlaceholder, subdivisions } from "@/lib/geo";
import { fillFromPlace } from "@/lib/places";
import StreetAutocomplete from "@/components/customers/StreetAutocomplete";
import { StateSelect } from "@/components/customers/CountrySelect";

// =====================================================================
// C.4e · Nueva dirección de trabajo sin salir de la cotización / factura.
// Se guarda en el cliente como Job Site (no es la dirección de facturación) y queda escogida.
// =====================================================================
export type SavedSite = { id: string; label: string | null; street: string; unit: string | null; city: string; state: string | null; zip: string | null; country: string; is_primary: boolean };

export default function NewJobSite({ companyId, customerId, onSaved, onCancel }: {
  companyId: string; customerId: string; onSaved: (a: SavedSite) => void; onCancel: () => void;
}) {
  const t = useTranslations("jobSite");
  const [a, setA] = useState<Address>({ ...EMPTY_ADDRESS, country: "US", state: "TX" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (p: Partial<Address>) => setA((x) => ({ ...x, ...p }));
  const fld = "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[14px] text-[#0b1f3a] outline-none transition-colors focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15";
  const lab = "mb-1 block text-[11.5px] font-semibold text-[#5b6b80]";

  async function save() {
    if (!a.street.trim() || !a.city.trim()) return setErr(t("eNeed"));
    setBusy(true); setErr("");
    const { data, error } = await createClient().from("customer_addresses").insert({
      company_id: companyId, customer_id: customerId, label: a.label.trim() || null, street: a.street.trim(), unit: a.unit.trim() || null,
      city: a.city.trim(), state: a.state || null, zip: a.zip.trim() || null, country: a.country || "US", is_primary: false,
    }).select("id, label, street, unit, city, state, zip, country, is_primary").single();
    setBusy(false);
    if (error || !data) return setErr(t("eSave"));
    onSaved(data as SavedSite);
  }

  return (
    <div className="mt-2 rounded-xl border border-[#14a39a] bg-white p-3 animate-[bp-fade_0.15s_ease-out]">
      <p className="mb-2 text-[12.5px] font-bold text-[#0b1f3a]">{t("title")}</p>
      <div className="grid gap-2.5 sm:grid-cols-6">
        <label className="sm:col-span-2"><span className={lab}>{t("name")}</span>
          <input className={fld} value={a.label} placeholder={t("namePh")} onChange={(e) => set({ label: e.target.value })} /></label>
        <div className="sm:col-span-3"><span className={lab}>{t("street")}</span>
          <StreetAutocomplete value={a.street} country={a.country} autoFocus placeholder="1200 Elm St" className={fld}
            onChange={(street) => set({ street })} onPick={(p) => setA((x) => fillFromPlace(x, p))} /></div>
        <label className="sm:col-span-1"><span className={lab}>{t("unit")}</span>
          <input className={fld} value={a.unit} onChange={(e) => set({ unit: e.target.value })} /></label>
        <label className="sm:col-span-2"><span className={lab}>{t("city")}</span>
          <input className={fld} value={a.city} placeholder="Carrollton" onChange={(e) => set({ city: e.target.value })} /></label>
        <div className="sm:col-span-2"><span className={lab}>{t("state")}</span>
          {subdivisions(a.country).length
            ? <StateSelect country={a.country} value={a.state} onChange={(state) => set({ state })} />
            : <input className={fld} value={a.state} onChange={(e) => set({ state: e.target.value })} />}</div>
        <label className="sm:col-span-2"><span className={lab}>{t("zip")}</span>
          <input className={fld} inputMode="numeric" value={a.zip} placeholder={postalPlaceholder(a.country)} onChange={(e) => set({ zip: cleanPostal(a.country, e.target.value) })} /></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {err && <span className="mr-auto text-[12.5px] font-semibold text-[#be123c]">{err}</span>}
        <button type="button" onClick={onCancel} className="rounded-[10px] px-3 py-2 text-[13px] font-bold text-[#5b6b80] hover:bg-slate-100">{t("cancel")}</button>
        <button type="button" onClick={save} disabled={busy} className="rounded-[10px] border border-[#0b1f3a] bg-[#0b1f3a] px-3.5 py-2 text-[13px] font-bold text-white transition-colors hover:bg-[#e9f7f4] hover:text-[#0f766e] disabled:opacity-50">{busy ? t("saving") : t("save")}</button>
      </div>
      <p className="mt-1.5 text-[11.5px] text-[#7a8899]">{t("hint")}</p>
    </div>
  );
}
