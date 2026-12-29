"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { formatPhone } from "@/lib/types";
import { inputClass } from "@/components/customers/ui";
import StreetAutocomplete from "@/components/customers/StreetAutocomplete";
import PopLayer from "@/components/jobs/forms/PopLayer";
import { LeadOption, Prospect, leadOption } from "@/lib/prospects";

type Item = { id: string; name: string; selling_price: number };
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Ventanita: crear un prospecto (o completar sus datos) sin salir de lo que se está haciendo. Solo el nombre es obligatorio.
export function ProspectPop({ companyId, initial = "", prospect, onCancel, onSaved }: {
  companyId: string; initial?: string; prospect?: Prospect; onCancel: () => void; onSaved: (p: LeadOption) => void;
}) {
  const t = useTranslations("prospects");
  const ts = useTranslations("walk");
  const [name, setName] = useState(prospect?.name ?? initial);
  const [phone, setPhone] = useState(prospect?.phone ?? "");
  const [email, setEmail] = useState(prospect?.email ?? "");
  const [service, setService] = useState(prospect?.service ?? "");
  const [itemId, setItemId] = useState<string | null>(prospect?.service_item_id ?? null);
  const [lang, setLang] = useState(prospect?.lang === "es" ? "es" : "en");
  const [note, setNote] = useState(prospect?.note ?? "");
  const a0 = prospect?.address;
  const [ad, setAd] = useState({ street: a0?.street ?? "", unit: a0?.unit ?? "", city: a0?.city ?? "", state: a0?.state ?? "", zip: a0?.zip ?? prospect?.zip ?? "" });
  const [items, setItems] = useState<Item[]>([]);
  const [openItems, setOpenItems] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    createClient().from("items").select("id, name, selling_price").eq("company_id", companyId).eq("is_active", true).order("name").limit(2000)
      .then(({ data }) => { if (alive) setItems((data ?? []) as Item[]); }, () => undefined);
    return () => { alive = false; };
  }, [companyId]);
  const found = useMemo(() => { const q = fold(service.trim()); return items.filter((i) => !q || fold(i.name).includes(q)).slice(0, 30); }, [items, service]);

  async function save() {
    if (!name.trim()) return setError(t("eName"));
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) return setError(t("eEmail"));
    setBusy(true); setError("");
    const { data, error: e } = await createClient().rpc("prospect_save", { p_company: companyId, p_lead: prospect?.id ?? null, p: { name, phone, email, service, service_item_id: itemId ?? "", note, lang, address: ad } });
    setBusy(false);
    if (e || !data) return setError(t("eSave"));
    onSaved(leadOption({ id: data as string, name: name.trim(), phone: phone.trim() || null, email: email.trim().toLowerCase() || null, address: Object.values(ad).some((v) => v.trim()) ? ad : null, lang, service: service.trim() || null, service_item_id: itemId }));
  }
  const lab = "mb-1 block text-[12.5px] font-medium text-slate-600";
  const opt = <span className="font-normal text-slate-400"> · {t("optional")}</span>;
  return (
    <PopLayer onClose={onCancel} label={prospect ? t("editTitle") : t("newTitle")} className="items-center justify-center bg-[#0b1f3a]/75 p-4">
      <div className="max-h-full w-full max-w-[600px] overflow-y-auto rounded-[22px] bg-white p-5 shadow-[0_30px_80px_rgba(0,0,0,0.35)] animate-[bp-pop-in_0.2s_ease-out] sm:p-6">
        <h2 className="text-[18px] font-semibold text-[#0b1f3a]">{prospect ? t("editTitle") : t("newTitle")}</h2>
        <p className="mt-0.5 text-[13.5px] text-slate-500">{t("formHint")}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2"><span className={lab}>{t("name")}</span>
            <input autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder={t("namePh")} className={inputClass} /></label>
          <label><span className={lab}>{t("phone")}{opt}</span><input inputMode="tel" value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} placeholder="(214) 555-0123" className={inputClass} /></label>
          <label><span className={lab}>{t("email")}{opt}</span><input inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} /></label>
          <div className="relative sm:col-span-2"><label htmlFor="pr-service" className={lab}>{t("service")}{opt}</label>
            <input id="pr-service" autoComplete="off" value={service} maxLength={200} placeholder={t("servicePh")} className={inputClass}
              onFocus={() => setOpenItems(true)} onBlur={() => setTimeout(() => setOpenItems(false), 150)} onChange={(e) => { setService(e.target.value); setItemId(null); setOpenItems(true); }} />
            {openItems && found.length > 0 && (
              <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_16px_44px_rgba(15,40,60,0.18)]">
                {found.map((i) => (
                  <li key={i.id}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setService(i.name); setItemId(i.id); setOpenItems(false); }}
                    className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-[14px] text-[#0b1f3a] hover:bg-[#eef8f5]"><span className="min-w-0 truncate">{i.name}</span><span className="shrink-0 tabular-nums text-slate-500">${Number(i.selling_price).toFixed(2)}</span></button></li>
                ))}
              </ul>
            )}</div>
          <div className="grid gap-2.5 sm:col-span-2 sm:grid-cols-6">
            <div className="sm:col-span-4"><span className={lab}>{t("address")}{opt}</span>
              <StreetAutocomplete value={ad.street} country="US" placeholder={ts("street")} className={inputClass} inputProps={{ autoComplete: "bp-off", "data-lpignore": "true", "data-1p-ignore": "true" }}
                onChange={(street) => setAd((x) => ({ ...x, street }))}
                onPick={(p) => setAd((x) => ({ street: p.street || x.street, unit: p.unit || x.unit, city: p.city || x.city, state: (p.state || x.state).slice(0, 2).toUpperCase(), zip: (p.zip || x.zip).slice(0, 10) }))} /></div>
            <label className="sm:col-span-2"><span className={lab}>{ts("unit")}</span><input value={ad.unit} onChange={(e) => setAd({ ...ad, unit: e.target.value })} className={inputClass} /></label>
            <input aria-label={ts("city")} placeholder={ts("city")} value={ad.city} onChange={(e) => setAd({ ...ad, city: e.target.value })} className={`${inputClass} sm:col-span-3`} />
            <input aria-label={ts("state")} placeholder={ts("state")} maxLength={2} value={ad.state} onChange={(e) => setAd({ ...ad, state: e.target.value.toUpperCase() })} className={`${inputClass} sm:col-span-1`} />
            <input aria-label={ts("zip")} placeholder={ts("zip")} inputMode="numeric" value={ad.zip} onChange={(e) => setAd({ ...ad, zip: e.target.value })} className={`${inputClass} sm:col-span-2`} />
          </div>
          <label className="sm:col-span-2"><span className={lab}>{t("note")}{opt}</span><textarea rows={2} value={note} maxLength={4000} onChange={(e) => setNote(e.target.value)} className={inputClass} /></label>
          <div className="sm:col-span-2"><span className={lab}>{t("lang")}</span>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5">{(["en", "es"] as const).map((l) => <button key={l} type="button" onClick={() => setLang(l)} aria-pressed={lang === l} className={`min-h-[36px] rounded-md px-4 text-[13.5px] font-semibold ${lang === l ? "bg-white text-[#0b1f3a] shadow-sm" : "text-slate-500"}`}>{l === "en" ? "English" : "Español"}</button>)}</div></div>
        </div>
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13.5px] text-red-700">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} className="min-h-[44px] rounded-xl px-4 text-[14.5px] font-medium text-slate-500 hover:bg-slate-50">{t("cancel")}</button>
          <button type="button" onClick={save} disabled={busy} className="min-h-[44px] rounded-xl bg-[#0b1f3a] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60">{busy ? t("saving") : prospect ? t("save") : t("create")}</button>
        </div>
      </div>
    </PopLayer>
  );
}
