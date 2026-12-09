"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import type { CustomerOption } from "@/lib/sales-server";
import { addrText, tinyDay, type AddressOpt } from "@/lib/construction-projects";
import { money } from "@/lib/finance-period";
import { confirmDelete } from "@/lib/confirm";
import {
  CabinetOrder, DESIGN_COLOR, DESIGN_STATUS, DesignStatus, FULFILLMENT, Fulfillment, Measure, OrderMaterial, MAT_COLS, ORDER_COLS, SPEC_KEYS, STATIONS, STATION_COLOR,
  Specs, Station, dueState, lateDays, materialCost, mid, needsApproval, normalizeMaterial, normalizeOrder, orderCode, r2, stationIndex,
} from "@/lib/cabinet-shop";
import CustomerSelect from "@/components/sales/CustomerSelect";
import SelectMenu from "@/components/ui/SelectMenu";
import SearchSelect from "@/components/ui/SearchSelect";
import MoneyInput from "@/components/ui/MoneyInput";
import DatePicker from "@/components/ui/DatePicker";
import AutoTextarea from "@/components/ui/AutoTextarea";
import { OutlineTag } from "@/components/AppIcons";
import { Toast } from "@/components/sales/SalesBits";
import { SitePhotoStrip } from "@/components/construction/SitePhotos";
import { StationGlyph } from "@/components/construction/ShopBoard";
import { Icon, btn, btnPri, card, fld, lbl } from "@/components/construction/TemplatesWorkspace";
import DesignSendPanel from "@/components/shop/DesignSendPanel";
import { LinkedJob, newJobHref } from "@/lib/construction-jobs";
import LinkedVisits, { CAL_ICON } from "@/components/construction/LinkedVisits";
import OrderExpenses, { type OrderExp } from "@/components/construction/OrderExpenses";

// =====================================================================
// Paso C.9 · Orden de gabinetes (nueva / ver y editar) — pantalla completa, todo en la misma página.
//   General (cliente, dirección, PO, instalación/entrega/recoge, fecha prometida, precio)
//   Estación (barra de pasos + historial) · Medidas (tabla + fotos) · Especificaciones
//   Diseño (estado, planos/fotos, aprobación con firma del cliente) · Material (del Inventario, se descuenta al usarlo)
// =====================================================================

export type InvOption = { id: string; name: string; sku: string | null; unit: string | null; cost_price: number };
type Opt = { id: string; name: string };

function Circles<T extends string>({ values, value, onChange, color, label }: { values: readonly T[]; value: T; onChange: (v: T) => void; color: (v: T) => string; label: (v: T) => string }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {values.map((v) => {
        const on = v === value;
        return (
          <button key={v} type="button" onClick={() => onChange(v)} className="flex items-center gap-2 text-[13.5px] font-semibold text-[#0b1f3a]">
            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 transition-colors" style={{ borderColor: color(v), background: on ? color(v) : "#fff" }}>
              {on && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
            </span>
            {label(v)}
          </button>
        );
      })}
    </div>
  );
}

function SignaturePad({ onChange, hint, clear }: { onChange: (d: string | null) => void; hint: string; clear: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const r = c.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
    c.width = r.width * dpr; c.height = r.height * dpr;
    const ctx = c.getContext("2d")!; ctx.scale(dpr, dpr); ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0b1f3a";
  }, []);
  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  return (
    <div>
      <canvas ref={ref} className="h-36 w-full touch-none rounded-xl border-2 border-dashed border-slate-300 bg-white"
        onPointerDown={(e) => { drawing.current = true; ref.current!.setPointerCapture(e.pointerId); const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.beginPath(); ctx.moveTo(x, y); }}
        onPointerMove={(e) => { if (!drawing.current) return; const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.lineTo(x, y); ctx.stroke(); dirty.current = true; }}
        onPointerUp={() => { drawing.current = false; if (dirty.current) onChange(ref.current!.toDataURL("image/png")); }} />
      <div className="mt-1 flex items-center justify-between text-[12px] text-slate-400">
        <span>{hint}</span>
        <button type="button" className="font-bold text-[#0f766e] hover:underline" onClick={() => { const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); dirty.current = false; onChange(null); }}>{clear}</button>
      </div>
    </div>
  );
}

const SecTitle = ({ n, title, sub, right }: { n: string; title: string; sub?: string; right?: React.ReactNode }) => (
  <div className="flex flex-wrap items-start justify-between gap-2">
    <div className="min-w-0">
      <h2 className="flex items-center gap-2 text-[15px] font-bold text-[#0b1f3a]"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#e9f7f4] text-[11.5px] font-extrabold text-[#0f766e]">{n}</span>{title}</h2>
      {sub && <p className="mt-0.5 text-[12px] text-[#5b6b80]">{sub}</p>}
    </div>
    {right}
  </div>
);

export default function ShopOrderForm({ expenses = [], visits = null, companyId, companyName, order, customers, projects, items, warehouses, materials: initMats, canCost, actor, me, today, initialCustomer }: {
  visits?: LinkedJob[] | null; // Paso C.10: visitas agendadas (medición / instalación-entrega)
  expenses?: OrderExp[]; // Paso C.10b: gastos de la orden (también salen en Gastos de la compañía)
  companyId: string; companyName: string; order: CabinetOrder | null; customers: CustomerOption[]; projects: Opt[]; items: InvOption[]; warehouses: Opt[];
  materials: OrderMaterial[]; canCost: boolean; actor: string; me: string; today: string; initialCustomer: string;
}) {
  const t = useTranslations("cshop");
  const tj = useTranslations("cjobs");
  const router = useRouter();
  const [o, setO] = useState<CabinetOrder>(() => order ?? normalizeOrder({ customer_id: initialCustomer || null, fulfillment: "install", station: "measure" }));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [addresses, setAddresses] = useState<AddressOpt[]>([]);
  const [mats, setMats] = useState<OrderMaterial[]>(initMats);
  const [pickItem, setPickItem] = useState("");
  const [wh, setWh] = useState(warehouses[0]?.id ?? "");
  const [signName, setSignName] = useState("");
  const [sig, setSig] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [inPerson, setInPerson] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 3000); return () => clearTimeout(tm); } }, [toast]);
  const saved = Boolean(order);
  const set = (x: Partial<CabinetOrder>) => { setO((v) => ({ ...v, ...x })); setDirty(true); };
  const setSpec = (k: keyof Specs, v: string) => set({ specs: { ...o.specs, [k]: v } });

  // Direcciones del cliente: la primera llena la dirección si está vacía
  useEffect(() => {
    if (!o.customer_id) { setAddresses([]); return; }
    createClient().from("customer_addresses").select("id, label, street, unit, city, state, zip, is_primary").eq("customer_id", o.customer_id)
      .order("is_primary", { ascending: false }).order("created_at")
      .then(({ data }) => {
        const a = (data ?? []) as AddressOpt[]; setAddresses(a);
        if (a[0]) setO((v) => (v.address ? v : { ...v, address: addrText(a[0]) }));
      });
  }, [o.customer_id]);

  const ctx = { companyId, projectId: "", actor, me, canManage: true, stages: [] as { id: string; name: string }[] };
  const cust = customers.find((c) => c.id === o.customer_id);

  function row() {
    return {
      title: o.title.trim(), customer_id: o.customer_id || null, project_id: o.project_id || null, address: o.address.trim() || null, po_number: o.po_number.trim() || null,
      fulfillment: o.fulfillment, rush: o.rush, promised_date: o.promised_date || null, measure_date: o.measure_date || null, measured_by: o.measured_by.trim() || null,
      measurements: o.measurements.filter((m) => m.area || m.width || m.height || m.depth || m.note), specs: o.specs, design_status: o.design_status,
      design_notes: o.design_notes.trim() || null, price: r2(o.price), notes: o.notes.trim() || null, est_cost: r2(o.est_cost),
    };
  }
  async function save() {
    if (busy) return;
    if (!o.title.trim()) { setToast(t("e.title")); return; }
    if (!o.customer_id) { setToast(t("e.customer")); return; }
    setBusy(true);
    const sb = createClient();
    const res = saved
      ? await sb.from("cabinet_orders").update(row()).eq("id", o.id).select(ORDER_COLS).single()
      : await sb.from("cabinet_orders").insert({ ...row(), company_id: companyId, created_by_name: actor }).select(ORDER_COLS).single();
    setBusy(false);
    if (res.error || !res.data) { setToast(/design_not_approved/.test(res.error?.message ?? "") ? t("e.needDesign") : t("e.save")); return; }
    setDirty(false);
    if (!saved) { router.push(`/dashboard/construction/shop/${res.data.id}?new=1`); router.refresh(); return; }
    setO(normalizeOrder(res.data as Record<string, unknown>, cust?.display_name ?? ""));
    setToast(t("saved"));
    router.refresh();
  }
  async function remove() {
    if (!saved || !(await confirmDelete({ title: t("delQ", { code: orderCode(o.number) }) }))) return;
    const { error } = await createClient().from("cabinet_orders").delete().eq("id", o.id);
    if (error) { setToast(t("e.save")); return; }
    router.push("/dashboard/construction/shop"); router.refresh();
  }

  // ---------- estación ----------
  async function moveTo(s: Station) {
    if (!saved) { set({ station: s }); return; }
    if (s === o.station) return;
    if (needsApproval(s) && o.design_status !== "approved") { setToast(t("e.needDesign")); document.getElementById("design")?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (dirty) await save();
    const sb = createClient();
    const { error } = await sb.rpc("cabinet_order_move", { p_order: o.id, p_station: s, p_by: actor });
    if (error) { setToast(/design_not_approved/.test(error.message) ? t("e.needDesign") : t("e.move")); return; }
    const { data } = await sb.from("cabinet_orders").select(ORDER_COLS).eq("id", o.id).single();
    if (data) setO(normalizeOrder(data as Record<string, unknown>, cust?.display_name ?? ""));
    setToast(t("movedTo", { code: orderCode(o.number), s: stationLabel(s) }));
    router.refresh();
  }
  const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  async function reload() {
    const { data } = await createClient().from("cabinet_orders").select(ORDER_COLS).eq("id", o.id).single();
    if (data) setO(normalizeOrder(data as Record<string, unknown>, cust?.display_name ?? ""));
  }
  // El cliente firmó o pidió cambios desde el enlace: la pantalla se pone al día sola
  useEffect(() => {
    if (!saved || o.design_status === "approved" || !o.design_sent_at) return;
    const iv = setInterval(() => { if (document.visibilityState === "visible" && !dirty) reload(); }, 20000);
    return () => clearInterval(iv);
  }, [saved, o.design_status, o.design_sent_at, dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  const stationLabel = (s: Station) => t(`st.${s === "handoff" ? `handoff_${o.fulfillment}` : s}`);

  // ---------- diseño ----------
  async function approve() {
    if (signName.trim().length < 2) { setToast(t("e.signName")); return; }
    if (!sig) { setToast(t("e.sig")); return; }
    setSigning(true);
    const { data, error } = await createClient().from("cabinet_orders").update({
      ...row(), design_status: "approved", approved_name: signName.trim(), approved_at: new Date().toISOString(), approved_sig: sig, design_signed_via: "in_person",
    }).eq("id", o.id).select(ORDER_COLS).single();
    setSigning(false);
    if (error || !data) { setToast(t("e.save")); return; }
    setO(normalizeOrder(data as Record<string, unknown>, cust?.display_name ?? "")); setDirty(false); setSig(null); setInPerson(false);
    setToast(t("approvedOk"));
    router.refresh();
  }
  async function unapprove() {
    if (needsApproval(o.station)) { setToast(t("e.alreadyCut")); return; }
    const { data, error } = await createClient().from("cabinet_orders").update({ design_status: "changes", approved_name: null, approved_at: null, approved_sig: null, design_signed_via: null })
      .eq("id", o.id).select(ORDER_COLS).single();
    if (error || !data) { setToast(t("e.save")); return; }
    setO(normalizeOrder(data as Record<string, unknown>, cust?.display_name ?? ""));
  }

  // ---------- medidas ----------
  const setM = (id: string, x: Partial<Measure>) => set({ measurements: o.measurements.map((m) => (m.id === id ? { ...m, ...x } : m)) });
  const addM = () => set({ measurements: [...o.measurements, { id: mid(), area: "", width: "", height: "", depth: "", note: "" }] });

  // ---------- material ----------
  async function addMat(itemId: string | null) {
    const it = itemId ? items.find((x) => x.id === itemId) : null;
    const { data, error } = await createClient().from("cabinet_order_materials").insert({
      company_id: companyId, order_id: o.id, item_id: it?.id ?? null, name: it?.name ?? t("newMaterial"), unit: it?.unit ?? null,
      qty: 1, unit_cost: it?.cost_price ?? 0, position: mats.length,
    }).select(MAT_COLS).single();
    setPickItem("");
    if (error || !data) { setToast(t("e.save")); return; }
    setMats([...mats, normalizeMaterial(data as Record<string, unknown>)]);
  }
  async function patchMat(m: OrderMaterial, x: Partial<OrderMaterial>) {
    setMats((v) => v.map((y) => (y.id === m.id ? { ...y, ...x } : y)));
    const { error } = await createClient().from("cabinet_order_materials").update(x).eq("id", m.id);
    if (error) setToast(t("e.save"));
  }
  // Cambios de nombre / cantidad / costo: se ven al instante y se guardan solos al dejar de escribir
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  function editMat(m: OrderMaterial, x: Partial<OrderMaterial>) {
    setMats((v) => v.map((y) => (y.id === m.id ? { ...y, ...x } : y)));
    const k = `${m.id}:${Object.keys(x).join(",")}`;
    clearTimeout(timers.current[k]);
    timers.current[k] = setTimeout(() => {
      const body = "name" in x ? { ...x, name: String(x.name ?? "").trim() || t("newMaterial") } : x;
      createClient().from("cabinet_order_materials").update(body).eq("id", m.id).then(({ error }) => { if (error) setToast(t("e.save")); });
    }, 600);
  }
  async function delMat(m: OrderMaterial) {
    if (!(await confirmDelete({ title: t("delMatQ", { name: m.name }) }))) return;
    const { error } = await createClient().from("cabinet_order_materials").delete().eq("id", m.id);
    if (error) { setToast(t("e.save")); return; }
    setMats(mats.filter((x) => x.id !== m.id));
  }
  async function useMat(m: OrderMaterial) {
    const left = r2(m.qty - m.used_qty);
    if (!m.item_id || left <= 0) return;
    if (!wh) { setToast(t("e.noWarehouse")); return; }
    const sb = createClient();
    const { error } = await sb.rpc("inv_move", { p_company: companyId, p_item: m.item_id, p_kind: "use", p_qty: left, p_from: wh, p_to: null,
      p_reason: t("usedReason", { code: orderCode(o.number) }), p_note: o.title, p_job: null, p_customer: o.customer_id });
    if (error) { setToast(/stock|negative|INSUFFICIENT|check/i.test(error.message) ? t("e.noStock") : t("e.use")); return; }
    await patchMat(m, { used_qty: m.qty });
    setToast(t("usedOk", { n: left, name: m.name }));
  }
  const matCost = materialCost(mats);
  // Paso C.10b: lo gastado de verdad = gastos de la orden (compras con recibo) + material del inventario
  const [expTotal, setExpTotal] = useState(() => r2(expenses.reduce((a, x) => a + x.amount, 0)));
  const spent = r2(expTotal + matCost);
  const profit = r2(o.price - spent);
  const te = useTranslations("oexp");

  const due = dueState(o, today);
  const idx = stationIndex(o.station);
  const designColor = (d: DesignStatus) => ({ gray: "#94a3b8", orange: "#ea580c", red: "#e11d48", green: "#059669" })[DESIGN_COLOR[d]];

  return (
    <section className="px-4 pb-28 pt-5 sm:px-6 lg:px-7">
      <Link prefetch={false} href="/dashboard/construction/shop" className="text-[12.5px] font-bold text-[#0f766e] hover:underline">← {t("title")}</Link>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <h1 className="text-[20px] font-extrabold tracking-tight text-[#0b1f3a]">{saved ? `${orderCode(o.number)} · ${o.title}` : t("newOrder")}</h1>
        {saved && <OutlineTag tone="teal">{stationLabel(o.station)}</OutlineTag>}
        {saved && due === "late" && <OutlineTag tone="red">{t("lateN", { n: lateDays(o, today) })}</OutlineTag>}
        {o.rush && <OutlineTag tone="orange">{t("rush")}</OutlineTag>}
      </div>
      <p className="mt-0.5 text-[13px] text-[#5b6b80]">{saved ? [cust?.display_name, o.po_number ? `PO ${o.po_number}` : "", t(`ful.${o.fulfillment}`)].filter(Boolean).join(" · ") : t("newSub")}</p>

      {/* Estación: barra de pasos (toca una para mover la orden) */}
      {saved && (
        <div className={`${card} mt-4 p-4 sm:p-5`}>
          <SecTitle n="•" title={t("stationTitle")} sub={t("stationSub")} />
          <div className="bp-scroll mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {STATIONS.map((s, i) => {
              const on = s === o.station; const past = i < idx;
              const locked = needsApproval(s) && o.design_status !== "approved";
              return (
                <button key={s} type="button" onClick={() => moveTo(s)} title={locked ? t("e.needDesign") : stationLabel(s)}
                  className={`flex min-w-[7.2rem] flex-1 flex-col items-center gap-1 rounded-xl border-[1.5px] px-2 py-2 text-center transition hover:-translate-y-0.5 ${on ? "bg-white shadow-[0_8px_18px_rgba(15,40,60,0.08)]" : "border-[#e3e9ec] bg-white"} ${locked ? "opacity-55" : ""}`}
                  style={on ? { borderColor: STATION_COLOR[s] } : undefined}>
                  <StationGlyph s={s} size={34} active={on || past} />
                  <span className={`text-[11.5px] font-bold leading-tight ${on ? "" : past ? "text-[#0b1f3a]" : "text-[#94a3b8]"}`} style={on ? { color: STATION_COLOR[s] } : undefined}>{stationLabel(s)}</span>
                  <span className="h-1 w-full rounded-full" style={{ background: past || on ? STATION_COLOR[s] : "#eef2f4" }} />
                </button>
              );
            })}
          </div>
          {o.station_log.length > 0 && (
            <div className="mt-3 flex flex-col">
              {[...o.station_log].reverse().slice(0, 6).map((l, i) => (
                <div key={i} className="flex items-center gap-2 border-t border-[#eef2f4] py-1.5 text-[12px] text-[#5b6b80]">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: STATION_COLOR[l.s] }} />
                  <span className="min-w-0 flex-1 truncate"><b className="text-[#0b1f3a]">{stationLabel(l.s)}</b>{l.by ? ` · ${l.by}` : ""}</span>
                  <span className="shrink-0">{l.at ? new Date(l.at).toLocaleString(undefined, { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Paso C.10: visitas en la casa del cliente (se agendan en Trabajos) */}
      {saved && visits && (
        <div id="visits" className={`${card} mt-4 scroll-mt-4 p-4 sm:p-5`}>
          <SecTitle n="•" title={tj("orderVisits")} sub={tj("orderVisitsSub")}
            right={<div className="flex flex-wrap gap-2">
              <Link prefetch={false} href={newJobHref({ cabinet: o.id, visit: "measure" })} className={btn}><Icon d={CAL_ICON} />{tj("scheduleMeasure")}</Link>
              <Link prefetch={false} href={newJobHref({ cabinet: o.id, visit: "install" })} className={btnPri}><Icon d={CAL_ICON} />{o.fulfillment === "install" ? tj("scheduleInstall") : tj("scheduleDelivery")}</Link>
            </div>} />
          <div className="mt-2"><LinkedVisits jobs={visits} showKind empty={tj("noOrderVisits")} /></div>
        </div>
      )}

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* 1 · General */}
        <div className={`${card} p-4 sm:p-5`}>
          <SecTitle n="1" title={t("general")} />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("customer")}</span>
              <CustomerSelect value={o.customer_id ?? ""} customers={customers} onChange={(v) => set({ customer_id: v || null, address: "" })} /></div>
            <label className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("orderTitle")}</span>
              <input className={fld} value={o.title} placeholder={t("titlePh")} onChange={(e) => set({ title: e.target.value })} /></label>
            <div className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("address")}</span>
              {addresses.length > 1 && <div className="mb-1.5"><SelectMenu value="" onChange={(v) => { const a = addresses.find((x) => x.id === v); if (a) set({ address: addrText(a) }); }}
                ariaLabel={t("address")} placeholder={t("pickAddress")} options={addresses.map((a) => ({ value: a.id, label: `${a.label ? `${a.label} · ` : ""}${addrText(a)}` }))} /></div>}
              <input className={fld} value={o.address} placeholder={t("addressPh")} onChange={(e) => set({ address: e.target.value })} /></div>
            <div className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-2 block`}>{t("fulfillment")}</span>
              <Circles<Fulfillment> values={FULFILLMENT} value={o.fulfillment} onChange={(v) => set({ fulfillment: v })} color={() => "#0f766e"} label={(v) => t(`ful.${v}`)} /></div>
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("promised")}</span><DatePicker value={o.promised_date ?? ""} onChange={(v) => set({ promised_date: v || null })} /></div>
            <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("po")}</span>
              <input className={fld} value={o.po_number} placeholder={t("poPh")} onChange={(e) => set({ po_number: e.target.value })} /></label>
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("price")}</span><MoneyInput value={o.price} onChange={(v) => set({ price: v })} ariaLabel={t("price")} /></div>
            {projects.length > 0 && <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("project")}</span>
              <SelectMenu value={o.project_id ?? ""} onChange={(v) => set({ project_id: v || null })} ariaLabel={t("project")}
                options={[{ value: "", label: t("noProject") }, ...projects.map((p) => ({ value: p.id, label: p.name }))]} /></div>}
            <div className="min-w-0 sm:col-span-2">
              <button type="button" onClick={() => set({ rush: !o.rush })} className="flex items-center gap-2 text-[13.5px] font-semibold text-[#0b1f3a]">
                <span className="flex h-5 w-5 items-center justify-center rounded-md border-2 transition-colors" style={{ borderColor: "#ea580c", background: o.rush ? "#ea580c" : "#fff" }}>
                  {o.rush && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                </span>{t("rushLabel")}
              </button>
            </div>
            <label className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("notes")}</span>
              <AutoTextarea minRows={2} className={`${fld} h-auto py-2`} value={o.notes} onChange={(v) => set({ notes: v })} ariaLabel={t("notes")} /></label>
          </div>
        </div>

        {/* 2 · Especificaciones */}
        <div className={`${card} p-4 sm:p-5`}>
          <SecTitle n="2" title={t("specsTitle")} sub={t("specsSub")} />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {SPEC_KEYS.map((k) => (
              <label key={k} className="min-w-0"><span className={`${lbl} mb-1 block`}>{t(`spec.${k}`)}</span>
                <input className={fld} value={o.specs[k]} placeholder={t(`specPh.${k}`)} onChange={(e) => setSpec(k, e.target.value)} /></label>
            ))}
          </div>
        </div>

        {/* Paso C.10b · Costos y gastos de la orden */}
        <div id="costs" className={`${card} scroll-mt-4 p-4 sm:p-5 xl:col-span-2`}>
          <SecTitle n="$" title={te("costTitle")} sub={te("costSub")} />
          <div className={`mt-3 grid gap-3 ${canCost ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            <div className="rounded-xl bg-[#f6f9fa] px-3.5 py-3"><span className="block text-[11.5px] font-semibold text-[#5b6b80]">{t("price")}</span>
              <b className="block text-[18px] text-[#0b1f3a]">{money(o.price)}</b><span className="text-[11px] text-[#94a3b8]">{te("priceHint")}</span></div>
            <div className="rounded-xl bg-[#f6f9fa] px-3.5 py-3"><span className="mb-1 block text-[11.5px] font-semibold text-[#5b6b80]">{te("budget")}</span>
              <MoneyInput value={o.est_cost} onChange={(v) => set({ est_cost: v })} ariaLabel={te("budget")} /></div>
            <div className="rounded-xl bg-[#f6f9fa] px-3.5 py-3"><span className="block text-[11.5px] font-semibold text-[#5b6b80]">{te("spent")}</span>
              <b className="block text-[18px] text-[#be123c]">{money(spent)}</b>
              <span className="text-[11px] text-[#94a3b8]">{te("spentSplit", { a: money(expTotal), b: money(matCost) })}</span></div>
            {canCost && <div className="rounded-xl bg-[#f6f9fa] px-3.5 py-3"><span className="block text-[11.5px] font-semibold text-[#5b6b80]">{t("profit")}</span>
              <b className={`block text-[18px] ${profit >= 0 ? "text-[#059669]" : "text-[#be123c]"}`}>{money(profit)}</b>
              {o.price > 0 && <span className="text-[11px] text-[#94a3b8]">{Math.round((profit / o.price) * 100)}%</span>}</div>}
          </div>
          {o.est_cost > 0 && (
            <div className="mt-3">
              <div className="h-2 overflow-hidden rounded-full bg-[#edf1f3]"><div className="h-2 rounded-full transition-[width] duration-500" style={{ width: `${Math.min(100, (spent / o.est_cost) * 100)}%`, background: spent > o.est_cost ? "#e11d48" : "#0f766e" }} /></div>
              <p className={`mt-1 text-[12px] font-semibold ${spent > o.est_cost ? "text-[#be123c]" : "text-[#5b6b80]"}`}>
                {spent > o.est_cost ? te("over", { amount: money(spent - o.est_cost) }) : te("left", { amount: money(o.est_cost - spent), pct: Math.round((spent / o.est_cost) * 100) })}</p>
            </div>
          )}
          <h3 className="mt-4 text-[13.5px] font-bold text-[#0b1f3a]">{te("listTitle")}</h3>
          <div className="mt-2">
            {saved ? <OrderExpenses companyId={companyId} target={{ col: "cabinet_order_id", id: o.id }} customerId={o.customer_id} reference={orderCode(o.number)} actor={actor} initial={expenses} onTotal={setExpTotal} />
              : <p className="rounded-xl bg-[#f8fafb] px-3 py-2.5 text-[12.5px] text-[#5b6b80]">{te("saveFirst")}</p>}
          </div>
        </div>

        {/* 3 · Medidas */}
        <div className={`${card} p-4 sm:p-5`}>
          <SecTitle n="3" title={t("measureTitle")} sub={t("measureSub")} />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("measureDate")}</span><DatePicker value={o.measure_date ?? ""} onChange={(v) => set({ measure_date: v || null })} /></div>
            <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("measuredBy")}</span>
              <input className={fld} value={o.measured_by} onChange={(e) => set({ measured_by: e.target.value })} /></label>
          </div>
          <div className="mt-3 flex flex-col gap-2">
            {o.measurements.length > 0 && (
              <div className="hidden grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,0.7fr))_2rem] gap-2 px-1 sm:grid">
                {["area", "width", "height", "depth"].map((k) => <span key={k} className={lbl}>{t(`m.${k}`)}</span>)}<span />
              </div>
            )}
            {o.measurements.map((m) => (
              <div key={m.id} className="rounded-xl border border-[#eef2f4] p-2 sm:border-0 sm:p-0">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,0.7fr))_2rem]">
                  <input className={`${fld} col-span-3 sm:col-span-1`} value={m.area} placeholder={t("m.areaPh")} aria-label={t("m.area")} onChange={(e) => setM(m.id, { area: e.target.value })} />
                  {(["width", "height", "depth"] as const).map((k) => (
                    <input key={k} className={fld} inputMode="decimal" value={m[k]} placeholder={t(`m.${k}`)} aria-label={t(`m.${k}`)} onChange={(e) => setM(m.id, { [k]: e.target.value })} />
                  ))}
                  <button type="button" aria-label={t("delete")} onClick={() => set({ measurements: o.measurements.filter((x) => x.id !== m.id) })}
                    className="hidden h-10 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-[#fff1f2] hover:text-[#be123c] sm:flex"><Icon d="M6 6l12 12M18 6 6 18" /></button>
                </div>
                <input className={`${fld} mt-1.5`} value={m.note} placeholder={t("m.notePh")} aria-label={t("m.note")} onChange={(e) => setM(m.id, { note: e.target.value })} />
                <button type="button" onClick={() => set({ measurements: o.measurements.filter((x) => x.id !== m.id) })} className="mt-1 text-[12px] font-semibold text-slate-400 hover:text-[#be123c] sm:hidden">{t("delete")}</button>
              </div>
            ))}
            <button type="button" onClick={addM} className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#cfdde3] py-2.5 text-[13px] font-bold text-[#0f766e] transition-colors hover:border-[#14a39a] hover:bg-[#f3fbf8]">
              <Icon d="M12 5v14M5 12h14" />{t("addMeasure")}</button>
          </div>
          <div className="mt-3"><span className={`${lbl} mb-2 block`}>{t("measurePhotos")}</span>
            {saved ? <SitePhotoStrip ctx={ctx} filter={{ col: "cabinet_order_id", id: o.id, shopKind: "measure" }} defaults={{ orderId: o.id, shopKind: "measure" }} onToast={setToast} />
              : <p className="rounded-xl bg-[#f8fafb] px-3 py-2.5 text-[12.5px] text-[#5b6b80]">{t("saveForPhotos")}</p>}</div>
        </div>

        {/* 4 · Diseño y aprobación */}
        <div id="design" className={`${card} scroll-mt-4 p-4 sm:p-5`}>
          <SecTitle n="4" title={t("designTitle")} sub={t("designSub")}
            right={<OutlineTag tone={DESIGN_COLOR[o.design_status]}>{t(`ds.${o.design_status}`)}</OutlineTag>} />
          {o.design_status !== "approved" && (
            <div className="mt-3"><Circles<DesignStatus> values={DESIGN_STATUS.filter((d) => d !== "approved")} value={o.design_status} onChange={(v) => set({ design_status: v })} color={designColor} label={(v) => t(`ds.${v}`)} /></div>
          )}
          <label className="mt-3 block"><span className={`${lbl} mb-1 block`}>{t("designNotes")}</span>
            <AutoTextarea minRows={2} className={`${fld} h-auto py-2`} value={o.design_notes} onChange={(v) => set({ design_notes: v })} ariaLabel={t("designNotes")} /></label>
          <div className="mt-3"><span className={`${lbl} mb-2 block`}>{t("designFiles")}</span>
            {saved ? <SitePhotoStrip ctx={ctx} filter={{ col: "cabinet_order_id", id: o.id, shopKind: "design" }} defaults={{ orderId: o.id, shopKind: "design" }} onToast={setToast} />
              : <p className="rounded-xl bg-[#f8fafb] px-3 py-2.5 text-[12.5px] text-[#5b6b80]">{t("saveForPhotos")}</p>}</div>

          {saved && o.design_status === "approved" && (
            <div className="mt-4 rounded-xl border border-[#cdebe1] bg-[#f6fcfa] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] text-[#0b1f3a]"><b>{t("approvedBy", { name: o.approved_name })}</b>{o.approved_at ? ` · ${when(o.approved_at)}` : ""}
                  {o.design_signed_via && <span className="ml-1.5 align-middle"><OutlineTag tone="green">{t(o.design_signed_via === "link" ? "viaLink" : "viaPerson")}</OutlineTag></span>}</span>
                {!needsApproval(o.station) && <button type="button" onClick={unapprove} className="text-[12px] font-semibold text-slate-400 hover:text-[#be123c]">{t("unapprove")}</button>}
              </div>
              {o.approved_sig && <img src={o.approved_sig} alt={t("signature")} className="mt-2 h-20 w-auto rounded-lg border border-[#e3e9ec] bg-white p-1" />}
            </div>
          )}
          {saved && o.design_status !== "approved" && (
            <>
              {/* Lo que pidió cambiar el cliente desde el enlace */}
              {o.design_status === "changes" && o.design_change_note && (
                <div className="mt-4 rounded-xl border border-[#fecdd3] bg-[#fff7f8] px-3 py-2.5 text-[13px] text-[#0b1f3a]">
                  <b className="text-[#be123c]">{t("custChanges")}</b>{o.design_change_at ? <span className="text-[#5b6b80]"> · {when(o.design_change_at)}</span> : null}
                  <p className="mt-0.5 whitespace-pre-line">{o.design_change_note}</p>
                </div>
              )}
              {/* Estado del envío */}
              {o.design_sent_at && (
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-[#f6f9fa] px-3 py-2 text-[12.5px] text-[#5b6b80]">
                  <span><b className="text-[#0b1f3a]">{t("sentOn", { d: when(o.design_sent_at) })}</b>{o.design_sent_to ? ` · ${o.design_sent_to}` : ""}</span>
                  {o.design_viewed_at ? <OutlineTag tone="teal">{t("viewedOn", { d: when(o.design_viewed_at) })}</OutlineTag> : <OutlineTag tone="gray">{t("notViewed")}</OutlineTag>}
                </div>
              )}
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={async () => { if (dirty) await save(); setSendOpen(true); }} className="flex items-center gap-3 rounded-xl border-2 border-[#14a39a] bg-white px-3.5 py-3 text-left transition hover:-translate-y-0.5 hover:bg-[#f3fbf8]">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-gradient-to-br from-[#14a39a]/25 to-[#14a39a]/5 text-[#0f766e]"><Icon d="M4 12 20 4l-4 16-4-6.5zM12 13.5 20 4" className="h-5 w-5" /></span>
                  <span className="min-w-0"><b className="block text-[13.5px] text-[#0b1f3a]">{o.design_sent_at ? t("resend") : t("sendToCustomer")}</b><span className="block text-[11.5px] leading-snug text-[#5b6b80]">{t("sendToCustomerSub")}</span></span>
                </button>
                <button type="button" onClick={() => setInPerson((v) => !v)} className={`flex items-center gap-3 rounded-xl border-2 bg-white px-3.5 py-3 text-left transition hover:-translate-y-0.5 hover:bg-[#f3fbf8] ${inPerson ? "border-[#14a39a]" : "border-[#e3e9ec]"}`}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-gradient-to-br from-[#7c3aed]/20 to-[#7c3aed]/5 text-[#6d28d9]"><Icon d="M3 21c3-1 5-4 7-4s1 3 3 3 3-2 5-2M14.5 4.5l5 5L9 20H4v-5z" className="h-5 w-5" /></span>
                  <span className="min-w-0"><b className="block text-[13.5px] text-[#0b1f3a]">{t("signInPerson")}</b><span className="block text-[11.5px] leading-snug text-[#5b6b80]">{t("signInPersonSub")}</span></span>
                </button>
              </div>
              {inPerson && (
                <div className="mt-3 rounded-xl border-2 border-[#14a39a] p-3">
                  <b className="text-[13.5px] text-[#0b1f3a]">{t("approveTitle")}</b>
                  <p className="mt-0.5 text-[12px] text-[#5b6b80]">{t("approveText")}</p>
                  <label className="mt-2 block"><span className={`${lbl} mb-1 block`}>{t("signName")}</span>
                    <input className={fld} value={signName} placeholder={cust?.display_name ?? ""} onChange={(e) => setSignName(e.target.value)} /></label>
                  <div className="mt-2"><SignaturePad onChange={setSig} hint={t("signHere")} clear={t("clear")} /></div>
                  <div className="mt-2 flex justify-end gap-2">
                    <button type="button" className={btn} onClick={() => setInPerson(false)}>{t("cancel")}</button>
                    <button type="button" className={btnPri} disabled={signing} onClick={approve}><Icon d="m5 12 5 5 9-10" />{signing ? t("saving") : t("approveBtn")}</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* 5 · Material */}
        <div className={`${card} p-4 sm:p-5 xl:col-span-2`}>
          <SecTitle n="5" title={t("matTitle")} sub={t("matSub")}
            right={saved && mats.length > 0 ? <span className="text-[13px] font-bold text-[#be123c]">{money(matCost)}</span> : undefined} />
          {!saved ? <p className="mt-3 rounded-xl bg-[#f8fafb] px-3 py-2.5 text-[12.5px] text-[#5b6b80]">{t("saveForMat")}</p> : (
            <>
              <div className="mt-3 flex flex-col">
                {mats.map((m) => {
                  const left = r2(m.qty - m.used_qty);
                  return (
                    <div key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-[#eef2f4] py-2.5 sm:grid-cols-[minmax(0,1.6fr)_6rem_8rem_7rem_auto]">
                      <div className="min-w-0">
                        {m.item_id ? <b className="block truncate text-[13.5px] text-[#0b1f3a]">{m.name}</b>
                          : <input className={`${fld} h-9`} value={m.name} aria-label={t("matName")} onChange={(e) => editMat(m, { name: e.target.value })} />}
                        <span className="block text-[11.5px] text-[#5b6b80]">{m.item_id ? (m.used_qty >= m.qty && m.qty > 0 ? t("allUsed") : m.used_qty > 0 ? t("usedOf", { n: m.used_qty, m: m.qty }) : t("fromInventory")) : t("manual")}</span>
                      </div>
                      <input className={`${fld} h-9 text-right`} type="number" min={0} step="any" inputMode="decimal" aria-label={t("qty")} value={m.qty || ""} placeholder="0"
                        onChange={(e) => editMat(m, { qty: Math.max(0, Number(e.target.value) || 0) })} />
                      <div className="hidden sm:block"><MoneyInput value={m.unit_cost} onChange={(v) => editMat(m, { unit_cost: v })} ariaLabel={t("unitCost")} /></div>
                      <span className="hidden text-right text-[13px] font-bold text-[#be123c] sm:block">{money(m.qty * m.unit_cost)}</span>
                      <div className="col-span-2 flex items-center justify-end gap-1.5 sm:col-span-1">
                        {m.item_id && left > 0 && <button type="button" className={btn} onClick={() => useMat(m)}><Icon d="M12 3 20 7.5v9L12 21l-8-4.5v-9zM9 12h6" />{t("useBtn", { n: left })}</button>}
                        <button type="button" aria-label={t("delete")} onClick={() => delMat(m)} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></button>
                      </div>
                    </div>
                  );
                })}
                {mats.length === 0 && <p className="text-[13px] text-[#94a3b8]">{t("matEmpty")}</p>}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                <SearchSelect value={pickItem} onChange={(v) => { if (v) addMat(v); }} ariaLabel={t("addFromInv")} placeholder={items.length ? t("addFromInv") : t("noInvItems")}
                  options={items.map((x) => ({ value: x.id, label: x.name, hint: x.sku ?? undefined, search: `${x.sku ?? ""}` }))} />
                <button type="button" className={btn} onClick={() => addMat(null)}><Icon d="M12 5v14M5 12h14" />{t("addManual")}</button>
                {warehouses.length > 1 && <div className="w-full sm:w-52"><SelectMenu value={wh} onChange={setWh} ariaLabel={t("warehouse")} options={warehouses.map((w) => ({ value: w.id, label: t("takeFrom", { name: w.name }) }))} /></div>}
              </div>
              {mats.some((m) => !m.item_id) && <p className="mt-2 text-[11.5px] text-[#94a3b8]">{t("manualHint")}</p>}
            </>
          )}
        </div>

        {/* 6 · Fotos del avance en el taller */}
        {saved && (
          <div className={`${card} p-4 sm:p-5 xl:col-span-2`}>
            <SecTitle n="6" title={t("progressPhotos")} sub={t("progressSub")} />
            <div className="mt-3"><SitePhotoStrip ctx={ctx} filter={{ col: "cabinet_order_id", id: o.id, shopKind: "progress" }} defaults={{ orderId: o.id, shopKind: "progress" }} onToast={setToast} /></div>
          </div>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#dfe7ee] bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(15,40,60,0.06)] backdrop-blur lg:left-64">
        <div className="flex items-center justify-end gap-2">
          {saved && <button type="button" onClick={remove} className="mr-auto text-[12.5px] font-semibold text-slate-400 transition-colors hover:text-[#be123c]">{t("deleteOrder")}</button>}
          {saved && o.promised_date && <span className="mr-auto hidden text-[12px] text-[#5b6b80] sm:inline">{t("dueOn", { d: tinyDay(o.promised_date) })}</span>}
          <Link prefetch={false} href="/dashboard/construction/shop" className={btn}>{saved ? t("close") : t("cancel")}</Link>
          {(!saved || dirty) && <button type="button" className={btnPri} disabled={busy} onClick={save}><Icon d="M5 12.5 10 17 19 7.5" />{busy ? t("saving") : saved ? t("save") : t("create")}</button>}
        </div>
      </div>
      {sendOpen && saved && (
        <DesignSendPanel orderId={o.id} customerId={o.customer_id} customer={cust?.display_name ?? ""} company={companyName} code={orderCode(o.number)} title={o.title}
          hasPrice={o.price > 0} showPrice={o.design_show_price} onClose={() => setSendOpen(false)}
          onDone={(m) => { setSendOpen(false); setToast(m); reload(); router.refresh(); }} />
      )}
      <Toast text={toast} />
    </section>
  );
}
