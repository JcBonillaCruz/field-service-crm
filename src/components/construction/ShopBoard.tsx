"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { tinyDay } from "@/lib/construction-projects";
import {
  CabinetOrder, DESIGN_COLOR, FULFILLMENT, STATIONS, STATION_ART, STATION_COLOR, STATION_ICON, Station, dueState, lateDays, needsApproval, stationIndex,
} from "@/lib/cabinet-shop";
import SelectMenu from "@/components/ui/SelectMenu";
import { OutlineTag } from "@/components/AppIcons";
import { Toast } from "@/components/sales/SalesBits";
import { Icon, btnPri, card } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.9 · Tablero del taller (fábrica de gabinetes)
//   Una columna por estación: medidas → diseño → corte → ensamble → acabado → listo → instalación/entrega → terminada.
//   Computadora: se arrastra la tarjeta a otra columna o se usa "Pasar a …". Celular: una estación a la vez.
//   Sin diseño aprobado no pasa a Corte. Oficina abre la orden completa; el técnico del taller ve los datos sin dinero.
// =====================================================================

type Filter = "all" | "late" | "week" | "design" | "rush" | "done";

function StationGlyph({ s, size = 34, active = true }: { s: Station; size?: number; active?: boolean }) {
  const c = active ? STATION_COLOR[s] : "#94a3b8";
  const art = STATION_ART[s];
  return (
    <span className="flex shrink-0 items-center justify-center rounded-[11px]" style={{ width: size, height: size, background: `linear-gradient(140deg, ${c}26, ${c}0a)`, color: c }}>
      <svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62} fill="none" aria-hidden="true">
        <path d={art.fill} fill="currentColor" opacity="0.16" />
        <path d={art.line} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
export { StationGlyph };

// Paso C.10e: dinero de cada orden (solo dueño / manager): precio y lo gastado (gastos + material del inventario)
export type ShopMoney = Record<string, { price: number; spent: number }>;

// Barritas chiquitas para las tarjetas del resumen
function MiniBars({ values, color, hi = -1 }: { values: number[]; color: string; hi?: number }) {
  const max = Math.max(1, ...values);
  const w = 6, gap = 3, h = 30;
  return (
    <svg width={values.length * (w + gap) - gap} height={h} aria-hidden="true" className="shrink-0">
      {values.map((v, i) => {
        const bh = Math.max(3, Math.round((v / max) * h));
        return <rect key={i} x={i * (w + gap)} y={h - bh} width={w} height={bh} rx="2" fill={color} opacity={hi < 0 || hi === i ? (v ? 0.9 : 0.18) : 0.35} />;
      })}
    </svg>
  );
}
// Barra de porcentaje
const Pct = ({ pct, color }: { pct: number; color: string }) => (
  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#edf1f3]"><span className="block h-1.5 rounded-full transition-[width] duration-700" style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: color }} /></span>
);

export default function ShopBoard({ orders: initial, canManage, actor, today, money = null }: { orders: CabinetOrder[]; canManage: boolean; actor: string; today: string; money?: ShopMoney | null }) {
  const t = useTranslations("cshop");
  const router = useRouter();
  const [orders, setOrders] = useState(initial);
  useEffect(() => setOrders(initial), [initial]);
  const [filter, setFilter] = useState<Filter>("all");
  const [ful, setFul] = useState("");
  const [q, setQ] = useState("");
  const [mobile, setMobile] = useState<Station>("measure");
  const [open, setOpen] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<Station | null>(null);
  const [toast, setToast] = useState("");
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 3000); return () => clearTimeout(tm); } }, [toast]);

  const active = orders.filter((o) => o.station !== "done");
  const late = active.filter((o) => dueState(o, today) === "late");
  const week = active.filter((o) => o.promised_date && dueState(o, today) !== "late" && o.promised_date <= addDays(today, 7));
  const waitDesign = active.filter((o) => o.design_status !== "approved");
  const rush = active.filter((o) => o.rush);

  const shown = useMemo(() => {
    const f = q.trim().toLowerCase();
    return orders.filter((o) => (filter === "all" || (filter === "late" ? late.includes(o) : filter === "week" ? week.includes(o) : filter === "design" ? waitDesign.includes(o) : filter === "done" ? o.station === "done" : rush.includes(o)))
      && (!ful || o.fulfillment === ful)
      && (!f || [o.code, o.title, o.customer_name, o.po_number, o.address].join(" ").toLowerCase().includes(f)));
  }, [orders, filter, ful, q, late, week, waitDesign, rush]);
  const byStation = (s: Station) => shown.filter((o) => o.station === s);

  async function move(o: CabinetOrder, to: Station) {
    if (o.station === to) return;
    if (needsApproval(to) && o.design_status !== "approved") { setToast(t("e.needDesign")); return; }
    const prev = orders;
    setOrders(orders.map((x) => (x.id === o.id ? { ...x, station: to } : x)));
    const { error } = await createClient().rpc("cabinet_order_move", { p_order: o.id, p_station: to, p_by: actor });
    if (error) { setOrders(prev); setToast(/design_not_approved/.test(error.message) ? t("e.needDesign") : t("e.move")); return; }
    setToast(t("movedTo", { code: o.code, s: t(`st.${to}`) }));
    router.refresh();
  }
  const next = (s: Station): Station | null => (stationIndex(s) < STATIONS.length - 1 ? STATIONS[stationIndex(s) + 1] : null);

  // ---------- resumen (lo que un constructor quiere ver) ----------
  const pctOf = (n: number) => (active.length ? Math.round((n / active.length) * 100) : 0);
  const perStation = STATIONS.slice(0, -1).map((s) => active.filter((o) => o.station === s).length);
  const inProd = active.filter((o) => ["cutting", "assembly", "finish"].includes(o.station)).length;
  const nextDays = Array.from({ length: 7 }, (_, i) => { const d = addDays(today, i); return active.filter((o) => o.promised_date === d).length; });
  const avgLate = late.length ? Math.round(late.reduce((a, o) => a + lateDays(o, today), 0) / late.length) : 0;
  const sent = waitDesign.filter((o) => o.design_status === "sent").length, changes = waitDesign.filter((o) => o.design_status === "changes").length;
  const doneRecent = orders.filter((o) => o.station === "done" && o.done_on);
  const onTime = doneRecent.filter((o) => !o.promised_date || (o.done_on as string) <= o.promised_date).length;
  const onTimePct = doneRecent.length ? Math.round((onTime / doneRecent.length) * 100) : null;
  const weeksDone = [3, 2, 1, 0].map((w) => doneRecent.filter((o) => { const d = o.done_on as string; return d > addDays(today, -7 * (w + 1)) && d <= addDays(today, -7 * w); }).length);
  const cards: { k: Filter; n: number; label: string; tone: string; d: string; chart: React.ReactNode; foot: string; pct?: number }[] = [
    { k: "all", n: active.length, label: t("k.active"), tone: "#0f766e", d: STATION_ICON.assembly,
      chart: <MiniBars values={perStation} color="#14a39a" />, foot: t("kf.inProd", { n: inProd }), pct: pctOf(inProd) },
    { k: "late", n: late.length, label: t("k.late"), tone: "#e11d48", d: "M12 7v5l3 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20",
      chart: <span className="text-[20px] font-extrabold" style={{ color: late.length ? "#e11d48" : "#cbd5e1" }}>{pctOf(late.length)}%</span>, foot: late.length ? t("kf.avgLate", { n: avgLate }) : t("kf.noneLate"), pct: pctOf(late.length) },
    { k: "week", n: week.length, label: t("k.week"), tone: "#2563eb", d: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
      chart: <MiniBars values={nextDays} color="#2563eb" hi={0} />, foot: t("kf.today", { n: nextDays[0] }) },
    { k: "design", n: waitDesign.length, label: t("k.design"), tone: "#7c3aed", d: STATION_ICON.design,
      chart: <span className="text-[20px] font-extrabold" style={{ color: waitDesign.length ? "#7c3aed" : "#cbd5e1" }}>{pctOf(waitDesign.length)}%</span>, foot: t("kf.design", { a: sent, b: changes }), pct: pctOf(waitDesign.length) },
    { k: "rush", n: rush.length, label: t("k.rush"), tone: "#ea580c", d: "M13 2 4 14h7l-1 8 9-12h-7z",
      chart: <span className="text-[20px] font-extrabold" style={{ color: rush.length ? "#ea580c" : "#cbd5e1" }}>{pctOf(rush.length)}%</span>, foot: t("kf.rush"), pct: pctOf(rush.length) },
    { k: "done", n: doneRecent.length, label: t("k.done"), tone: "#059669", d: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 12.3l2.8 2.8 5.4-5.5",
      chart: <MiniBars values={weeksDone} color="#059669" hi={3} />, foot: onTimePct == null ? t("kf.noDone") : t("kf.onTime", { pct: onTimePct, n: doneRecent.length }), pct: onTimePct ?? undefined },
  ];
  // Dinero (solo dueño / manager)
  const m = money ? active.reduce((a, o) => { const x = money[o.id]; if (x) { a.price += x.price; a.spent += x.spent; } return a; }, { price: 0, spent: 0 }) : null;
  const profit = m ? m.price - m.spent : 0;
  const margin = m && m.price ? Math.round((profit / m.price) * 100) : 0;
  const lowMargin = money ? active.filter((o) => { const x = money[o.id]; return x && x.price > 0 && x.spent > 0 && (x.price - x.spent) / x.price < 0.25; }) : [];
  const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

  const Card = ({ o }: { o: CabinetOrder }) => {
    const due = dueState(o, today);
    const nx = next(o.station);
    const isOpen = open === o.id;
    const body = (
      <>
        <span className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold tracking-wide text-[#94a3b8]">{o.code}{o.po_number ? ` · PO ${o.po_number}` : ""}</span>
          {o.promised_date && <span className={`text-[11.5px] font-bold ${due === "late" ? "text-[#be123c]" : due === "soon" ? "text-[#c2410c]" : "text-[#5b6b80]"}`}>
            {due === "late" ? t("lateN", { n: lateDays(o, today) }) : t("dueOn", { d: tinyDay(o.promised_date) })}</span>}
        </span>
        <b className="mt-0.5 block truncate text-[13.5px] text-[#0b1f3a]">{o.title}</b>
        {o.customer_name && <span className="block truncate text-[12px] text-[#5b6b80]">{o.customer_name}</span>}
        <span className="mt-1.5 flex flex-wrap gap-1">
          <OutlineTag tone="gray">{t(`ful.${o.fulfillment}`)}</OutlineTag>
          {o.rush && <OutlineTag tone="orange">{t("rush")}</OutlineTag>}
          {o.design_status !== "approved" && o.station !== "measure" && <OutlineTag tone={DESIGN_COLOR[o.design_status]}>{t(`ds.${o.design_status}`)}</OutlineTag>}
        </span>
      </>
    );
    return (
      <div draggable onDragStart={(e) => { setDrag(o.id); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => { setDrag(null); setOver(null); }}
        className={`group rounded-xl border border-[#e3e9ec] bg-white p-3 transition hover:-translate-y-0.5 hover:border-[#b9e3da] hover:shadow-[0_10px_22px_rgba(15,40,60,0.08)] ${drag === o.id ? "opacity-50" : ""}`}
        style={{ borderLeft: `3px solid ${due === "late" ? "#e11d48" : STATION_COLOR[o.station]}` }}>
        {canManage
          ? <Link prefetch={false} href={`/dashboard/construction/shop/${o.id}`} className="block text-left">{body}</Link>
          : <button type="button" onClick={() => setOpen(isOpen ? null : o.id)} className="block w-full text-left">{body}</button>}
        {!canManage && isOpen && (
          <div className="mt-2 space-y-0.5 border-t border-[#eef2f4] pt-2 text-[12px] text-[#5b6b80]">
            {o.address && <p>{o.address}</p>}
            {Object.entries(o.specs).filter(([, v]) => v).map(([k, v]) => <p key={k}><b className="text-[#0b1f3a]">{t(`spec.${k}`)}:</b> {v}</p>)}
          </div>
        )}
        {nx && (
          <button type="button" onClick={() => move(o, nx)}
            className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-[#d5dee3] py-1.5 text-[12px] font-bold text-[#0b1f3a] transition-colors duration-100 hover:border-[#14a39a] hover:bg-[#e9f7f4] hover:text-[#0f766e]">
            {t("passTo", { s: t(`st.${nx === "handoff" ? `handoff_${o.fulfillment}` : nx}`) })}<Icon d="M5 12h14M13 6l6 6-6 6" className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  };

  const stationTitle = (s: Station) => t(`st.${s}`);
  return (
    <section className="px-4 pb-12 pt-5 sm:px-6 lg:px-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-extrabold tracking-tight text-[#0b1f3a]">{t("title")}</h1>
          <p className="mt-0.5 text-[13px] text-[#5b6b80]">{t("sub")}</p>
        </div>
        {canManage && <Link prefetch={false} href="/dashboard/construction/shop/new" className={btnPri}><Icon d="M12 5v14M5 12h14" />{t("newOrder")}</Link>}
      </div>

      {/* Resumen (cada tarjeta filtra el tablero y baja a las órdenes) */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {cards.map((c) => (
          <button key={c.k} type="button" onClick={() => { setFilter(filter === c.k && c.k !== "all" ? "all" : c.k); requestAnimationFrame(() => document.getElementById("board")?.scrollIntoView({ behavior: "smooth", block: "start" })); }}
            className={`${card} group relative overflow-hidden px-4 pb-3.5 pt-3.5 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[#b9e3da] hover:shadow-[0_14px_30px_rgba(15,40,60,0.09)] ${filter === c.k ? "!border-[#14a39a] ring-2 ring-[#14a39a]/20" : ""}`}>
            <span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: c.tone, opacity: 0.85 }} />
            <span className="flex items-start justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] transition-transform duration-200 group-hover:scale-105" style={{ background: `linear-gradient(140deg, ${c.tone}2e, ${c.tone}0d)`, color: c.tone }}>
                  <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={c.d} /></svg>
                </span>
                <span className="min-w-0">
                  <b className={`block text-[19px] leading-tight ${c.k === "late" && c.n ? "text-[#be123c]" : "text-[#0b1f3a]"}`}>{c.n}</b>
                  <span className="block truncate text-[11.5px] font-semibold leading-tight text-[#5b6b80]">{c.label}</span>
                </span>
              </span>
              {c.chart}
            </span>
            {c.pct != null && <Pct pct={c.pct} color={c.tone} />}
            <span className="mt-2 block truncate text-[11.5px] text-[#5b6b80]">{c.foot}</span>
          </button>
        ))}
      </div>

      {/* Dinero del taller (solo dueño / manager) */}
      {m && active.length > 0 && (
        <div className={`${card} mt-3 grid gap-4 px-4 py-3.5 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1.4fr]`}>
          <div><span className="block text-[11.5px] font-semibold text-[#5b6b80]">{t("mf.value")}</span><b className="block text-[18px] text-[#0b1f3a]">{usd(m.price)}</b><span className="text-[11px] text-[#94a3b8]">{t("mf.valueHint", { n: active.length })}</span></div>
          <div><span className="block text-[11.5px] font-semibold text-[#5b6b80]">{t("mf.spent")}</span><b className="block text-[18px] text-[#be123c]">{usd(m.spent)}</b><span className="text-[11px] text-[#94a3b8]">{t("mf.spentHint", { pct: m.price ? Math.round((m.spent / m.price) * 100) : 0 })}</span></div>
          <div><span className="block text-[11.5px] font-semibold text-[#5b6b80]">{t("mf.profit")}</span><b className={`block text-[18px] ${profit >= 0 ? "text-[#059669]" : "text-[#be123c]"}`}>{usd(profit)}</b><span className="text-[11px] text-[#94a3b8]">{t("mf.margin", { pct: margin })}</span></div>
          <div className="min-w-0">
            <span className="block text-[11.5px] font-semibold text-[#5b6b80]">{t("mf.split")}</span>
            <span className="mt-2 flex h-3 overflow-hidden rounded-full bg-[#edf1f3]">
              <span className="h-3 bg-[#e11d48]/80 transition-[width] duration-700" style={{ width: `${m.price ? Math.min(100, (m.spent / m.price) * 100) : 0}%` }} />
              <span className="h-3 bg-[#059669]/80 transition-[width] duration-700" style={{ width: `${m.price ? Math.max(0, (profit / m.price) * 100) : 0}%` }} />
            </span>
            {lowMargin.length > 0
              ? <span className="mt-1.5 block truncate text-[11.5px] font-semibold text-[#c2410c]">{t("mf.low", { n: lowMargin.length, list: lowMargin.slice(0, 3).map((o) => o.code).join(", ") })}</span>
              : <span className="mt-1.5 block text-[11.5px] text-[#94a3b8]">{t("mf.lowNone")}</span>}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
          <Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[13.5px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15" />
        </div>
        <div className="w-48"><SelectMenu value={ful} onChange={setFul} ariaLabel={t("fulfillment")} options={[{ value: "", label: t("allTypes") }, ...FULFILLMENT.map((f) => ({ value: f, label: t(`ful.${f}`) }))]} /></div>
        {filter !== "all" && <button type="button" onClick={() => setFilter("all")} className="text-[12.5px] font-bold text-[#0f766e] hover:underline">{t("clearFilter")}</button>}
      </div>

      {orders.length === 0 && (
        <div className={`${card} mt-4 flex flex-col items-center px-6 py-12 text-center`}>
          <StationGlyph s="assembly" size={60} />
          <h2 className="mt-3 text-[16px] font-bold text-[#0b1f3a]">{t("emptyTitle")}</h2>
          <p className="mt-1 max-w-md text-[13.5px] text-[#5b6b80]">{canManage ? t("emptyText") : t("emptyTech")}</p>
          {canManage && <Link prefetch={false} href="/dashboard/construction/shop/new" className={`${btnPri} mt-5`}>{t("newOrder")}</Link>}
        </div>
      )}

      <div id="board" className="scroll-mt-4" />
      {orders.length > 0 && (
        <>
          {/* Celular: una estación a la vez */}
          <div className="mt-4 lg:hidden">
            <div className="bp-scroll -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-2">
              {STATIONS.map((s) => {
                const n = byStation(s).length;
                const on = mobile === s;
                return (
                  <button key={s} type="button" onClick={() => setMobile(s)}
                    className={`flex shrink-0 items-center gap-1.5 rounded-[10px] border-[1.5px] px-3 py-1.5 text-[12.5px] font-bold transition-colors ${on ? "bg-white" : "border-[#e3e9ec] bg-white text-[#5b6b80]"}`}
                    style={on ? { borderColor: STATION_COLOR[s], color: STATION_COLOR[s] } : undefined}>
                    {stationTitle(s)}<span className="text-[11px] opacity-70">{n}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex flex-col gap-2">
              {byStation(mobile).map((o) => <Card key={o.id} o={o} />)}
              {byStation(mobile).length === 0 && <p className="rounded-xl bg-white px-3 py-6 text-center text-[13px] text-[#94a3b8]">{t("colEmpty")}</p>}
            </div>
          </div>

          {/* Computadora: columnas, se arrastra la tarjeta */}
          <div className="bp-scroll mt-4 hidden gap-3 overflow-x-auto pb-3 lg:flex">
            {STATIONS.map((s) => {
              const list = byStation(s);
              return (
                <div key={s} onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver((v) => (v === s ? null : v))}
                  onDrop={(e) => { e.preventDefault(); const o = orders.find((x) => x.id === drag); setOver(null); setDrag(null); if (o) move(o, s); }}
                  className={`flex w-[15.5rem] shrink-0 flex-col rounded-2xl border bg-[#f6f9fa] p-2 transition-colors ${over === s ? "border-[#14a39a] bg-[#e9f7f4]" : "border-[#e8eef1]"}`}>
                  <div className="flex items-center gap-2 px-1 pb-2 pt-1">
                    <StationGlyph s={s} size={28} />
                    <b className="min-w-0 flex-1 truncate text-[13px] text-[#0b1f3a]">{stationTitle(s)}</b>
                    <span className="text-[12px] font-bold text-[#94a3b8]">{list.length}</span>
                  </div>
                  <div className="flex min-h-[4rem] flex-col gap-2">
                    {list.map((o) => <Card key={o.id} o={o} />)}
                    {list.length === 0 && <p className="px-2 py-5 text-center text-[12px] text-[#b6c2cc]">{t("dropHere")}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      <Toast text={toast} />
    </section>
  );
}

function addDays(d: string, n: number) {
  const [y, m, dd] = d.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, dd + n));
  return x.toISOString().slice(0, 10);
}
