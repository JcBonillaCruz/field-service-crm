"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { inputClass } from "@/components/customers/ui";
import SelectMenu from "@/components/ui/SelectMenu";
import PayerPicker from "@/components/expenses/PayerPicker";
import type { PayerOption } from "@/components/expenses/ExpensesWorkspace";
import StreetAutocomplete from "@/components/customers/StreetAutocomplete";
import { useServiceName } from "@/components/jobs/CleaningPricesEditor";
import { CleaningPrices, extrasOf, num, saveCleaningPrices, serviceIds } from "@/lib/cleaning-prices";
import { addressLine } from "@/lib/jobs";
import { compressPhoto, fileId, uploadReason } from "@/lib/photo-compress";
import { askConfirm } from "@/lib/confirm";
import { HouseExtra, LEVELS, ROOM_KINDS, Room, RoomKind, Walkthrough, blankRoom, isHeavy, normLevel, suggestService, syncRooms, walkLines } from "@/lib/walkthrough";

// =====================================================================
// Paso 7.2 · Revisión de la casa antes de cotizar (walkthrough), pensada para hacerse en el celular.
// =====================================================================
type Addr = { id: string; label: string | null; street: string | null; unit: string | null; city: string | null; state: string | null; zip: string | null; is_primary: boolean };
const BUCKET = "job-photos";
const money = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// Paso 7.6d: 3 niveles. Tarjeta blanca; solo la franja izquierda y la línea de abajo toman el color del nivel.
const LEVEL_STYLE: Record<(typeof LEVELS)[number], { c: string; soft: string; text: string; fill: number }> = {
  light: { c: "#16a34a", soft: "#ecfdf3", text: "#15803d", fill: 33 },
  medium: { c: "#f59e0b", soft: "#fff7e6", text: "#b45309", fill: 66 },
  very_heavy: { c: "#e5484d", soft: "#fff1f1", text: "#be123c", fill: 100 },
};
// Íconos ilustrados de cada cuarto (relleno suave + trazo, estilo de la app)
const ROOM_ART: Record<RoomKind, { bg: string; fg: string; fill: string; art: JSX.Element }> = {
  kitchen: { bg: "#fff1e6", fg: "#e8713a", fill: "#ffd7bd", art: <><rect x="4" y="9" width="16" height="11" rx="2" fill="#ffd7bd" /><path d="M4 9h16v11H4zM4 13h16M9 16h2" /><path d="M7 9V6.5a1.5 1.5 0 0 1 3 0V9M14 9V5M17 9V5" /><circle cx="16" cy="16.5" r="1.3" fill="#e8713a" stroke="none" /></> },
  bathroom: { bg: "#e8f4fd", fg: "#2f6db0", fill: "#cfe6fb", art: <><path d="M3.5 12h17v1.5a5.5 5.5 0 0 1-5.5 5.5H9a5.5 5.5 0 0 1-5.5-5.5z" fill="#cfe6fb" /><path d="M3.5 12h17v1.5a5.5 5.5 0 0 1-5.5 5.5H9a5.5 5.5 0 0 1-5.5-5.5zM6 12V6a2 2 0 0 1 3.6-1.2M8 19l-1 2M16 19l1 2" /><circle cx="14" cy="7" r="1" fill="#2f6db0" stroke="none" /><circle cx="17" cy="9" r=".8" fill="#2f6db0" stroke="none" /></> },
  bedroom: { bg: "#f1ecfd", fg: "#6d4bb8", fill: "#ddd2fa", art: <><rect x="3" y="12" width="18" height="5" rx="1.5" fill="#ddd2fa" /><path d="M3 19V7M21 19v-5a3 3 0 0 0-3-3h-7v3M3 12h18v5H3" /><rect x="5" y="9" width="4.5" height="3" rx="1.2" fill="#fff" /></> },
  living: { bg: "#e9f7f4", fg: "#0f766e", fill: "#c7ece3", art: <><rect x="5" y="9" width="14" height="6" rx="2" fill="#c7ece3" /><path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 11a2 2 0 0 1 2 2v2h14v-2a2 2 0 1 1 2 2v2H3v-2a2 2 0 0 1 0-4zM6 17v2M18 17v2" /></> },
  dining: { bg: "#fdf2e9", fg: "#c25a26", fill: "#fbd9c2", art: <><ellipse cx="12" cy="10" rx="8" ry="2.5" fill="#fbd9c2" /><path d="M4 10c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5-3.6-2.5-8-2.5S4 8.6 4 10zM7 12v8M17 12v8M12 12.5V20" /><path d="M10 4.5v1.5M12 3.5V6M14 4.5v1.5" /></> },
  laundry: { bg: "#e6f6fb", fg: "#0e8fb8", fill: "#c6ebf6", art: <><rect x="5" y="3" width="14" height="18" rx="2.5" fill="#fff" /><path d="M5 3h14v18H5zM5 7h14" /><circle cx="12" cy="14" r="4" fill="#c6ebf6" /><path d="M9.5 14.5c1-.8 2-.8 3 0s2 .8 3 0" /><circle cx="8" cy="5" r=".7" fill="#0e8fb8" stroke="none" /></> },
  office: { bg: "#eef2ff", fg: "#4f46e5", fill: "#dadcfd", art: <><rect x="6" y="4" width="12" height="8" rx="1.5" fill="#dadcfd" /><path d="M6 4h12v8H6zM10 12v2h4v-2M3 14h18M5 14v6M19 14v6" /></> },
  garage: { bg: "#f1f5f9", fg: "#475569", fill: "#dbe3ec", art: <><path d="M7 20v-7h10v7" fill="#dbe3ec" /><path d="M3 10 12 4l9 6v10H3zM7 20v-7h10v7M7 15.5h10M7 18h10" /></> },
  hallway: { bg: "#ecfdf3", fg: "#15803d", fill: "#c9f1d8", art: <><path d="M7 21V3h10v18" fill="#c9f1d8" /><path d="M7 21V3h10v18M4 21h16" /><circle cx="14.2" cy="12" r="1" fill="#15803d" stroke="none" /></> },
  other: { bg: "#f8fafc", fg: "#64748b", fill: "#e2e8f0", art: <><rect x="4" y="4" width="16" height="16" rx="3" fill="#e2e8f0" /><path d="M4 4h16v16H4zM9 12h6M12 9v6" /></> },
};
function RoomArt({ kind, size = 36 }: { kind: RoomKind; size?: number }) {
  const a = ROOM_ART[kind];
  return (
    <span className="flex shrink-0 items-center justify-center rounded-xl ring-1 ring-black/[0.03]" style={{ width: size, height: size, background: a.bg }}>
      <svg viewBox="0 0 24 24" width={size * 0.64} height={size * 0.64} fill="none" stroke={a.fg} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{a.art}</svg>
    </span>
  );
}

export default function WalkthroughForm({ companyId, actor, customers: initialCustomers, prices: initialPrices, initial, presetCustomer }: {
  companyId: string; actor: string; customers: PayerOption[]; prices: CleaningPrices; initial?: Walkthrough | null; presetCustomer?: string;
}) {
  const t = useTranslations("walk");
  const tc = useTranslations("cleanCalc");
  const nameOf = useServiceName();
  const router = useRouter();
  const editing = Boolean(initial);
  const [prices, setPrices] = useState(initialPrices);
  // Paso 7.6a: extras de toda la casa (no por cuarto), con su precio y cantidad; se pueden agregar a mano
  const [houseExtras, setHouseExtras] = useState<HouseExtra[]>(initial?.house_extras ?? []);
  const [newX, setNewX] = useState<{ name: string; price: string; save: boolean } | null>(null);
  const [id] = useState(() => initial?.id ?? crypto.randomUUID());
  const [customers, setCustomers] = useState(initialCustomers);
  const [customerId, setCustomerId] = useState<string | null>(initial?.customer_id ?? presetCustomer ?? null);
  const [typed, setTyped] = useState("");
  const [addresses, setAddresses] = useState<Addr[]>([]);
  const [addressId, setAddressId] = useState(initial?.address_id ?? "");
  const [newSite, setNewSite] = useState<{ street: string; unit: string; city: string; state: string; zip: string } | null>(null);
  const [service, setService] = useState(initial?.service ?? "regular");
  const [sqft, setSqft] = useState(initial?.sqft ? String(initial.sqft) : "");
  const [beds, setBeds] = useState(String(initial?.beds ?? 3));
  const [baths, setBaths] = useState(String(initial?.baths ?? 2));
  const roomName = (k: RoomKind, n?: number) => (n ? `${t(`room.${k}`)} ${n}` : t(`room.${k}`));
  const [rooms, setRooms] = useState<Room[]>(() => initial?.rooms?.length ? initial.rooms.map((r) => ({ ...r, level: normLevel(r.level) })) : [
    blankRoom("kitchen", roomName("kitchen")), blankRoom("living", roomName("living")), blankRoom("dining", roomName("dining")),
    ...[1, 2, 3].map((n) => blankRoom("bedroom", roomName("bedroom", n))), ...[1, 2].map((n) => blankRoom("bathroom", roomName("bathroom", n))),
  ]);
  const [open, setOpen] = useState<string | null>(null);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  // Paso 7.6d: código promocional desde la revisión (primera limpieza, newsletter…); pasa a la cotización
  type Promo = { code: string; name: string | null; discount_type: string; discount_value: number };
  const [promo, setPromo] = useState<Promo | null>(null);
  const [promoCode, setPromoCode] = useState(initial?.coupon_code ?? "");
  const [promoMsg, setPromoMsg] = useState("");
  const [promoList, setPromoList] = useState<Promo[] | null>(null);
  const [addKind, setAddKind] = useState<RoomKind>("laundry");
  const [busy, setBusy] = useState<"" | "save" | "quote">("");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState<string | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const camRef = useRef<HTMLInputElement>(null), galRef = useRef<HTMLInputElement>(null);
  const photoRoom = useRef<string | null>(null);

  // Direcciones del cliente
  useEffect(() => {
    if (!customerId) { setAddresses([]); return; }
    let alive = true;
    createClient().from("customer_addresses").select("id, label, street, unit, city, state, zip, is_primary").eq("customer_id", customerId)
      .order("is_primary", { ascending: false }).order("created_at").then(({ data }) => {
        if (!alive) return;
        const list = (data ?? []) as Addr[];
        setAddresses(list);
        setAddressId((cur) => (cur && list.some((a) => a.id === cur) ? cur : list[0]?.id ?? ""));
        setNewSite((s) => (list.length === 0 ? s ?? { street: "", unit: "", city: "", state: "TX", zip: "" } : null));
      });
    return () => { alive = false; };
  }, [customerId]);

  // Recámaras y baños siguen el número de la casa (sin borrar los que ya revisaste)
  function setBedsN(v: string) { setBeds(v); setRooms((l) => syncRooms(l, "bedroom", num(v), (n) => roomName("bedroom", n))); }
  function setBathsN(v: string) { setBaths(v); setRooms((l) => syncRooms(l, "bathroom", num(v), (n) => roomName("bathroom", n))); }
  const patch = (rid: string, p: Partial<Room>) => setRooms((l) => l.map((r) => (r.id === rid ? { ...r, ...p } : r)));

  // Fotos firmadas para verlas
  const allPhotos = useMemo(() => rooms.flatMap((r) => r.photos), [rooms]);
  useEffect(() => {
    const need = allPhotos.filter((p) => !urls[p]);
    if (!need.length) return;
    createClient().storage.from(BUCKET).createSignedUrls(need, 3600).then(({ data }) => {
      if (data) setUrls((u) => ({ ...u, ...Object.fromEntries(data.filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string])) }));
    });
  }, [allPhotos]); // eslint-disable-line react-hooks/exhaustive-deps

  async function addPhotos(files: FileList | null) {
    const roomId = photoRoom.current;
    if (!files?.length || !roomId) return;
    setUploading(roomId); setError("");
    const sb = createClient();
    const added: string[] = [];
    for (const f of Array.from(files).slice(0, 8)) {
      try {
        const c = await compressPhoto(f);
        const path = `walkthroughs/${companyId}/${id}/${fileId()}.${c.ext}`;
        const { error: e } = await sb.storage.from(BUCKET).upload(path, c.blob, { contentType: c.mime, upsert: false });
        if (e) { setError(uploadReason(e)); continue; }
        added.push(path);
      } catch (e) { setError((e as Error).message); }
    }
    if (added.length) setRooms((l) => l.map((r) => (r.id === roomId ? { ...r, photos: [...r.photos, ...added] } : r)));
    setUploading(null);
    if (camRef.current) camRef.current.value = "";
    if (galRef.current) galRef.current.value = "";
  }
  async function removePhoto(roomId: string, path: string) {
    if (!(await askConfirm({ title: t("delPhotoQ"), message: t("delPhotoMsg"), confirmLabel: t("delete"), tone: "danger" }))) return;
    await createClient().storage.from(BUCKET).remove([path]);
    setRooms((l) => l.map((r) => (r.id === roomId ? { ...r, photos: r.photos.filter((p) => p !== path) } : r)));
  }
  async function removeRoom(r: Room) {
    if (!(await askConfirm({ title: t("delRoomQ", { name: r.name }), message: t("delRoomMsg"), confirmLabel: t("delete"), tone: "danger" }))) return;
    if (r.photos.length) await createClient().storage.from(BUCKET).remove(r.photos);
    setRooms((l) => l.filter((x) => x.id !== r.id));
  }
  function addRoom() {
    const n = rooms.filter((r) => r.kind === addKind).length;
    const room = blankRoom(addKind, n ? roomName(addKind, n + 1) : roomName(addKind));
    setRooms((l) => [...l, room]); setOpen(room.id);
  }

  // Resumen y sugerencia
  const suggested = suggestService(rooms);
  const rate = prices.rates[service];
  const needsSqft = rate?.method === "sqft" && !num(sqft);
  const counts = { heavy: rooms.filter((r) => isHeavy(r.level)).length, medium: rooms.filter((r) => normLevel(r.level) === "medium").length, done: rooms.filter((r) => r.level).length };
  const size = rate?.method === "sqft" ? tc("sqftN", { n: num(sqft) }) : [tc("bedsN", { n: num(beds) }), tc("bathsN", { n: num(baths) })].join(" · ");
  const summary = [counts.heavy ? t("nHeavy", { n: counts.heavy }) : "", counts.medium ? t("nMedium", { n: counts.medium }) : ""].filter(Boolean).join(", ");
  const calc = walkLines(prices, { service, sqft: num(sqft), beds: num(beds), baths: num(baths), rooms, houseExtras }, {
    service: nameOf(prices, service), size, summary: summary ? t("walkNote", { s: summary }) : "", extraDesc: (r) => r,
    dirt: t("dirtLine"), level: (l) => (l ? t(`level.${l}`) : ""),
  });
  const promoOff = !promo ? 0 : Math.round(Math.min(calc.total, promo.discount_type === "percent" ? (calc.total * promo.discount_value) / 100 : promo.discount_value) * 100) / 100;

  // Valida el código con las mismas reglas de Cupones (vigente, no agotado)
  async function checkPromo(raw?: string) {
    const c = (raw ?? promoCode).trim().toUpperCase();
    if (!c) return;
    setPromoMsg("");
    const { data, error: e } = await createClient().rpc("coupon_check", { p_company: companyId, p_code: c, p_kind: null, p_ref: null });
    const r = data as { ok: boolean; reason?: string; code?: string; name?: string | null; discount_type?: string; discount_value?: number } | null;
    if (e || !r) return setPromoMsg(t("promoBad"));
    if (!r.ok) return setPromoMsg(r.reason === "maxed" ? t("promoUsed") : r.reason === "not_found" ? t("promoBad") : t("promoOld"));
    setPromo({ code: r.code!, name: r.name ?? null, discount_type: r.discount_type!, discount_value: Number(r.discount_value) });
    setPromoCode(r.code!); setPromoList(null);
  }
  useEffect(() => { if (initial?.coupon_code) checkPromo(initial.coupon_code); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function openPromoList() {
    if (promoList) return setPromoList(null);
    const { data } = await createClient().rpc("coupon_list", { p_company: companyId });
    setPromoList(((data ?? []) as (Promo & { state: string })[]).filter((c) => c.state === "active").map((c) => ({ ...c, discount_value: Number(c.discount_value) })));
  }

  async function saveSite(): Promise<string | null> {
    if (!newSite || !customerId) return addressId || null;
    if (!newSite.street.trim() || !newSite.city.trim()) { setError(t("eSite")); return null; }
    const { data, error: e } = await createClient().from("customer_addresses").insert({
      customer_id: customerId, company_id: companyId, label: t("siteLabel"), street: newSite.street.trim(), unit: newSite.unit.trim() || null,
      city: newSite.city.trim(), state: newSite.state.trim().toUpperCase() || null, zip: newSite.zip.trim() || null, country: "US", is_primary: addresses.length === 0,
    }).select("id").single();
    if (e || !data) { setError(t("eSiteSave")); return null; }
    return data.id as string;
  }

  async function save(then: "stay" | "quote") {
    if (!customerId) return setError(t("eCustomer"));
    if (then === "quote" && needsSqft) return setError(tc("needSqft"));
    setBusy(then === "quote" ? "quote" : "save"); setError("");
    const siteId = await saveSite();
    if (newSite && !siteId) { setBusy(""); return; }
    const cust = customers.find((c) => c.id === customerId);
    const site = addresses.find((a) => a.id === siteId);
    const row = {
      id, company_id: companyId, customer_id: customerId, address_id: siteId, customer_name: cust?.display_name ?? "",
      site_label: site ? addressLine(site) : newSite ? [newSite.street, newSite.city].filter(Boolean).join(", ") : null,
      service, sqft: num(sqft), beds: num(beds), baths: num(baths), rooms, notes: notes.trim() || null, house_extras: houseExtras,
      suggested_lines: calc.lines, suggested_total: Math.round((calc.total - promoOff) * 100) / 100, coupon_code: promo?.code ?? null, updated_at: new Date().toISOString(),
      ...(editing ? {} : { created_by_name: actor }),
    };
    const { error: e } = await createClient().from("cleaning_walkthroughs").upsert(row);
    if (e) { setBusy(""); return setError(/does not exist|schema cache/i.test(e.message) ? t("eSql") : t("eSave")); }
    if (then === "quote") { router.push(`/dashboard/quotes/new?walkthrough=${id}${promo ? `&coupon=${encodeURIComponent(promo.code)}` : ""}`); return; }
    router.push(`/dashboard/jobs/walkthroughs?saved=1`); router.refresh();
  }

  // Extras del servicio + los agregados a mano en esta revisión
  const offered = useMemo(() => {
    const list = extrasOf(prices, service).map((e) => ({ name: e.name, price: e.price }));
    for (const h of houseExtras) if (!list.some((e) => e.name === h.name)) list.push({ name: h.name, price: h.price });
    return list;
  }, [prices, service, houseExtras]);
  const qtyOf = (name: string) => houseExtras.find((h) => h.name === name)?.qty ?? 0;
  const setQty = (name: string, price: number, qty: number) => setHouseExtras((l) => {
    const rest = l.filter((h) => h.name !== name);
    return qty > 0 ? [...rest, { name, price, qty }].sort((a, b) => offered.findIndex((o) => o.name === a.name) - offered.findIndex((o) => o.name === b.name)) : rest;
  });
  async function addExtra() {
    if (!newX) return;
    const name = newX.name.trim(), price = num(newX.price);
    if (!name) return setError(t("eExtraName"));
    setHouseExtras((l) => [...l.filter((h) => h.name !== name), { name, price, qty: 1 }]);
    if (newX.save) {
      const rate = prices.rates[service];
      const cur = extrasOf(prices, service);
      const next: CleaningPrices = { ...prices, rates: { ...prices.rates, [service]: { ...(rate ?? { method: "sqft", sqft: 0, base: 0, bed: 0, bath: 0, min: 0 }), extras: [...cur.filter((e) => e.name !== name), { name, price }] } } };
      const { error: e } = await saveCleaningPrices(createClient(), companyId, next, actor);
      if (e) setError(t("eExtraSave")); else setPrices(next);
    }
    setNewX(null);
  }

  const stepper = (label: string, value: string, set: (v: string) => void, step = 1) => (
    <label className="block text-[13px] font-semibold text-slate-700">{label}
      <span className="mt-1.5 flex items-center gap-1.5">
        <button type="button" onClick={() => set(String(Math.max(0, num(value) - step)))} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-[18px] text-slate-600 hover:border-[#0f766e]" aria-label="−">−</button>
        <input inputMode="decimal" value={value} onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))} className={`${inputClass} text-center`} />
        <button type="button" onClick={() => set(String(num(value) + step))} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-[18px] text-slate-600 hover:border-[#0f766e]" aria-label="+">+</button>
      </span>
    </label>
  );
  const card = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";

  const close = () => router.push("/dashboard/jobs/walkthroughs");
  const extrasTotal = houseExtras.reduce((a, h) => a + h.price * h.qty, 0);

  // Paso 7.6a: ventana emergente ancha (no una página centrada). Izquierda: casa y cuartos. Derecha: extras, notas y precio.
  return (
    <div className="fixed inset-0 z-[70] flex bg-slate-900/45 backdrop-blur-[2px] lg:p-5" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div role="dialog" aria-modal="true" aria-label={editing ? t("editTitle") : t("newTitle")}
        className="mx-auto flex min-h-0 w-full max-w-[1320px] flex-1 flex-col overflow-hidden bg-[#f4f6f8] shadow-2xl lg:rounded-2xl">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:px-6">
          <RoomArt kind="living" size={36} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[17px] font-semibold text-[#0b1f3a]">{editing ? t("editTitle") : t("newTitle")}</h1>
            <p className="truncate text-[12.5px] text-slate-500">{t("popupSub")}</p>
          </div>
          <span className="hidden rounded-full bg-[#e9f7f4] px-2.5 py-1 text-[12.5px] font-semibold text-[#0f766e] sm:inline">{t("reviewed", { a: counts.done, b: rooms.length })}</span>
          <button type="button" onClick={close} aria-label={t("cancel")} className="group flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-[#fff1f2] hover:text-[#e11d48]">
            <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-200 group-hover:rotate-90" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
          </button>
        </div>
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => addPhotos(e.target.files)} />
        <input ref={galRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => addPhotos(e.target.files)} />

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:p-6">
            <div className="min-w-0 space-y-4">
              {/* Cliente y casa */}
              <section className={card}>
                <h2 className="mb-3 text-[15px] font-semibold text-[#0b1f3a]">{t("home")}</h2>
          <div className="space-y-3">
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("customer")}</p>
              <PayerPicker companyId={companyId} people={customers} customerId={customerId} name={typed}
                onPick={(c) => setCustomerId(c?.id ?? null)} onType={setTyped}
                onCreated={(c) => { setCustomers((l) => [c, ...l]); setCustomerId(c.id); }} hint={t("pickerHint")} />
            </div>
            {customerId && (
              <div>
                <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("site")}</p>
                {newSite ? (
                  <div className="rounded-xl border border-[#bfe7de] bg-[#f6fbfa] p-3">
                    <div className="grid gap-2 sm:grid-cols-6">
                      <div className="sm:col-span-4">
                        <StreetAutocomplete value={newSite.street} country="US" placeholder={t("street")} className={inputClass} inputProps={{ autoComplete: "bp-off", "data-lpignore": "true", "data-1p-ignore": "true" }}
                          onChange={(street) => setNewSite((s) => (s ? { ...s, street } : s))}
                          onPick={(p) => setNewSite((s) => (s ? { street: p.street || s.street, unit: p.unit || s.unit, city: p.city || s.city, state: (p.state || s.state).slice(0, 2).toUpperCase(), zip: (p.zip || s.zip).slice(0, 10) } : s))} />
                      </div>
                      <input value={newSite.unit} onChange={(e) => setNewSite({ ...newSite, unit: e.target.value })} placeholder={t("unit")} className={`${inputClass} sm:col-span-2`} />
                      <input value={newSite.city} onChange={(e) => setNewSite({ ...newSite, city: e.target.value })} placeholder={t("city")} className={`${inputClass} sm:col-span-3`} />
                      <input value={newSite.state} onChange={(e) => setNewSite({ ...newSite, state: e.target.value })} placeholder={t("state")} maxLength={2} className={`${inputClass} uppercase sm:col-span-1`} />
                      <input value={newSite.zip} onChange={(e) => setNewSite({ ...newSite, zip: e.target.value })} placeholder={t("zip")} inputMode="numeric" className={`${inputClass} sm:col-span-2`} />
                    </div>
                    {addresses.length > 0 && <button type="button" onClick={() => setNewSite(null)} className="mt-2 rounded-lg px-3 py-1.5 text-[13px] font-medium text-slate-500 hover:bg-white">{t("cancel")}</button>}
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <div className="min-w-0 flex-1">
                      <SelectMenu value={addressId} ariaLabel={t("site")} placeholder={t("chooseSite")}
                        options={addresses.map((a) => ({ value: a.id, label: `${a.label ? `${a.label} · ` : ""}${addressLine(a)}` }))} onChange={setAddressId} />
                    </div>
                    <button type="button" onClick={() => setNewSite({ street: "", unit: "", city: "", state: "TX", zip: "" })}
                      className="shrink-0 rounded-lg border border-[#0f766e]/30 bg-[#e9f7f4] px-3 text-[13.5px] font-semibold text-[#0f766e] hover:border-[#0f766e]">{t("addSite")}</button>
                  </div>
                )}
              </div>
            )}
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-slate-700">{t("service")}</p>
              <SelectMenu value={service} onChange={setService} ariaLabel={t("service")}
                options={serviceIds(prices).map((s) => ({ value: s, label: nameOf(prices, s) }))} />
              {suggested && suggested !== service && (
                <button type="button" onClick={() => setService(suggested)}
                  className="mt-2 flex w-full items-center gap-2 rounded-xl border border-[#f5c8a8] bg-[#fff6ef] px-3 py-2 text-left text-[13.5px] text-[#9a4a1c] transition-all hover:-translate-y-px">
                  <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-[#e8713a]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l2.2 4.6 5 .7-3.6 3.5.9 5L12 14.4 7.5 16.8l.9-5L4.8 8.3l5-.7z" /></svg>
                  <span className="min-w-0 flex-1">{t("suggest", { s: nameOf(prices, suggested) })}</span>
                  <b className="shrink-0 text-[#e8713a]">{t("use")}</b>
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label className="col-span-2 block text-[13px] font-semibold text-slate-700 sm:col-span-1">{tc("sqft")}
                <input inputMode="numeric" value={sqft} onChange={(e) => setSqft(e.target.value.replace(/[^0-9]/g, ""))} placeholder="1200" className={`${inputClass} mt-1.5`} />
              </label>
              {stepper(tc("beds"), beds, setBedsN)}
              {stepper(tc("baths"), baths, setBathsN, 0.5)}
            </div>
          </div>
              </section>

              {/* Cuartos: solo qué tan sucio está, nota y fotos */}
              <section className={card}>
                <div className="mb-3 flex items-center gap-2">
                  <h2 className="flex-1 text-[15px] font-semibold text-[#0b1f3a]">{t("rooms")}</h2>
                  <span className="text-[12.5px] text-slate-500">{t("roomsHint")}</span>
                </div>
                <div className="grid gap-2.5 xl:grid-cols-2">
                  {rooms.map((r) => {
                    const isOpen = open === r.id;
                    const lvl = normLevel(r.level);
                    return (
                      <div key={r.id} className="relative overflow-hidden rounded-xl border border-slate-200 bg-white px-3 pb-2.5 pl-4 pt-2.5">
                        <span className="absolute inset-y-0 left-0 w-1 transition-colors" style={{ background: lvl ? LEVEL_STYLE[lvl].c : "#e2e8f0" }} aria-hidden="true" />
                        <div className="flex items-center gap-2">
                          <RoomArt kind={r.kind} size={30} />
                          <input value={r.name} onChange={(e) => patch(r.id, { name: e.target.value })} aria-label={t("roomName")}
                            className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-[14px] font-semibold text-[#0b1f3a] outline-none hover:border-slate-200 focus:border-[#0f766e] focus:bg-white" />
                          <button type="button" onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen}
                            className={`flex h-7 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[12px] font-semibold transition-colors ${isOpen || r.note || r.photos.length ? "bg-[#e9f7f4] text-[#0f766e]" : "text-slate-500 hover:bg-slate-100"}`}>
                            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>
                            {t("notePhotos")}{r.photos.length ? ` · ${r.photos.length}` : ""}
                          </button>
                          <button type="button" onClick={() => removeRoom(r)} aria-label={t("removeRoom")} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600">
                            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 7h12M10 7V5h4v2M8 7l.7 12h6.6L16 7" /></svg>
                          </button>
                        </div>
                        {/* Uno por cuarto, en una fila: palomita con el color del nivel; tocar otra vez lo quita */}
                        <div className="mt-2 flex items-center gap-1" role="radiogroup" aria-label={t("howDirty")}>
                          {LEVELS.map((lv) => {
                            const on = lvl === lv; const st = LEVEL_STYLE[lv];
                            return (
                              <button key={lv} type="button" role="radio" aria-checked={on} onClick={() => patch(r.id, { level: on ? null : lv })}
                                className={`flex h-8 min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-[13px] transition-colors ${on ? "font-semibold" : "text-slate-600 hover:bg-slate-50"}`}
                                style={on ? { background: st.soft, color: st.text } : undefined}>
                                <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 transition-all" style={{ borderColor: on ? st.c : "#cbd5e1", background: on ? st.c : "#fff" }}>
                                  {on && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                                </span>
                                <span className="truncate">{t(`level.${lv}`)}</span>
                              </button>
                            );
                          })}
                        </div>
                        {/* Línea que se llena: ligero un tercio (verde), medio a la mitad+ (ámbar), muy sucio completa (roja) */}
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                          <div className="h-full rounded-full transition-all duration-500 ease-out" style={{ width: lvl ? `${LEVEL_STYLE[lvl].fill}%` : "0%", background: lvl ? LEVEL_STYLE[lvl].c : "transparent" }} />
                        </div>
                        {!isOpen && r.note.trim() && (
                          <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-[#f6f8fa] px-2.5 py-1.5 text-[12.5px] text-slate-600">
                            <svg viewBox="0 0 24 24" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h14v12H9l-4 4z" /></svg>
                            <span className="line-clamp-2">{r.note}</span>
                          </p>
                        )}
                        {isOpen && (
                          <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                            <textarea value={r.note} onChange={(e) => patch(r.id, { note: e.target.value })} rows={2} placeholder={t("notePh")} className={`${inputClass} resize-y`} />
                            <div className="flex flex-wrap items-center gap-2">
                              {r.photos.map((p) => (
                                <span key={p} className="relative h-14 w-14 overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200">
                                  {urls[p] && /* eslint-disable-next-line @next/next/no-img-element */ <img src={urls[p]} alt="" className="h-full w-full object-cover" />}
                                  <button type="button" onClick={() => removePhoto(r.id, p)} aria-label={t("delete")}
                                    className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white/95 text-[11px] text-slate-600 shadow hover:text-red-600">✕</button>
                                </span>
                              ))}
                              {(["cam", "gal"] as const).map((k) => (
                                <button key={k} type="button" disabled={uploading === r.id} onClick={() => { photoRoom.current = r.id; (k === "cam" ? camRef : galRef).current?.click(); }}
                                  className="flex h-14 w-14 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-[#0f766e]/40 bg-[#f6fbf9] text-[10.5px] font-semibold text-[#0f766e] transition-all hover:-translate-y-px disabled:opacity-50">
                                  {k === "cam"
                                    ? <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="3" fill="#cdeee6" /><path d="M8.5 7l1.5-2.5h4L15.5 7" fill="none" stroke="#0f766e" strokeWidth="1.6" strokeLinejoin="round" /><circle cx="12" cy="13.5" r="3.6" fill="#fff" stroke="#0f766e" strokeWidth="1.6" /><circle cx="17.6" cy="10" r=".9" fill="#e8713a" /></svg>
                                    : <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" fill="#cdeee6" /><path d="M3.5 17l5-5 4 4 2.5-2.5 5.5 5" fill="none" stroke="#0f766e" strokeWidth="1.6" strokeLinejoin="round" /><circle cx="16" cy="8.5" r="1.7" fill="#e8713a" /></svg>}
                                  {uploading === r.id ? "…" : k === "cam" ? t("camera") : t("gallery")}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex gap-2">
                  <div className="min-w-0 flex-1">
                    <SelectMenu value={addKind} onChange={(v) => setAddKind(v as RoomKind)} ariaLabel={t("addRoom")}
                      options={ROOM_KINDS.map((k) => ({ value: k, label: t(`room.${k}`) }))} />
                  </div>
                  <button type="button" onClick={addRoom} className="shrink-0 whitespace-nowrap rounded-lg border border-[#0f766e]/30 bg-[#e9f7f4] px-3 text-[13.5px] font-semibold text-[#0f766e] hover:border-[#0f766e]">{t("addRoom")}</button>
                </div>
              </section>
            </div>

            {/* Derecha: extras de la casa, notas y precio sugerido */}
            <div className="min-w-0 space-y-4 lg:sticky lg:top-0 lg:self-start">
              <section className={card}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[#0b1f3a]">{t("houseExtras")}</h2>
                  {extrasTotal > 0 && <span className="text-[13px] font-semibold tabular-nums text-[#0f766e]">{money(extrasTotal)}</span>}
                </div>
                <p className="text-[12px] text-slate-500">{t("houseExtrasHint", { s: nameOf(prices, service) })}</p>
                <ul className="mt-2.5 space-y-1.5">
                  {offered.map((e) => {
                    const q = qtyOf(e.name), on = q > 0;
                    return (
                      <li key={e.name} className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${on ? "border-[#0f766e] bg-[#f3fbf8]" : "border-slate-200 bg-white"}`}>
                        <button type="button" onClick={() => setQty(e.name, e.price, on ? 0 : 1)} aria-pressed={on} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                          <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border-2 ${on ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-slate-300"}`}>
                            {on && <svg viewBox="0 0 20 20" className="h-3 w-3" fill="currentColor" aria-hidden="true"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[13.5px] text-[#0b1f3a]">{e.name}</span>
                          <span className="shrink-0 text-[12.5px] tabular-nums text-slate-500">{money(e.price)}</span>
                        </button>
                        {on && (
                          <span className="flex shrink-0 items-center gap-1">
                            <button type="button" onClick={() => setQty(e.name, e.price, q - 1)} className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600" aria-label="−">−</button>
                            <span className="w-5 text-center text-[13px] font-semibold tabular-nums">{q}</span>
                            <button type="button" onClick={() => setQty(e.name, e.price, q + 1)} className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600" aria-label="+">+</button>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {newX ? (
                  <div className="mt-2.5 space-y-2 rounded-xl border border-[#bfe7de] bg-[#f6fbfa] p-2.5">
                    <div className="flex gap-2">
                      <input value={newX.name} onChange={(e) => setNewX({ ...newX, name: e.target.value })} placeholder={t("extraName")} className={`${inputClass} h-9 min-w-0 flex-1 text-[13.5px]`} autoFocus />
                      <span className="relative w-24 shrink-0">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-slate-400">$</span>
                        <input value={newX.price} onChange={(e) => setNewX({ ...newX, price: e.target.value.replace(/[^0-9.]/g, "") })} inputMode="decimal" placeholder="0" className={`${inputClass} h-9 pl-5 text-[13.5px]`} />
                      </span>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-slate-600">
                      <input type="checkbox" checked={newX.save} onChange={(e) => setNewX({ ...newX, save: e.target.checked })} className="h-3.5 w-3.5 accent-[#0f766e]" />
                      {t("saveExtra", { s: nameOf(prices, service) })}
                    </label>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setNewX(null)} className="h-8 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold text-slate-500 hover:bg-white">{t("cancel")}</button>
                      <button type="button" onClick={addExtra} className="h-8 whitespace-nowrap rounded-lg bg-[#0f766e] px-3 text-[13px] font-semibold text-white hover:bg-[#0d6560]">{t("addExtraBtn")}</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => setNewX({ name: "", price: "", save: true })} className="mt-2.5 text-[13px] font-semibold text-[#0f766e] hover:underline">{t("addExtra")}</button>
                )}
              </section>

              {/* Paso 7.6d · Código promocional: el precio es el mismo, el cupón es el detalle para el cliente */}
              <section className={card}>
                <p className="text-[14px] font-semibold text-[#0b1f3a]">{t("promoTitle")}</p>
                <p className="mb-2.5 text-[12.5px] text-slate-500">{t("promoHint")}</p>
                {promo ? (
                  <div className="flex items-center gap-2 rounded-xl border border-[#14a39a] bg-[#f3fbf8] px-3 py-2">
                    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true"><path d="M3 9V6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v3a3 3 0 0 0 0 6v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a3 3 0 0 0 0-6z" fill="#cdeee6" stroke="#0f766e" strokeWidth="1.5" /><path d="M9.5 14.5l5-5" stroke="#e8713a" strokeWidth="1.8" strokeLinecap="round" /><circle cx="9.7" cy="9.7" r="1" fill="#0f766e" /><circle cx="14.3" cy="14.3" r="1" fill="#0f766e" /></svg>
                    <span className="min-w-0 flex-1 truncate text-[13.5px]"><b className="text-[#0f766e]">{promo.code}</b>{promo.name ? <span className="text-slate-500"> · {promo.name}</span> : null}</span>
                    <span className="text-[13px] font-semibold text-[#0f766e]">{promo.discount_type === "percent" ? `${+promo.discount_value}%` : money(promo.discount_value)}</span>
                    <button type="button" onClick={() => { setPromo(null); setPromoCode(""); }} aria-label={t("promoRemove")} className="flex h-6 w-6 items-center justify-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600">✕</button>
                  </div>
                ) : (
                  <>
                    <div className="flex gap-2">
                      <input value={promoCode} onChange={(e) => { setPromoCode(e.target.value.toUpperCase()); setPromoMsg(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); checkPromo(); } }}
                        placeholder={t("promoPh")} aria-label={t("promoTitle")} className={`${inputClass} uppercase`} />
                      <button type="button" onClick={() => checkPromo()} className="h-10 shrink-0 whitespace-nowrap rounded-lg bg-[#0f766e] px-3.5 text-[13.5px] font-semibold text-white hover:bg-[#0c5f59]">{t("promoApply")}</button>
                    </div>
                    <button type="button" onClick={openPromoList} className="mt-2 text-[13px] font-semibold text-[#0f766e] hover:underline">{promoList ? t("promoHide") : t("promoSee")}</button>
                    {promoList && (
                      promoList.length ? (
                        <ul className="mt-2 space-y-1">
                          {promoList.map((c) => (
                            <li key={c.code}>
                              <button type="button" onClick={() => checkPromo(c.code)} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-[13px] hover:border-[#14a39a] hover:bg-[#f3fbf8]">
                                <b className="text-[#0b1f3a]">{c.code}</b><span className="min-w-0 flex-1 truncate text-slate-500">{c.name}</span>
                                <span className="font-semibold text-[#0f766e]">{c.discount_type === "percent" ? `${+c.discount_value}%` : money(c.discount_value)}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : <p className="mt-2 text-[12.5px] text-slate-500">{t("promoNone")} <Link prefetch={false} href="/dashboard/coupons" className="font-semibold text-[#0f766e] hover:underline">{t("promoCreate")}</Link></p>
                    )}
                    {promoMsg && <p role="alert" className="mt-2 text-[12.5px] font-medium text-[#be123c]">{promoMsg}</p>}
                  </>
                )}
              </section>

              <section className={card}>
                <label className="block text-[13px] font-semibold text-slate-700">{t("generalNotes")}
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder={t("generalPh")} className={`${inputClass} mt-1.5 resize-y`} />
                </label>
                <div className="mt-4 space-y-1.5 rounded-xl bg-[#f7f9fa] p-3.5 text-[13.5px]">
                  <p className="mb-1 text-[13px] font-semibold text-slate-700">{t("suggestedQuote")}</p>
                  {calc.lines.map((l, i) => (
                    <div key={i} className={`flex justify-between gap-3 ${i ? "text-slate-600" : ""}`}>
                      <span className="min-w-0 truncate">{l.quantity > 1 ? `${l.name} × ${l.quantity}` : l.name}</span><span className="tabular-nums">{money(l.amount)}</span>
                    </div>
                  ))}
                  {promo && promoOff > 0 && (
                    <div className="flex justify-between gap-3 text-[#0f766e]"><span className="min-w-0 truncate">{t("promoLine", { c: promo.code })}</span><span className="tabular-nums">−{money(promoOff)}</span></div>
                  )}
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-[15.5px] font-semibold text-[#0b1f3a]"><span>{tc("total")}</span><span className="tabular-nums">{money(calc.total - promoOff)}</span></div>
                  {needsSqft && <p className="text-[12.5px] font-medium text-[#b45309]">{tc("needSqft")}</p>}
                  <p className="text-[11.5px] text-slate-500">{t("quoteNote")}</p>
                </div>
              </section>
              {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-[13.5px] font-medium text-red-700 ring-1 ring-red-200">{error}</p>}
            </div>
          </div>
        </div>

        {/* Barra de abajo */}
        <div className="border-t border-slate-200 bg-white px-4 py-3 lg:px-6">
          <div className="flex items-center justify-end gap-2">
            {initial?.quote_id
              ? <Link prefetch={false} href={`/dashboard/quotes/${initial.quote_id}`} className="mr-auto whitespace-nowrap text-[14px] font-semibold text-[#0f766e] hover:underline">{t("seeQuote")}</Link>
              : null}
            <button type="button" onClick={close} className="whitespace-nowrap rounded-xl px-4 py-2.5 text-[14px] font-semibold text-slate-500 hover:bg-slate-100">{t("cancel")}</button>
            <button type="button" onClick={() => save("stay")} disabled={Boolean(busy)} className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-semibold text-[#0b1f3a] hover:border-slate-300 disabled:opacity-50">{busy === "save" ? t("saving") : t("save")}</button>
            <button type="button" onClick={() => save("quote")} disabled={Boolean(busy)} className="whitespace-nowrap rounded-xl bg-[#0f766e] px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-[#0c5f59] disabled:opacity-50">{busy === "quote" ? t("saving") : initial?.quote_id ? t("newQuote") : t("makeQuote")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
