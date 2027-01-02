"use client";

import type { Bill, MoveTo } from "@/lib/financing";
import { MonthGrid } from "@/components/ui/PeriodPick";
import BillPay from "@/components/finances/BillPay";
import MoveDialog from "@/components/finances/MoveDialog";
import { confirmDelete, askConfirm } from "@/lib/confirm";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Listbox, ListboxButton, ListboxOption, ListboxOptions, Menu, MenuButton, MenuItem, MenuItems, Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { parseCsv } from "@/lib/csv";
import { usePathname, useRouter } from "next/navigation";
import { RangeKey } from "@/lib/expense-range";
import { createClient } from "@/lib/supabase/client";
import { round2, today } from "@/lib/sales";
import { inputClass } from "@/components/customers/ui";
import DatePicker from "@/components/ui/DatePicker";
import SelectMenu from "@/components/ui/SelectMenu";
import { Modal, Toast, btnGhost, btnPrimary } from "@/components/sales/SalesBits";
import { useCountUp } from "@/components/dashboard/MobileWidgets";
import LedgerSummary from "@/components/expenses/LedgerSummary";
import PayerPicker from "@/components/expenses/PayerPicker";
import { ProfitSummary } from "@/components/expenses/ProfitPanels";
import CustomerFilter from "@/components/expenses/CustomerFilter";
import { COST_TYPES, CostType, Profit, costTypeOf } from "@/lib/job-costing";
import { useTranslations } from "next-intl";
import { useFinTx } from "@/i18n/useFinTx";
import { LeadSourceSelect } from "@/components/customers/LeadSourcePicker";
import type { LeadSource } from "@/lib/lead-sources";
import { MARKETING_CATEGORY } from "@/lib/marketing-roi";
import type { ReceiptLine, ReceiptScan } from "@/lib/receipt-parse";
import { findDuplicateExpense } from "@/lib/order-expenses";
import { scanReceipt } from "@/lib/receipt-scan-client";
import ReceiptCamera from "@/components/expenses/ReceiptCamera";
import SearchSelect from "@/components/ui/SearchSelect";
import { PAYMENT_MODES } from "@/lib/sales";

// Paso 11.4: lo que trae el escáner al abrir "Nuevo gasto"
type Seed = { file: File; scan: ReceiptScan | null; off?: string };
type JobOpt = { id: string; number: string | null; title: string | null; customer_id: string | null; customer_name: string | null; scheduled_at: string | null; created_at: string; invoice_id: string | null; site_address?: string | Record<string, unknown> | null };
// Paso 11.7b: jobs.site_address es un objeto (street, city…), no texto → "1201 W Belt Line Rd, Carrollton"
function siteText(a: JobOpt["site_address"]): string {
  if (!a) return "";
  if (typeof a === "string") return a.split(",").slice(0, 2).join(",").trim();
  const v = (k: string) => (typeof a[k] === "string" ? (a[k] as string).trim() : "");
  return [v("street"), v("city")].filter(Boolean).join(", ");
}

// =====================================================================
// Libro de Finanzas: el mismo diseño sirve para Gastos (rojo) y Entradas de dinero (verde).
// =====================================================================
export type Entry = {
  id: string; company_id: string; date: string; category: string; party: string | null; amount: number; payment_mode: string | null;
  reference: string | null; notes: string | null; receipt_path: string | null; receipt_name: string | null; created_by_name: string | null; created_at: string;
  customer_id?: string | null; // cliente ligado (de la tabla customers)
  doc_id?: string | null;      // Gastos: invoice / trabajo ligado
  cost_type?: string | null;   // Gastos: material | labor | other
  lead_source_id?: string | null; // Paso 6.16-M: gastos de Marketing → para qué fuente de clientes
  job_id?: string | null; tax_amount?: number | null; card_last4?: string | null; line_items?: ReceiptLine[] | null; scanned_at?: string | null; receipt_time?: string | null; // Paso 11.4 · 10.5b
  readonly?: boolean; href?: string; // Paso 10l: cobros de facturas en Entradas de dinero (solo lectura, abren la factura)
};
export type PayerOption = { id: string; display_name: string; nickname?: string | null; company_name: string | null; email: string | null; phone: string | null };
// Barras de categorías: colores MUY distintos entre sí (por puesto, no por categoría), con degradado
export const BAR_COLORS: [string, string][] = [
  ["#0d9488", "#2dd4bf"], ["#f97316", "#fdba74"], ["#7c3aed", "#c4b5fd"], ["#2563eb", "#93c5fd"],
  ["#db2777", "#f9a8d4"], ["#ca8a04", "#fde047"], ["#0891b2", "#67e8f9"], ["#65a30d", "#bef264"],
];
export type Expense = Entry; // compatibilidad
export type LedgerKind = "expense" | "income";
type Cat = { name: string; icon: string; color: string; auto?: boolean }; // auto: solo la pone el sistema (no se elige a mano)

// Categorías comunes para negocios de servicio (HVAC, limpieza, restauración…)
export const CATEGORIES: Cat[] = [
  { name: "Materials & Supplies", icon: "M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9", color: "#0f766e" },
  { name: "Payroll & Labor", icon: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4", color: "#2563eb" },
  { name: "Subcontractors", icon: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-2.5z", color: "#7c3aed" },
  { name: "Fuel & Vehicle", icon: "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.8 1.8 0 1 0 0-3.6A1.8 1.8 0 0 0 7 19zM17 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z", color: "#ea580c" },
  { name: "Equipment & Tools", icon: "M14 6l4 4-9 9H5v-4zM12 8l4 4", color: "#0369a1" },
  { name: "Rent & Utilities", icon: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z", color: "#b45309" },
  { name: "Insurance & Licenses", icon: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z", color: "#15803d" },
  { name: "Marketing & Ads", icon: "M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12", color: "#e8713a" },
  { name: "Software & Phone", icon: "M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2", color: "#475569" },
  { name: "Meals & Travel", icon: "M4 3v8a3 3 0 0 0 6 0V3M7 3v18M17 3c-2 0-3 2-3 5s1 4 3 4v9", color: "#be123c" },
  { name: "Repairs & Maintenance", icon: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-2.5z", color: "#0d9488" },
  { name: "Permits & Fees", icon: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h6M9 16h4", color: "#4f46e5" },
  { name: "Office Supplies", icon: "M4 7h16v13H4zM9 7V4h6v3M4 12h16", color: "#0891b2" },
  { name: "Uniforms & Safety", icon: "M8 3 4 6v4h3v11h10V10h3V6l-4-3a4 4 0 0 1-8 0z", color: "#9333ea" },
  { name: "Disposal & Dump Fees", icon: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13", color: "#57534e" },
  { name: "Bank & Card Fees", icon: "M3 6.5h18v11H3zM3 10h18M7 14.5h3", color: "#ca8a04" },
  { name: "Training & Education", icon: "M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5", color: "#db2777" },
  { name: "Other", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12h.01M12 12h.01M16 12h.01", color: "#64748b" },
];
// Entradas de dinero que no vienen de una factura (tratos de palabra, cobros directos…)
export const INCOME_CATEGORIES: Cat[] = [
  { name: "Cash job", icon: "M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v.01M18 14v.01", color: "#059669" },
  { name: "Verbal agreement", icon: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v9H5zM12 15v2", color: "#0f766e" },
  { name: "Direct payment", icon: "M3 6.5h18v11H3zM3 10h18M7 14.5h3", color: "#2563eb" },
  { name: "Deposit / Advance", icon: "M12 3v12M7 10l5 5 5-5M5 21h14", color: "#7c3aed" },
  { name: "Tips", icon: "M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z", color: "#db2777" },
  { name: "Refund received", icon: "M4 12a8 8 0 1 0 3-6.2M4 4v4h4", color: "#0369a1" },
  { name: "Equipment sale", icon: "M14 6l4 4-9 9H5v-4zM12 8l4 4", color: "#b45309" },
  { name: "Rental income", icon: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z", color: "#ca8a04" },
  { name: "Interest", icon: "M5 19 19 5M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", color: "#15803d" },
  { name: "Card price", icon: "M3 6.5h18v11H3zM3 10h18M7 14.5h3M15 14.5h2", color: "#0f766e", auto: true }, // Paso 10b: diferencia del precio con tarjeta (va dentro del cobro)
  // Paso 10l: cobros de facturas (solo lectura en Entradas de dinero)
  { name: "Invoice payment", icon: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3", color: "#047857", auto: true },
  { name: "Invoice payment (card)", icon: "M3 6.5h18v11H3zM3 10h18M7 14.5h3", color: "#0d9488", auto: true },
  { name: "Other", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12h.01M12 12h.01M16 12h.01", color: "#64748b" },
];

export const LEDGER = {
  expense: {
    table: "expenses", dateCol: "expense_date", partyCol: "vendor", folder: "expenses", cats: CATEGORIES,
    title: "Expenses", subtitle: "Track what you spend so your dashboard shows real profit.", newLabel: "New Expense", editLabel: "Edit Expense",
    one: "expense", many: "expenses", verb: "Spent", color: "#e11d48", sign: "-", dot: "#e11d48",
    partyLabel: "Vendor / Paid to", partyPh: "e.g. Home Depot, John (helper)", modeLabel: "Paid with", partyCsv: "Vendor",
    empty: "Add supplies, payroll, fuel, materials… everything you spend to see your real profit.", sql: "Run the SQL for Paso 3.36 in Supabase to start saving expenses.",
  },
  income: {
    table: "other_income", dateCol: "income_date", partyCol: "payer", folder: "income", cats: INCOME_CATEGORIES,
    title: "Money In", subtitle: "Record money you receive outside of invoices: cash jobs, verbal deals, direct payments.", newLabel: "New Money In", editLabel: "Edit Money In",
    one: "entry", many: "entries", verb: "Received", color: "#059669", sign: "+", dot: "#10b981",
    partyLabel: "Received from", partyPh: "e.g. Mr. Lopez, neighbor job", modeLabel: "Received by", partyCsv: "From",
    empty: "Add cash jobs, verbal deals and direct payments so your dashboard shows all the money that comes in.", sql: "Run the SQL for Money In (paso-finanzas-money-in.sql) in Supabase to start saving entries.",
  },
} as const;
type Cfg = (typeof LEDGER)[LedgerKind];

function catOf(cats: readonly Cat[], n: string) { return cats.find((c) => c.name === n) ?? cats[cats.length - 1]; }

// Paso 6.2b: los textos de cada libro (Gastos / Entradas de dinero) en el idioma de quien lo ve
function useLedgerTx(kind: LedgerKind) {
  const t = useTranslations("ledger");
  const fx = useFinTx();
  const k = { kind };
  return {
    t, fx, k,
    title: t("title", k), subtitle: t("subtitle", k), newLabel: t("newLabel", k), editLabel: t("editLabel", k), verb: t("verb", k),
    partyLabel: t("partyLabel", k), partyPh: t("partyPh", k), modeLabel: t("modeLabel", k), empty: t("empty", k), sql: t("sql", k),
  };
}

function CatIcon({ cats, name, size = 36 }: { cats: readonly Cat[]; name: string; size?: number }) {
  const c = catOf(cats, name);
  return (
    <span className="flex shrink-0 items-center justify-center rounded-xl" style={{ width: size, height: size, background: `${c.color}14`, color: c.color }}>
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={c.icon} /></svg>
    </span>
  );
}

// Paso F.1: un mes completo se llama por su nombre ("octubre de 2026"), no "1 – 31 oct"
const wholeMonth = (r: { from: string; to: string }) => {
  if (r.from.slice(0, 7) !== r.to.slice(0, 7) || !r.from.endsWith("-01")) return false;
  const [y, m] = r.to.split("-").map(Number);
  return Number(r.to.slice(8)) === new Date(y, m, 0).getDate();
};
const periodName = (fx: ReturnType<typeof useFinTx>, r: { key: RangeKey; from: string; to: string }) => (r.key === "custom" && wholeMonth(r) ? fx.monthLong(r.from) : fx.rangeLabel(r));

// Selector de periodo: un solo botón desplegable (no choca con la búsqueda)
function PeriodPicker({ range, onPick }: { range: { key: RangeKey; from: string; to: string; label: string }; onPick: (k: RangeKey, from?: string, to?: string) => void }) {
  const [day, setDay] = useState("");
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const pickMonth = (mm: string) => {
    if (!/^\d{4}-\d{2}$/.test(mm)) return;
    const [y, m] = mm.split("-").map(Number);
    onPick("custom", `${mm}-01`, `${mm}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`);
  };
  const sub = "mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400";
  const t = useTranslations("ledger");
  const fx = useFinTx();
  return (
    <Popover className="min-w-0 flex-1 sm:max-w-xs">
      <PopoverButton className="group flex h-10 w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-left text-[14px] font-semibold text-[#0b1f3a] hover:border-[#14a39a] focus:outline-none data-[open]:border-[#0f766e]">
        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4.5" width="14" height="12" rx="2" /><path d="M3 8h14M7 3v3M13 3v3" strokeLinecap="round" /></svg>
        <span className="min-w-0 flex-1 truncate first-letter:uppercase">{periodName(fx, range)}</span>
        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-data-[open]:rotate-180" fill="currentColor"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
      </PopoverButton>
      <PopoverPanel anchor="bottom start" transition className="z-[80] mt-1 max-h-[75vh] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_16px_44px_rgba(15,40,60,0.18)] transition duration-150 data-[closed]:scale-95 data-[closed]:opacity-0">
        {({ close }) => (
          <>
            {fx.ranges.filter((x) => x.key !== "custom").map((x) => (
              <button key={x.key} type="button" onClick={() => { onPick(x.key); close(); }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-[14px] hover:bg-[#eef8f5] ${range.key === x.key ? "bg-[#d7f1eb] font-semibold text-[#0b3f3b]" : "text-slate-700"}`}>
                {x.label}
                {range.key === x.key && <svg viewBox="0 0 20 20" className="h-4 w-4 text-[#0f766e]" fill="currentColor"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>}
              </button>
            ))}
            <div className="mt-2 space-y-3 border-t border-slate-100 px-2 pb-2 pt-3">
              <div>
                <p className={sub}>{t("aMonth")}</p>
                <MonthGrid value={wholeMonth(range) ? range.from.slice(0, 7) : ""} today={today()} onPick={(ym) => { pickMonth(ym); close(); }} />
              </div>
              <div>
                <p className={sub}>{t("aDate")}</p>
                <div className="flex gap-2">
                  <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={`${inputClass} min-w-0 flex-1`} />
                  <button type="button" disabled={!day} onClick={() => { onPick("custom", day, day); close(); }} className="shrink-0 rounded-lg border border-[#0f766e] px-3 text-[13px] font-semibold text-[#0f766e] hover:bg-[#f0faf7] disabled:opacity-40">{t("show")}</button>
                </div>
              </div>
              <div>
                <p className={sub}>{t("dateRange")}</p>
                {/* Calendario nativo del celular/computadora (no se cierra el menú al elegir) */}
                <div className="grid grid-cols-2 gap-2">
                  <label className="block"><span className="mb-1 block text-[12px] text-slate-500">{t("from")}</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} w-full px-2`} /></label>
                  <label className="block"><span className="mb-1 block text-[12px] text-slate-500">{t("to")}</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} w-full px-2`} /></label>
                </div>
                <button type="button" disabled={!from || !to} onClick={() => { onPick("custom", from, to); close(); }}
                  className="mt-2 w-full rounded-lg bg-[#0b1f3a] py-2.5 text-[14px] font-semibold text-white hover:bg-[#152b4d] disabled:opacity-50">{t("applyRange")}</button>
              </div>
            </div>
          </>
        )}
      </PopoverPanel>
    </Popover>
  );
}

export default function ExpensesWorkspace({ kind = "expense", companyId, actor, rows, needsSql, range, customers = [], linkReady = false, filterCustomer = null, profit = null, bills = [], moveTo = [], today: todayIso = "" }: {
  kind?: LedgerKind; companyId: string; actor: string; rows: Entry[]; needsSql: boolean; range: { key: RangeKey; from: string; to: string; label: string };
  customers?: PayerOption[]; linkReady?: boolean; filterCustomer?: PayerOption | null; profit?: Profit | null;
  bills?: Bill[]; moveTo?: MoveTo[]; today?: string; // Paso F.1: próximos pagos (cuotas y gastos fijos) y las otras compañías a donde se puede mover
}) {
  const cfg = LEDGER[kind];
  const L = useLedgerTx(kind);
  const { t, fx, k } = L;
  const money = fx.money, fmtD = fx.fmtD;
  const rangeLabel = periodName(fx, range);
  const cats = cfg.cats;
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Entry | "new" | null>(null);
  const [newCat, setNewCat] = useState<string | null>(null);
  // Paso 6.16-M: "Anotar gasto de marketing" (Home / Reports) abre el formulario ya en Marketing & Ads
  useEffect(() => {
    if (kind !== "expense" || typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("new") === "marketing") {
      setNewCat(MARKETING_CATEGORY); setEdit("new");
      router.replace(pathname || "/dashboard/expenses", { scroll: false });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [toast, setToast] = useState("");
  // Paso 11.4: escanear recibo → leer → abrir "Nuevo gasto" ya lleno
  const [seed, setSeed] = useState<Seed | null>(null);
  const [reading, setReading] = useState<string | null>(null); // vista previa mientras se lee
  async function startScan(file?: File) {
    if (!file) return;
    const url = file.type.startsWith("image/") ? URL.createObjectURL(file) : "pdf";
    setReading(url);
    const res = await scanReceipt(file);
    setReading(null);
    if (url !== "pdf") URL.revokeObjectURL(url);
    setSeed({ file, scan: res.ok ? res.scan : null, off: res.ok ? undefined : res.off });
    setNewCat(null); setEdit("new");
  }
  const [searchOpen, setSearchOpen] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  // El rango ya viene filtrado desde la base de datos; aquí solo se aplica la búsqueda
  const list = useMemo(() => rows.filter((r) => !q.trim() || `${r.party ?? ""} ${r.category} ${r.notes ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())), [rows, q]);
  const total = round2(list.reduce((s, r) => s + Number(r.amount), 0));
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    list.forEach((r) => m.set(r.category, (m.get(r.category) ?? 0) + Number(r.amount)));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [list]);
  const byDay = useMemo(() => {
    const m = new Map<string, Entry[]>();
    list.forEach((r) => m.set(r.date, [...(m.get(r.date) ?? []), r]));
    return Array.from(m.entries());
  }, [list]);
  const flash = (m: string, ms = m.length > 40 ? 4500 : 2600) => { setToast(m); setTimeout(() => setToast(""), ms); };
  // Paso F.1 · Escoger varios para moverlos a otra compañía (null = apagado)
  const [picked, setPicked] = useState<string[] | null>(null);
  const [moving, setMoving] = useState(false);
  const [pay, setPay] = useState<Bill | null>(null);
  const canPick = (r: Entry) => !r.readonly && r.category !== "Card price";
  const pickable = list.filter(canPick).map((r) => r.id);
  // Al guardar con una fecha fuera del periodo que se ve, la pantalla se va a ese mes para que se vea lo que se anotó
  const fresh = useRef(false);
  useEffect(() => { if (fresh.current) { fresh.current = false; router.refresh(); } }, [range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps
  function showDate(d?: string) {
    if (!d || (d >= range.from && d <= range.to)) { router.refresh(); return ""; }
    const [y, m] = d.split("-").map(Number);
    fresh.current = true;
    go("custom", `${d.slice(0, 7)}-01`, `${d.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`);
    return ` ${t("showing", { month: fx.monthLong(d) })}`;
  }
  const [removing, setRemoving] = useState<string | null>(null);
  // Borrar directo desde la lista (con la advertencia de siempre)
  async function removeEntry(r: Entry) {
    if (!(await confirmDelete({ title: t("delRow", { ...k, amt: money(r.amount) }), message: t("delRowMsg", { what: `${fx.cat(r.category)}${r.party ? ` · ${r.party}` : ""} · ${fmtD(r.date)}` }),
      download: { filename: `${cfg.folder}-${r.date}`, data: r } }))) return;
    setRemoving(r.id);
    const s = createClient();
    if (r.receipt_path) await s.storage.from("sales-attachments").remove([r.receipt_path]);
    const { error } = await s.from(cfg.table).delete().eq("id", r.id);
    setRemoving(null);
    if (error) return flash(t("cantDelete"));
    router.refresh(); flash(t("deleted"));
  }
  const amt = (v: number) => `${cfg.sign}${money(v)}`;
  // Paso 11.9e: solo los montos llevan color — lo que entra en azul marino, lo que sale en rojo
  const amtColor = kind === "expense" ? "text-[#be123c]" : "text-[#0b1f3a]";
  const shownTotal = useCountUp(total, 1000); // el número grande sube hasta el total
  const [people, setPeople] = useState<PayerOption[]>(customers);

  // El periodo y el cliente viven en la dirección (así se pueden compartir y el servidor filtra)
  function nav(key: RangeKey, from?: string, to?: string, customer?: string | null) {
    const sp = new URLSearchParams({ range: key });
    if (key === "custom" && from && to) { sp.set("from", from); sp.set("to", to); }
    if (customer) sp.set("customer", customer);
    startTransition(() => router.replace(`${pathname}?${sp.toString()}`, { scroll: false }));
  }
  const go = (key: RangeKey, from?: string, to?: string) => nav(key, from, to, filterCustomer?.id);
  const pickCustomer = (id: string | null) => nav(range.key, range.from, range.to, id);
  const nameOf = useMemo(() => new Map(people.map((p) => [p.id, p.display_name])), [people]);

  function exportCsv() {
    const esc = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const job = kind === "expense" && linkReady;
    // Paso 6.2b: encabezados y valores en el idioma (la plantilla para importar sigue en inglés para que siempre se pueda leer)
    const csv = [[t("cDate"), t("cCategory"), t("partyCsv", k), t("cAmount"), t("cMode"), t("cRef"), t("cNotes"), ...(linkReady ? [t("cCustomer")] : []), ...(job ? [t("cCostType")] : [])].map(esc).join(","),
      ...list.map((r) => [r.date, fx.cat(r.category), r.party, Number(r.amount).toFixed(2), r.payment_mode ? fx.pay(r.payment_mode) : "", r.reference, r.notes,
        ...(linkReady ? [r.customer_id ? nameOf.get(r.customer_id) ?? "" : ""] : []), ...(job ? [fx.costShort(r.cost_type)] : [])].map(esc).join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `${cfg.folder}-${range.from}-to-${range.to}.csv`; a.click();
  }
  function templateCsv() {
    const a = document.createElement("a");
    const sample = kind === "income" ? `${today()},Cash job,Mr. Lopez,350.00,Cash,,AC tune-up paid in cash` : `${today()},Materials & Supplies,Home Depot,125.40,Credit Card,,Copper fittings`;
    a.href = URL.createObjectURL(new Blob([`Date,Category,${cfg.partyCsv},Amount,Payment Mode,Reference,Notes\n${sample}\n`], { type: "text/csv" }));
    a.download = `${cfg.folder}-template.csv`; a.click();
  }
  async function importCsv(file?: File) {
    if (!file) return;
    const data0 = parseCsv(await file.text());
    if (data0.length < 2) return flash(t("fileEmpty"));
    const head = data0[0].map((h) => h.trim().toLowerCase());
    const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
    // También acepta los encabezados en español (los de "Exportar")
    const ci = { date: col("date", "expense date", "income date", "fecha"), cat: col("category", "categoría", "categoria"), party: col("vendor", "paid to", "payee", "from", "received from", "payer", "proveedor / pagado a", "recibido de", "proveedor", "de"), amount: col("amount", "total", "monto"), mode: col("payment mode", "paid with", "received by", "forma de pago"), ref: col("reference", "reference#", "referencia"), notes: col("notes", "description", "notas") };
    if (ci.amount < 0) return flash(t("needsAmount"));
    const toISO = (v: string) => { const t = v.trim(); if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10); const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(t); if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; return today(); };
    const data = data0.slice(1).filter((r) => r.some((c) => c.trim())).map((r) => ({
      company_id: companyId, created_by_name: actor, [cfg.dateCol]: ci.date >= 0 ? toISO(r[ci.date] ?? "") : today(),
      category: (ci.cat >= 0 && r[ci.cat]?.trim()) || "Other", [cfg.partyCol]: ci.party >= 0 ? r[ci.party]?.trim() || null : null,
      amount: round2(Number(String(r[ci.amount] ?? "").replace(/[^0-9.]/g, ""))), payment_mode: ci.mode >= 0 ? r[ci.mode]?.trim() || null : null,
      reference: ci.ref >= 0 ? r[ci.ref]?.trim() || null : null, notes: ci.notes >= 0 ? r[ci.notes]?.trim() || null : null,
    })).filter((x) => Number(x.amount) > 0);
    if (!data.length) return flash(t("noRows"));
    if (!(await askConfirm({ title: t("importQ", { ...k, n: data.length }), confirmLabel: t("import") }))) return;
    const { error } = await createClient().from(cfg.table).insert(data);
    if (error) return flash(`${t("importFailed")} ${L.sql}`);
    router.refresh(); flash(t("imported", { ...k, n: data.length }));
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#f6f8f9]">
      <div className="px-3 pb-10 pt-4 lg:px-6 lg:pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-[#0b1f3a]">{L.title}</h1>
            <p className="text-[14px] text-slate-500">{L.subtitle}</p>
          </div>
          <div className="flex shrink-0 items-start gap-1.5">
            {kind === "expense" && <ScanButton label={t("scanBtn")} onFile={startScan} />}
            <NewButton label={L.newLabel} kind={kind} onClick={() => setEdit("new")} />
          </div>
        </div>
        {needsSql && <p className="mt-4 rounded-xl bg-[#fff7ef] px-4 py-3 text-sm text-[#9a3412]">{L.sql}</p>}

        {/* Barra: periodo ▾ · buscar · ⋯ */}
        <div className="mt-5 flex items-center gap-2">
          <PeriodPicker key={`${range.key}-${range.from}-${range.to}`} range={range} onPick={go} />
          {linkReady && <CustomerFilter people={people} value={filterCustomer?.id ?? null} onChange={pickCustomer} />}
          <button type="button" aria-label={t("search")} onClick={() => setSearchOpen((v) => !v)}
            className={`ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border bg-white ${searchOpen || q ? "border-[#0f766e] text-[#0f766e]" : "border-slate-200 text-slate-500"}`}>
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9"><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" strokeLinecap="round" /></svg>
          </button>
          <Menu>
            <MenuButton aria-label={t("more")} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 focus:outline-none data-[open]:border-[#14a39a]">
              <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor"><circle cx="4.5" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="15.5" cy="10" r="1.6" /></svg>
            </MenuButton>
            <MenuItems anchor="bottom end" transition className="z-[80] mt-1 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_12px_40px_rgba(15,40,60,0.16)] transition duration-150 data-[closed]:scale-95 data-[closed]:opacity-0 focus:outline-none">
              <MenuItem><button type="button" onClick={exportCsv} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 data-[focus]:bg-[#e3f4ef]">{t("exportCsv")}</button></MenuItem>
              <MenuItem><button type="button" onClick={() => importRef.current?.click()} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 data-[focus]:bg-[#e3f4ef]">{t("importCsv")}</button></MenuItem>
              {moveTo.length > 0 && <MenuItem><button type="button" onClick={() => setPicked([])} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 data-[focus]:bg-[#e3f4ef]">{t("moveMenu")}</button></MenuItem>}
              <MenuItem><button type="button" onClick={templateCsv} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-500 data-[focus]:bg-[#e3f4ef]">{t("template")}</button></MenuItem>
            </MenuItems>
          </Menu>
          <input ref={importRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { importCsv(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        {(searchOpen || q) && (
          <div className="mt-2 flex h-10 items-center gap-2 rounded-lg border border-[#0f766e] bg-white px-3 animate-[bp-fade_0.2s_ease-out]">
            <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.9"><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" strokeLinecap="round" /></svg>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchPh", k)} className="min-w-0 flex-1 bg-transparent text-[15px] focus:outline-none" />
            {q && <button type="button" onClick={() => setQ("")} className="text-[13px] font-medium text-slate-400">{t("clear")}</button>}
          </div>
        )}

        <div className={`transition-opacity duration-200 ${pending ? "opacity-50" : "opacity-100"}`}>
          {/* Filtrado por un cliente: resumen de rentabilidad arriba */}
          {filterCustomer && (
            <div className="mt-4 animate-[bp-pop-in_0.35s_ease-out]">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-500">{t("profitability")}</p>
                <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-[#e9f7f4] py-1 pl-3 pr-1 text-[13.5px] font-semibold text-[#0b1f3a]">
                  <span className="truncate">{filterCustomer.display_name}</span>
                  <button type="button" onClick={() => pickCustomer(null)} aria-label={t("allCustomers")} title={t("allCustomers")}
                    className="group flex h-6 w-6 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-white hover:text-[#e11d48]">
                    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 transition-transform duration-300 group-hover:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
                  </button>
                </span>
                <span className="text-[12.5px] text-slate-400">{rangeLabel}</span>
                <Link prefetch={false} href={`/dashboard/customers/${filterCustomer.id}`} className="ml-auto text-[13px] font-semibold text-[#0f766e] hover:underline">{t("customerProfile")}</Link>
              </div>
              {profit && <ProfitSummary p={profit} period={rangeLabel.toLowerCase()} />}
            </div>
          )}

          {/* Paso 10l: resumen elegante (celular y computadora): total, barras delgadas y un mini reporte en frases */}
          <LedgerSummary kind={kind} rows={list} range={{ ...range, label: rangeLabel }} total={total}
            onYear={wholeMonth(range) ? () => { const y = range.from.slice(0, 4); if (y === today().slice(0, 4)) go("year"); else go("custom", `${y}-01-01`, `${y}-12-31`); } : undefined}
            onMonth={(ym) => { const [y, m] = ym.split("-").map(Number); go("custom", `${ym}-01`, `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`); }} />

          <div className={`mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 ${kind === "expense" && bills.length > 0 ? "lg:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_420px]" : ""}`}>
            <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {picked && (
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3">
                  <span className="mr-auto text-[13.5px] font-semibold text-[#0b1f3a]">{picked.length ? t("nPicked", { n: picked.length }) : t("pickHelp")}</span>
                  <button type="button" onClick={() => setPicked(picked.length === pickable.length ? [] : pickable)} className="h-9 rounded-lg px-2.5 text-[13px] font-semibold text-slate-600 hover:bg-slate-100">{picked.length && picked.length === pickable.length ? t("pickNone") : t("pickAll")}</button>
                  <button type="button" onClick={() => setPicked(null)} className="h-9 rounded-lg px-2.5 text-[13px] font-semibold text-slate-600 hover:bg-slate-100">{t("cancel")}</button>
                  <button type="button" disabled={!picked.length} onClick={() => setMoving(true)} className="h-9 whitespace-nowrap rounded-lg bg-[#0b1f3a] px-3.5 text-[13px] font-semibold text-white hover:bg-[#152b4d] disabled:opacity-40">{t("moveBtn")}</button>
                </div>
              )}
              {list.length === 0 ? (
                <div className="px-6 py-16 text-center">
                  <p className="text-lg font-semibold text-[#0b1f3a]">{q ? t("noMatch", k) : t("noneFor", { ...k, range: rangeLabel.toLowerCase() })}</p>
                  <p className="mx-auto mt-1 max-w-sm text-[15px] text-slate-500">{L.empty}</p>
                  <button type="button" onClick={() => setEdit("new")} className="mt-5 rounded-lg bg-[#0b1f3a] px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-[#152b4d]">{L.newLabel}</button>
                </div>
              ) : (
                <div>
                  {byDay.map(([day, items], di) => (
                    <section key={day} className="animate-[bp-fade_0.4s_ease-out_both]" style={{ animationDelay: `${Math.min(di, 8) * 60}ms` }}>
                      {/* Encabezado de fecha (normal, no pegajoso: así nunca tapa los montos) */}
                      <div className="flex items-center justify-between border-y border-slate-100 bg-slate-50 px-4 py-2 text-[12px] font-semibold uppercase tracking-wide text-slate-500 first:border-t-0">
                        <span>{fmtD(day)}</span>
                        <span className={`tabular-nums ${amtColor}`}>{amt(items.reduce((a, r) => a + Number(r.amount), 0))}</span>
                      </div>
                      <ul className="divide-y divide-slate-100">
                        {items.map((r) => (
                          <li key={r.id} className={`group/row flex items-center transition-colors hover:bg-[#f6fbfa] ${removing === r.id ? "pointer-events-none opacity-40" : ""}`}>
                            {picked && <input type="checkbox" disabled={!canPick(r)} checked={picked.includes(r.id)} aria-label={`${fx.cat(r.category)} ${money(r.amount)}`}
                              onChange={() => setPicked(picked.includes(r.id) ? picked.filter((x) => x !== r.id) : [...picked, r.id])} className="ml-4 h-[18px] w-[18px] shrink-0 accent-[#0b1f3a] disabled:opacity-30" />}
                            <button type="button" onClick={() => (picked ? canPick(r) && setPicked(picked.includes(r.id) ? picked.filter((x) => x !== r.id) : [...picked, r.id]) : r.href ? router.push(r.href) : setEdit(r))} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left active:bg-[#e9f7f4]">
                              <CatIcon cats={cats} name={r.category} />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[15px] font-medium text-[#0b1f3a]">{fx.cat(r.category)}</span>
                                <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-slate-500">
                                  {kind === "expense" && r.cost_type && r.cost_type !== "other" && (
                                    <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-px text-[10.5px] font-bold uppercase tracking-wide text-slate-500">{fx.costShort(r.cost_type)}</span>
                                  )}
                                  {kind === "expense" && (isFin(r) || isRec(r)) && <span className="shrink-0 rounded-md border border-slate-300 px-1.5 text-[11px] font-semibold text-slate-600">{t(isFin(r) ? "tagFin" : "tagRec")}</span>}
                                  {kind === "expense" && r.scanned_at && (
                                    <span title={t("scannedTip")} className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-[#0f766e]">
                                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9h8M8 12h8M8 15h5" /></svg>
                                    </span>
                                  )}
                                  {kind === "expense" && r.customer_id && nameOf.get(r.customer_id) && !filterCustomer && (
                                    <span className="max-w-[45%] shrink-0 truncate rounded-md bg-slate-100 px-1.5 py-px text-[11.5px] font-semibold text-slate-600">{nameOf.get(r.customer_id)}</span>
                                  )}
                                  <span className="truncate">{[r.party, r.payment_mode ? `${fx.pay(r.payment_mode)}${r.card_last4 ? ` ••${r.card_last4}` : ""}` : r.card_last4 ? `••${r.card_last4}` : null, r.notes].filter(Boolean).join(" · ") || "—"}</span>
                                </span>
                              </span>
                              <span className={`shrink-0 pl-2 font-semibold tabular-nums ${amtColor}`}>{amt(r.amount)}</span>
                            </button>
                            {/* Borrar directo (papelera roja con la tapa que se levanta) */}
                            {r.readonly ? <span className="mx-2 flex h-9 w-9 shrink-0 items-center justify-center text-slate-300" title={t("fromInvoice")}>›</span> : (
                            <button type="button" onClick={() => removeEntry(r)} aria-label={t("delThis", k)} title={t("delete")}
                              className="group/trash mx-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#fff1f2] hover:text-[#e11d48] active:scale-90">
                              <svg viewBox="0 0 24 24" className="h-[19px] w-[19px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path className="origin-[18px_6px] transition-transform duration-300 group-hover/trash:-translate-y-[1.5px] group-hover/trash:-rotate-[20deg]" d="M4 6.5h16M9.5 6.5V4.8c0-.7.6-1.3 1.3-1.3h2.4c.7 0 1.3.6 1.3 1.3v1.7" />
                                <path className="transition-transform duration-300 group-hover/trash:translate-y-[0.5px]" d="M6 6.5l.9 12.4c.1 1 .9 1.6 1.8 1.6h6.6c.9 0 1.7-.7 1.8-1.6L18 6.5M10 10.5v6M14 10.5v6" />
                              </svg>
                            </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </div>
            {kind === "expense" && bills.length > 0 && <div className="order-first grid h-fit min-w-0 gap-4 lg:order-none"><BillsPanel list={bills} today={todayIso} onPay={setPay} /></div>}
          </div>
        </div>
      </div>

      {reading && <ReadingCard src={reading} />}
      <ExpenseModal cfg={cfg} kind={kind} open={edit !== null} expense={edit === "new" ? null : edit} onClose={() => { setEdit(null); setNewCat(null); setSeed(null); }} companyId={companyId} actor={actor} seed={edit === "new" ? seed : null}
        people={people} onPersonCreated={(c) => setPeople((p) => [...p, c].sort((a, b) => a.display_name.localeCompare(b.display_name)))} linkReady={linkReady}
        defaultCustomer={filterCustomer?.id ?? null} defaultCategory={newCat}
        onSaved={(m, d) => { setEdit(null); setNewCat(null); setSeed(null); flash(m + showDate(d)); }} />
      {pay && <BillPay bill={{ ...pay, name: pay.name || fx.cat(pay.category) }} today={todayIso || today()} onClose={() => setPay(null)} onDone={(m, d) => { setPay(null); flash(m + showDate(d)); }} />}
      {moving && picked && <MoveDialog kind={kind} ids={picked} what={t("nPicked", { n: picked.length })} companies={moveTo} onClose={() => setMoving(false)} onDone={(m) => { setMoving(false); setPicked(null); router.refresh(); flash(m, 6000); }} />}
      <Toast text={toast} />
    </div>
  );
}

// Botón "New Money In / New Expense": degradado, brillo que lo recorre, el "+" gira y late
// Botón "New": ícono ilustrado redondo con su nombre abajo (igual en computadora y celular)
function NewButton({ label, kind, onClick }: { label: string; kind: LedgerKind; onClick: () => void }) {
  const income = kind === "income";
  return (
    <button type="button" onClick={onClick} aria-label={label} className="group flex shrink-0 flex-col items-center gap-1 rounded-2xl px-1 transition-transform duration-150 active:scale-95 focus:outline-none">
      <span className="relative flex h-[52px] w-[52px] items-center justify-center rounded-full bg-white shadow-[0_6px_16px_rgba(15,118,110,0.22)] ring-1 ring-[#bfe7de] transition-all duration-200 group-hover:-translate-y-0.5 group-hover:shadow-[0_10px_22px_rgba(15,118,110,0.3)] group-focus-visible:ring-2 group-focus-visible:ring-[#0f766e]">
        <svg viewBox="0 0 48 48" className="h-9 w-9 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110" aria-hidden="true">
          {income ? (<>
            {/* monedas apiladas */}
            <ellipse cx="20" cy="34" rx="12" ry="5" fill="#f4b740" /><path d="M8 29v5c0 2.8 5.4 5 12 5s12-2.2 12-5v-5" fill="#e09a1f" />
            <ellipse cx="20" cy="29" rx="12" ry="5" fill="#fcd669" /><path d="M8 23v6c0 2.8 5.4 5 12 5s12-2.2 12-5v-6" fill="#f4b740" />
            <ellipse cx="20" cy="23" rx="12" ry="5" fill="#ffe08a" stroke="#e09a1f" strokeWidth="1" />
            <path d="M20 20.5v5M17.8 24.6c.5.6 1.3.9 2.2.9 1.3 0 2.2-.6 2.2-1.4 0-1.9-4.3-.9-4.3-2.7 0-.8.9-1.4 2.1-1.4.8 0 1.5.3 2 .8" fill="none" stroke="#b7791f" strokeWidth="1.2" strokeLinecap="round" />
          </>) : (<>
            {/* recibo */}
            <path d="M10 7h20a2 2 0 0 1 2 2v30l-4-2.6-4 2.6-4-2.6-4 2.6-4-2.600L8 39V9a2 2 0 0 1 2-2z" fill="#fff" stroke="#0f766e" strokeWidth="2" strokeLinejoin="round" />
            <path d="M13 14h14M13 20h14M13 26h8" stroke="#9fd8cf" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M24.5 26h2.5" stroke="#f43f5e" strokeWidth="2.4" strokeLinecap="round" />
          </>)}
          <circle cx="35" cy="14" r="9.5" fill={income ? "#0f9f6e" : "#0f766e"} stroke="#fff" strokeWidth="2.5" />
          <path d="M35 10v8M31 14h8" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </span>
      <span className="whitespace-nowrap text-[11.5px] font-semibold leading-none text-[#0f766e]">{label}</span>
    </button>
  );
}

// Paso 11.4 · "Escanear": en el celular abre la cámara directo; en la computadora, elegir foto o PDF
// Paso 10.4b: en el celular abre la cámara de BrightPro (esquinas + láser + foto automática)
function ScanButton({ label, onFile }: { label: string; onFile: (f?: File) => void }) {
  const pick = useRef<HTMLInputElement>(null);
  const [cam, setCam] = useState(false);
  const open = () => {
    const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
    if (touch && typeof navigator.mediaDevices?.getUserMedia === "function") setCam(true); else pick.current?.click();
  };
  return (
    <>
      <ReceiptCamera open={cam} onClose={() => setCam(false)} onFile={(f) => onFile(f)} />
      <input ref={pick} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
      <button type="button" onClick={open} aria-label={label} className="group flex shrink-0 flex-col items-center gap-1 rounded-2xl px-1 transition-transform duration-150 active:scale-95 focus:outline-none">
        <span className="relative flex h-[52px] w-[52px] items-center justify-center rounded-full bg-white shadow-[0_6px_16px_rgba(15,118,110,0.22)] ring-1 ring-[#bfe7de] transition-all duration-200 group-hover:-translate-y-0.5 group-hover:shadow-[0_10px_22px_rgba(15,118,110,0.3)] group-focus-visible:ring-2 group-focus-visible:ring-[#0f766e]">
          <svg viewBox="0 0 48 48" className="h-9 w-9 transition-transform duration-300 group-hover:scale-110" aria-hidden="true">
            {/* recibo dentro del visor de la cámara */}
            <path d="M15 9h18a1.5 1.5 0 0 1 1.5 1.5V38l-3.4-2.2-3.3 2.2-3.3-2.2-3.3 2.2-3.3-2.2L13.5 38V10.5A1.5 1.5 0 0 1 15 9z" fill="#fff" stroke="#0f766e" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M18 15h12M18 20h12M18 25h7" stroke="#9fd8cf" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M26.5 25H30" stroke="#f43f5e" strokeWidth="2.2" strokeLinecap="round" />
            <path className="origin-center transition-transform duration-300 group-hover:scale-[1.06]" d="M5 13V8a3 3 0 0 1 3-3h5M35 5h5a3 3 0 0 1 3 3v5M43 35v5a3 3 0 0 1-3 3h-5M13 43H8a3 3 0 0 1-3-3v-5" fill="none" stroke="#e8713a" strokeWidth="2.6" strokeLinecap="round" />
            <path className="opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-hover:animate-[bp-scanline_1.2s_ease-in-out_infinite]" d="M9 24h30" stroke="#14a39a" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </span>
        <span className="whitespace-nowrap text-[11.5px] font-semibold leading-none text-[#0f766e]">{label}</span>
      </button>
    </>
  );
}

// Mientras Google lee el recibo: ventanita centrada con la foto y una línea que la recorre
function ReadingCard({ src }: { src: string }) {
  const t = useTranslations("ledger");
  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-[#0b1f3a]/20 p-6 backdrop-blur-[1px]">
      <div className="w-[min(18rem,100%)] rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-[0_20px_50px_rgba(15,40,60,0.22)] animate-[bp-pop-in_0.25s_ease-out]">
        <div className="relative mx-auto h-40 w-32 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          {src === "pdf"
            ? <span className="flex h-full items-center justify-center text-[13px] font-bold text-[#0f766e]">PDF</span>
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={src} alt="" className="h-full w-full object-cover" />}
          <span className="absolute inset-x-0 top-0 h-0.5 bg-[#14a39a] shadow-[0_0_10px_#14a39a] animate-[bp-scanmove_1.6s_ease-in-out_infinite]" />
        </div>
        <p className="mt-3 text-[14.5px] font-semibold text-[#0b1f3a]">{t("reading")}</p>
        <p className="text-[12.5px] text-slate-500">{t("readingSub")}</p>
      </div>
    </div>
  );
}

// Lo que anotó Financiamiento (su cuota se cambia o se mueve desde allá) y lo que viene de un gasto fijo
const isFin = (r: Entry) => (r.notes ?? "").startsWith("Financing · ");
const isRec = (r: Entry) => /^Recurring( ·|$)/.test(r.notes ?? "");

// Paso F.1 · Próximos pagos dentro de Gastos: cuotas de Financiamiento y gastos fijos, por fecha.
// Lo que se paga a mano se anota aquí mismo; lo automático solo dice cuándo entra.
function BillsPanel({ list, today, onPay }: { list: Bill[]; today: string; onPay: (b: Bill) => void }) {
  const t = useTranslations("bills");
  const fx = useFinTx();
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 6);
  return (
    <div className="h-fit rounded-2xl border border-slate-200 bg-white p-4 lg:p-5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[15px] font-semibold text-[#0b1f3a]">{t("title")}</p>
        <Link prefetch={false} href="/dashboard/recurring" className="text-[12.5px] font-semibold text-[#0f766e] hover:underline">{t("fixed")}</Link>
      </div>
      <ul className="divide-y divide-slate-100">
        {shown.map((b) => {
          const late = b.due < today, now = b.due === today, c = CATEGORIES.find((x) => x.name === b.category) ?? CATEGORIES[CATEGORIES.length - 1];
          return (
            <li key={`${b.kind}-${b.id}`} className="flex items-start gap-2.5 py-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center text-slate-500">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={c.icon} /></svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2"><Link prefetch={false} href={b.kind === "fin" ? "/dashboard/financing" : "/dashboard/recurring"} className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[#0b1f3a] hover:underline">{b.name || fx.cat(b.category)}</Link>
                  <span className="shrink-0 text-[14px] font-semibold tabular-nums text-[#0b1f3a]">{fx.money(b.amount)}</span></span>
                <span className={`mt-0.5 block text-[12.5px] ${!b.auto && (late || now) ? "font-semibold text-[#be123c]" : "text-slate-500"}`}>
                  {b.auto ? t("autoOn", { date: fx.fmtD(b.due) }) : late ? t("late", { date: fx.fmtD(b.due) }) : now ? t("today") : t("on", { date: fx.fmtD(b.due) })}</span>
                {b.owed != null && <span className="block text-[12px] text-slate-500">{t("owed", { amt: fx.money(b.owed) })}</span>}
                {!b.auto && <button type="button" onClick={() => onPay(b)} className={`mt-1.5 h-8 whitespace-nowrap rounded-lg px-3 text-[12.5px] font-semibold transition-colors ${late || now ? "bg-[#0b1f3a] text-white hover:bg-[#152b4d]" : "border border-slate-200 text-[#0b1f3a] hover:bg-slate-50"}`}>{t("record")}</button>}
              </span>
            </li>
          );
        })}
      </ul>
      {list.length > 6 && <button type="button" onClick={() => setAll(!all)} className="mt-1 text-[12.5px] font-semibold text-[#0f766e] hover:underline">{all ? t("less") : t("more", { n: list.length - 6 })}</button>}
    </div>
  );
}

// Tipo de costo sugerido por la categoría (se puede cambiar con un toque)
const guessType = (cat: string): CostType => (/material|supplies|equipment|tools/i.test(cat) ? "material" : /payroll|labor|subcontract/i.test(cat) ? "labor" : "other");

function ExpenseModal({ cfg, kind, open, expense, onClose, companyId, actor, onSaved, people, onPersonCreated, linkReady, defaultCustomer, defaultCategory = null, seed = null }: {
  cfg: Cfg; kind: LedgerKind; open: boolean; expense: Entry | null; onClose: () => void; companyId: string; actor: string; onSaved: (msg: string, date?: string) => void; seed?: Seed | null;
  people: PayerOption[]; onPersonCreated: (c: PayerOption) => void; linkReady: boolean; defaultCustomer: string | null; defaultCategory?: string | null;
}) {
  const L = useLedgerTx(kind);
  const { t, fx, k } = L;
  const isIncome = cfg.table === "other_income";
  const jobCosting = !isIncome && linkReady; // gastos ligados a cliente / trabajo (SQL paso-job-costing)
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [custName, setCustName] = useState("");
  const [docId, setDocId] = useState<string | null>(null);
  const [costType, setCostType] = useState<CostType>("other");
  const [typeTouched, setTypeTouched] = useState(false);
  const [jobs, setJobs] = useState<{ id: string; number: string; doc_date: string; total: number; status: string }[]>([]);
  const [date, setDate] = useState(today());
  const [rTime, setRTime] = useState(""); // Paso 10.5b · hora impresa en el recibo
  const cats = cfg.cats;
  const [cat, setCat] = useState<string>(cats[0].name);
  const [custom, setCustom] = useState("");
  const isCustom = !cats.some((c) => c.name === cat);
  const [vendor, setVendor] = useState("");
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<string>(cfg.table === "expenses" ? "Credit Card" : "Cash");
  const [ref, setRef] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  // Paso 11.4: datos que trae el recibo escaneado
  const [tax, setTax] = useState("");
  const [last4, setLast4] = useState("");
  const [lines, setLines] = useState<ReceiptLine[]>([]);
  const [showLines, setShowLines] = useState(false);
  const [scannedAt, setScannedAt] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<"ok" | "partial" | "fail" | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [dup, setDup] = useState<{ vendor: string | null; amount: number; date: string; sure?: boolean } | null>(null);
  const [dupKey, setDupKey] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobList, setJobList] = useState<JobOpt[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Paso 6.16-M: fuente de clientes de un gasto de Marketing
  const [leadSource, setLeadSource] = useState("");
  const [sources, setSources] = useState<LeadSource[] | null>(null);
  const isMarketing = !isIncome && cat === MARKETING_CATEGORY;
  useEffect(() => {
    if (!open || !isMarketing || sources) return;
    let alive = true;
    createClient().from("lead_sources").select("id, code, name, is_active, position").eq("company_id", companyId).order("position").order("created_at")
      .then(({ data }) => { if (alive) setSources((data ?? []) as LeadSource[]); });
    return () => { alive = false; };
  }, [open, isMarketing, sources, companyId]);
  const input = useRef<HTMLInputElement>(null);
  const key = `${open}-${expense?.id ?? "new"}`;
  const [loaded, setLoaded] = useState("");
  if (open && loaded !== key) {
    setLoaded(key);
    setDate(expense?.date ?? today()); setCat(expense?.category ?? (defaultCategory && cats.some((c) => c.name === defaultCategory) ? defaultCategory : cats[0].name));
    setLeadSource(expense?.lead_source_id ?? "");
    setCustom(expense && !cats.some((c) => c.name === expense.category) ? expense.category : ""); setVendor(expense?.party ?? "");
    setAmount(expense ? String(expense.amount) : ""); setMode(expense?.payment_mode ?? (cfg.table === "expenses" ? "Credit Card" : "Cash")); setRef(expense?.reference ?? "");
    setNotes(expense?.notes ?? ""); setFile(null); setError("");
    const cid = expense ? expense.customer_id ?? null : (jobCosting ? defaultCustomer : null);
    setCustomerId(cid); setCustName(cid ? people.find((p) => p.id === cid)?.display_name ?? "" : "");
    setDocId(expense?.doc_id ?? null);
    setCostType((expense ? (["material", "labor"].includes(expense.cost_type ?? "") ? expense.cost_type : "other") : guessType(defaultCategory ?? cats[0].name)) as CostType);
    setTypeTouched(Boolean(expense));
    setTax(expense?.tax_amount != null ? String(expense.tax_amount) : ""); setLast4(expense?.card_last4 ?? "");
    setLines(expense?.line_items ?? []); setShowLines(false); setScannedAt(expense?.scanned_at ?? null); setRTime(expense?.receipt_time ?? ""); setScanNote(null); setDup(null); setDupKey("");
    setJobId(expense?.job_id ?? null);
    if (!expense && seed) { setFile(seed.file); if (seed.scan) applyScan(seed.scan); else setScanNote("fail"); }
  }
  if (!open && loaded) setLoaded("");

  // Paso 11.4: llena el formulario con lo leído (solo lo que se encontró; lo demás queda como está)
  function applyScan(sc: ReceiptScan) {
    if (sc.total != null) setAmount(String(sc.total));
    if (sc.date) setDate(sc.date);
    if (sc.time) setRTime(sc.time);
    if (sc.vendor) setVendor(sc.vendor);
    if (sc.category && cats.some((c) => c.name === sc.category)) { setCat(sc.category); setCustom(""); if (jobCosting) setCostType(guessType(sc.category)); }
    if (sc.payMode && PAYMENT_MODES.includes(sc.payMode)) setMode(sc.payMode);
    if (sc.reference) setRef(sc.reference);
    setTax(sc.tax != null ? String(sc.tax) : ""); setLast4(sc.last4 ?? ""); setLines(sc.lines);
    if (sc.lines.length) setNotes((n) => n.trim() ? n : sc.lines.slice(0, 4).map((l) => l.d).join(", ").slice(0, 160));
    setScannedAt(new Date().toISOString());
    setScanNote(sc.total != null && sc.vendor && sc.date ? "ok" : "partial");
    setDupKey(sc.total != null && sc.date ? `${sc.date}|${sc.total}|${(sc.reference ?? "").replace(/[^A-Za-z0-9-]/g, "")}` : "");
  }
  // ¿Ya se anotó este mismo recibo? Paso 10.5k: mismo No. de recibo (seguro) o mismo monto el mismo día (posible)
  useEffect(() => {
    if (!open || expense || !dupKey) { setDup(null); return; }
    const [d0, a0, ref0] = dupKey.split("|");
    let alive = true;
    const q = createClient().from("expenses").select("vendor, amount, expense_date, reference, receipt_time").eq("company_id", companyId);
    (ref0 && ref0.length >= 4 ? q.or(`reference.eq.${ref0},and(expense_date.eq.${d0},amount.eq.${Number(a0)})`) : q.eq("expense_date", d0).eq("amount", Number(a0))).limit(5)
      .then(({ data }) => {
        const rows = (data ?? []) as { vendor: string | null; amount: number; expense_date: string; reference: string | null }[];
        const d = rows.find((x) => ref0 && x.reference === ref0) ?? rows[0];
        if (alive) setDup(d ? { vendor: d.vendor, amount: Number(d.amount), date: d.expense_date, sure: Boolean(ref0 && d.reference === ref0) } : null);
      }, () => undefined);
    return () => { alive = false; };
  }, [open, expense, dupKey, companyId]);
  // Leer la foto que se adjuntó a mano (botón "Leer recibo")
  async function readAttached() {
    if (!file) return;
    setScanBusy(true);
    const res = await scanReceipt(file);
    setScanBusy(false);
    if (res.ok) applyScan(res.scan); else setScanNote("fail");
  }

  // Trabajos recientes de la compañía (o del cliente elegido) para ligar el gasto a uno
  useEffect(() => {
    if (!open || !jobCosting || jobList) return;
    let alive = true;
    createClient().from("jobs").select("id, number, title, customer_id, customer_name, scheduled_at, created_at, invoice_id, site_address").eq("company_id", companyId)
      .neq("status", "cancelled").order("created_at", { ascending: false }).limit(400)
      .then(({ data }) => { if (alive) setJobList((data ?? []) as JobOpt[]); });
    return () => { alive = false; };
  }, [open, jobCosting, jobList, companyId]);
  function pickJob(id: string) {
    const j = jobList?.find((x) => x.id === id) ?? null;
    setJobId(j?.id ?? null);
    if (!j) return;
    if (j.customer_id) { setCustomerId(j.customer_id); setCustName(people.find((p) => p.id === j.customer_id)?.display_name ?? j.customer_name ?? ""); }
    setDocId(j.invoice_id ?? null);
  }
  // Paso 10.4b: se busca por cliente, dirección, tipo o número; agrupado por cliente y el más reciente primero
  const jobOpts = useMemo(() => [{ value: "", label: t("noJob") }, ...(jobList ?? []).filter((j) => !customerId || j.customer_id === customerId || j.id === jobId)
    .map((j) => ({ j, at: j.scheduled_at ?? j.created_at }))
    .sort((a, b) => (a.j.customer_name ?? "").localeCompare(b.j.customer_name ?? "") || b.at.localeCompare(a.at))
    .map(({ j, at }) => ({
      value: j.id, group: j.customer_name || t("noCustomerGroup"),
      label: [j.title, siteText(j.site_address)].filter(Boolean).join(" · ") || `#${j.number ?? "—"}`,
      hint: fx.fmtD(at.slice(0, 10)), search: `${j.number ?? ""} ${j.customer_name ?? ""} ${siteText(j.site_address)}`,
    }))], [jobList, customerId, jobId, t, fx]);

  // Invoices (trabajos) del cliente elegido, para ligar el gasto a uno
  useEffect(() => {
    if (!open || !jobCosting || !customerId) { setJobs([]); return; }
    let alive = true;
    createClient().from("sales_docs").select("id, number, doc_date, total, status").eq("company_id", companyId).eq("customer_id", customerId)
      .eq("kind", "invoice").neq("status", "void").order("doc_date", { ascending: false }).limit(100)
      .then(({ data }) => { if (alive) setJobs((data ?? []) as typeof jobs); });
    return () => { alive = false; };
  }, [open, jobCosting, customerId, companyId]);
  // El tipo se sugiere solo según la categoría (mientras no lo cambies tú)
  function onCategory(v: string) {
    setCat(v); if (v !== "Other") setCustom("");
    if (!typeTouched && jobCosting) setCostType(guessType(v));
  }

  async function save() {
    const a = round2(Number(amount.replace(/[^0-9.]/g, "")));
    if (!a || a <= 0) return setError(t("eAmount"));
    // Paso C.10h: el mismo recibo no se puede anotar dos veces (problemas con los impuestos)
    if (!expense && kind === "expense") {
      const d0 = await findDuplicateExpense(createClient(), companyId, { date, amount: a, vendor: vendor.trim() || null, reference: ref.trim() || null });
      if (d0) return setError(t("dupBlocked", { amt: fx.money(Number(d0.amount)), date: fx.fmtD(d0.expense_date), vendor: d0.vendor ?? "—" }));
    }
    setBusy(true); setError("");
    const s = createClient();
    let receipt: { receipt_path?: string; receipt_name?: string } = {};
    if (file) {
      if (file.size > 10 * 1024 * 1024) { setBusy(false); return setError(t("eReceipt")); }
      const path = `${companyId}/${cfg.folder}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
      const up = await s.storage.from("sales-attachments").upload(path, file);
      if (!up.error) receipt = { receipt_path: path, receipt_name: file.name };
    }
    const category = (isCustom || cat === "Other") ? (custom.trim() || "Other") : cat;
    const row: Record<string, unknown> = { [cfg.dateCol]: date, category, [cfg.partyCol]: vendor.trim() || null, amount: a, payment_mode: mode, reference: ref.trim() || null, notes: notes.trim() || null, ...receipt, updated_at: new Date().toISOString() };
    const write = (r: Record<string, unknown>) => expense
      ? s.from(cfg.table).update(r).eq("id", expense.id)
      : s.from(cfg.table).insert({ ...r, company_id: companyId, created_by_name: actor });
    // Money In: se guarda el cliente ligado (si ya se corrió el SQL); si no, solo el nombre
    const link = isIncome && linkReady ? { customer_id: customerId }
      : jobCosting ? { customer_id: customerId, doc_id: customerId ? docId : null, cost_type: costType } : null;
    // Paso 11.4: trabajo, impuesto, tarjeta y renglones del recibo (si el SQL nuevo aún no está, se guarda sin ellos)
    const tx = round2(Number(tax.replace(/[^0-9.]/g, "")));
    const scanCols = !isIncome ? { job_id: jobCosting ? jobId : null, tax_amount: tax.trim() && tx > 0 ? tx : null, card_last4: /^\d{4}$/.test(last4) ? last4 : null,
      line_items: lines.length ? lines : null, scanned_at: scannedAt, receipt_time: /^\d{2}:\d{2}$/.test(rTime) ? rTime : null } : null;
    // Paso 6.16-M: la fuente solo se guarda en gastos de Marketing (si la columna aún no existe, se guarda sin ella)
    const src = !isIncome ? { lead_source_id: isMarketing && leadSource ? leadSource : null } : null;
    const full = { ...row, ...(link ?? {}), ...(src ?? {}), ...(scanCols ?? {}) };
    let { error: e } = await write(full);
    if (e && scanCols && /job_id|tax_amount|card_last4|line_items|scanned_at|receipt_time/i.test(e.message)) ({ error: e } = await write({ ...row, ...(link ?? {}), ...(src ?? {}) }));
    if (e && src && /lead_source_id/i.test(e.message)) ({ error: e } = await write({ ...row, ...(link ?? {}) }));
    if (e && link && /customer_id|doc_id|cost_type/i.test(e.message)) ({ error: e } = await write(row));
    setBusy(false);
    if (e) return setError(/PAYROLL_EXPENSE/.test(e.message ?? "") ? t("ePayroll") : `${t("cantSave")} ${L.sql}`);
    onSaved(expense ? t("saved") : t("added", k), date);
  }
  async function remove() {
    if (!expense || !(await confirmDelete({ title: t("delThisQ", k), download: { filename: `${cfg.folder}-${expense.date}`, data: expense } }))) return;
    const s = createClient();
    if (expense.receipt_path) await s.storage.from("sales-attachments").remove([expense.receipt_path]);
    await s.from(cfg.table).delete().eq("id", expense.id);
    onSaved(t("deleted"));
  }
  async function openReceipt() {
    if (!expense?.receipt_path) return;
    const { data } = await createClient().storage.from("sales-attachments").createSignedUrl(expense.receipt_path, 120);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank");
  }

  return (
    <Modal open={open} onClose={onClose} title={expense ? L.editLabel : L.newLabel} width="max-w-xl"
      footer={<>
        <button type="button" onClick={save} disabled={busy} className={btnPrimary}>{busy ? t("saving") : t("save")}</button>
        <button type="button" onClick={onClose} className={btnGhost}>{t("cancel")}</button>
        {expense && <button type="button" onClick={remove} className="ml-auto text-sm font-medium text-red-600 hover:underline">{t("delete")}</button>}
        {error && <p role="alert" className="w-full text-sm text-red-600">{error}</p>}
      </>}>
      <div className="space-y-4">
        {scanNote && (
          <div className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[13px] leading-snug animate-[bp-fade_0.2s_ease-out] ${scanNote === "ok" ? "border-[#cfe9e2] bg-[#f3faf8] text-[#0b3f3b]" : "border-[#f1e2c4] bg-[#fffbf2] text-[#7a4b07]"}`}>
            <svg viewBox="0 0 24 24" className="mt-px h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {scanNote === "ok" ? <path d="M20 6 9 17l-5-5" /> : <path d="M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />}
            </svg>
            <span>{t(scanNote === "ok" ? "scanOk" : scanNote === "partial" ? "scanPartial" : "scanFail")}</span>
          </div>
        )}
        {dup && (dup.sure ? (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-3 py-2.5 text-[13px] font-semibold leading-snug text-[#be123c] animate-[bp-fade_0.2s_ease-out]">
            <svg viewBox="0 0 24 24" className="mt-px h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
            {t("scanDupSure", { amt: fx.money(dup.amount), date: fx.fmtD(dup.date), vendor: dup.vendor ?? "—" })}
          </p>
        ) : (
          <p className="rounded-xl border border-[#f1e2c4] bg-[#fffbf2] px-3 py-2.5 text-[13px] leading-snug text-[#7a4b07]">
            {t("scanDup", { amt: fx.money(dup.amount), date: fx.fmtD(dup.date), vendor: dup.vendor ?? "—" })}
          </p>
        ))}
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">{t("category")}</p>
          <Listbox value={isCustom ? "Other" : cat} onChange={onCategory}>
            <ListboxButton className="group flex w-full items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-[15px] hover:border-[#14a39a] focus:outline-none data-[open]:border-[#0f766e] data-[open]:bg-white">
              <CatIcon cats={cats} name={isCustom ? "Other" : cat} size={30} /><span className="flex-1 text-[#0b1f3a]">{fx.cat(isCustom ? "Other" : cat)}</span>
              <svg viewBox="0 0 20 20" className="h-4 w-4 text-slate-400 transition-transform group-data-[open]:rotate-180" fill="currentColor"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
            </ListboxButton>
            <ListboxOptions anchor="bottom start" transition className="z-[100] mt-1 max-h-72 w-[var(--button-width)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_16px_44px_rgba(15,40,60,0.16)] transition duration-150 data-[closed]:scale-95 data-[closed]:opacity-0 focus:outline-none">
              {cats.filter((c) => !c.auto).map((c) => (
                <ListboxOption key={c.name} value={c.name} className="group flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] text-slate-700 data-[focus]:bg-[#eef8f5] data-[selected]:bg-[#d7f1eb] data-[selected]:font-semibold data-[selected]:text-[#0b3f3b]">
                  <CatIcon cats={cats} name={c.name} size={28} />{fx.cat(c.name)}
                </ListboxOption>
              ))}
            </ListboxOptions>
          </Listbox>
          {(isCustom || cat === "Other") && (
            <input autoFocus value={custom} onChange={(e) => setCustom(e.target.value.slice(0, 40))} placeholder={t("customPh")}
              className={`${inputClass} mt-2 animate-[bp-fade_0.2s_ease-out]`} />
          )}
        </div>
        {isMarketing && (
          <div className="rounded-2xl border border-[#f6d3bd] bg-[#fffaf6] p-3.5 animate-[bp-fade_0.2s_ease-out]">
            <p className="mb-0.5 text-sm font-medium text-slate-700">{t("leadSource")} <span className="font-normal text-slate-400">({t("optional")})</span></p>
            <p className="mb-2 text-[12px] leading-snug text-slate-500">{t("leadSourceHint")}</p>
            {sources ? (
              <LeadSourceSelect id="exp-lead-source" companyId={companyId} sources={sources} value={leadSource} onChange={setLeadSource}
                onCreated={(s) => setSources((l) => [...(l ?? []), s])} />
            ) : <div className="h-10 animate-pulse rounded-lg bg-slate-100" />}
          </div>
        )}
        {jobCosting && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-[#fbfcfd] p-3.5">
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700">{t("costType")}</p>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
                {COST_TYPES.map((ct) => {
                  const on = costType === ct.value;
                  return (
                    <button key={ct.value} type="button" onClick={() => { setCostType(ct.value); setTypeTouched(true); }} aria-pressed={on}
                      className={`flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[12.5px] font-semibold transition-all duration-150 active:scale-95 sm:flex-row sm:gap-1.5 sm:px-2 sm:py-2 sm:text-[13.5px] ${on ? "bg-white shadow-[0_2px_8px_rgba(15,40,60,0.10)]" : "text-slate-500 hover:text-slate-700"}`}
                      style={on ? { color: ct.color } : undefined}>
                      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={ct.icon} /></svg>
                      <span className="truncate">{ct.value === "labor" ? <><span className="sm:hidden">{fx.costShort("labor")}</span><span className="hidden sm:inline">{fx.cost("labor")}</span></> : fx.cost(ct.value)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="min-w-0">
              <p className="mb-1.5 text-sm font-medium text-slate-700">{t("job")} <span className="font-normal text-slate-400">({t("optional")})</span></p>
              {jobList ? <SearchSelect id="exp-job" value={jobId ?? ""} options={jobOpts} onChange={pickJob} ariaLabel={t("job")} placeholder={t("jobPh")} />
                : <div className="h-10 animate-pulse rounded-lg bg-slate-100" />}
              <p className="mt-1 text-[12px] text-slate-400">{t("jobHint")}</p>
            </div>
            <div className="min-w-0">
              <p className="mb-1.5 text-sm font-medium text-slate-700">{t("customerJob")} <span className="font-normal text-slate-400">({t("optional")})</span></p>
              <PayerPicker companyId={companyId} people={people} customerId={customerId} name={custName}
                hint={t("customerHint")}
                onPick={(c) => { setCustomerId(c?.id ?? null); setCustName(c?.display_name ?? ""); setDocId(null); if (c?.id !== customerId) setJobId(null); }}
                onType={(v) => { setCustName(v); setCustomerId(null); setDocId(null); setJobId(null); }}
                onCreated={(c) => { onPersonCreated(c); setCustomerId(c.id); setCustName(c.display_name); setDocId(null); setJobId(null); }} />
            </div>
            {customerId && (
              <div className="animate-[bp-fade_0.2s_ease-out]">
                <p className="mb-1.5 text-sm font-medium text-slate-700">{t("invoiceJob")} <span className="font-normal text-slate-400">({t("optional")})</span></p>
                <SelectMenu value={docId ?? ""} ariaLabel={t("invoiceJob")} onChange={(v) => setDocId(v || null)}
                  options={[{ value: "", label: jobs.length ? t("notTied") : t("noInvoices") },
                    ...jobs.map((j) => ({ value: j.id, label: `${j.number} · ${fx.fmtD(j.doc_date)} · ${fx.money(j.total)}` }))]} />
              </div>
            )}
          </div>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <label className="block"><span className="mb-1.5 block text-sm font-medium text-red-600">{t("amountReq")}</span>
            <div className="flex"><span className="flex items-center rounded-l-lg border border-r-0 border-slate-200 bg-slate-100 px-3 text-sm text-slate-600">USD</span>
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" className={`${inputClass} rounded-l-none`} /></div></label>
          {isIncome ? <div><span className="mb-1.5 block text-sm font-medium text-slate-700">{t("date")}</span><DatePicker value={date} onChange={setDate} /></div> : (
            <div className="grid grid-cols-[minmax(0,1fr)_118px] gap-2">
              <div className="min-w-0"><span className="mb-1.5 block text-sm font-medium text-slate-700">{t("date")}</span><DatePicker value={date} onChange={setDate} /></div>
              <label className="block"><span className="mb-1.5 block truncate text-sm font-medium text-slate-700">{t("receiptTime")}</span>
                <input type="time" value={rTime} onChange={(e) => setRTime(e.target.value)} aria-label={t("receiptTime")} className={inputClass} /></label>
            </div>
          )}
          {isIncome ? (
            <div className="sm:col-span-2"><span className="mb-1.5 block text-sm font-medium text-slate-700">{L.partyLabel}</span>
              <PayerPicker companyId={companyId} people={people} customerId={customerId} name={vendor}
                onPick={(c) => { setCustomerId(c?.id ?? null); setVendor(c?.display_name ?? ""); }}
                onType={(v) => { setVendor(v); setCustomerId(null); }}
                onCreated={(c) => { onPersonCreated(c); setCustomerId(c.id); setVendor(c.display_name); }} /></div>
          ) : (
            <label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-700">{L.partyLabel}</span>
              <input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder={L.partyPh} className={inputClass} /></label>
          )}
          <div><span className="mb-1.5 block text-sm font-medium text-slate-700">{L.modeLabel}</span>
            <SelectMenu value={mode} options={fx.payModes} onChange={setMode} ariaLabel={L.modeLabel} /></div>
          <label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-700">{t("reference")}</span>
            <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder={t("refPh")} className={inputClass} /></label>
          <div><span className="mb-1.5 block text-sm font-medium text-slate-700">{t("receipt")}</span>
            <input ref={input} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            <button type="button" onClick={() => input.current?.click()} className="flex w-full items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2.5 text-left text-sm text-slate-600 hover:border-[#14a39a]">
              <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 7h3l2-3h6l2 3h3v13H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" strokeLinejoin="round" /></svg>
              <span className="truncate">{file ? file.name : expense?.receipt_name ? t("replace") : t("takePhoto")}</span>
            </button>
            {expense?.receipt_path && !file && <button type="button" onClick={openReceipt} className="mt-1 text-[13px] font-medium text-[#0f766e] hover:underline">{t("viewReceipt", { name: expense.receipt_name ?? "" })}</button>}
            {!isIncome && file && !scannedAt && (
              <button type="button" onClick={readAttached} disabled={scanBusy} className="mt-1.5 inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#0f766e] px-2.5 py-1.5 text-[13px] font-semibold text-[#0f766e] hover:bg-[#f0faf7] disabled:opacity-50">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 12h8" /></svg>
                {scanBusy ? t("readingShort") : t("readReceipt")}
              </button>
            )}
          </div>
          {!isIncome && <>
            <label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-700">{t("taxIncl")} <span className="font-normal text-slate-400">({t("optional")})</span></span>
              <input inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" className={inputClass} /></label>
            <label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-700">{t("cardLast4")} <span className="font-normal text-slate-400">({t("optional")})</span></span>
              <div className="flex"><span className="flex items-center rounded-l-lg border border-r-0 border-slate-200 bg-slate-100 px-3 text-sm tracking-widest text-slate-500">••••</span>
                <input inputMode="numeric" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="1234" className={`${inputClass} rounded-l-none tabular-nums`} /></div></label>
          </>}
        </div>
        {!isIncome && lines.length > 0 && (
          <div className="overflow-hidden rounded-2xl border border-slate-200">
            <button type="button" onClick={() => setShowLines((v) => !v)} className="flex w-full items-center gap-2 bg-[#fbfcfd] px-3.5 py-2.5 text-left text-[13.5px] font-semibold text-[#0b1f3a] hover:bg-slate-50">
              <span className="flex-1">{t("linesTitle", { n: lines.length })}</span>
              <span className="tabular-nums text-slate-500">{fx.money(round2(lines.reduce((a, l) => a + l.a, 0)))}</span>
              <svg viewBox="0 0 20 20" className={`h-4 w-4 text-slate-400 transition-transform ${showLines ? "rotate-180" : ""}`} fill="currentColor"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
            </button>
            {showLines && (
              <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto animate-[bp-fade_0.2s_ease-out]">
                {lines.map((l, i) => (
                  <li key={i} className="flex items-center gap-2 px-3.5 py-2 text-[13.5px]">
                    <span className="min-w-0 flex-1 truncate text-slate-700">{l.q ? <span className="mr-1 font-semibold text-slate-500">{l.q}×</span> : null}{l.d}</span>
                    <span className="shrink-0 tabular-nums text-[#0b1f3a]">{fx.money(l.a)}</span>
                    <button type="button" aria-label={t("delete")} onClick={() => setLines((x) => x.filter((_, k) => k !== i))} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-300 hover:bg-[#fff1f2] hover:text-[#e11d48]">
                      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-700">{t("notes")}</span>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("notesPh")} className={inputClass} /></label>
      </div>
    </Modal>
  );
}
