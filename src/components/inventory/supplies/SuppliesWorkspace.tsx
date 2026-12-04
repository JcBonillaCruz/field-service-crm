"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import DatePicker from "@/components/ui/DatePicker";
import { useSwipe } from "@/components/ui/useSwipe";
import { Toast } from "@/components/sales/SalesBits";
import { Incident, Supply, SupplyCrew, SupplyDay, SuppliesData, qtyFmt, supplyError, usd } from "@/lib/crew-supplies";
import { KindChip, SuppliesArt } from "./SupplyBits";
import { DecideModal, HandoutModal, KitModal, MovesModal, ReturnModal, StockAction, StockModal, SupplyModal } from "./SupplyModals";

// =====================================================================
// Paso 7.6 · Inventario → Suministros del equipo de trabajo (solo limpieza)
//   Hoy: entregar en la mañana y recibir en la tarde, por equipo de trabajo
//   Suministros: lo que se presta (en bodega · afuera · en lavandería)
//   Daños: dañado o faltante → reponer · descontar del pago · la absorbe la empresa
//   Historial: hojas de días anteriores
// =====================================================================
type Tab = "today" | "supplies" | "damages" | "history";
const TABS: Tab[] = ["today", "supplies", "damages", "history"];
const TAB_ICON: Record<Tab, string> = {
  today: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4",
  supplies: "M8 3h8l-1 4H9zM7 7h10l1.5 13a1 1 0 0 1-1 1.1h-11a1 1 0 0 1-1-1.1zM9.5 12h5M9.5 16h5",
  damages: "M12 4 2.5 20h19zM12 10v4.5M12 17.5v.1",
  history: "M12 8v4l2.5 2.5M3.5 12a8.5 8.5 0 1 0 2.5-6M3 4v4h4",
};
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

type Open =
  | { k: "handout"; crew: SupplyCrew; day: SupplyDay | null } | { k: "return"; crew: SupplyCrew; day: SupplyDay } | { k: "kit"; crew: SupplyCrew }
  | { k: "supply"; supply: Supply | null } | { k: "stock"; supply: Supply; action: StockAction } | { k: "moves"; supply: Supply }
  | { k: "decide"; incident: Incident };

export default function SuppliesWorkspace({ companyId, data, day, today, canPay, initialTab }: {
  companyId: string; data: SuppliesData; day: string; today: string; canPay: boolean; initialTab: Tab;
}) {
  const t = useTranslations("supplies");
  const locale = useLocale();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [open, setOpen] = useState<Open | null>(null);
  const [toast, setToast] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 3200); return () => clearTimeout(tm); } }, [toast]);
  const idx = TABS.indexOf(tab);
  const swipe = useSwipe(() => setTab(TABS[Math.max(0, idx - 1)]), () => setTab(TABS[Math.min(TABS.length - 1, idx + 1)]));

  const { supplies, crews, days, incidents, moves, outNow } = data;
  const byId = useMemo(() => new Map(supplies.map((s) => [s.id, s])), [supplies]);
  const dayOf = (crewId: string, d: string) => days.find((x) => x.crew_id === crewId && x.day === d) ?? null;
  const pending = incidents.filter((i) => i.decision === "pending");
  const active = supplies.filter((s) => s.is_active);
  const kpi = {
    stock: active.reduce((a, s) => a + s.on_hand, 0),
    out: Object.values(outNow).reduce((a, v) => a + v, 0),
    laundry: active.reduce((a, s) => a + s.in_laundry, 0),
    pending: pending.length,
  };
  const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" }) : "");
  const dateLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

  const done = (msg: string) => { setOpen(null); setToast(msg); router.refresh(); };
  const fail = (msg: string) => setToast(msg);
  const goDay = (d: string) => router.push(`/dashboard/inventory/supplies?day=${d}`);

  async function reopen(d: SupplyDay) {
    if (!(await askConfirm({ title: t("reopenQ"), message: t("reopenMsg"), confirmLabel: t("reopen") }))) return;
    const { error } = await createClient().rpc("supply_reopen", { p_day: d.id });
    if (error) return setToast(t(`e.${supplyError(error).key}`, { hint: "" }));
    done(t("reopened"));
  }

  if (data.needsSql) return (
    <div className="px-4 py-6 lg:px-8"><p className="rounded-xl bg-amber-50 px-4 py-3 text-[14px] text-amber-800 ring-1 ring-amber-200">{t("e.sql")}</p></div>
  );

  const kpis: { label: string; value: string; icon: string; color: string; go: Tab }[] = [
    { label: t("kpi.stock"), value: qtyFmt(kpi.stock), icon: TAB_ICON.supplies, color: "#0f766e", go: "supplies" },
    { label: t("kpi.out"), value: qtyFmt(kpi.out), icon: "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.8 1.8 0 1 0 0-3.6A1.8 1.8 0 0 0 7 19zM17 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z", color: "#d97706", go: "today" },
    { label: t("kpi.laundry"), value: qtyFmt(kpi.laundry), icon: "M5 3h14v18H5zM5 7h14M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM8 5h.01", color: "#0e7490", go: "supplies" },
    { label: t("kpi.pending"), value: String(kpi.pending), icon: TAB_ICON.damages, color: kpi.pending ? "#be123c" : "#64748b", go: "damages" },
  ];

  return (
    <div className="min-h-full bg-[#f4f6f8] pb-24 lg:pb-10" {...swipe}>
      <div className="px-4 pt-5 lg:px-8 lg:pt-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <SuppliesArt />
            <div className="min-w-0">
              <h1 className="truncate text-[19px] font-semibold tracking-tight text-[#0b1f3a] lg:text-[21px]">{t("pageTitle")}</h1>
              <p className="text-[13.5px] text-slate-500">{t("pageSub")}</p>
            </div>
          </div>
          <button type="button" onClick={() => setOpen({ k: "supply", supply: null })}
            className="group/n inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0f766e] px-4 text-[15px] font-semibold text-white shadow-sm shadow-[#0f766e]/30 transition-all hover:-translate-y-0.5 hover:bg-[#0c5f59]">
            <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-200 group-hover/n:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>{t("newSupplyBtn")}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {kpis.map((k) => (
            <button key={k.label} type="button" onClick={() => setTab(k.go)}
              className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(11,31,58,0.07)]">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-110" style={{ background: `${k.color}14`, color: k.color }}>
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={k.icon} /></svg>
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[12px] font-medium text-slate-500">{k.label}</span>
                <span className="block text-[16px] font-semibold text-[#0b1f3a]">{k.value}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 lg:px-6" data-noswipe>
        {TABS.map((k) => (
          <button key={k} type="button" onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined}
            className={`relative flex h-11 shrink-0 items-center gap-2 whitespace-nowrap px-3 text-[14px] font-semibold transition-colors ${tab === k ? "text-[#0f766e]" : "text-slate-500 hover:text-[#0b1f3a]"}`}>
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TAB_ICON[k]} /></svg>
            {t(`tab.${k}`)}
            {k === "damages" && pending.length > 0 && <span className="rounded-full bg-red-50 px-1.5 text-[11px] font-bold text-red-600">{pending.length}</span>}
            {tab === k && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[#0f766e]" />}
          </button>
        ))}
      </div>

      <div className="px-4 pt-4 lg:px-8">
        {/* ---------------- Hoy ---------------- */}
        {tab === "today" && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => goDay(addDays(day, -1))} aria-label={t("prevDay")} className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-[#0f766e]">
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12.5 4.5 7 10l5.5 5.5" /></svg>
              </button>
              <div className="w-[11.5rem]"><DatePicker value={day} onChange={(v) => v && goDay(v)} /></div>
              <button type="button" onClick={() => goDay(addDays(day, 1))} aria-label={t("nextDay")} className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-[#0f766e]">
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7.5 4.5 13 10l-5.5 5.5" /></svg>
              </button>
              {day !== today && <button type="button" onClick={() => goDay(today)} className="h-10 rounded-lg px-3 text-[13.5px] font-semibold text-[#0f766e] hover:bg-[#e9f7f4]">{t("today")}</button>}
              <span className="text-[13.5px] text-slate-500">{dateLabel(day)}</span>
            </div>

            {active.length === 0 && (
              <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-4 text-[13.5px] text-slate-600">
                {t("startHint")} <button type="button" onClick={() => setOpen({ k: "supply", supply: null })} className="font-semibold text-[#0f766e] hover:underline">{t("newSupplyBtn")}</button>
              </div>
            )}
            {crews.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
                <div className="mx-auto w-fit"><SuppliesArt size={50} /></div>
                <p className="mt-3 text-[15px] font-semibold text-[#0b1f3a]">{t("noCrews")}</p>
                <Link href="/dashboard/jobs/crews?new=1" className="mt-2 inline-block text-[13.5px] font-semibold text-[#0f766e] hover:underline">{t("goCrews")}</Link>
              </div>
            ) : (
              <div className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {crews.map((c) => {
                  const d = dayOf(c.id, day);
                  const status = !d ? "none" : d.status;
                  const chip = status === "none" ? { cls: "bg-slate-100 text-slate-500", text: t("st.none") }
                    : status === "out" ? { cls: "bg-[#fff6e6] text-[#b45309]", text: t("st.out") } : { cls: "bg-[#e7f8ee] text-[#15803d]", text: t("st.closed") };
                  const issues = d ? d.lines.reduce((a, l) => a + Number(l.qty_damaged ?? 0) + Number(l.qty_missing ?? 0), 0) : 0;
                  return (
                    <div key={c.id} className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 pl-5 transition-all hover:-translate-y-0.5 hover:shadow-[0_10px_30px_rgba(11,31,58,0.08)]">
                      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: c.color }} />
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15.5px] font-semibold text-[#0b1f3a]">{c.name}</p>
                          <p className="truncate text-[12.5px] text-slate-500">
                            {d?.out_at ? t("handedBy", { time: time(d.out_at), name: d.out_by_name ?? "" }) : c.supply_kit.length ? t("kitCount", { n: c.supply_kit.length }) : t("noKit")}
                          </p>
                          {d?.status === "out" && (d.ack_ok == null
                            ? <p className="truncate text-[12.5px] text-slate-400">{t("ackWaiting")}</p>
                            : d.ack_ok ? <p className="truncate text-[12.5px] font-medium text-[#15803d]">{t("ackOk", { time: time(d.ack_at ?? null), name: d.ack_by_name ?? "" })}</p>
                            : <p className="text-[12.5px] font-semibold text-red-600">{t("ackBad", { name: d.ack_by_name ?? "", note: d.ack_note ?? "" })}</p>)}
                          {d?.in_at && <p className="truncate text-[12.5px] text-slate-500">{t("receivedBy", { time: time(d.in_at), name: d.in_by_name ?? "" })}{d.in_by_lead ? ` · ${t("byLead")}` : ""}</p>}
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${chip.cls}`}>{chip.text}</span>
                      </div>
                      {d && (
                        <ul className="mt-3 space-y-1 rounded-xl bg-[#f7faf9] px-3 py-2 ring-1 ring-slate-100">
                          {d.lines.map((l) => {
                            const s = byId.get(l.supply_id);
                            const bad = Number(l.qty_damaged ?? 0) + Number(l.qty_missing ?? 0);
                            return (
                              <li key={l.id} className="flex items-center justify-between gap-2 text-[13.5px]">
                                <span className="min-w-0 truncate text-[#0b1f3a]">{s?.name ?? "—"}</span>
                                <span className="shrink-0 text-slate-500">
                                  {qtyFmt(l.qty_out)}
                                  {d.status === "closed" && Number(l.qty_laundry ?? 0) > 0 && <span className="ml-1.5 text-[#0e7490]">· {t("toWash", { n: qtyFmt(Number(l.qty_laundry)) })}</span>}
                                  {d.status === "closed" && Number(l.qty_used ?? 0) > 0 && <span className="ml-1.5 text-[#b45309]">· {t("usedN", { n: qtyFmt(Number(l.qty_used)) })}</span>}
                                  {bad > 0 && <span className="ml-1.5 font-semibold text-red-600">· {t("issuesN", { n: qtyFmt(bad) })}</span>}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {d?.out_note && <p className="mt-2 truncate text-[12.5px] text-slate-500">“{d.out_note}”</p>}
                      {issues > 0 && <button type="button" onClick={() => setTab("damages")} className="mt-2 text-[12.5px] font-semibold text-red-600 hover:underline">{t("seeDamages")}</button>}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {status === "none" && (
                          <button type="button" disabled={active.length === 0} onClick={() => setOpen({ k: "handout", crew: c, day: null })}
                            className="h-9 rounded-lg bg-[#0f766e] px-3.5 text-[13.5px] font-semibold text-white shadow-sm transition-all hover:-translate-y-px hover:bg-[#0d6560] disabled:opacity-50">{t("handOut")}</button>
                        )}
                        {status === "out" && d && (
                          <>
                            <button type="button" onClick={() => setOpen({ k: "return", crew: c, day: d })}
                              className="h-9 rounded-lg bg-[#0f766e] px-3.5 text-[13.5px] font-semibold text-white shadow-sm transition-all hover:-translate-y-px hover:bg-[#0d6560]">{t("receive")}</button>
                            <button type="button" onClick={() => setOpen({ k: "handout", crew: c, day: d })}
                              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13.5px] font-semibold text-slate-600 hover:border-slate-300">{t("fixHandout")}</button>
                          </>
                        )}
                        {status === "closed" && d && canPay && (
                          <button type="button" onClick={() => reopen(d)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13.5px] font-semibold text-slate-600 hover:border-slate-300">{t("fixReturn")}</button>
                        )}
                        <button type="button" onClick={() => setOpen({ k: "kit", crew: c })} className="ml-auto text-[13px] font-semibold text-[#0f766e] hover:underline">{t("editKit")}</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ---------------- Suministros ---------------- */}
        {tab === "supplies" && (
          <>
            {supplies.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
                <div className="mx-auto w-fit"><SuppliesArt size={50} /></div>
                <p className="mt-3 text-[15px] font-semibold text-[#0b1f3a]">{t("noSuppliesYet")}</p>
                <p className="mx-auto mt-1 max-w-md text-[13.5px] text-slate-500">{t("emptySub")}</p>
              </div>
            ) : (
              <>
                <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white lg:block">
                  <div className="grid grid-cols-[minmax(0,2.2fr)_repeat(4,minmax(0,1fr))_14rem] gap-3 border-b border-slate-100 bg-slate-50 px-4 py-2 text-[12px] font-semibold uppercase tracking-wide text-slate-400">
                    <span>{t("name")}</span><span className="text-right">{t("inStockShort")}</span><span className="text-right">{t("outShort")}</span><span className="text-right">{t("inLaundryShort")}</span><span className="text-right">{t("unitCost")}</span><span />
                  </div>
                  {supplies.filter((s) => showArchived || s.is_active).map((s) => {
                    const low = s.min_qty > 0 && s.on_hand <= s.min_qty;
                    return (
                      <div key={s.id} className={`group grid grid-cols-[minmax(0,2.2fr)_repeat(4,minmax(0,1fr))_14rem] items-center gap-3 border-b border-slate-100 px-4 py-2.5 last:border-0 hover:bg-[#f7faf9] ${s.is_active ? "" : "opacity-60"}`}>
                        <button type="button" onClick={() => setOpen({ k: "moves", supply: s })} className="flex min-w-0 items-center gap-2 text-left">
                          <span className="truncate text-[14.5px] font-medium text-[#0b1f3a] group-hover:text-[#0f766e]">{s.name}</span><KindChip kind={s.kind} />
                          {!s.is_active && <span className="text-[11.5px] text-slate-400">{t("archived")}</span>}
                        </button>
                        <span className={`text-right text-[14px] font-semibold ${low ? "text-red-600" : "text-[#0b1f3a]"}`}>{qtyFmt(s.on_hand)}{low && <span className="ml-1 text-[11px] font-semibold">{t("low")}</span>}</span>
                        <span className="text-right text-[14px] text-slate-600">{qtyFmt(outNow[s.id] ?? 0)}</span>
                        <span className="text-right text-[14px] text-slate-600">{s.kind === "cloth" ? qtyFmt(s.in_laundry) : "—"}</span>
                        <span className="text-right text-[14px] text-slate-600">{usd(s.unit_cost)}</span>
                        <RowActions s={s} onStock={(a) => setOpen({ k: "stock", supply: s, action: a })} onEdit={() => setOpen({ k: "supply", supply: s })} onMoves={() => setOpen({ k: "moves", supply: s })} />
                      </div>
                    );
                  })}
                </div>
                <div className="space-y-2.5 lg:hidden">
                  {supplies.filter((s) => showArchived || s.is_active).map((s) => {
                    const low = s.min_qty > 0 && s.on_hand <= s.min_qty;
                    return (
                      <div key={s.id} className={`rounded-xl border border-slate-200 bg-white p-3 ${s.is_active ? "" : "opacity-60"}`}>
                        <div className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-[#0b1f3a]">{s.name}</span><KindChip kind={s.kind} />
                        </div>
                        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                          {[[t("inStockShort"), qtyFmt(s.on_hand), low], [t("outShort"), qtyFmt(outNow[s.id] ?? 0), false], [t("inLaundryShort"), s.kind === "cloth" ? qtyFmt(s.in_laundry) : "—", false]].map(([l, v, red]) => (
                            <div key={l as string} className="rounded-lg bg-slate-50 py-1.5">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{l as string}</p>
                              <p className={`text-[15px] font-semibold ${red ? "text-red-600" : "text-[#0b1f3a]"}`}>{v as string}</p>
                            </div>
                          ))}
                        </div>
                        <div className="mt-2"><RowActions s={s} onStock={(a) => setOpen({ k: "stock", supply: s, action: a })} onEdit={() => setOpen({ k: "supply", supply: s })} onMoves={() => setOpen({ k: "moves", supply: s })} /></div>
                      </div>
                    );
                  })}
                </div>
                {supplies.some((s) => !s.is_active) && (
                  <button type="button" onClick={() => setShowArchived(!showArchived)} className="mt-3 text-[13px] font-semibold text-slate-500 hover:text-[#0f766e]">{showArchived ? t("hideArchived") : t("showArchived")}</button>
                )}
              </>
            )}
          </>
        )}

        {/* ---------------- Daños ---------------- */}
        {tab === "damages" && (
          <>
            {incidents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-[14px] text-slate-500">{t("noDamages")}</div>
            ) : (
              <div className="space-y-2.5">
                {[...pending, ...incidents.filter((i) => i.decision !== "pending")].map((i) => {
                  const crew = crews.find((c) => c.id === i.crew_id);
                  const decColor = i.decision === "replace" ? "bg-[#e9f7f4] text-[#0f766e]" : i.decision === "deduct" ? "bg-[#fff1f2] text-[#be123c]" : "bg-slate-100 text-slate-600";
                  return (
                    <div key={i.id} className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-3.5 pl-4">
                      <span className={`absolute inset-y-0 left-0 w-1 ${i.decision === "pending" ? (i.kind === "damaged" ? "bg-red-500" : "bg-amber-500") : "bg-slate-200"}`} />
                      <div className="flex flex-wrap items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-[14.5px] font-semibold text-[#0b1f3a]">
                            {qtyFmt(i.qty)} × {i.supply_name}
                            <span className={`ml-1.5 text-[12.5px] font-semibold ${i.kind === "damaged" ? "text-red-600" : "text-amber-700"}`}>· {t(`col.${i.kind}`)}</span>
                          </p>
                          <p className="text-[12.5px] text-slate-500">{[dateLabel(i.happened_on), crew?.name, i.person_name, i.note].filter(Boolean).join(" · ")}</p>
                          {i.decision !== "pending" && (
                            <p className="mt-1 text-[12.5px] text-slate-500">
                              <span className={`mr-1.5 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${decColor}`}>{t(`dec.${i.decision}`)}</span>
                              {usd(i.amount)}{i.decision === "deduct" && i.person_name ? ` · ${i.person_name}` : ""} · {i.decided_by_name}{i.decision_note ? ` · ${i.decision_note}` : ""}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-[14px] font-semibold text-[#0b1f3a]">{usd(i.amount)}</span>
                          {i.decision === "pending" && (
                            <button type="button" onClick={() => setOpen({ k: "decide", incident: i })}
                              className="h-8 rounded-lg bg-[#0f766e] px-3 text-[13px] font-semibold text-white transition-all hover:-translate-y-px hover:bg-[#0d6560]">{t("decide")}</button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ---------------- Historial ---------------- */}
        {tab === "history" && (
          <>
            {days.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-[14px] text-slate-500">{t("noHistory")}</div>
            ) : (
              <div className="space-y-2.5">
                {days.map((d) => {
                  const crew = crews.find((c) => c.id === d.crew_id);
                  return (
                    <details key={d.id} className="group rounded-xl border border-slate-200 bg-white">
                      <summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-3">
                        <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: crew?.color ?? "#cbd5e1" }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{dateLabel(d.day)} · {crew?.name ?? "—"}</span>
                          <span className="block truncate text-[12.5px] text-slate-500">
                            {t("handedBy", { time: time(d.out_at), name: d.out_by_name ?? "" })}{d.in_at ? ` · ${t("receivedBy", { time: time(d.in_at), name: d.in_by_name ?? "" })}` : ""}
                          </span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${d.status === "out" ? "bg-[#fff6e6] text-[#b45309]" : "bg-[#e7f8ee] text-[#15803d]"}`}>{t(`st.${d.status}`)}</span>
                        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 7.5 10 12.5l5-5" /></svg>
                      </summary>
                      <div className="overflow-x-auto border-t border-slate-100 px-3.5 py-2.5" data-noswipe>
                        <table className="w-full min-w-[34rem] text-[13px]">
                          <thead><tr className="text-left text-[11.5px] uppercase tracking-wide text-slate-400">
                            <th className="py-1 font-semibold">{t("name")}</th>
                            {(["out", "back", "laundry", "used", "damaged", "missing"] as const).map((k) => <th key={k} className="py-1 text-right font-semibold">{t(`col.${k}`)}</th>)}
                          </tr></thead>
                          <tbody>
                            {d.lines.map((l) => (
                              <tr key={l.id} className="border-t border-slate-50">
                                <td className="py-1.5 text-[#0b1f3a]">{byId.get(l.supply_id)?.name ?? "—"}{l.note ? <span className="block text-[11.5px] text-slate-400">{l.note}</span> : null}</td>
                                {[l.qty_out, l.qty_back, l.qty_laundry, l.qty_used, l.qty_damaged, l.qty_missing].map((v, j) => (
                                  <td key={j} className={`py-1.5 text-right ${j >= 4 && Number(v) > 0 ? "font-semibold text-red-600" : "text-slate-600"}`}>{v == null ? "—" : qtyFmt(Number(v))}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {(d.out_note || d.in_note) && <p className="mt-2 text-[12.5px] text-slate-500">{[d.out_note, d.in_note].filter(Boolean).join(" · ")}</p>}
                      </div>
                    </details>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {open?.k === "handout" && <HandoutModal crew={open.crew} day={day} existing={open.day} supplies={supplies} onClose={() => setOpen(null)} onDone={done} onFail={fail} />}
      {open?.k === "return" && <ReturnModal crew={open.crew} day={open.day} supplies={supplies} onClose={() => setOpen(null)} onDone={done} onFail={fail} />}
      {open?.k === "kit" && <KitModal crew={open.crew} supplies={supplies} onClose={() => setOpen(null)} onDone={done} onFail={fail} />}
      {open?.k === "supply" && <SupplyModal companyId={companyId} supply={open.supply} onClose={() => setOpen(null)} onDone={done} onFail={fail} />}
      {open?.k === "stock" && <StockModal supply={open.supply} action={open.action} crews={crews} onClose={() => setOpen(null)} onDone={done} onFail={fail} />}
      {open?.k === "moves" && <MovesModal supply={open.supply} moves={moves} crews={crews} onClose={() => setOpen(null)} />}
      {open?.k === "decide" && <DecideModal incident={open.incident} crews={crews} canPay={canPay} onClose={() => setOpen(null)} onDone={done} onFail={fail} />}
      <Toast text={toast} />
    </div>
  );
}

function RowActions({ s, onStock, onEdit, onMoves }: { s: Supply; onStock: (a: StockAction) => void; onEdit: () => void; onMoves: () => void }) {
  const t = useTranslations("supplies");
  const ib = "flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-all hover:scale-110";
  return (
    <div className="flex items-center justify-end gap-1">
      <button type="button" onClick={() => onStock("add")} className="h-8 whitespace-nowrap rounded-lg px-2 text-[12.5px] font-semibold text-[#0f766e] hover:bg-[#e9f7f4]">{t("act.adjust")}</button>
      {s.kind === "cloth" && s.in_laundry > 0 && (
        <button type="button" onClick={() => onStock("washed")} className="h-8 whitespace-nowrap rounded-lg px-2 text-[12.5px] font-semibold text-[#0e7490] hover:bg-[#ecfeff]">{t("act.washed")}</button>
      )}
      <button type="button" onClick={() => onStock("report")} aria-label={t("act.report")} title={t("act.report")} className={`${ib} hover:bg-red-50 hover:text-red-600`}>
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={TAB_ICON.damages} /></svg>
      </button>
      <button type="button" onClick={onMoves} aria-label={t("history")} title={t("history")} className={`${ib} hover:bg-slate-100 hover:text-[#0b1f3a]`}>
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={TAB_ICON.history} /></svg>
      </button>
      <button type="button" onClick={onEdit} aria-label={t("edit")} className={`${ib} hover:-rotate-12 hover:bg-[#e9f7f4] hover:text-[#0f766e]`}>
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>
      </button>
    </div>
  );
}
