"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import Avatar from "@/components/Avatar";
import CustomersActionsMenu from "@/components/customers/CustomersActionsMenu";
import SearchBox from "@/components/customers/SearchBox";
import ExportModal from "@/components/customers/ExportModal";
import BottomSheet from "@/components/customers/BottomSheet";
import MobileSortSheet from "@/components/customers/MobileSortSheet";
import { cityLine } from "@/lib/customers";
import { listColors } from "@/lib/types";
import Nickname from "@/components/customers/Nickname";
import { ListRow, MOBILE_FILTERS, filterSortCustomers, readListParams } from "@/lib/customer-list";
import CustomerStats from "@/components/customers/CustomerStats";
import { sheetItem } from "@/components/ui/sheet";
import RowActions from "@/components/ui/RowActions";
import { confirmDelete } from "@/lib/confirm";
import { createClient } from "@/lib/supabase/client";
import { useTranslations } from "next-intl";
import { useCustTx } from "@/i18n/useCustTx";
import { useFmt } from "@/i18n/useFmt";
import { Toast } from "@/components/sales/SalesBits";

const dash = <span className="text-slate-300">—</span>;
// C.4f: columnas que se ven en la lista (se escogen con el botón "Columnas"; se recuerda en esta computadora)
const OPT_COLS = [["company", "1.6fr"], ["email", "2fr"], ["phone", "1.3fr"], ["location", "1.4fr"]] as const;
type ColKey = (typeof OPT_COLS)[number][0];
const gridOf = (vis: ColKey[]) => ({ gridTemplateColumns: ["2fr", ...OPT_COLS.filter(([k]) => vis.includes(k)).map(([, w]) => w)].join(" ") });

export default function CustomersWorkspace({
  customers,
  money = {},
  canImport,
  canExport,
  children,
}: {
  customers: ListRow[];
  money?: Record<string, { receivable: number; credit: number }>;
  canImport: boolean;
  canExport: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations("customers");
  const cx = useCustTx();
  const pathname = usePathname();
  const router = useRouter();
  const sp = useSearchParams();
  const [exportOpen, setExportOpen] = useState(false);
  const [mSheet, setMSheet] = useState<null | "filter" | "sort" | "more">(null);
  const [mSearchOpen, setMSearchOpen] = useState(false);
  // Paso C.2d: seleccionar varios (o todos) y borrarlos de golpe
  const [sel, setSel] = useState<Set<string>>(new Set());
  // C.2e: los cuadritos empiezan ocultos; aparecen al dejar presionado un cliente (clic sostenido)
  const [selMode, setSelMode] = useState(false);
  useEffect(() => {
    if (!selMode) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setSelMode(false); setSel(new Set()); } };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [selMode]);
  const [vis, setVis] = useState<ColKey[]>(["company", "email", "phone", "location"]);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem("bp-cust-cols") || "null"); if (Array.isArray(v)) setVis(v.filter((k) => OPT_COLS.some(([c]) => c === k))); } catch { /* */ } }, []);
  const toggleCol = (k: ColKey) => setVis((l) => { const n = l.includes(k) ? l.filter((x) => x !== k) : OPT_COLS.map(([c]) => c).filter((c) => c === k || l.includes(c)); try { localStorage.setItem("bp-cust-cols", JSON.stringify(n)); } catch { /* */ } return n; });
  const [bulkBusy, setBulkBusy] = useState<string | null>(null);
  const [bulkMsg, setBulkMsg] = useState("");
  useEffect(() => { if (bulkMsg) { const tm = setTimeout(() => setBulkMsg(""), 4200); return () => clearTimeout(tm); } }, [bulkMsg]);

  // IMPORTANTE: todos los hooks (incluido useMemo) van antes de cualquier return,
  // o React se rompe al cambiar entre la lista y el formulario.
  const m = pathname.match(/^\/dashboard\/customers\/([^/]+)$/);
  const selectedId = m && m[1] !== "new" && m[1] !== "import" && m[1] !== "edit" ? m[1] : null;

  const params = readListParams(Object.fromEntries(sp.entries()));
  const list = useMemo(() => filterSortCustomers(customers, params), [customers, params]);
  // Un color distinto por cliente (el mismo en celular y escritorio, aunque filtres o busques)
  const colorOf = useMemo(() => { const ids = [...customers].sort((a, b) => (a.display_name || "").localeCompare(b.display_name || "") || a.id.localeCompare(b.id)).map((c) => c.id); const cs = listColors(ids); return new Map(ids.map((id, i) => [id, cs[i]])); }, [customers]);
  const colors = list.map((c) => colorOf.get(c.id));

  // Las pantallas de formulario ocupan todo (no llevan lista al lado)
  const isForm = pathname.endsWith("/new") || pathname.endsWith("/import") || pathname.endsWith("/edit");
  if (isForm) return <>{children}</>;
  const onList = pathname === "/dashboard/customers"; // el botón flotante solo aquí
  const view = MOBILE_FILTERS.find((v) => v.value === params.view) ?? MOBILE_FILTERS[0];
  const filtered = Boolean(params.q) || params.view !== "all" || Boolean(params.since);


  function switchView(value: string) {
    const q = new URLSearchParams(sp.toString());
    if (value === "all") q.delete("view"); else q.set("view", value);
    const s = q.toString();
    router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
  }

  // C.4e: clientes nuevos por fecha (desde las tarjetas de arriba)
  function setSince(v: string | null) {
    const q = new URLSearchParams(sp.toString());
    if (v) q.set("since", v); else q.delete("since");
    const s = q.toString();
    router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
  }

  function applySort(value: string, d: "asc" | "desc") {
    const q = new URLSearchParams(sp.toString());
    if (value === "name") q.delete("sort"); else q.set("sort", value);
    if (d === "desc") q.set("dir", "desc"); else q.delete("dir");
    const s = q.toString();
    router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
    setMSheet(null);
  }

  // Borra en grupos de 200; si un grupo falla (ej. un cliente con facturas), prueba uno por uno
  async function bulkDelete(ids: string[]) {
    if (!ids.length || bulkBusy) return;
    const sb = createClient();
    const ok = await confirmDelete({
      title: t("bulkDelTitle", { n: ids.length }), message: t("bulkDelMsg"),
      download: { filename: "clientes-respaldo", data: async () => {
        const out: unknown[] = [];
        for (let i = 0; i < ids.length; i += 200) {
          const { data } = await sb.from("customers").select("*, customer_addresses(*), customer_phones(*), customer_emails(*)").in("id", ids.slice(i, i + 200));
          out.push(...(data ?? []));
        }
        return out;
      } },
    });
    if (!ok) return;
    let done = 0; let failed = 0;
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      setBulkBusy(t("bulkDeleting", { n: done, total: ids.length }));
      const { error } = await sb.from("customers").delete().in("id", chunk);
      if (!error) { done += chunk.length; continue; }
      for (const id of chunk) {
        const r = await sb.from("customers").delete().eq("id", id);
        if (r.error) failed++; else done++;
        setBulkBusy(t("bulkDeleting", { n: done, total: ids.length }));
      }
    }
    setBulkBusy(null); setSel(new Set()); setSelMode(false);
    setBulkMsg(failed ? t("bulkDelPartial", { n: done, f: failed }) : t("bulkDelDone", { n: done }));
    if (selectedId && ids.includes(selectedId)) router.replace("/dashboard/customers");
    router.refresh();
  }
  const visibleIds = list.map((c) => c.id);
  const allOn = visibleIds.length > 0 && visibleIds.every((id) => sel.has(id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSel(allOn ? new Set() : new Set(visibleIds));
  const startSelect = (id: string) => { if (!canImport) return; setSelMode(true); setSel((s) => new Set(s).add(id)); };
  const exitSelect = () => { setSelMode(false); setSel(new Set()); };
  const rowSel = (id: string) => ({ selMode, checked: sel.has(id), onToggle: () => toggle(id), onLong: canImport ? () => startSelect(id) : undefined });

  const listPane = selectedId
    ? "hidden w-full shrink-0 flex-col border-r border-slate-200 bg-white lg:flex lg:w-[340px]"
    : "flex w-full flex-col";
  const detailPane = selectedId ? "flex w-full min-w-0 flex-1 flex-col overflow-x-hidden bg-[#f4f6f8] lg:w-auto" : "hidden";

  return (
    <div className="lg:flex lg:h-[calc(100vh-4rem)] lg:overflow-hidden">
      {/* ---------- LISTA ---------- */}
      <div className={listPane}>
        <div className="shrink-0 border-b border-slate-100">
          {/* ====== Escritorio ====== */}
          <div className={`hidden lg:block ${selectedId ? "px-4 pt-4 pb-3" : "px-5 pt-6 pb-4 sm:px-8"}`}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Menu>
                  <MenuButton className={`group flex items-center gap-2 font-semibold tracking-tight text-[#0b1f3a] focus:outline-none ${selectedId ? "text-lg" : "text-2xl sm:text-3xl"}`}>
                    <span className="truncate">{cx.view(view.value)}</span>
                    {/* C.4e: filtro (Todos · Residenciales · Comerciales · sin teléfono…) */}
                    <span className={`flex shrink-0 items-center justify-center rounded-lg border transition-colors group-hover:border-[#14a39a] group-hover:bg-[#e9f7f4] group-data-[open]:border-[#0f766e] group-data-[open]:bg-[#e9f7f4] ${selectedId ? "h-7 w-7" : "h-8 w-8"} ${params.view !== "all" ? "border-[#0f766e] bg-[#e9f7f4] text-[#0f766e]" : "border-slate-200 text-[#0f766e]"}`}>
                      <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 5h17l-6.5 7.6V19l-4 1.8v-8.2z" /></svg>
                    </span>
                  </MenuButton>
                  <MenuItems anchor="bottom start" transition
                    className="z-50 mt-1 w-56 rounded-xl border border-slate-200 bg-white py-1 shadow-[0_12px_40px_rgba(15,40,60,0.14)] transition duration-150 ease-out focus:outline-none data-[closed]:scale-95 data-[closed]:opacity-0">
                    {MOBILE_FILTERS.map((v) => (
                      <MenuItem key={v.value}>
                        <button type="button" onClick={() => switchView(v.value)}
                          className="flex w-full items-center justify-between px-4 py-2 text-left text-sm text-slate-700 data-[focus]:bg-[#d7f1eb] data-[focus]:text-[#0b1f3a]">
                          {cx.view(v.value)}
                          {v.value === view.value && (
                            <svg viewBox="0 0 20 20" className="h-4 w-4 text-[#0f766e]" fill="currentColor" aria-hidden="true">
                              <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" />
                            </svg>
                          )}
                        </button>
                      </MenuItem>
                    ))}
                  </MenuItems>
                </Menu>
                {!selectedId && <p className="mt-0.5 text-sm text-slate-500">{t("count", { n: list.length })}</p>}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {selectedId ? (
                  <Link prefetch={false} href="/dashboard/customers/new" aria-label={t("newCustomer")} className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0f766e] text-white hover:bg-[#0c5f58]">
                    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 4v12M4 10h12" strokeLinecap="round" /></svg>
                  </Link>
                ) : (
                  <Link prefetch={false} href="/dashboard/customers/new" className="rounded-lg bg-[#0f766e] px-4 py-2.5 text-[15px] font-semibold text-white hover:bg-[#0c5f58]">{t("new")}</Link>
                )}
                <CustomersActionsMenu params={params} basePath={pathname} canImport={canImport} canExport={canExport} onExport={() => setExportOpen(true)} submenuSide={selectedId ? "right" : "left"} />
              </div>
            </div>
          </div>

          {/* ====== Móvil ====== */}
          <div className="lg:hidden px-4 pt-5 pb-2">
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-[#0b1f3a]">{t("title")}</h1>
              <div className="flex items-center gap-0.5">
                <button type="button" aria-label={t("search")} onClick={() => setMSearchOpen((v) => !v)}
                  className={`flex h-10 w-10 items-center justify-center rounded-lg ${mSearchOpen ? "bg-[#e9f7f4] text-[#0f766e]" : "text-slate-600 active:bg-slate-100"}`}>
                  <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9"><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" strokeLinecap="round" /></svg>
                </button>
                <button type="button" aria-label={t("sortAria")} onClick={() => setMSheet("sort")} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 active:bg-slate-100">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M8 4v16m0 0-3-3m3 3 3-3M13 6h8M13 11h5M13 16h3" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <button type="button" aria-label={t("more")} onClick={() => setMSheet("more")} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 active:bg-slate-100">
                  <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor"><circle cx="4.5" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="15.5" cy="10" r="1.6" /></svg>
                </button>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between">
              <button type="button" onClick={() => setMSheet("filter")} className="flex items-center gap-1.5 border-b-2 border-[#0f766e] pb-0.5 text-[15px] font-semibold text-[#0f766e]">
                {cx.view(params.view)}
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
              </button>
              <span className="text-xs text-slate-500">{t("count", { n: list.length })}</span>
            </div>
          </div>

          {/* C.4e: resumen de clientes (total, nuevos por fecha, este año, comerciales) */}
          {!selectedId && <CustomerStats customers={customers} since={params.since ?? null} view={params.view} onSince={setSince} onView={switchView} />}

          {/* ====== Buscador de la lista: SOLO móvil, y solo montado cuando está abierto ====== */}
          {mSearchOpen && (
            <div className={`pb-4 lg:hidden ${selectedId ? "px-4" : "px-4 sm:px-8"}`}>
              <SearchBox initial={params.q} autoFocus />
            </div>
          )}
        </div>

        {/* filas */}
        <div className="min-h-0 flex-1 lg:overflow-y-auto">
          {list.length === 0 ? (
            <EmptyState filtered={filtered} />
          ) : selectedId ? (
            <ul className="divide-y divide-slate-100">
              {list.map((c, i) => <CompactRow key={c.id} c={c} active={c.id === selectedId} color={colors[i]} />)}
            </ul>
          ) : (
            <div className="px-5 pb-10 sm:px-8">
              {/* C.2e: barra de selección (solo después del clic sostenido) */}
              {selMode && (
                <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[#b9e3da] bg-[#f3fbf8] px-3 py-2.5 text-[13.5px] sm:px-4">
                  <span className="font-bold text-[#0b1f3a]">{bulkBusy ?? t("bulkSelected", { n: sel.size })}</span>
                  {!bulkBusy && <>
                    <button type="button" onClick={() => bulkDelete(Array.from(sel))} disabled={!sel.size}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#fecdd3] bg-white px-3 py-1.5 font-bold text-[#be123c] transition-colors hover:bg-[#fff1f2] disabled:opacity-40">
                      <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10" /></svg>{t("bulkDelete", { n: sel.size })}
                    </button>
                    <button type="button" onClick={exitSelect} className="rounded-lg px-2.5 py-1.5 font-semibold text-slate-500 transition-colors hover:bg-white hover:text-[#0b1f3a]">{t("bulkCancel")}</button>
                  </>}
                </div>
              )}
              {/* Celular: filas compactas (avatar + nombre principal + correo), caben más clientes por pantalla */}
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white md:hidden">
                {selMode && (
                  <button type="button" onClick={toggleAll} className="flex w-full items-center gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3 text-left text-[14px] font-semibold text-[#0b1f3a]">
                    <SelBox on={allOn} some={!allOn && sel.size > 0} label={t("bulkSelectAllAria")} />{t("bulkSelectAllLabel")}
                  </button>
                )}
                <ul className="divide-y divide-slate-100">
                  {list.map((c, i) => <MobileRow key={c.id} c={c} m={money[c.id]} color={colors[i]} {...rowSel(c.id)} />)}
                </ul>
              </div>
              <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white md:block">
                <div className="hidden items-center border-b border-slate-100 bg-slate-50/70 md:flex">
                  {selMode && <span className="flex w-12 shrink-0 justify-center pl-2"><SelBox on={allOn} some={!allOn && sel.size > 0} onClick={toggleAll} label={t("bulkSelectAllAria")} /></span>}
                  <div className={`grid flex-1 gap-4 py-2.5 pr-5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 ${selMode ? "" : "pl-5"}`} style={gridOf(vis)}>
                    {selMode
                      ? <button type="button" onClick={toggleAll} className="text-left font-bold uppercase text-[#0f766e] hover:underline">{t("bulkSelectAllLabel")}</button>
                      : <span>{t("cName")}</span>}
                    {vis.includes("company") && <span>{t("cCompany")}</span>}{vis.includes("email") && <span>{t("cEmail")}</span>}
                    {vis.includes("phone") && <span>{t("cPhone")}</span>}{vis.includes("location") && <span>{t("cLocation")}</span>}
                  </div>
                  {/* C.4f: qué columnas quieres ver */}
                  <Menu>
                    <MenuButton title={t("columns")} aria-label={t("columns")} className="mr-3 flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-slate-600 transition-colors hover:border-[#14a39a] hover:bg-[#e9f7f4] hover:text-[#0f766e] focus:outline-none data-[open]:border-[#0f766e] data-[open]:text-[#0f766e]">
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M9.5 4.5v15M15 4.5v15" /></svg>
                      {t("columns")}
                    </MenuButton>
                    <MenuItems anchor="bottom end" transition className="z-50 mt-1 w-56 rounded-xl border border-slate-200 bg-white py-1.5 shadow-[0_12px_40px_rgba(15,40,60,0.14)] transition duration-150 ease-out focus:outline-none data-[closed]:scale-95 data-[closed]:opacity-0">
                      <p className="px-4 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("columnsShow")}</p>
                      <div className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-400"><span className="flex h-4 w-4 items-center justify-center rounded border border-slate-300 bg-slate-100 text-[10px]">✓</span>{t("cName")}</div>
                      {OPT_COLS.map(([k]) => (
                        <MenuItem key={k}>
                          <button type="button" onClick={(e) => { e.preventDefault(); toggleCol(k); }} className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-slate-700 data-[focus]:bg-[#e9f7f4]">
                            <span className={`flex h-4 w-4 items-center justify-center rounded border transition-colors ${vis.includes(k) ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-slate-300 bg-white"}`}>
                              {vis.includes(k) && <svg viewBox="0 0 20 20" className="h-3 w-3" fill="currentColor"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>}
                            </span>
                            {t(k === "company" ? "cCompany" : k === "email" ? "cEmail" : k === "phone" ? "cPhone" : "cLocation")}
                          </button>
                        </MenuItem>
                      ))}
                    </MenuItems>
                  </Menu>
                </div>
                <ul className="divide-y divide-slate-100">
                  {list.map((c, i) => <WideRow key={c.id} c={c} color={colors[i]} vis={vis} {...rowSel(c.id)} />)}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ---------- FICHA ---------- */}
      <div className={detailPane}>
        <div className="min-h-0 flex-1 lg:overflow-y-auto">{children}</div>
      </div>

      {/* Botón flotante (móvil) — solo en la lista de clientes */}
      {onList && (
        <Link prefetch={false} href="/dashboard/customers/new" aria-label={t("newCustomer")}
          className="fixed bottom-6 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#0f766e] text-white shadow-lg shadow-[#0f766e]/30 transition-transform active:scale-95 lg:hidden">
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M12 5v14M5 12h14" strokeLinecap="round" /></svg>
        </Link>
      )}

      {/* Hoja: Filtro (móvil) */}
      <BottomSheet open={mSheet === "filter"} onClose={() => setMSheet(null)} title={t("filter")}>
        <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("defaultFilters")}</p>
        <ul className="space-y-0.5">
          {MOBILE_FILTERS.map((v) => {
            const active = v.value === params.view;
            return (
              <li key={v.value}>
                <button type="button" onClick={() => { switchView(v.value); setMSheet(null); }}
                  className={sheetItem(active)}>
                  {cx.view(v.value)}
                  {active && (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0f766e] text-white">
                      <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </BottomSheet>

      {/* Hoja: Ordenar (móvil) */}
      {mSheet === "sort" && (
        <MobileSortSheet open onClose={() => setMSheet(null)} sort={params.sort} dir={params.dir} onApply={applySort} />
      )}

      {/* Hoja: Más información (móvil) */}
      <BottomSheet open={mSheet === "more"} onClose={() => setMSheet(null)} title={t("moreInfo")}>
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3.5">
            <span className="text-slate-700">{t("total")}</span>
            <span className="text-lg font-semibold text-[#0b1f3a]">{list.length}</span>
          </div>
          <button type="button" onClick={() => { setMSheet(null); setExportOpen(true); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-slate-700 transition-all hover:bg-[#f6fbfa] active:scale-[0.98] active:bg-[#e9f7f4]">
            <svg viewBox="0 0 20 20" className="h-5 w-5 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M10 12V3m0 0L6.5 6.5M10 3l3.5 3.5M4 14v1.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V14" strokeLinecap="round" strokeLinejoin="round" /></svg>{t("exportCsv")}
          </button>
          <Link prefetch={false} href="/dashboard/customers/import" onClick={() => setMSheet(null)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-slate-700 transition-all hover:bg-[#f6fbfa] active:scale-[0.98] active:bg-[#e9f7f4]">
            <svg viewBox="0 0 20 20" className="h-5 w-5 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 14v1.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V14" strokeLinecap="round" strokeLinejoin="round" /></svg>{t("importCsv")}
          </Link>
          {canImport && list.length > 0 && (
            <button type="button" onClick={() => { setMSheet(null); bulkDelete(visibleIds); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-[#be123c] transition-all hover:bg-[#fff1f2] active:scale-[0.98]">
              <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10" /></svg>{t("bulkDeleteList", { n: list.length })}
            </button>
          )}
          <p className="px-1 text-[13px] text-slate-500">{t("dataYours")}</p>
        </div>
      </BottomSheet>

      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
      <Toast text={bulkMsg || (bulkBusy && !sel.size ? bulkBusy : "")} />
    </div>
  );
}

function subtitle(c: ListRow, type: (v: string) => string) {
  const person = [c.first_name, c.last_name].filter(Boolean).join(" ");
  if (c.customer_type === "commercial") return c.company_name || person || type("commercial");
  return type("residential");
}

// Celular: solo el nombre principal (la compañía si es comercial, sin repetir el del dueño) y el correo

// Celular: fila compacta (avatar + nombre principal + apodo) con Receivables y Unused credits pegados al nombre (sin correo)
function MobileRow({ c, m, color, ...rs }: { c: ListRow; m?: { receivable: number; credit: number }; color?: string } & RowSel) {
  const press = useRowPress(rs);
  const { selMode = false, checked = false } = rs;
  const t = useTranslations("customers");
  const usd = useFmt().usd;
  const name = c.customer_type === "commercial" && c.company_name ? c.company_name : c.display_name;
  const rec = m?.receivable ?? 0, cred = m?.credit ?? 0;
  return (
    <li className={checked ? "bg-[#f3fbf8]" : ""}>
      <Link prefetch={false} href={`/dashboard/customers/${c.id}`} {...press} draggable={false} className="block select-none px-4 pb-2.5 pt-3 transition-colors [-webkit-touch-callout:none] active:bg-[#e9f7f4]">
        <span className="flex items-center gap-3">
          {selMode && <SelBox on={checked} label={name} />}
          <Avatar name={name} url={null} seed={c.id} size={40} color={color} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15.5px] font-semibold text-[#0b1f3a]">{name}</span>
            <Nickname text={c.nickname} />
            {/* Sin correo en el celular: como antes (título arriba, monto abajo, en 2 columnas), pero chico y pegado al nombre */}
            <span className="mt-1 grid grid-cols-2 gap-x-3">
              <span className="min-w-0">
                <span className="block truncate text-[10px] font-semibold uppercase tracking-wide text-slate-400">{t("receivables")}</span>
                <span className={`block text-[12.5px] font-semibold tabular-nums leading-5 ${rec > 0 ? "text-[#e8713a]" : "text-[#0b1f3a]"}`}>{usd(rec)}</span>
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[10px] font-semibold uppercase tracking-wide text-slate-400">{t("credits")}</span>
                <span className={`block text-[12.5px] font-semibold tabular-nums leading-5 ${cred > 0 ? "text-[#0f766e]" : "text-[#0b1f3a]"}`}>{usd(cred)}</span>
              </span>
            </span>
          </span>
          <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-300" fill="currentColor"><path d="M7.3 5.3a1 1 0 0 1 1.4 0l4 4a1 1 0 0 1 0 1.4l-4 4a1 1 0 0 1-1.4-1.4L10.6 10 7.3 6.7a1 1 0 0 1 0-1.4z" /></svg>
        </span>
      </Link>
    </li>
  );
}

function CompactRow({ c, active, color }: { c: ListRow; active: boolean; color?: string }) {
  const cx = useCustTx();
  return (
    <li className="group relative">
      <Link prefetch={false} href={`/dashboard/customers/${c.id}`}
        className={`relative flex items-center gap-3 px-4 py-3 transition-colors ${active ? "bg-[#d7f1eb] before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-[#0f766e]" : "hover:bg-[#f0faf7]"}`}>
        <Avatar name={c.display_name} url={null} seed={c.id} size={38} color={color} />
        <span className="min-w-0 flex-1 pr-8">
          <span className={`block truncate font-medium ${active ? "text-[#0f766e]" : "text-[#0b1f3a]"}`}>{c.display_name}</span>
          <span className="block truncate text-xs text-slate-500">{subtitle(c, cx.type)}</span>
          <Nickname text={c.nickname} />
        </span>
      </Link>
      <QuickEdit id={c.id} name={c.display_name} className="right-2" compact />
    </li>
  );
}

// Cuadrito para seleccionar (redondeado, se llena de teal)
// C.2e: clic sostenido (≈½ segundo) en un cliente → aparecen los cuadritos. Con la selección abierta, tocar un
// renglón lo marca o desmarca en vez de abrirlo.
type RowSel = { selMode?: boolean; checked?: boolean; onToggle?: () => void; onLong?: () => void };
function useRowPress({ selMode, onToggle, onLong }: RowSel) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || !onLong) return;
      fired.current = false; start.current = { x: e.clientX, y: e.clientY }; clear();
      timer.current = setTimeout(() => { fired.current = true; if (!selMode) onLong(); else onToggle?.(); if (navigator.vibrate) navigator.vibrate(15); }, 480);
    },
    onPointerMove: (e: React.PointerEvent) => { if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) clear(); },
    onPointerUp: clear, onPointerLeave: clear, onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent) => { if (onLong) e.preventDefault(); },
    onClick: (e: React.MouseEvent) => {
      if (fired.current) { e.preventDefault(); fired.current = false; return; }
      if (selMode) { e.preventDefault(); onToggle?.(); }
    },
  };
}

function SelBox({ on, some = false, onClick, label }: { on: boolean; some?: boolean; onClick?: () => void; label: string }) {
  const Tag = onClick ? "button" : "span";
  return (
    <Tag {...(onClick ? { type: "button" as const, onClick } : {})} role="checkbox" aria-checked={on ? "true" : some ? "mixed" : "false"} aria-label={label}
      className={`flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border-2 transition-colors ${on || some ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-slate-300 bg-white hover:border-[#14a39a]"}`}>
      {on && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>}
      {!on && some && <span className="h-0.5 w-2 rounded bg-white" />}
    </Tag>
  );
}

function WideRow({ c, color, vis, ...rs }: { c: ListRow; color?: string; vis: ColKey[] } & RowSel) {
  const press = useRowPress(rs);
  const { selMode = false, checked = false, onToggle } = rs;
  const primary = c.customer_addresses.find((a) => a.is_primary) ?? c.customer_addresses[0];
  const more = c.customer_addresses.length - 1;
  const person = [c.first_name, c.last_name].filter(Boolean).join(" ");
  const cx = useCustTx();
  return (
    <li className={`group relative flex items-center ${checked ? "bg-[#f3fbf8]" : ""}`}>
      {selMode && <span className="flex w-12 shrink-0 justify-center pl-2"><SelBox on={checked} onClick={() => onToggle?.()} label={c.display_name} /></span>}
      <Link prefetch={false} href={`/dashboard/customers/${c.id}`} {...press} draggable={false}
        style={gridOf(vis)}
        className={`grid flex-1 select-none gap-1 py-3 pr-5 transition-colors [-webkit-touch-callout:none] hover:bg-[#f0faf7] md:items-center md:gap-4 ${selMode ? "" : "pl-5"}`}>
        <span className="flex min-w-0 items-center gap-2.5">
          <Avatar name={c.display_name} url={null} seed={c.id} size={30} color={color} />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[14px] font-medium text-[#0f766e]">{c.customer_type === "commercial" && person ? person : c.display_name}</span>
            <span className="block text-[11.5px] text-slate-500">{cx.type(c.customer_type)}</span>
            <Nickname text={c.nickname} />
          </span>
        </span>
        {vis.includes("company") && <span className="truncate pl-12 text-sm text-slate-700 md:pl-0">{c.company_name || <span className="hidden md:inline">{dash}</span>}</span>}
        {vis.includes("email") && <span className="truncate pl-12 text-sm text-slate-600 md:pl-0">{c.email || <span className="hidden md:inline">{dash}</span>}</span>}
        {vis.includes("phone") && <span className="pl-12 text-sm text-slate-600 md:pl-0">{c.phone || <span className="hidden md:inline">{dash}</span>}</span>}
        {vis.includes("location") && <span className="pl-12 text-sm text-slate-600 md:pl-0">
          {primary ? cityLine({ city: primary.city, state: primary.state, zip: null, country: primary.country }) : <span className="hidden md:inline">{dash}</span>}
          {more > 0 && <span className="ml-1 text-xs text-slate-400">+{more}</span>}
        </span>}
      </Link>
      <QuickEdit id={c.id} name={c.display_name} phone={c.phone} className="right-4" />
    </li>
  );
}

// Botones rápidos al pasar el mouse por la fila: editar y eliminar (con la alerta de siempre)
function QuickEdit({ id, name, className, compact = false, phone }: { id: string; name: string; className: string; compact?: boolean; phone?: string | null }) {
  const t = useTranslations("customers");
  const router = useRouter();
  const pathname = usePathname();
  async function remove() {
    if (!(await confirmDelete({ title: t("delTitle", { name }), message: t("delMsg"),
      download: { filename: name, data: async () => (await createClient().from("customers").select("*, customer_addresses(*)").eq("id", id).maybeSingle()).data } }))) return;
    const { error } = await createClient().from("customers").delete().eq("id", id);
    if (error) return alert(t("delFail"));
    if (pathname.includes(id)) router.replace("/dashboard/customers");
    router.refresh();
  }
  return (
    <span className={`absolute top-1/2 hidden -translate-y-1/2 md:block ${className}`}>
      <RowActions label={name} phone={compact ? undefined : phone} editHref={`/dashboard/customers/${id}/edit`} onDelete={compact ? undefined : remove} />
    </span>
  );
}

function EmptyState({ filtered }: { filtered: boolean }) {
  const t = useTranslations("customers");
  return (
    <div className="px-5 pb-10 sm:px-8">
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
        {filtered ? (
          <>
            <p className="font-semibold text-[#0b1f3a]">{t("noneFound")}</p>
            <p className="mt-1 text-sm text-slate-500">{t("tryOther")}</p>
          </>
        ) : (
          <>
            <p className="font-semibold text-[#0b1f3a]">{t("noneYet")}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">{t("noneYetText")}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link prefetch={false} href="/dashboard/customers/new" className="rounded-lg bg-[#0f766e] px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-[#0c5f58]">{t("newCustomerBtn")}</Link>
              <Link prefetch={false} href="/dashboard/customers/import" className="rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-[15px] font-medium text-slate-700 hover:bg-slate-50">{t("importFromCsv")}</Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
