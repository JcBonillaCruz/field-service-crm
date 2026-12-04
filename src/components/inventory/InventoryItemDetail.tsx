"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { bustCache } from "@/lib/cache-client";
import { confirmDelete } from "@/lib/confirm";
import { CloseButton, ICONS, MoreMenu, PencilButton, Tabs } from "@/components/catalog/DetailBits";
import { useSwipe } from "@/components/ui/useSwipe";
import { Toast } from "@/components/sales/SalesBits";
import StockModal from "@/components/inventory/StockModal";
import Link from "next/link";
import { BarcodeSvg, QrSvg, downloadBarcodePng } from "@/components/inventory/Barcode";
import ExtraCodes from "@/components/inventory/ExtraCodes";
import ItemBuying from "@/components/inventory/purchasing/ItemBuying";
import {
  InvCategory, InvItem, InvLocation, InvMovement, InvPhoto, InvStock, STATUS_META,
  invError, pingAlerts, qtyFmt, statusOf, stockSpot,
} from "@/lib/inventory";
import { useTranslations } from "next-intl";
import { useInvTx } from "@/i18n/useInvTx";

const TABS = ["Overview", "History"];

// Ficha del producto (panel derecho de la vista dividida; en celular, pantalla completa)
export default function InventoryItemDetail({ companyId, item, stock, locations, categories, photos, justCreated = false, barcodes = [], buying }: {
  barcodes?: { id: string; code: string; label: string | null }[]; buying?: { purchase_unit: string | null; units_per_purchase: number };
  justCreated?: boolean; companyId: string; item: InvItem; stock: InvStock[]; locations: InvLocation[]; categories: InvCategory[]; photos: InvPhoto[];
}) {
  const t = useTranslations("invDetail");
  const tc = useTranslations("common");
  const ix = useInvTx();
  const usd = ix.money;
  const router = useRouter();
  const pics = photos;
  const rows = stock;
  const [tab, setTab] = useState("Overview");
  const ti = TABS.indexOf(tab);
  const swipe = useSwipe(() => ti > 0 && setTab(TABS[ti - 1]), () => ti < TABS.length - 1 && setTab(TABS[ti + 1]));
  const [main, setMain] = useState(0);
  const [moves, setMoves] = useState<InvMovement[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [editMin, setEditMin] = useState<string | null>(null);
  const [minVal, setMinVal] = useState("");
  // Paso 7.6h: lugar exacto (pasillo · anaquel · casilla) de la parte en cada bodega/van
  const [editSpot, setEditSpot] = useState<string | null>(null);
  const [spot, setSpot] = useState({ a: "", s: "", b: "" });
  const [msg, setMsg] = useState("");
  const [toast, setToast] = useState("");
  const [version, setVersion] = useState(0);
  // Paso 6.21: ventana emergente de stock (agregar / quitar / contar)
  const [adj, setAdj] = useState<{ mode: "add" | "remove" | "set"; loc?: string } | null>(null);
  const total = rows.reduce((s, r) => s + Number(r.qty), 0);
  const status = statusOf(rows);
  const meta = { ...STATUS_META[status], label: ix.status(status) };
  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name ?? "—";
  const qtyAt = (id: string) => Number(rows.find((r) => r.location_id === id)?.qty ?? 0);
  const minAt = (id: string) => Number(rows.find((r) => r.location_id === id)?.min_qty ?? 0);
  const rowAt = (id: string) => rows.find((r) => r.location_id === id);
  useEffect(() => { if (main >= pics.length) setMain(0); }, [pics.length, main]);

  // Historial: se vuelve a leer cada vez que cambia el stock
  useEffect(() => {
    let alive = true;
    createClient().from("inventory_movements").select("id, item_id, kind, qty, from_location, to_location, reason, note, actor_name, created_at")
      .eq("item_id", item.id).order("created_at", { ascending: false }).limit(60)
      .then(({ data }) => { if (alive) setMoves((data ?? []) as InvMovement[]); });
    return () => { alive = false; };
  }, [item.id, version]);

  const onChanged = (text: string, ok: boolean) => {
    setToast(text); setTimeout(() => setToast(""), 2400);
    if (ok) { setVersion((v) => v + 1); router.refresh(); }
  };

  async function saveMin(loc: string) {
    const v = Number(minVal || 0);
    if (Number.isNaN(v) || v < 0) return setMsg(t("ePositive"));
    const { error } = await createClient().rpc("inv_set_min", { p_company: companyId, p_item: item.id, p_location: loc, p_min: v });
    if (error) return setMsg(ix.err(invError(error)));
    setEditMin(null); setMsg(""); pingAlerts();
    onChanged(t("minUpdated"), true);
  }

  async function saveSpot(loc: string) {
    const { error } = await createClient().rpc("inv_set_spot", { p_company: companyId, p_item: item.id, p_location: loc, p_aisle: spot.a, p_shelf: spot.s, p_bin: spot.b });
    if (error) return setMsg(/inv_set_spot|function/i.test(error.message) ? t("eSpotSql") : t("eSpot"));
    setEditSpot(null); setMsg("");
    onChanged(t("spotSaved"), true);
  }

  async function remove() {
    if (!(await confirmDelete({
      title: t("delQ", { name: item.name }),
      message: t("delMsg"),
      download: { filename: item.name, data: { item, stock: rows, photos: pics, movements: moves } },
    }))) return;
    const supabase = createClient();
    const { error } = await supabase.from("items").delete().eq("id", item.id);
    if (error) return setMsg(t("eDel"));
    if (pics.length) await supabase.storage.from("item-images").remove(pics.map((p) => p.path));
    await bustCache("catalog");
    router.replace("/dashboard/inventory");
    router.refresh();
  }

  const kindIcon: Record<string, [string, string]> = {
    receive: ["M12 4v12M6 10l6 6 6-6M5 20h14", "bg-[#e7f6f1] text-[#0f766e]"],
    transfer: ["M4 8h13l-3-3M20 16H7l3 3", "bg-[#eef6ff] text-[#2563eb]"],
    use: ["M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-2.5z", "bg-[#fff4ec] text-[#ea580c]"],
    return: ["M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3", "bg-[#f1ebff] text-[#7c3aed]"],
    adjust: ["M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1M15 5v4M9 10v4M17 15v4", "bg-slate-100 text-slate-600"],
    count: ["M9 5h6M9 3h6v4H9zM6 5H5v16h14V5h-1M9 13l2 2 4-4", "bg-[#fff7e6] text-[#b45309]"],
  };
  const sign = (m: InvMovement) => (m.kind === "transfer" || m.kind === "return" ? "" : m.to_location ? "+" : "−");

  // ===== Paso 6.21: bloque de stock (tarjeta grande + ubicaciones + números) =====
  const actBtn = "group/a inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 text-[15px] font-semibold transition-all duration-150 active:scale-[0.97]";
  const stockBlock = (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,40,60,0.04)]">
        <div className="relative flex items-end justify-between gap-3 bg-gradient-to-br from-white to-[#f3fbf8] px-5 pb-4 pt-5">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-400">{t("onHand")}</p>
            <p className="mt-1 flex items-baseline gap-2">
              <span className={`text-[26px] font-semibold leading-none tabular-nums ${total <= 0 ? "text-[#be123c]" : "text-[#0b1f3a]"}`}>{qtyFmt(total)}</span>
              <span className="text-[16px] text-slate-500">{item.unit ?? ""}</span>
            </p>
            <p className="mt-2 text-[13px] text-slate-500">{t("stockLine", { value: usd(total * item.cost_price), n: rows.filter((r) => Number(r.qty) > 0).length })}</p>
          </div>
          <span className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ring-1 ${meta.badge}`}><span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />{meta.label}</span>
        </div>
        <div className="flex gap-2 border-t border-slate-100 bg-white p-3">
          <button type="button" onClick={() => setAdj({ mode: "remove" })}
            className={`${actBtn} border border-slate-200 bg-white text-[#be123c] hover:border-[#fda4af] hover:bg-[#fff1f2]`}>
            <svg viewBox="0 0 20 20" className="h-4 w-4 transition-transform duration-150 group-hover/a:scale-125" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 10h10" /></svg>{t("actRemove")}
          </button>
          <button type="button" onClick={() => setAdj({ mode: "set" })}
            className={`${actBtn} border border-slate-200 bg-white text-[#1d4ed8] hover:border-[#bfdbfe] hover:bg-[#eff6ff]`}>
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] transition-transform duration-150 group-hover/a:-rotate-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5h6M9 3h6v4H9zM6 5H5v16h14V5h-1M9 13l2 2 4-4" /></svg>{t("actCount")}
          </button>
          <button type="button" onClick={() => setAdj({ mode: "add" })}
            className={`${actBtn} bg-[#0f766e] text-white shadow-sm shadow-[#0f766e]/25 hover:bg-[#0c5f59]`}>
            <svg viewBox="0 0 20 20" className="h-4 w-4 transition-transform duration-200 group-hover/a:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>{t("actAdd")}
          </button>
        </div>
      </div>

      <div>
        <p className="mb-2 px-1 text-[15px] font-semibold text-[#0b1f3a]">{t("byLocation")}</p>
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {locations.map((l) => {
            const q = qtyAt(l.id), m = minAt(l.id), low = m > 0 && q <= m;
            return (
              <li key={l.id} className="group/l flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[#f8fbfa]">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${l.kind === "van" ? "bg-[#fff4ec] text-[#ea580c]" : "bg-[#e9f7f4] text-[#0f766e]"}`}>
                  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d={l.kind === "van" ? "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.8 1.8 0 1 0 0-3.6A1.8 1.8 0 0 0 7 19zM17 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z" : "M3 10.5 12 4l9 6.5V20H3zM8 20v-6h8v6M8 17h8"} />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14.5px] font-medium text-slate-800">{l.name}</p>
                  {editMin === l.id ? (
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="text-[12.5px] text-slate-500">{t("alertAt")}</span>
                      <input autoFocus value={minVal} inputMode="decimal" onChange={(e) => setMinVal(e.target.value.replace(/[^0-9.]/g, ""))}
                        onKeyDown={(e) => { if (e.key === "Enter") saveMin(l.id); if (e.key === "Escape") setEditMin(null); }}
                        className="h-7 w-16 rounded-md border border-slate-200 px-2 text-[13px] tabular-nums focus:border-[#0f766e] focus:outline-none" />
                      <button type="button" onClick={() => saveMin(l.id)} className="rounded-md bg-[#0f766e] px-2 py-1 text-[12px] font-semibold text-white hover:bg-[#0c5f59]">{tc("save")}</button>
                      <button type="button" onClick={() => setEditMin(null)} className="px-1 text-[12px] text-slate-500 hover:text-slate-700">{tc("cancel")}</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => { setEditMin(l.id); setMinVal(m ? String(m) : ""); }}
                      className="group/min mt-0.5 flex items-center gap-1 text-[12.5px] text-slate-500 hover:text-[#0f766e]">
                      {m > 0 ? t("minAt", { n: qtyFmt(m) }) : t("setMin")}
                      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 transition-transform group-hover/min:-rotate-12 group-hover/min:scale-110" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M13.5 3.5l3 3L7 16H4v-3z" /></svg>
                    </button>
                  )}
                  {editSpot === l.id ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {(["a", "s", "b"] as const).map((k) => (
                        <input key={k} autoFocus={k === "a"} value={spot[k]} maxLength={40} placeholder={t(k === "a" ? "spotAisle" : k === "s" ? "spotShelf" : "spotBin")}
                          onChange={(e) => setSpot((p) => ({ ...p, [k]: e.target.value }))}
                          onKeyDown={(e) => { if (e.key === "Enter") saveSpot(l.id); if (e.key === "Escape") setEditSpot(null); }}
                          className="h-7 w-[5.5rem] rounded-md border border-slate-200 px-2 text-[13px] focus:border-[#0f766e] focus:outline-none" />
                      ))}
                      <button type="button" onClick={() => saveSpot(l.id)} className="rounded-md bg-[#0f766e] px-2 py-1 text-[12px] font-semibold text-white hover:bg-[#0c5f59]">{tc("save")}</button>
                      <button type="button" onClick={() => setEditSpot(null)} className="px-1 text-[12px] text-slate-500 hover:text-slate-700">{tc("cancel")}</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => { const r = rowAt(l.id); setEditSpot(l.id); setSpot({ a: r?.spot_aisle ?? "", s: r?.spot_shelf ?? "", b: r?.spot_bin ?? "" }); }}
                      className="group/sp mt-0.5 flex items-center gap-1 text-[12.5px] text-slate-500 hover:text-[#0f766e]">
                      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 transition-transform group-hover/sp:scale-110" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M10 17.5s5.5-4.6 5.5-9a5.5 5.5 0 0 0-11 0c0 4.4 5.5 9 5.5 9z" /><circle cx="10" cy="8.5" r="1.9" /></svg>
                      {stockSpot(rowAt(l.id)) ? <span className="font-medium text-slate-600">{stockSpot(rowAt(l.id))}</span> : t("setSpot")}
                    </button>
                  )}
                </div>
                {/* Tocar la cantidad abre el ajuste de ESA ubicación */}
                <button type="button" onClick={() => setAdj({ mode: l.kind === "van" ? "set" : "add", loc: l.id })} title={t("adjustHere")}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[15px] font-semibold tabular-nums transition-all duration-150 hover:ring-2 hover:ring-[#14a39a]/30 ${q <= 0 ? "bg-[#fff1f2] text-[#be123c]" : low ? "bg-[#fff7e6] text-[#b45309]" : "bg-slate-50 text-[#0b1f3a]"}`}>
                  {qtyFmt(q)}
                  <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover/l:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M8 5l5 5-5 5" /></svg>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[[t("value"), usd(total * item.cost_price)], [t("unitCost"), usd(item.cost_price)], [t("price"), usd(item.selling_price)]].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-sm">
            <p className="truncate text-[11.5px] font-medium uppercase tracking-wide text-slate-400">{k}</p>
            <p className="mt-0.5 truncate text-[15px] font-semibold tabular-nums text-[#0b1f3a]">{v}</p>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-full flex-col bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 pb-2 pt-4 sm:px-7">
        <div className="min-w-0">
          <h1 className="truncate text-[20px] font-semibold tracking-tight text-[#0b1f3a] lg:text-[21px]">{item.name}</h1>
          <p className="truncate font-mono text-[12.5px] text-slate-400">{item.sku}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <PencilButton href={`/dashboard/inventory/${item.id}/edit`} label={t("editItem")} />
          <MoreMenu dots actions={[
            { label: tc("edit"), href: `/dashboard/inventory/${item.id}/edit`, icon: "M13.5 3.5l3 3L7 16H4v-3z" },
            { label: tc("delete"), onClick: remove, danger: true, icon: ICONS.trash },
          ]} />
          <CloseButton href="/dashboard/inventory" />
        </div>
      </div>
      {msg && <p role="alert" className="mx-5 mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:mx-7">{msg}</p>}

      <Tabs tabs={TABS} active={tab} onChange={setTab} label={(x) => t(`tab.${x}` as never)} />

      <div className="flex-1 pb-10" {...swipe}>
        {tab === "Overview" ? (
          <div className="mx-auto max-w-[1180px] px-4 pt-5 sm:px-6 min-[1500px]:grid min-[1500px]:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] min-[1500px]:items-start min-[1500px]:gap-6">
            {/* ===== Columna 1: fotos, código de barras, otros códigos y proveedores ===== */}
            <div className="min-w-0">
              <div className="flex aspect-[16/10] items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#f4f7fa] to-[#e9f7f4] min-[1500px]:aspect-[4/3]">
                {pics[main] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={pics[main].id} src={pics[main].url} alt={item.name} className="h-full w-full object-contain transition-transform duration-300 hover:scale-[1.03]" />
                ) : (
                  <svg viewBox="0 0 24 24" className="h-16 w-16 text-[#9fc9c0]" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9" /></svg>
                )}
              </div>
              {pics.length > 1 && (
                <div className="mt-3 flex gap-2">
                  {pics.map((p, i) => (
                    <button key={p.id} type="button" onClick={() => setMain(i)} aria-label={t("photoN", { n: i + 1 })}
                      className={`h-14 w-14 overflow-hidden rounded-lg border-2 transition-all ${i === main ? "border-[#0f766e]" : "border-transparent opacity-70 hover:opacity-100"}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 py-4">
                <button type="button" onClick={() => { navigator.clipboard?.writeText(item.sku ?? ""); setCopied(true); setTimeout(() => setCopied(false), 1400); }}
                  title={t("copySku")} className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-[13px] text-slate-600 transition-colors hover:bg-[#e9f7f4] hover:text-[#0f766e]">
                  {item.sku}
                  <span className="font-sans text-[11px] font-semibold">{copied ? t("copied") : t("copy")}</span>
                </button>
                {item.category_id && <span className="rounded-lg bg-[#eef6ff] px-2.5 py-1 text-[13px] text-[#2563eb]">{categories.find((c) => c.id === item.category_id)?.name}</span>}
                <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ring-1 ${meta.badge}`}><span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />{meta.label}</span>
              </div>

              {/* En celular el stock va aquí, justo debajo de la foto (lo primero que se busca) */}
              <div className="min-[1500px]:hidden">{stockBlock}</div>

              {/* Recién creado: imprimir su etiqueta */}
              {justCreated && item.sku && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#bfe6da] bg-[#f3fbf8] px-4 py-3">
                  <p className="text-[14.5px] text-[#0b3d38]">{t.rich("created", { b: (c) => <b>{c}</b> })}</p>
                  <Link prefetch={false} href={`/dashboard/inventory/labels?items=${item.id}&qty=stock`} className="rounded-lg bg-[#0f766e] px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#0c5f59]">{t("printLabels")}</Link>
                </div>
              )}

              {/* Código de barras del SKU (se genera solo) */}
              {item.sku && (
                <div className="mt-4 flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="min-w-[180px] flex-1">
                    <div className="h-16"><BarcodeSvg value={item.sku} className="block h-full w-full" /></div>
                    <p className="mt-1 text-center font-mono text-[13px] tracking-[0.12em] text-slate-700">{item.sku}</p>
                  </div>
                  <div className="h-16 w-16 shrink-0"><QrSvg value={item.sku} className="h-full w-full" /></div>
                  <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-col">
                    <Link prefetch={false} href={`/dashboard/inventory/labels?items=${item.id}`} className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0f766e] px-3.5 py-2 text-[14px] font-semibold text-white hover:bg-[#0c5f59]">
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M7 8V3h10v5M6 17H4V9h16v8h-2M7 14h10v7H7z" /></svg>{t("printLabels")}
                    </Link>
                    <button type="button" onClick={() => downloadBarcodePng(item.sku as string, item.name)} className="whitespace-nowrap rounded-lg border border-slate-200 px-3.5 py-2 text-[14px] font-medium text-slate-700 hover:border-[#14a39a] hover:text-[#0f766e]">{t("downloadImg")}</button>
                  </div>
                </div>
              )}

              {/* Otros códigos del mismo producto (otras marcas, código de la caja) — mismo margen que el resto */}
              <div className="-mx-5">
                <ExtraCodes companyId={companyId} itemId={item.id} initial={barcodes} />
                {buying && buying.units_per_purchase > 1 && (
                  <p className="mx-5 mt-3 rounded-xl bg-slate-50 px-4 py-2.5 text-[13.5px] text-slate-600">{t.rich("boughtBy", { pu: buying.purchase_unit || t("box"), n: buying.units_per_purchase, unit: item.unit ?? t("units"), b: (c) => <b>{c}</b> })}</p>
                )}
                {/* Paso 6.14: proveedores, consumible y descontinuado */}
                <ItemBuying companyId={companyId} item={item} unitsPer={buying?.units_per_purchase ?? 1} buyUnit={buying?.purchase_unit ?? null} />
              </div>

              {item.description && (
                <div className="pt-5">
                  <p className="text-[15px] font-semibold text-[#0b1f3a]">{t("desc")}</p>
                  <p className="mt-1 whitespace-pre-line text-[14.5px] text-slate-600">{item.description}</p>
                </div>
              )}
            </div>

            {/* ===== Columna 2 (pantallas grandes): el stock siempre a la vista ===== */}
            <div className="hidden min-w-0 min-[1500px]:sticky min-[1500px]:top-4 min-[1500px]:block">{stockBlock}</div>
          </div>
        ) : (
          <div className="mx-auto max-w-[760px] px-5 pt-5 sm:px-7">
        {moves === null ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />)}</div>
        ) : moves.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">{t("noMoves")}</p>
        ) : (
          <ol className="relative space-y-1 before:absolute before:bottom-3 before:left-[17px] before:top-3 before:w-px before:bg-slate-200">
            {moves.map((m) => {
              const [d, tone] = kindIcon[m.kind] ?? kindIcon.adjust;
              return (
                <li key={m.id} className="relative flex gap-3 rounded-xl py-2 pr-2 transition-colors hover:bg-slate-50">
                  <span className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-4 ring-white ${tone}`}>
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] text-slate-800">
                      <b className="font-semibold">{ix.move(m.kind)}</b>{" "}
                      <span className="tabular-nums">{sign(m)}{qtyFmt(Number(m.qty))}</span>
                      <span className="text-slate-500"> · {m.kind === "transfer" || m.kind === "return" ? `${locName(m.from_location)} → ${locName(m.to_location)}` : locName(m.to_location ?? m.from_location)}</span>
                    </p>
                    <p className="truncate text-[12.5px] text-slate-500">
                      {[ix.reason(m.reason), m.actor_name && t("by", { who: m.actor_name }), ix.dateTime(m.created_at)].filter(Boolean).join(" · ")}
                    </p>
                    {m.note && <p className="mt-0.5 rounded-md bg-slate-50 px-2 py-1 text-[12.5px] italic text-slate-600">“{m.note}”</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
          </div>
        )}
      </div>
      <StockModal open={!!adj} onClose={() => setAdj(null)} companyId={companyId} item={{ ...item, purchase_unit: buying?.purchase_unit ?? null, units_per_purchase: buying?.units_per_purchase ?? 1 }}
        photo={pics[0]?.url} locations={locations} rows={rows} initialMode={adj?.mode} initialLocation={adj?.loc} onDone={onChanged} />
      <Toast text={toast} />
    </div>
  );
}
