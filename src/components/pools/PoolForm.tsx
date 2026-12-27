"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { useEquipText } from "@/i18n/useFormTx";
import { createClient } from "@/lib/supabase/client";
import { addressLine } from "@/lib/jobs";
import { scanNameplate } from "@/lib/nameplate-scan-client";
import { compressPhoto, fileId, uploadReason } from "@/lib/photo-compress";
import { poolGallons } from "@/lib/pool-chem";
import { Billing, Dims, EQUIP_ROWS, PHOTO_SLOTS, PhotoSlot, Pool, PoolSettings, SHAPES, SURFACES, Shape, Water, numOf } from "@/lib/pools";
import type { PayerOption } from "@/components/expenses/ExpensesWorkspace";
import PayerPicker from "@/components/expenses/PayerPicker";
import StreetAutocomplete from "@/components/customers/StreetAutocomplete";
import SelectMenu from "@/components/ui/SelectMenu";
import { inputClass } from "@/components/customers/ui";
import { NumField, Pick, pBtn, pCard, pH2, pLab, pPri } from "@/components/pools/PoolBits";

// =====================================================================
// Paso M.3a · Nueva alberca / editar. Se guarda todo junto (pool_save): dirección nueva, alberca y equipo.
// Las fotos se suben solo al guardar, para no dejar archivos sueltos si se cancela.
// =====================================================================
type Addr = { id: string; label: string | null; street: string; unit: string | null; city: string; state: string | null; zip: string | null; is_primary: boolean };
type Site = { street: string; unit: string; city: string; state: string; zip: string };
type Row = { kind: string; brand: string; model: string; serial: string; mfg_year: string };
type Photo = { path?: string; file?: File; url: string };
const blankSite = (): Site => ({ street: "", unit: "", city: "", state: "TX", zip: "" });
const str = (n: number | undefined | null) => (n == null ? "" : String(n));

export default function PoolForm({ companyId, customers: c0, settings, pool, urls = {}, presetCustomer }: {
  companyId: string; customers: PayerOption[]; settings: PoolSettings; pool?: Pool; urls?: Record<string, string>; presetCustomer?: string;
}) {
  const t = useTranslations("pools");
  const te = useTranslations("equipment");
  const tw = useTranslations("walk");
  const tc = useTranslations("common");
  const eq = useEquipText();
  const tag = intlTag(useLocale());
  const router = useRouter();
  const [id] = useState(() => pool?.id ?? crypto.randomUUID());
  const [customers, setCustomers] = useState(c0);
  const [customerId, setCustomerId] = useState<string | null>(pool?.customer_id ?? (c0.some((c) => c.id === presetCustomer) ? presetCustomer! : null));
  const [typed, setTyped] = useState("");
  const [addresses, setAddresses] = useState<Addr[]>([]);
  const [addressId, setAddressId] = useState(pool?.address_id ?? "");
  const [site, setSite] = useState<Site | null>(null);
  const [name, setName] = useState(pool?.name ?? "");
  const [shape, setShape] = useState<Shape>(pool?.shape ?? "rect");
  const [dims, setDims] = useState({ len: str(pool?.dims?.len), width: str(pool?.dims?.width), shallow: str(pool?.dims?.shallow), deep: str(pool?.dims?.deep) });
  const [gal, setGal] = useState(pool ? String(pool.gallons) : "");
  const [water, setWater] = useState<Water>(pool?.water ?? "chlorine");
  const [surface, setSurface] = useState<string | null>(pool?.surface ?? null);
  const [billing, setBilling] = useState<Billing | "default">(pool?.chem_billing ?? "default");
  const [gate, setGate] = useState({ code: pool?.gate_code ?? "", where: pool?.gate_note ?? "", dog: pool?.dog ?? "", note: pool?.note ?? "" });
  const [rows, setRows] = useState<Row[]>(() => EQUIP_ROWS.map((kind) => ({ kind, brand: "", model: "", serial: "", mfg_year: "" })));
  const [reading, setReading] = useState<number | null>(null);
  const [scanMsg, setScanMsg] = useState<{ i: number; m: string } | null>(null);
  const [photos, setPhotos] = useState<Partial<Record<PhotoSlot, Photo>>>(() => Object.fromEntries(PHOTO_SLOTS.filter((k) => pool?.photos[k]).map((k) => [k, { path: pool!.photos[k]!, url: urls[pool!.photos[k]!] ?? "" }])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const plate = useRef<HTMLInputElement>(null), pic = useRef<HTMLInputElement>(null);
  const plateRow = useRef(0), slot = useRef<PhotoSlot>("pool");
  const back = pool ? `/dashboard/jobs/pools/${pool.id}` : "/dashboard/jobs/pools";

  useEffect(() => {
    if (!customerId) { setAddresses([]); setSite(null); return; }
    let alive = true;
    createClient().from("customer_addresses").select("id, label, street, unit, city, state, zip, is_primary").eq("customer_id", customerId)
      .order("is_primary", { ascending: false }).order("created_at").then(({ data }) => {
        if (!alive) return;
        const list = (data ?? []) as Addr[];
        setAddresses(list);
        setAddressId((cur) => (list.some((a) => a.id === cur) ? cur : list[0]?.id ?? ""));
        setSite((s) => (list.length ? null : s ?? blankSite()));
      });
    return () => { alive = false; };
  }, [customerId]);

  // Los galones salen de las medidas; si ya los sabe, los escribe directo
  const calc = (sh: Shape, d: typeof dims) => { const [a, b, c, e] = [d.len, d.width, d.shallow, d.deep].map(numOf); return a && b && c && e ? poolGallons(sh, a, b, c, e) : null; };
  const measured = calc(shape, dims);
  const setDim = (k: keyof typeof dims, v: string) => { const d = { ...dims, [k]: v }; setDims(d); const g = calc(shape, d); if (g) setGal(String(g)); };
  const pickShape = (s: Shape) => { setShape(s); const g = calc(s, dims); if (g) setGal(String(g)); };
  const setRow = (i: number, p: Partial<Row>) => setRows((l) => l.map((r, n) => (n === i ? { ...r, ...p } : r)));

  async function readPlate(file?: File) {
    if (!file) return;
    const i = plateRow.current;
    setReading(i); setScanMsg(null);
    const r = await scanNameplate(file);
    setReading(null);
    if (!r.ok) return setScanMsg({ i, m: te("readFail") });
    const s = r.scan;
    setRow(i, { ...(s.brand ? { brand: s.brand } : {}), ...(s.model ? { model: s.model } : {}), ...(s.serial ? { serial: s.serial } : {}), ...(s.mfgYear ? { mfg_year: String(s.mfgYear) } : {}) });
    setScanMsg({ i, m: te(s.brand && s.model && s.serial ? "readOk" : "readPartial") });
  }
  function addPhoto(file?: File) { if (file) setPhotos((p) => ({ ...p, [slot.current]: { file, url: URL.createObjectURL(file) } })); }

  async function save() {
    if (busy) return;
    const gallons = numOf(gal), year = new Date().getFullYear() + 1;
    if (!customerId) return setErr(t("eCustomer"));
    if (site && (!site.street.trim() || !site.city.trim())) return setErr(t("eSite"));
    if (!gallons || gallons < 50 || gallons > 2000000) return setErr(t("eGallons"));
    const used = pool ? [] : rows.filter((r) => r.brand.trim() || r.model.trim() || r.serial.trim() || r.mfg_year);
    if (used.some((r) => r.mfg_year && !(Number(r.mfg_year) >= 1950 && Number(r.mfg_year) <= year))) return setErr(te("badYear"));
    setBusy(true); setErr("");
    const sb = createClient(), store = sb.storage.from("job-photos"), up: string[] = [], paths: Partial<Record<PhotoSlot, string>> = {};
    const fail = async (m: string) => { if (up.length) await store.remove(up); setBusy(false); setErr(m); };
    for (const k of PHOTO_SLOTS) {
      const p = photos[k];
      if (!p) continue;
      if (!p.file) { paths[k] = p.path; continue; }
      try {
        const c = await compressPhoto(p.file), path = `pools/${companyId}/${id}/${fileId()}.${c.ext}`;
        const { error } = await store.upload(path, c.blob, { contentType: c.mime, cacheControl: "31536000", upsert: false });
        if (error) return fail(t("ePhoto", { why: uploadReason(error) }));
        up.push(path); paths[k] = path;
      } catch (e) { return fail(t("ePhoto", { why: (e as Error).message })); }
    }
    const d: Dims = Object.fromEntries(Object.entries(dims).map(([k, v]) => [k, numOf(v)]).filter(([, v]) => v != null));
    const { error } = await sb.rpc("pool_save", { p_company: companyId, p_id: id, p: {
      customer_id: customerId, address_id: site ? null : addressId || null, new_site: site, name, gallons: Math.round(gallons), shape, dims: d, water, surface, chem_billing: billing === "default" ? null : billing,
      gate_code: gate.code, gate_note: gate.where, dog: gate.dog, note: gate.note, photos: paths, equipment: used,
    } });
    if (error) return fail(tc("cantSave"));
    const gone = Object.values(pool?.photos ?? {}).filter((x) => x && !Object.values(paths).includes(x)) as string[];
    if (gone.length) await store.remove(gone);
    router.push(`/dashboard/jobs/pools/${id}`); router.refresh();
  }

  const text = (fid: string, label: string, value: string, on: (v: string) => void, ph: string, max: number, cls = "") => (
    <div className={cls}><label htmlFor={fid} className={pLab}>{label}</label><input id={fid} value={value} maxLength={max} placeholder={ph} autoComplete="off" onChange={(e) => on(e.target.value)} className={inputClass} /></div>
  );
  const small = "h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-[16px] text-[#0b1f3a] outline-none placeholder:text-slate-500 focus:border-[#0f766e] sm:text-[14px]";
  const cam = <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l1.5-2.5h7L17 8h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" /></svg>;
  const buttons = <><Link prefetch={false} href={back} className={pBtn}>{tc("cancel")}</Link><button type="button" onClick={save} disabled={busy} className={`${pPri} min-w-28`}>{busy ? tc("saving") : tc("save")}</button></>;
  return (
    <div className="px-4 pb-28 pt-5 sm:px-7 sm:pb-8">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-64"><h1 className="text-[20px] font-bold text-[#0b1f3a]">{pool ? t("editTitle") : t("new")}</h1><p className="text-[14px] text-slate-600">{pool ? `${pool.customer}${pool.name ? ` · ${pool.name}` : ""}` : t("newSub")}</p></div>
        <div className="hidden gap-2 sm:flex">{buttons}</div>
      </div>
      {err && <p role="alert" className="mb-3 rounded-lg bg-[#fff1f2] px-3 py-2.5 text-[14px] font-semibold text-[#be123c]">{err}</p>}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <div className="grid min-w-0 gap-4">
          <section className={pCard}><h2 className={`${pH2} mb-3`}>{t("customer")}</h2>
            <div className="grid gap-4">
              <div><p className={pLab}>{t("customer")}</p>
                <PayerPicker withSite companyId={companyId} people={customers} customerId={customerId} name={typed} onPick={(c) => setCustomerId(c?.id ?? null)} onType={setTyped}
                  onCreated={(c) => { setCustomers((l) => [c, ...l]); setCustomerId(c.id); }} /></div>
              {customerId && <div><p className={pLab}>{t("address")}</p>
                {site ? (
                  <div className="grid gap-2 sm:grid-cols-6">
                    <div className="sm:col-span-4"><StreetAutocomplete value={site.street} country="US" placeholder={tw("street")} className={inputClass} inputProps={{ autoComplete: "bp-off", "data-lpignore": "true", "data-1p-ignore": "true" }}
                      onChange={(street) => setSite((s) => (s ? { ...s, street } : s))}
                      onPick={(p) => setSite((s) => (s ? { street: p.street || s.street, unit: p.unit || s.unit, city: p.city || s.city, state: (p.state || s.state).slice(0, 2).toUpperCase(), zip: (p.zip || s.zip).slice(0, 10) } : s))} /></div>
                    <input value={site.unit} aria-label={tw("unit")} onChange={(e) => setSite({ ...site, unit: e.target.value })} placeholder={tw("unit")} className={`${inputClass} sm:col-span-2`} />
                    <input value={site.city} aria-label={tw("city")} onChange={(e) => setSite({ ...site, city: e.target.value })} placeholder={tw("city")} className={`${inputClass} sm:col-span-3`} />
                    <input value={site.state} aria-label={tw("state")} onChange={(e) => setSite({ ...site, state: e.target.value })} placeholder={tw("state")} maxLength={2} className={`${inputClass} uppercase sm:col-span-1`} />
                    <input value={site.zip} aria-label={tw("zip")} onChange={(e) => setSite({ ...site, zip: e.target.value })} placeholder={tw("zip")} inputMode="numeric" className={`${inputClass} sm:col-span-2`} />
                    {addresses.length > 0 && <button type="button" onClick={() => setSite(null)} className="h-10 justify-self-start rounded-lg px-2 text-[14px] font-semibold text-[#0f766e] hover:bg-[#e9f7f4] sm:col-span-6">{t("pickSaved")}</button>}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2"><div className="min-w-0 flex-1 basis-52"><SelectMenu value={addressId} ariaLabel={t("address")} placeholder={tw("chooseSite")} options={addresses.map((a) => ({ value: a.id, label: `${a.label ? `${a.label} · ` : ""}${addressLine(a)}` }))} onChange={setAddressId} /></div>
                    <button type="button" onClick={() => setSite(blankSite())} className={pBtn}>{t("newAddress")}</button></div>
                )}</div>}
              {text("pool-name", t("poolName"), name, setName, t("poolNamePh"), 60)}
            </div></section>
          <section className={pCard}><h2 className={`${pH2} mb-2`}>{t("gallons")}</h2>
            <Pick label={t("shapeLbl")} value={shape} onChange={pickShape} options={SHAPES.map((s) => ({ value: s, label: t(`shape.${s}`) }))} />
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <NumField id="p-len" label={t("len")} unit={t("ft")} value={dims.len} onChange={(v) => setDim("len", v)} />
              <NumField id="p-wid" label={t("width")} unit={t("ft")} value={dims.width} onChange={(v) => setDim("width", v)} />
              <NumField id="p-low" label={t("shallow")} unit={t("ft")} value={dims.shallow} onChange={(v) => setDim("shallow", v)} />
              <NumField id="p-dep" label={t("deep")} unit={t("ft")} value={dims.deep} onChange={(v) => setDim("deep", v)} />
            </div>
            <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
              <NumField id="p-gal" label={t("gallonsTotal")} unit={t("gal")} value={gal} onChange={setGal} className="w-44" />
              <p className="min-w-0 flex-1 basis-52 pb-1 text-[13px] text-slate-600">{measured ? (numOf(gal) === measured ? t("fromMeasures") : <button type="button" onClick={() => setGal(String(measured))} className="text-left font-semibold text-[#0f766e] hover:underline">{t("useMeasures", { gal: measured.toLocaleString(tag) })}</button>) : t("gallonsHint")}</p>
            </div></section>
          <section className={pCard}><h2 className={`${pH2} mb-2`}>{t("water_")}</h2>
            <p className={pLab}>{t("waterType")}</p><Pick label={t("waterType")} value={water} onChange={setWater} options={(["chlorine", "salt"] as const).map((v) => ({ value: v, label: t(`water.${v}`) }))} />
            <p className={`${pLab} mt-3`}>{t("surface")}</p><Pick label={t("surface")} value={surface} onChange={setSurface} options={SURFACES.map((v) => ({ value: v as string, label: t(`surf.${v}`) }))} /></section>
        </div>
        <div className="grid min-w-0 gap-4">
          {!pool && <section className={pCard}><h2 className={pH2}>{t("equipment")}</h2><p className="mb-1 text-[13px] text-slate-600">{t("equipHint")}</p>
            <input ref={plate} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { readPlate(e.target.files?.[0]); e.target.value = ""; }} />
            {rows.map((r, i) => { const k = eq.kindLabel(r.kind); return (
              <div key={r.kind} className="border-t border-slate-100 py-3 first-of-type:border-0">
                <div className="mb-1.5 flex items-center justify-between gap-2"><b className="text-[14px] font-semibold text-[#0b1f3a]">{k}</b>
                  <button type="button" disabled={reading !== null} onClick={() => { plateRow.current = i; plate.current?.click(); }} aria-label={t("scanOf", { name: k })} className="flex h-10 items-center gap-1.5 rounded-lg px-2 text-[13.5px] font-semibold text-[#0f766e] hover:bg-[#e9f7f4] disabled:opacity-50">{cam}{reading === i ? te("readingPlate") : t("scan")}</button></div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1.3fr_1.2fr_76px]">
                  <input aria-label={`${k}, ${te("brand")}`} placeholder={te("brand")} value={r.brand} maxLength={60} onChange={(e) => setRow(i, { brand: e.target.value })} className={small} />
                  <input aria-label={`${k}, ${te("model")}`} placeholder={te("model")} value={r.model} maxLength={60} onChange={(e) => setRow(i, { model: e.target.value })} className={small} />
                  <input aria-label={`${k}, ${te("serial")}`} placeholder={t("serial")} value={r.serial} maxLength={60} onChange={(e) => setRow(i, { serial: e.target.value })} className={small} />
                  <input aria-label={`${k}, ${t("year")}`} placeholder={t("year")} value={r.mfg_year} inputMode="numeric" onChange={(e) => setRow(i, { mfg_year: e.target.value.replace(/\D/g, "").slice(0, 4) })} className={small} />
                </div>
                {scanMsg?.i === i && <p role="status" className="mt-1.5 text-[13px] text-slate-600">{scanMsg.m}</p>}
              </div>); })}</section>}
          <section className={pCard}><h2 className={`${pH2} mb-3`}>{t("access")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {text("p-code", t("gateCode"), gate.code, (code) => setGate({ ...gate, code }), "2580", 40)}
              {text("p-where", t("gateWhere"), gate.where, (where) => setGate({ ...gate, where }), t("gateWherePh"), 160)}
              {text("p-dog", t("dog"), gate.dog, (dog) => setGate({ ...gate, dog }), t("dogPh"), 160, "sm:col-span-2")}
              <div className="sm:col-span-2"><label htmlFor="p-note" className={pLab}>{t("noteTech")}</label><textarea id="p-note" rows={2} maxLength={1000} value={gate.note} placeholder={t("noteTechPh")} onChange={(e) => setGate({ ...gate, note: e.target.value })} className={`${inputClass} resize-y`} /></div>
            </div></section>
          <section className={pCard}><h2 className={`${pH2} mb-1`}>{t("chemicals")}</h2>
            <Pick column label={t("chemicals")} value={billing} onChange={setBilling} options={[{ value: "default", label: t("billDefault"), note: t(`bill.${settings.chem_billing}`) }, { value: "included", label: t("bill.included") }, { value: "extra", label: t("bill.extra") }]} /></section>
          <section className={pCard}><h2 className={`${pH2} mb-3`}>{t("photos")}</h2>
            <input ref={pic} type="file" accept="image/*" className="hidden" onChange={(e) => { addPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            <div className="grid grid-cols-3 gap-2.5">{PHOTO_SLOTS.map((k) => { const p = photos[k]; const ask = () => { slot.current = k; pic.current?.click(); }; return (
              <div key={k}>{p ? (
                <><button type="button" onClick={ask} aria-label={t("changePhoto", { name: t(`photo.${k}`) })} className="block w-full overflow-hidden rounded-xl bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" className="aspect-[4/3] w-full object-cover" /></button>
                  <span className="mt-1 flex items-center justify-between gap-1 text-[13px] text-slate-600">{t(`photo.${k}`)}<button type="button" onClick={() => setPhotos((x) => ({ ...x, [k]: undefined }))} className="h-8 px-1 font-semibold text-[#be123c]">{tc("remove")}</button></span></>
              ) : <button type="button" onClick={ask} className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-400 text-[13.5px] font-semibold text-slate-700 hover:border-[#0f766e] hover:text-[#0f766e]">{cam}{t(`photo.${k}`)}</button>}</div>); })}</div></section>
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:hidden [&>*]:flex-1">{buttons}</div>
    </div>
  );
}
