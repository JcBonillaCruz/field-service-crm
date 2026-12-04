"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import SelectMenu from "@/components/ui/SelectMenu";
import BarcodeScanner from "@/components/catalog/BarcodeScanner";
import { Toast } from "@/components/sales/SalesBits";
import { CONDITIONS, NEEDS_ATTENTION, ToolsData, WorkTool } from "@/lib/work-tools";
import { ConditionChip, ToolThumb, ToolsArt, WhereIcon, useWhere } from "./ToolBits";
import { MoveModal, ToolFormModal } from "./ToolModals";
import ToolReportsModal from "./ToolReportsModal";

// =====================================================================
// Paso 7.6g · Inventario → Herramientas (dueño, manager y oficina)
//   Quién tiene cada herramienta, dónde está guardada y en qué condición. Escanear abre la cámara directo.
// =====================================================================
type Quick = "all" | "stored" | "out" | "attention" | "confirm";

export default function ToolsWorkspace({ companyId, company = "", userId, data, openNew = false, openReports = false }: { companyId: string; company?: string; userId: string; data: ToolsData; openNew?: boolean; openReports?: boolean }) {
  const t = useTranslations("tools");
  const locale = useLocale();
  const router = useRouter();
  const where = useWhere();
  const { tools, locations, team, pending } = data;
  const [q, setQ] = useState("");
  const [quick, setQuick] = useState<Quick>("all");
  const [place, setPlace] = useState("all");
  const [cond, setCond] = useState("all");
  const [cat, setCat] = useState("all");
  const [archived, setArchived] = useState(false);
  const [form, setForm] = useState<{ tool: WorkTool | null; barcode?: string } | null>(openNew ? { tool: null } : null);
  const [move, setMove] = useState<WorkTool | null>(null);
  const [scan, setScan] = useState(false);
  const [reports, setReports] = useState(openReports); // Paso 7.6h
  const [toast, setToast] = useState("");
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 3200); return () => clearTimeout(tm); } }, [toast]);

  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name ?? "—";
  const active = tools.filter((x) => x.is_active);
  const categories = useMemo(() => Array.from(new Set(tools.map((x) => x.category).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b)), [tools]);
  const waiting = new Set(pending.filter((e) => e.confirm_status === "pending").map((e) => e.tool_id));
  // Entregas que la persona dijo que NO llegaron como se dijo (últimos 30 días)
  const monthAgo = Date.now() - 30 * 864e5;
  const disputes = pending.filter((e) => e.confirm_status === "disputed" && new Date(e.confirmed_at ?? e.created_at).getTime() > monthAgo);
  const holders = useMemo(() => {
    const m = new Map<string, string>();
    active.forEach((x) => { if (x.holder_kind !== "location" && x.holder_name) m.set(`${x.holder_kind}:${x.holder_user_id ?? x.holder_name}`, x.holder_name); });
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [active]);

  const kpi = {
    all: active.length,
    stored: active.filter((x) => x.holder_kind === "location").length,
    out: active.filter((x) => x.holder_kind !== "location").length,
    attention: active.filter((x) => NEEDS_ATTENTION.includes(x.condition)).length,
    confirm: active.filter((x) => waiting.has(x.id)).length,
  };

  const shown = useMemo(() => {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return tools.filter((x) => {
      if (x.is_active === archived) return false;
      if (quick === "stored" && x.holder_kind !== "location") return false;
      if (quick === "out" && x.holder_kind === "location") return false;
      if (quick === "attention" && !NEEDS_ATTENTION.includes(x.condition)) return false;
      if (quick === "confirm" && !waiting.has(x.id)) return false;
      if (place !== "all") {
        if (place.startsWith("loc:") ? x.location_id !== place.slice(4) || x.holder_kind !== "location" : `${x.holder_kind}:${x.holder_user_id ?? x.holder_name}` !== place) return false;
      }
      if (cond !== "all" && x.condition !== cond) return false;
      if (cat !== "all" && (x.category ?? "") !== cat) return false;
      if (!terms.length) return true;
      if (x.barcode && x.barcode.toLowerCase() === q.trim().toLowerCase()) return true;
      const blob = `${x.name} ${x.category ?? ""} ${x.brand ?? ""} ${x.model ?? ""} ${x.serial ?? ""} ${x.barcode ?? ""} ${x.holder_name ?? ""} ${locName(x.location_id)}`.toLowerCase();
      return terms.every((w) => blob.includes(w));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tools, q, quick, place, cond, cat, archived, pending]);

  function onCode(code: string) {
    setScan(false);
    const hit = tools.find((x) => x.is_active && x.barcode && x.barcode.toLowerCase() === code.trim().toLowerCase());
    if (hit) router.push(`/dashboard/inventory/tools/${hit.id}`);
    else { setToast(t("scanNew")); setForm({ tool: null, barcode: code.trim() }); }
  }

  if (data.needsSql) return <div className="px-4 py-6 lg:px-8"><p className="rounded-xl bg-amber-50 px-4 py-3 text-[14px] text-amber-800 ring-1 ring-amber-200">{t("e.sql")}</p></div>;

  const kpis: { k: Quick; label: string; n: number; color: string; icon: string }[] = [
    { k: "all", label: t("kpi.all"), n: kpi.all, color: "#0b1f3a", icon: "M14.5 6.5a4 4 0 0 0 5 5l-8.8 8.8a2.1 2.1 0 0 1-3-3zM14.5 6.5 17 4l3 3-2.5 2.5" },
    { k: "stored", label: t("kpi.stored"), n: kpi.stored, color: "#0f766e", icon: "M3 10.5 12 4l9 6.5V20H3zM8 20v-6h8v6" },
    { k: "out", label: t("kpi.out"), n: kpi.out, color: "#2563eb", icon: "M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20a7 7 0 0 1 14 0" },
    { k: "attention", label: t("kpi.attention"), n: kpi.attention, color: kpi.attention ? "#be123c" : "#64748b", icon: "M12 4 2.5 20h19zM12 10v4.5M12 17.5v.1" },
    { k: "confirm", label: t("kpi.confirm"), n: kpi.confirm, color: kpi.confirm ? "#b45309" : "#64748b", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2" },
  ];
  const placeOptions = [
    { value: "all", label: t("everywhere") },
    ...locations.map((l) => ({ value: `loc:${l.id}`, label: `${l.name} · ${l.kind === "van" ? t("van") : t("warehouse")}` })),
    ...holders.map(([k, name]) => ({ value: k, label: `${name}${k.startsWith("person:") ? ` · ${t("noApp")}` : ""}` })),
  ];
  const filtersOn = q || quick !== "all" || place !== "all" || cond !== "all" || cat !== "all";
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(locale, { month: "short", day: "numeric" });

  return (
    <div className="min-h-full bg-[#f4f6f8] px-4 pb-24 pt-5 lg:px-8 lg:pb-10 lg:pt-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <ToolsArt />
          <div className="min-w-0">
            <h1 className="truncate text-[19px] font-semibold tracking-tight text-[#0b1f3a] lg:text-[21px]">{t("pageTitle")}</h1>
            <p className="text-[13.5px] text-slate-500">{t("pageSub")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setScan(true)}
            className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-[14.5px] font-semibold text-[#0f766e] transition-all hover:-translate-y-0.5 hover:border-[#0f766e]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 8v8M10 8v8M13 8v8M16.5 8v8" /></svg>{t("scan")}
          </button>
          {tools.some((x) => x.is_active) && (
            <button type="button" onClick={() => setReports(true)}
              className="group/r inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-[14.5px] font-semibold text-[#0b1f3a] transition-all hover:-translate-y-0.5 hover:border-[#0f766e] hover:text-[#0f766e]">
              <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-hover/r:-rotate-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4" /></svg>{t("rep.btn")}
            </button>
          )}
          <button type="button" onClick={() => setForm({ tool: null })}
            className="group/n inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0f766e] px-4 text-[15px] font-semibold text-white shadow-sm shadow-[#0f766e]/30 transition-all hover:-translate-y-0.5 hover:bg-[#0c5f59]">
            <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-200 group-hover/n:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>{t("newBtn")}
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map((k) => (
          <button key={k.k} type="button" onClick={() => { setQuick(k.k); setArchived(false); }} aria-pressed={quick === k.k}
            className={`group flex items-center gap-3 rounded-xl border bg-white px-3.5 py-2.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(11,31,58,0.07)] ${quick === k.k ? "border-[#0f766e] ring-2 ring-[#14a39a]/15" : "border-slate-200"}`}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-110" style={{ background: `${k.color}14`, color: k.color }}>
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={k.icon} /></svg>
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[12px] font-medium text-slate-500">{k.label}</span>
              <span className="block text-[16px] font-semibold text-[#0b1f3a]">{k.n}</span>
            </span>
          </button>
        ))}
      </div>

      {/* Paso 7.6g2: si se la entregaron a quien está viendo (dueño/manager/oficina), aquí la confirma o la regresa */}
      {(() => {
        const mineN = active.filter((x) => x.holder_kind === "member" && x.holder_user_id === userId).length;
        const myPending = pending.filter((e) => e.confirm_status === "pending" && e.to_user_id === userId).length;
        if (!mineN && !myPending) return null;
        return (
          <Link prefetch={false} href="/dashboard/inventory/tools?mine=1"
            className={`mt-4 flex items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3 transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(11,31,58,0.07)] ${myPending ? "border-[#fcdca4]" : "border-slate-200"}`}>
            <span className="min-w-0">
              <span className="block text-[14.5px] font-semibold text-[#0b1f3a]">{t("youHave", { n: mineN })}</span>
              {myPending > 0 && <span className="block text-[13px] font-semibold text-[#b45309]">{t("youConfirm", { n: myPending })}</span>}
            </span>
            <span className="shrink-0 whitespace-nowrap rounded-lg bg-[#0f766e] px-3 py-2 text-[13.5px] font-semibold text-white">{t("myTitle")}</span>
          </Link>
        );
      })()}

      {disputes.length > 0 && (
        <div className="mt-4 rounded-xl border border-red-100 bg-white">
          <p className="border-b border-red-50 px-4 py-2.5 text-[14px] font-semibold text-red-600">{t("disputesTitle", { n: disputes.length })}</p>
          <ul className="divide-y divide-slate-100">
            {disputes.slice(0, 5).map((e) => {
              const tool = tools.find((x) => x.id === e.tool_id);
              return (
                <li key={e.id}>
                  <Link prefetch={false} href={`/dashboard/inventory/tools/${e.tool_id}`} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-4 py-2.5 text-[13.5px] hover:bg-[#fff8f8]">
                    <b className="font-semibold text-[#0b1f3a]">{tool?.name ?? "—"}</b>
                    <span className="text-slate-500">{t("disputeLine", { who: e.confirmed_by_name ?? "—", d: fmt(e.confirmed_at ?? e.created_at) })}</span>
                    {e.confirm_condition && <ConditionChip c={e.confirm_condition} small />}
                    {e.confirm_note && <span className="w-full truncate italic text-slate-600">“{e.confirm_note}”</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")}
          className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3.5 text-[14.5px] focus:border-[#0f766e] focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15 sm:max-w-xs" />
        <div className="w-full sm:w-[220px]"><SelectMenu ariaLabel={t("where")} value={place} onChange={setPlace} options={placeOptions} /></div>
        <div className="w-[calc(50%-0.25rem)] sm:w-[190px]"><SelectMenu ariaLabel={t("condition")} value={cond} onChange={setCond}
          options={[{ value: "all", label: t("allConditions") }, ...CONDITIONS.map((c) => ({ value: c, label: t(`cond.${c}`) }))]} /></div>
        {categories.length > 0 && (
          <div className="w-[calc(50%-0.25rem)] sm:w-[180px]"><SelectMenu ariaLabel={t("category")} value={cat} onChange={setCat}
            options={[{ value: "all", label: t("allCategories") }, ...categories.map((c) => ({ value: c, label: c }))]} /></div>
        )}
        {filtersOn && (
          <button type="button" onClick={() => { setQ(""); setQuick("all"); setPlace("all"); setCond("all"); setCat("all"); }}
            className="h-10 whitespace-nowrap px-2 text-[13.5px] font-semibold text-[#0f766e] hover:underline">{t("clear")}</button>
        )}
        <button type="button" onClick={() => setArchived(!archived)} className="ml-auto h-10 whitespace-nowrap px-2 text-[13.5px] font-medium text-slate-500 hover:text-[#0b1f3a]">
          {archived ? t("hideArchived") : t("showArchived")}
        </button>
      </div>

      {tools.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
          <div className="mx-auto w-fit"><ToolsArt size={56} /></div>
          <p className="mt-3 text-[16px] font-semibold text-[#0b1f3a]">{t("emptyTitle")}</p>
          <p className="mx-auto mt-1 max-w-md text-[14px] text-slate-500">{t("emptySub")}</p>
          <button type="button" onClick={() => setForm({ tool: null })} className="mt-4 h-10 rounded-lg bg-[#0f766e] px-4 text-[14.5px] font-semibold text-white">{t("newBtn")}</button>
        </div>
      ) : (
        <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_10rem_5.5rem] gap-3 border-b border-slate-100 bg-[#fafbfc] px-4 py-2.5 text-[12px] font-semibold uppercase tracking-wide text-slate-400 lg:grid">
            <span>{t("h.tool")}</span><span>{t("h.where")}</span><span>{t("h.condition")}</span><span />
          </div>
          {shown.length === 0 ? <p className="px-4 py-10 text-center text-[14px] text-slate-500">{t("noMatch")}</p> : (
            <ul className="divide-y divide-slate-100">
              {shown.map((x) => {
                const w = where(x, locName);
                const sub = [x.category, [x.brand, x.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
                return (
                  <li key={x.id} className="group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-[#f7fbfa] lg:grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_10rem_5.5rem]">
                    <Link prefetch={false} href={`/dashboard/inventory/tools/${x.id}`} className="col-span-2 flex min-w-0 items-center gap-3 pr-20 lg:col-span-1 lg:pr-0">
                      <ToolThumb tool={x} />
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-semibold text-[#0b1f3a] group-hover:text-[#0f766e]">{x.name}</span>
                        <span className="block truncate text-[12.5px] text-slate-500">{sub || (x.barcode ? x.barcode : " ")}</span>
                      </span>
                    </Link>
                    <div className="flex min-w-0 items-center gap-2 lg:order-none col-span-2 lg:col-span-1">
                      <WhereIcon kind={w.icon} />
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] font-medium text-[#0b1f3a]">{w.main}</span>
                        {(w.sub || waiting.has(x.id)) && <span className="block truncate text-[12.5px] text-slate-500">
                          {waiting.has(x.id) && <span className="font-semibold text-[#b45309]">{t("waitingConfirm")} · </span>}{w.sub}</span>}
                      </span>
                    </div>
                    <div className="col-span-2 flex items-center justify-between gap-2 lg:col-span-1"><ConditionChip c={x.condition} />{!x.is_active && <span className="text-[12px] text-slate-400">{t("archived")}</span>}</div>
                    <div className="absolute right-3 top-3 flex items-center gap-1 lg:static lg:justify-end">
                      {x.is_active && (
                        <button type="button" onClick={() => setMove(x)} aria-label={t("handOver")} title={t("handOver")}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-all hover:-translate-y-0.5 hover:bg-[#e9f7f4] hover:text-[#0f766e]">
                          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h13l-3-3M20 16H7l3 3" /></svg>
                        </button>
                      )}
                      <button type="button" onClick={() => setForm({ tool: x })} aria-label={t("edit")} title={t("edit")}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-all hover:-translate-y-0.5 hover:rotate-[-8deg] hover:bg-[#e9f7f4] hover:text-[#0f766e]">
                        <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {form && <ToolFormModal companyId={companyId} tool={form.tool} initialBarcode={form.barcode} locations={locations} categories={categories}
        onClose={() => setForm(null)} onFail={setToast}
        onDone={(m, id) => { const isNew = !form.tool; setForm(null); setToast(m); if (isNew) router.push(`/dashboard/inventory/tools/${id}`); else router.refresh(); }} />}
      {move && <MoveModal companyId={companyId} tool={move} locations={locations} team={team} onClose={() => setMove(null)} onFail={setToast}
        onDone={(m) => { setMove(null); setToast(m); router.refresh(); }} />}
      {reports && <ToolReportsModal companyId={companyId} company={company} tools={tools} locations={locations} team={team} waiting={waiting}
        initial={{ place, cond, cat }} onClose={() => setReports(false)} />}
      <BarcodeScanner open={scan} onClose={() => setScan(false)} onCode={onCode} />
      <Toast text={toast} />
    </div>
  );
}
