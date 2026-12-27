"use client";

import { Unfinished } from "@/components/sales/DraftBits";
import { useToday } from "@/components/Clock";
import { confirmDelete, askConfirm } from "@/lib/confirm";
import RowActions from "@/components/ui/RowActions";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Menu, MenuButton, MenuItem, MenuItems, Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { createClient } from "@/lib/supabase/client";
import {
  BUILTIN_VIEWS, DEFAULT_VIEW, FIELDS, MODULE_INFO, Row, SORTS, ViewDef, applyView, colWidthKey, defaultSort, favKey, lastViewKey,
} from "@/lib/catalog-views";
import {
  SalesDoc, SalesModule, SalesPrefs, Subscription, TONE_TEXT, balanceOf, invoiceStatus, quoteStatus, subStatus,
} from "@/lib/sales";
import { useTranslations } from "next-intl";
import { ViewTx, useViewTx } from "@/i18n/useViewTx";
import { SalesTx, useSalesTx } from "@/i18n/useSalesTx";
import CatalogActionsMenu, { ACTION_ICONS, ActionGroup } from "@/components/catalog/CatalogActionsMenu";
import ExportModal from "@/components/customers/ExportModal";
import BottomSheet from "@/components/customers/BottomSheet";
import MobileSortSheet from "@/components/customers/MobileSortSheet";
import PrefsPanel from "@/components/sales/PrefsPanel";
import { Toast, quoteInk, useQuoteColor } from "@/components/sales/SalesBits";
import { sheetItem } from "@/components/ui/sheet";
import { useSubscriptionsOn } from "@/components/module-ctx";

const EXPORT_NAME: Record<SalesModule, "Quotes" | "Invoices" | "Subscriptions"> = { quotes: "Quotes", invoices: "Invoices", subscriptions: "Subscriptions" };
const Star = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 20 20" className={`h-4 w-4 transition-transform duration-200 hover:scale-125 ${on ? "fill-[#f59e0b] text-[#f59e0b]" : "fill-none text-slate-400"}`} stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="m10 2.8 2.2 4.5 5 .7-3.6 3.5.8 5L10 14.2l-4.5 2.3.9-5L2.8 8l5-.7z" strokeLinejoin="round" />
  </svg>
);

export function statusOf(module: SalesModule, r: Row, hoy: string) {
  if (module === "subscriptions") return subStatus(r as Subscription, hoy);
  return module === "quotes" ? quoteStatus(r as SalesDoc, hoy) : invoiceStatus(r as SalesDoc, hoy);
}

export default function SalesWorkspace({ module, rows, customViews, companyId, prefs, children }: {
  module: SalesModule; rows: Row[]; customViews: ViewDef[]; companyId: string; prefs: SalesPrefs; children: React.ReactNode;
}) {
  const subsOn = useSubscriptionsOn(); // Paso C.0m: Suscripciones solo en marketing / SEO
  const t = useTranslations("catalog");
  const ts = useTranslations("salesList");
  const vx = useViewTx(module);
  const hoy = useToday();
  const sx = useSalesTx();
  const pathname = usePathname();
  const router = useRouter();
  const sp = useSearchParams();
  const info = MODULE_INFO[module];
  const base = info.base;

  const [fallbackView, setFallbackView] = useState(DEFAULT_VIEW[module]);
  const [favs, setFavs] = useState<string[]>([]);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const [mSheet, setMSheet] = useState<null | "filter" | "sort" | "new" | "more">(null);
  const [mSearch, setMSearch] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState<"all" | "view">("all");
  const [prefsOpen, setPrefsOpen] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    try {
      const last = localStorage.getItem(lastViewKey(module, companyId));
      if (last) setFallbackView(last);
      setFavs(JSON.parse(localStorage.getItem(favKey(module, companyId)) || "[]"));
      setWidths(JSON.parse(localStorage.getItem(colWidthKey(module, companyId)) || "{}"));
    } catch { /* nada guardado */ }
  }, [module, companyId]);
  // Desde All Settings: /dashboard/quotes?prefs=1 abre las preferencias
  useEffect(() => { if (sp.get("prefs") === "1") setPrefsOpen(true); }, [sp]);

  const allViews = useMemo(() => [...BUILTIN_VIEWS[module], ...customViews], [module, customViews]);
  const viewId = sp.get("view") || fallbackView;
  const view = allViews.find((v) => v.id === viewId) ?? BUILTIN_VIEWS[module][0];
  const sort = sp.get("sort") || defaultSort(module);
  const dir = (sp.get("dir") as "asc" | "desc") || (sp.get("sort") ? "asc" : "desc");
  const q = sp.get("q") || "";
  const list = useMemo(() => applyView(module, rows, view, q, sort, dir, hoy), [module, rows, view, q, sort, dir, hoy]);
  const columns = useMemo(() => view.columns.map((k) => FIELDS[module].find((f) => f.key === k)).filter(Boolean) as typeof FIELDS["quotes"], [view, module]);
  const flash = useCallback((m: string) => { setToast(m); setTimeout(() => setToast(""), 2600); }, []);

  const rest = pathname.slice(base.length);
  const seg = rest.split("/").filter(Boolean);
  const isForm = seg[0] === "new" || seg[0] === "views" || seg[0] === "import" || seg[1] === "edit";
  const selectedId = seg.length === 1 && !isForm ? seg[0] : null;
  if (isForm) return <>{children}</>;

  function setParams(patch: Record<string, string | null>) {
    const p = new URLSearchParams(sp.toString());
    Object.entries(patch).forEach(([k, v]) => (v == null ? p.delete(k) : p.set(k, v)));
    const s = p.toString();
    router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
  }
  function switchView(id: string) {
    try { localStorage.setItem(lastViewKey(module, companyId), id); } catch { /* */ }
    setFallbackView(id); setChecked(new Set());
    setParams({ view: id });
  }
  function applySort(value: string) {
    const nextDir = value === sort ? (dir === "asc" ? "desc" : "asc") : ["created", "date", "updated"].includes(value) ? "desc" : "asc";
    setParams({ sort: value, dir: nextDir });
  }
  async function toggleFav(v: ViewDef) {
    if (v.builtin) {
      const next = favs.includes(v.id) ? favs.filter((x) => x !== v.id) : [...favs, v.id];
      setFavs(next);
      try { localStorage.setItem(favKey(module, companyId), JSON.stringify(next)); } catch { /* */ }
      return;
    }
    await createClient().from("list_views").update({ is_favorite: !v.is_favorite }).eq("id", v.id);
    router.refresh();
  }
  const isFav = (v: ViewDef) => (v.builtin ? favs.includes(v.id) : Boolean(v.is_favorite));

  function resizeStart(key: string, e: React.MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    const startX = e.clientX;
    const startW = widths[key] ?? FIELDS[module].find((f) => f.key === key)?.width ?? 150;
    const move = (ev: MouseEvent) => setWidths((w) => ({ ...w, [key]: Math.max(80, startW + ev.clientX - startX) }));
    const up = () => {
      document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up);
      document.body.style.cursor = "";
      setWidths((w) => { try { localStorage.setItem(colWidthKey(module, companyId), JSON.stringify(w)); } catch { /* */ } return w; });
    };
    document.body.style.cursor = "col-resize";
    document.addEventListener("mousemove", move); document.addEventListener("mouseup", up);
  }

  const table = module === "subscriptions" ? "subscriptions" : "sales_docs";
  async function bulk(action: "sent" | "cancel" | "delete", only?: string[], name?: string) {
    const ids = only ?? Array.from(checked);
    if (!ids.length) return;
    const what = vx.count(ids.length).toLowerCase();
    if (action === "delete" && !(await confirmDelete({ title: name ? ts("delOne", { what: vx.one.toLowerCase(), name }) : t("delMany", { what }), download: { filename: table, data: async () => (await createClient().from(table).select("*").in("id", ids)).data } }))) return;
    if (action === "cancel" && !(await askConfirm({ title: ts("cancelQ", { what }), confirmLabel: ts("cancelThem"), cancelLabel: ts("keep"), tone: "danger" }))) return;
    setBusy(action);
    const supabase = createClient();
    const now = new Date().toISOString();
    const { error } = action === "delete" ? await supabase.from(table).delete().in("id", ids)
      : action === "cancel" ? await supabase.from("subscriptions").update({ status: "cancelled", cancelled_at: now }).in("id", ids)
        : await supabase.from("sales_docs").update({ status: "sent", sent_at: now }).in("id", ids).eq("status", "draft");
    setBusy("");
    if (error) return flash(action === "delete" ? t("eDelMany") : t("eStatus"));
    if (!only) setChecked(new Set());
    if (action === "delete" && selectedId && ids.includes(selectedId)) router.replace(base);
    router.refresh();
    flash(action === "delete" ? t("deleted") : action === "cancel" ? ts("cancelled") : ts("markedSent"));
  }
  function resetWidths() {
    setWidths({});
    try { localStorage.removeItem(colWidthKey(module, companyId)); } catch { /* */ }
    flash(t("widthsReset"));
  }
  const openExport = (scope: "all" | "view") => { setExportScope(scope); setExportOpen(true); };

  const groups: ActionGroup[] = [
    { kind: "sub", label: t("sortBy"), icon: ACTION_ICONS.sort, items: SORTS[module].map((s) => ({ label: vx.field(s.value, s.label), onClick: () => applySort(s.value), active: s.value === sort, dir })) },
    { kind: "divider" },
    ...(module !== "subscriptions" ? [{ kind: "item" as const, label: t("importX", { x: vx.many, lx: vx.many.toLowerCase() }), icon: ACTION_ICONS.import, onClick: () => router.push(`${base}/import`) }] : []),
    { kind: "sub", label: t("export"), icon: ACTION_ICONS.export, items: [
      { label: t("exportX", { x: vx.many, lx: vx.many.toLowerCase() }), onClick: () => openExport("all") }, { label: t("exportView"), onClick: () => openExport("view") },
    ] },
    { kind: "divider" },
    { kind: "item", label: t("prefs"), icon: ACTION_ICONS.prefs, onClick: () => setPrefsOpen(true) },
    { kind: "item", label: t("refresh"), icon: ACTION_ICONS.refresh, onClick: () => { router.refresh(); flash(t("refreshed")); } },
    { kind: "item", label: t("resetWidths"), icon: ACTION_ICONS.reset, onClick: resetWidths },
  ];

  const customizeHref = view.builtin ? `${base}/views/new?from=${view.id}` : `${base}/views/${view.id}/edit`;
  const allChecked = list.length > 0 && list.every((r) => checked.has(r.id));
  const toggleAll = () => setChecked(allChecked ? new Set() : new Set(list.map((r) => r.id)));
  const toggleOne = (id: string) => setChecked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const viewMenu = (
    <Popover className="relative min-w-0">
      <PopoverButton className={`group flex min-w-0 items-center gap-2 rounded-lg font-semibold tracking-tight text-[#0b1f3a] focus:outline-none ${selectedId ? "text-lg" : "text-2xl"}`}>
        <span className="truncate">{vx.view(view)}</span>
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-[#0f766e] transition-transform duration-200 group-data-[open]:rotate-180" fill="currentColor" aria-hidden="true"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
      </PopoverButton>
      <PopoverPanel anchor="bottom start" transition
        className="z-[70] mt-1 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_12px_40px_rgba(15,40,60,0.16)] transition duration-150 ease-out data-[closed]:scale-95 data-[closed]:opacity-0">
        {({ close }) => {
          const line = (v: ViewDef) => {
            const on = v.id === view.id;
            return (
              <div key={v.id} className={`group/v flex items-center gap-1 rounded-lg pr-2 transition-colors ${on ? "bg-[#cdebe3] font-semibold text-[#0b3f3b]" : "text-slate-700 hover:bg-[#e3f4ef]"}`}>
                <button type="button" onClick={() => { switchView(v.id); close(); }} className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm">{vx.shortView(v)}</button>
                {!v.builtin && (
                  <Link prefetch={false} href={`${base}/views/${v.id}/edit`} onClick={() => close()} aria-label={t("editView")} className={`rounded p-1 opacity-0 transition-opacity group-hover/v:opacity-100 "text-slate-500 hover:text-[#0f766e]"`}>
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" strokeLinejoin="round" /></svg>
                  </Link>
                )}
                <button type="button" onClick={() => toggleFav(v)} aria-label={isFav(v) ? t("unfav") : t("fav")} className={`rounded p-1 `}><Star on={isFav(v)} /></button>
              </div>
            );
          };
          const favList = allViews.filter(isFav);
          return (
            <>
              {favList.length > 0 && (<><p className="px-4 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("favorites")}</p>{favList.map(line)}<div className="my-1 border-t border-slate-100" /></>)}
              {BUILTIN_VIEWS[module].map(line)}
              {customViews.length > 0 && (<><div className="my-1 border-t border-slate-100" /><p className="px-4 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("customViews")}</p>{customViews.map(line)}</>)}
              <div className="mt-1 border-t border-slate-100 pt-1">
                <Link prefetch={false} href={`${base}/views/new`} onClick={() => close()} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[#0f766e] transition-colors hover:bg-[#e3f4ef]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0f766e] text-white"><svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M10 5v10M5 10h10" /></svg></span>
                  {t("newView")}
                </Link>
              </div>
            </>
          );
        }}
      </PopoverPanel>
    </Popover>
  );

  const plus = <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-200 group-hover/n:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M10 4.5v11M4.5 10h11" /></svg>;
  // Botón "+ New" (en Quotes trae flechita: One-Time o Subscription, como Zoho)
  const newButton = (
    <div className="flex shrink-0">
      <Link prefetch={false} href={`${base}/new`} aria-label={t("newX", { x: vx.one })}
        className={`group/n flex h-10 items-center gap-1.5 bg-[#0b1f3a] text-[15px] font-semibold text-white shadow-sm shadow-[#0b1f3a]/30 transition-colors hover:bg-[#152b4d] ${module === "quotes" && subsOn ? "rounded-l-lg" : "rounded-lg"} ${selectedId ? "w-10 justify-center" : "px-4"}`}>
        {plus}{!selectedId && t("new")}
      </Link>
      {module === "quotes" && subsOn && (
        <Menu>
          <MenuButton aria-label={ts("moreWays")} className="group flex h-10 w-9 items-center justify-center rounded-r-lg border-l border-white/25 bg-[#0b1f3a] text-white hover:bg-[#152b4d] focus:outline-none">
            <svg viewBox="0 0 20 20" className="h-4 w-4 transition-transform group-data-[open]:rotate-180" fill="currentColor"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
          </MenuButton>
          <MenuItems anchor="bottom end" transition className="z-[80] mt-1 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_12px_40px_rgba(15,40,60,0.16)] transition duration-150 data-[closed]:scale-95 data-[closed]:opacity-0 focus:outline-none">
            <MenuItem><Link prefetch={false} href={`${base}/new`} className="block rounded-lg px-3 py-2 text-sm text-slate-700 data-[focus]:bg-[#e9f7f4] data-[focus]:text-[#0b1f3a]">{ts("oneTime")}</Link></MenuItem>
            <MenuItem><Link prefetch={false} href="/dashboard/subscriptions/new" className="block rounded-lg px-3 py-2 text-sm text-slate-700 data-[focus]:bg-[#e9f7f4] data-[focus]:text-[#0b1f3a]">{ts("forSub")}</Link></MenuItem>
          </MenuItems>
        </Menu>
      )}
    </div>
  );

  const listPane = selectedId
    ? "hidden w-full shrink-0 flex-col border-r border-slate-200 bg-white lg:flex lg:w-[360px]"
    : "flex w-full min-w-0 flex-col bg-white";
  const noun = (n: number) => vx.count(n);

  return (
    <div className="lg:flex lg:h-[calc(100vh-4rem)] lg:overflow-hidden">
      <div className={listPane}>
        {/* ====== Celular: título, buscar, ordenar y filtro (como la app de Zoho) ====== */}
        <div className="shrink-0 border-b border-slate-100 bg-white px-4 pb-2 pt-5 lg:hidden">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#0b1f3a]">{vx.many}</h1>
            <div className="flex items-center gap-0.5">
              <button type="button" aria-label={t("search")} onClick={() => setMSearch((v) => !v)}
                className={`flex h-12 w-12 items-center justify-center rounded-xl ${mSearch || q ? "bg-[#e9f7f4] text-[#0f766e]" : "text-slate-700 active:bg-slate-100"}`}>
                <svg viewBox="0 0 20 20" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.9"><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" strokeLinecap="round" /></svg>
              </button>
              <button type="button" aria-label={t("sort")} onClick={() => setMSheet("sort")} className="flex h-12 w-12 items-center justify-center rounded-xl text-slate-700 active:bg-slate-100">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M8 4v16m0 0-3-3m3 3 3-3M13 6h8M13 11h5M13 16h3" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <button type="button" aria-label={t("more")} onClick={() => setMSheet("more")} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 active:bg-slate-100">
                <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor"><circle cx="4.5" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="15.5" cy="10" r="1.6" /></svg>
              </button>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <button type="button" onClick={() => setMSheet("filter")} className="flex items-center gap-1.5 border-b-2 border-[#0f766e] pb-0.5 text-[15px] font-semibold text-[#0f766e]">
              {vx.shortView(view)}
              <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
            </button>
            <span className="text-xs text-slate-500">{noun(list.length)}</span>
          </div>
          {(mSearch || q) && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 focus-within:border-[#0f766e] focus-within:bg-white">
              <svg viewBox="0 0 20 20" className="h-4 w-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" strokeLinecap="round" /></svg>
              <input key={q} autoFocus defaultValue={q} placeholder={t("searchX", { x: vx.many.toLowerCase() })} autoComplete="off"
                onChange={(e) => { const v = e.target.value; clearTimeout(searchTimer.current); searchTimer.current = setTimeout(() => setParams({ q: v.trim() || null }), 300); }}
                className="w-full bg-transparent py-2.5 text-[15px] focus:outline-none" />
            </div>
          )}
        </div>

        {/* Paso G.1: lo que se quedó a medias */}
        {module !== "subscriptions" && <Unfinished companyId={companyId} module={module} />}
        {/* ====== Computadora ====== */}
        <div className={`hidden shrink-0 items-center justify-between gap-3 border-b border-slate-200 lg:flex ${selectedId ? "px-4 py-3" : "px-5 py-4 sm:px-6"}`}>
          {viewMenu}
          <div className="flex shrink-0 items-center gap-2">
            {newButton}
            <CatalogActionsMenu groups={groups} side={selectedId ? "right" : "left"} />
          </div>
        </div>

        {checked.size > 0 && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[#bfe7de] bg-[#e9f7f4] px-5 py-2 text-sm animate-[bp-fade_0.2s_ease-out]">
            <span className="font-medium text-[#0b1f3a]">{t("selected", { n: checked.size })}</span>
            {module === "subscriptions" ? (
              <button type="button" disabled={!!busy} onClick={() => bulk("cancel")} className="rounded-md border border-slate-200 bg-white px-3 py-1 hover:border-[#14a39a] hover:text-[#0f766e]">{ts("cancel")}</button>
            ) : (
              <button type="button" disabled={!!busy} onClick={() => bulk("sent")} className="rounded-md border border-slate-200 bg-white px-3 py-1 hover:border-[#14a39a] hover:text-[#0f766e]">{ts("markSent")}</button>
            )}
            <button type="button" disabled={!!busy} onClick={() => bulk("delete")} className="rounded-md border border-red-200 bg-white px-3 py-1 text-red-600 hover:bg-red-50">{t("delete")}</button>
            <button type="button" onClick={() => setChecked(new Set())} className="ml-auto text-slate-500 hover:text-slate-800">{t("clear")}</button>
          </div>
        )}

        <div className="min-h-0 flex-1 lg:overflow-auto">
          {list.length === 0 ? (
            <Empty module={module} filtered={rows.length > 0} base={base} />
          ) : selectedId ? (
            <ul className="divide-y divide-slate-100">
              {list.map((r) => <CompactRow key={r.id} vx={vx} sx={sx} module={module} r={r} active={r.id === selectedId} base={base} checked={checked.has(r.id)} onCheck={() => toggleOne(r.id)} />)}
            </ul>
          ) : (
            <>
              <table className="hidden w-max min-w-full table-fixed border-separate border-spacing-0 text-sm lg:table">
                <colgroup>
                  <col style={{ width: 44 }} /><col style={{ width: 44 }} />
                  {columns.map((c) => <col key={c.key} style={{ width: widths[c.key] ?? c.width }} />)}
                  <col style={{ width: 100 }} />
                </colgroup>
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#fafbfc] text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="border-b border-slate-200 py-3 pl-4">
                      <Link prefetch={false} href={customizeHref} title={t("customize")} aria-label={t("customize")} className="group/c flex h-6 w-6 items-center justify-center rounded text-[#0f766e] transition-colors hover:bg-[#0f766e] hover:text-white">
                        <svg viewBox="0 0 20 20" className="h-4 w-4 transition-transform duration-300 group-hover/c:rotate-90" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 6h9M15 6h2M3 14h3M9 14h8M13 4v4M7 12v4" /></svg>
                      </Link>
                    </th>
                    <th className="border-b border-slate-200 py-3"><input type="checkbox" checked={allChecked} onChange={toggleAll} aria-label={t("selectAll")} className="h-4 w-4 cursor-pointer rounded accent-[#0f766e]" /></th>
                    {columns.map((c) => (
                      <th key={c.key} className={`group/h relative select-none border-b border-slate-200 px-3 py-3 ${c.align === "right" ? "text-right" : ""}`}>
                        <button type="button" onClick={() => SORTS[module].some((s) => s.value === c.key) && applySort(c.key)}
                          className={`inline-flex max-w-full items-center gap-1 truncate uppercase ${SORTS[module].some((s) => s.value === c.key) ? "hover:text-[#0f766e]" : "cursor-default"}`}>
                          {vx.field(c.key, c.label)}
                          {sort === c.key && <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 text-[#0f766e] ${dir === "asc" ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M10 4v12m0 0-4-4m4 4 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                        </button>
                        <span onMouseDown={(e) => resizeStart(c.key, e)} className="absolute inset-y-2 right-0 w-2 cursor-col-resize border-r-2 border-transparent transition-colors group-hover/h:border-slate-300 hover:!border-[#14a39a]" />
                      </th>
                    ))}
                    <th className="border-b border-slate-200" />
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id} onClick={() => router.push(`${base}/${r.id}`)} className={`group cursor-pointer transition-colors ${checked.has(r.id) ? "bg-[#e9f7f4]" : "hover:bg-[#f0faf7]"}`}>
                      <td className="border-b border-slate-100 py-3 pl-4" />
                      <td className="border-b border-slate-100 py-3" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" checked={checked.has(r.id)} onChange={() => toggleOne(r.id)} aria-label={t("select")} className="h-4 w-4 cursor-pointer rounded accent-[#0f766e]" />
                      </td>
                      {columns.map((c) => <Cell key={c.key} vx={vx} sx={sx} module={module} r={r} k={c.key} align={c.align} base={base} />)}
                      <td className="border-b border-slate-100 pr-3">
                        <RowActions label={String((r as { number?: string }).number ?? "")} editHref={`${base}/${r.id}/edit`}
                          onDelete={() => bulk("delete", [r.id], String((r as { number?: string }).number ?? ""))} className="justify-end" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul className="divide-y divide-slate-100 lg:hidden">
                {list.map((r) => <CompactRow key={r.id} vx={vx} sx={sx} module={module} r={r} active={false} base={base} />)}
              </ul>
              <p className="hidden px-6 py-4 text-xs text-slate-400 lg:block">{noun(list.length)}</p>
            </>
          )}
        </div>
      </div>

      <div className={selectedId ? "flex min-w-0 flex-1 flex-col bg-white" : "hidden"}>
        <div className="min-h-0 flex-1 lg:overflow-y-auto">{children}</div>
      </div>

      {!selectedId && (
        <button type="button" onClick={() => router.push(`${base}/new`)} aria-label={t("newX", { x: vx.one })}
          className="fixed bottom-6 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#0b1f3a] text-white shadow-lg shadow-[#0b1f3a]/30 transition-transform active:scale-95 lg:hidden">
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M12 5v14M5 12h14" strokeLinecap="round" /></svg>
        </button>
      )}

      <BottomSheet open={mSheet === "filter"} onClose={() => setMSheet(null)} title={t("filter")}>
        <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("defaultFilters")}</p>
        <ul className="space-y-0.5">
          {allViews.map((v, i) => {
            const on = v.id === view.id;
            return (
              <li key={v.id}>
                {i === BUILTIN_VIEWS[module].length && <p className="mb-2 mt-4 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("customViews")}</p>}
                <button type="button" onClick={() => { switchView(v.id); setMSheet(null); }}
                  className={sheetItem(on)}>
                  {vx.shortView(v)}
                  {on && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0f766e] text-white"><svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg></span>}
                </button>
              </li>
            );
          })}
        </ul>
      </BottomSheet>
      {mSheet === "sort" && (
        <MobileSortSheet open onClose={() => setMSheet(null)} sort={sort} dir={dir} options={SORTS[module].map((s) => ({ ...s, label: vx.field(s.value, s.label) }))}
          onApply={(value, d) => { setParams({ sort: value, dir: d }); setMSheet(null); }} />
      )}

      <BottomSheet open={mSheet === "more"} onClose={() => setMSheet(null)} title={t("more")}>
        <div className="space-y-1">
          <button type="button" onClick={() => { setMSheet(null); openExport("all"); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-slate-700 transition-all hover:bg-[#f6fbfa] active:scale-[0.98] active:bg-[#e9f7f4]">
            <svg viewBox="0 0 20 20" className="h-5 w-5 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M10 12V3m0 0L6.5 6.5M10 3l3.5 3.5M4 14v1.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V14" strokeLinecap="round" strokeLinejoin="round" /></svg>{t("exportAll", { x: vx.many.toLowerCase() })}
          </button>
          <button type="button" onClick={() => { setMSheet(null); openExport("view"); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-slate-700 transition-all hover:bg-[#f6fbfa] active:scale-[0.98] active:bg-[#e9f7f4]">
            <svg viewBox="0 0 20 20" className="h-5 w-5 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M10 12V3m0 0L6.5 6.5M10 3l3.5 3.5M4 14v1.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V14" strokeLinecap="round" strokeLinejoin="round" /></svg>{t("exportThis", { n: list.length })}
          </button>
          {module !== "subscriptions" && (
          <button type="button" onClick={() => { setMSheet(null); router.push(`${base}/import`); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-slate-700 transition-all hover:bg-[#f6fbfa] active:scale-[0.98] active:bg-[#e9f7f4]">
            <svg viewBox="0 0 20 20" className="h-5 w-5 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 14v1.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V14" strokeLinecap="round" strokeLinejoin="round" /></svg>{t("importCsv", { x: vx.many.toLowerCase() })}
          </button>
          )}
          <p className="px-3 pt-1 text-[13px] text-slate-500">{t("dataYours")}</p>
        </div>
      </BottomSheet>
      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} initialModule={EXPORT_NAME[module]} defaultScope={exportScope}
        view={{ module: EXPORT_NAME[module], label: vx.shortView(view), ids: list.map((r) => r.id), columns: view.columns }} />
      <PrefsPanel open={prefsOpen} onClose={() => setPrefsOpen(false)} module={module} companyId={companyId} prefs={prefs} />
      <Toast text={toast} />
    </div>
  );
}

function Cell({ vx, sx, module, r, k, align, base }: { vx: ViewTx; sx: SalesTx; module: SalesModule; r: Row; k: string; align?: "right"; base: string }) {
  const td = `truncate border-b border-slate-100 px-3 py-3 ${align === "right" ? "text-right tabular-nums" : ""}`;
  const quoteColor = useQuoteColor();
  const hoy = useToday();
  if (k === "name") {
    return (
      <td className={td}>
        <Link prefetch={false} href={`${base}/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-[#0f766e] hover:underline">{(r as SalesDoc).number}</Link>
      </td>
    );
  }
  if (k === "status") {
    const s = statusOf(module, r, hoy);
    const c = quoteColor(s);
    return <td className={`${td} text-[12px] font-semibold uppercase tracking-wide ${c ? "" : TONE_TEXT[s.tone]}`} style={c ? { color: quoteInk(c, 0.85) } : undefined}>{sx.status(s)}</td>;
  }
  const text = vx.display(r, k);
  return <td className={`${td} ${k === "amount" || k === "balance" ? "font-medium text-[#0b1f3a]" : k === "customer" ? "text-[#0b1f3a]" : "text-slate-600"}`} title={text}>{text || <span className="text-slate-300">—</span>}</td>;
}

function CompactRow({ vx, sx, module, r, active, base, checked, onCheck }: {
  vx: ViewTx; sx: SalesTx; module: SalesModule; r: Row; active: boolean; base: string; checked?: boolean; onCheck?: () => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { if (active) ref.current?.scrollIntoView({ block: "nearest" }); }, [active]);
  const s = statusOf(module, r, useToday());
  const quoteColor = useQuoteColor();
  const isSub = module === "subscriptions";
  const d = r as SalesDoc; const sub = r as Subscription;
  return (
    <li ref={ref} className={`relative flex items-start gap-3 px-4 py-3 transition-colors ${active ? "bg-[#d7f1eb] before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-[#0f766e]" : "hover:bg-[#f0faf7]"}`}>
      {onCheck && <input type="checkbox" checked={checked} onChange={onCheck} aria-label={vx.t("select" as never)} className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded accent-[#0f766e]" />}
      <Link prefetch={false} href={`${base}/${r.id}`} className="flex min-w-0 flex-1 items-start justify-between gap-3">
        <span className="min-w-0">
          <span className={`block truncate text-[15px] font-medium ${active ? "text-[#0f766e]" : "text-[#0b1f3a]"}`}>{d.customer_name || "—"}</span>
          <span className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] text-slate-500">
            {d.number}<span className="h-1 w-1 rounded-full bg-slate-300" />{isSub ? sx.freq(sub.bill_every, sub.bill_unit) : sx.fmtD(d.doc_date)}
          </span>
          <span className={`mt-1 block text-[11px] font-semibold uppercase tracking-wide ${quoteColor(s) ? "" : TONE_TEXT[s.tone]}`} style={quoteColor(s) ? { color: quoteInk(quoteColor(s)!, 0.85) } : undefined}>{sx.status(s)}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-medium tabular-nums text-[#0b1f3a]">{sx.money(d.total)}</span>
          {module === "invoices" && balanceOf(d) > 0 && balanceOf(d) !== Number(d.total) && <span className="block text-xs text-slate-500">{sx.t("due", { amount: sx.money(balanceOf(d)) })}</span>}
          {isSub && sub.next_billing_date && <span className="block text-xs text-slate-500">{sx.t("next", { date: sx.fmtD(sub.next_billing_date) })}</span>}
        </span>
      </Link>
    </li>
  );
}

function Empty({ module, filtered, base }: { module: SalesModule; filtered: boolean; base: string }) {
  const t = useTranslations("salesList");
  const tc = useTranslations("catalog");
  const [title, body, cta] = [t(`empty.${module}.title`), t(`empty.${module}.body`), t(`empty.${module}.cta`)];
  return (
    <div className="px-6 py-20 text-center">
      {filtered ? (
        <>
          <p className="text-lg font-semibold text-[#0b1f3a]">{tc("emptyView")}</p>
          <p className="mx-auto mt-1 max-w-md text-[15px] text-slate-500">{tc("emptyViewText")}</p>
        </>
      ) : (
        <>
          <p className="text-lg font-semibold text-[#0b1f3a]">{title}</p>
          <p className="mx-auto mt-1 max-w-md text-[15px] text-slate-500">{body}</p>
          <Link prefetch={false} href={`${base}/new`} className="mt-5 inline-block rounded-lg bg-[#0b1f3a] px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-[#152b4d]">{cta}</Link>
        </>
      )}
    </div>
  );
}
