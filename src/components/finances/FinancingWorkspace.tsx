"use client";

import type { AutoFlags } from "@/lib/financing-server";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { askConfirm, confirmDelete } from "@/lib/confirm";
import { useTranslations } from "next-intl";
import { r2 } from "@/lib/finance-period";
import { useFinTx } from "@/i18n/useFinTx";
import { DueTone, FinPayment, Financed, dueOf, financingTotals, needsFinancingSql, hourText, nextAmount, progressOf, addMonthsIso, shiftOf, upcomingOf } from "@/lib/financing";
import { CATEGORIES } from "@/components/expenses/ExpensesWorkspace";
import SelectMenu from "@/components/ui/SelectMenu";
import DatePicker from "@/components/ui/DatePicker";
import { Kpi, card, ghostBtn, tealBtn } from "@/components/finances/FinBits";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import PastPayments, { usePastPayments } from "@/components/finances/PastPayments";
import PaymentReport from "@/components/finances/PaymentReport";
import MoveDialog from "@/components/finances/MoveDialog";
import type { MoveTo } from "@/lib/financing";

const inputClass = "w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-[15px] placeholder:text-slate-400 focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15";
const num = (v: string) => r2(Number(String(v).replace(/[^0-9.]/g, "")));
const DUE_PILL: Record<DueTone, string> = {
  done: "bg-[#e7f8ee] text-[#15803d]", overdue: "bg-[#ffe8ee] text-[#be123c]", today: "bg-[#fff0e6] text-[#c2410c]", soon: "bg-[#fff6e0] text-[#b45309]", ok: "bg-slate-100 text-slate-600",
};
const catOf = (name: string) => CATEGORIES.find((c) => c.name === name) ?? CATEGORIES[CATEGORIES.length - 1];

// Paso 6.2b: Financing en el idioma de quien lo ve
function useFinanceTx() {
  const t = useTranslations("financing");
  const fx = useFinTx();
  const dayLong = (iso: string | null) => {
    if (!iso) return "—";
    const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(fx.tag, { month: "short", day: "numeric", year: "numeric" }).replace(".", "");
  };
  const dueLabel = (f: Financed, today: string) => {
    const d = dueOf(f, today);
    return d.tone === "done" ? t("paidOff") : d.tone === "overdue" ? t("pastDueBy", { n: -(d.days ?? 0) }) : d.tone === "today" ? t("dueToday") : t("dueIn", { n: d.days ?? 0 });
  };
  const payDay = (firstDue: string) => t("payDay", { d: Number(firstDue.slice(8, 10)) });
  const err = (e: { message?: string; code?: string; hint?: string } | string | null | undefined) => {
    if (!e) return "";
    if (typeof e === "string") return /financing\.sql/.test(e) ? t("eSql") : /permission/.test(e) ? t("eNoAccess") : /went wrong/.test(e) ? t("eGeneric") : e;
    if (needsFinancingSql(e)) return t("eSql");
    if ((e.message ?? "").includes("NO_ACCESS")) return t("eNoAccess");
    return e.hint && fx.locale === "en" ? e.hint : t("eGeneric");
  };
  return { t, fx, money: fx.money, dayLong, dueLabel, payDay, err };
}

// Finances → Financing (Paso 5.10d): compras a pagos. Siempre a la vista: total, pagado, lo que se debe, cuotas que faltan y la próxima fecha.
// Cada pago registrado entra solo a Expenses. Dueño y manager.
export default function FinancingWorkspace({ companyId, companyName, today, list, needsSql, error, auto = null, moveTo = [] }: {
  moveTo?: MoveTo[]; // Paso F.1: otras compañías a donde se puede mover
  companyId: string; companyName: string; today: string; list: Financed[]; needsSql: boolean; error: string;
  auto?: AutoFlags | null; // Paso 5.12: qué compras anotan sola su cuota (null = falta el SQL)
}) {
  const { t: tt, fx, money, dayLong, dueLabel, payDay, err } = useFinanceTx();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<Financed | "new" | null>(null);
  const [pay, setPay] = useState<Financed | null>(null);
  // Paso F.2: ventana de pagos anteriores (al crear una compra se abre en cuanto llega a la lista)
  const [pastId, setPastId] = useState<string | null>(null);
  const past = list.find((x) => x.id === pastId) ?? null;
  const [report, setReport] = useState<Financed | null>(null); // Paso F.3: reporte de pagos
  const [move, setMove] = useState<Financed | null>(null);
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [fail, setFail] = useState("");
  const refresh = (msg: string) => { setForm(null); setPay(null); setMove(null); setNote(msg); setFail(""); start(() => router.refresh()); };
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 4000); return () => clearTimeout(t); }, [note]);
  const t = financingTotals(list, today);

  const [editPay, setEditPay] = useState<{ f: Financed; p: FinPayment } | null>(null);
  // Eliminar el pago por completo (y su gasto). El enganche y lo pagado antes se cambian en Editar la compra.
  async function undo(f: Financed, p: FinPayment) {
    if (!(await askConfirm({ title: tt("delPayTitle", { amt: money(p.amount), name: f.name }), message: tt("delPayMsg"), confirmLabel: tt("delete"), tone: "danger" }))) return;
    const { error: e } = await createClient().rpc("financing_unpay", { p_payment: p.id });
    if (e) return setFail(err(e));
    if (p.kind === "installment") await keepNextDue(companyId, f, Number(f.tracked) - Number(p.amount));
    refresh(tt("removed"));
  }
  async function remove(f: Financed) {
    if (!(await confirmDelete({ title: tt("delTitle", { name: f.name }), message: tt("delMsg"), download: { filename: `financing-${f.name}`, data: f } }))) return;
    const { error: e } = await createClient().rpc("financing_delete", { p_purchase: f.id });
    if (e) return setFail(err(e));
    refresh(tt("deleted"));
  }


  const stat = (label: string, value: React.ReactNode, cls = "text-[#0b1f3a]") => (
    <div className="min-w-0"><p className="text-[11.5px] font-medium text-slate-400">{label}</p><p className={`mt-0.5 truncate text-[13.5px] font-bold tabular-nums sm:text-[14.5px] ${cls}`}>{value}</p></div>
  );
  const one = (f: Financed) => {
    const due = { ...dueOf(f, today), label: dueLabel(f, today) }, c = catOf(f.category), pct = progressOf(f), open = openIds.includes(f.id);
    const paidCount = f.installments_total - f.installments_left;
    return (
      <li key={f.id} className={`${card} group/card overflow-hidden transition-shadow duration-200 hover:shadow-[0_8px_24px_rgba(15,40,60,0.08)]`}>
        <div className="px-4 pb-4 pt-4 lg:px-5">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover/card:-rotate-6 group-hover/card:scale-110" style={{ background: `${c.color}18`, color: c.color }}>
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={c.icon} /></svg>
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] font-semibold text-[#0b1f3a]">{f.name}</p>
              <p className="truncate text-[12.5px] text-slate-500">{[f.vendor, fx.cat(f.category)].filter(Boolean).join(" · ")}</p>
              <span className={`mt-1.5 inline-block rounded-full px-2.5 py-1 text-[12px] font-semibold sm:hidden ${DUE_PILL[due.tone]}`}>{due.label}</span>
            </div>
            <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold sm:inline-block ${DUE_PILL[due.tone]}`}>{due.label}</span>
          </div>

          {/* Barra de avance: lo pagado contra el total */}
          <div className="mt-4">
            <div className="flex items-baseline justify-between text-[12.5px]"><span className="font-semibold text-[#0f766e]">{tt("pctPaid", { n: Math.round(pct) })}</span><span className="tabular-nums text-slate-500">{tt("of", { a: money(f.paid), b: money(f.total) })}</span></div>
            <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full origin-left animate-[bp-grow-x_0.7s_ease-out] rounded-full bg-[linear-gradient(90deg,#14a39a,#0f766e)]" style={{ width: `${Math.max(pct, pct > 0 ? 2 : 0)}%` }} /></div>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-x-3 gap-y-6">
            {stat(tt("total"), money(f.total))}
            {stat(tt("paid"), money(f.paid), "text-[#15803d]")}
            {stat(tt("stillOwed"), money(f.owed), f.owed > 0.004 ? "text-[#be123c]" : "text-[#0b1f3a]")}
            {stat(tt("monthly"), money(f.monthly_payment))}
            {stat(tt("left"), f.owed > 0.004 ? tt("of", { a: f.installments_left, b: f.installments_total }) : tt("none"))}
            {/* Las próximas fechas a pagar (6 meses), del mismo tamaño y color que la etiqueta */}
            <div className="min-w-0"><p className="text-[11.5px] font-medium text-slate-400">{tt("nextPayments")}</p>
              {(() => { const up = upcomingOf(f); return up.length ? (
                <ul className="mt-0.5 space-y-0.5">
                  {up.map((u, i) => <li key={u.date} className={`truncate text-[11.5px] font-medium tabular-nums ${i === 0 && due.tone === "overdue" ? "text-[#be123c]" : "text-slate-400"}`}>{dayLong(u.date)}{u.amount < nextAmount(f) - 0.004 ? ` · ${money(u.amount)}` : ""}</li>)}
                </ul>) : <p className="mt-0.5 text-[11.5px] font-medium text-slate-400">—</p>; })()}
            </div>
          </div>
          {f.notes && <p className="mt-3 text-[12.5px] text-slate-500">{f.notes}</p>}

          <div className="mt-7 flex flex-wrap items-center gap-2">
            {f.owed > 0.004 && <button type="button" onClick={() => setPay(f)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0b1f3a] px-3.5 text-[13px] font-semibold text-white transition-all duration-150 hover:-translate-y-px hover:bg-[#152b4d] hover:shadow-md">{tt("recordAmt", { amt: money(nextAmount(f)) })}</button>}
            <button type="button" aria-expanded={open} onClick={() => setOpenIds((o) => (open ? o.filter((x) => x !== f.id) : [...o, f.id]))} className="inline-flex h-9 items-center rounded-lg px-2.5 text-[13px] font-semibold text-[#0f766e] hover:bg-[#e9f7f4]">
              {open ? tt("hidePayments") : tt("payments", { n: f.payments.length })}
            </button>
            {f.owed > 0.004 || f.opening_paid > 0 ? <button type="button" onClick={() => setPastId(f.id)} className="inline-flex h-9 items-center rounded-lg px-2.5 text-[13px] font-semibold text-[#0f766e] hover:bg-[#e9f7f4]">{tt("addPast")}</button> : null}
            {f.paid > 0 && <button type="button" onClick={() => setReport(f)} className="inline-flex h-9 items-center rounded-lg px-2.5 text-[13px] font-semibold text-[#0f766e] hover:bg-[#e9f7f4]">{tt("payReport")}</button>}
            {/* Paso F.1: a la vista (antes estaban escondidos en los tres puntos) */}
            <span className="ml-auto flex items-center gap-0.5">
              <button type="button" onClick={() => setForm(f)} className="rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-100">{tt("edit")}</button>
              <button type="button" onClick={() => remove(f)} className="rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-[#be123c] hover:bg-[#fff1f2]">{tt("delete")}</button>
            </span>
          </div>
        </div>

        {/* Paso F.2: directo a la otra compañía (si solo hay una, el botón ya dice cuál) */}
        {moveTo.length > 0 && (
          <button type="button" onClick={() => setMove(f)} className="flex w-full items-center gap-2 border-t border-slate-100 px-4 py-3 text-left text-[13.5px] font-semibold text-[#0b1f3a] transition-colors hover:bg-slate-50 lg:px-5">
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4" /></svg>
            <span className="min-w-0 truncate">{moveTo.length === 1 ? tt("moveTo", { name: moveTo[0].name }) : tt("moveOther")}</span>
          </button>
        )}

        {open && (
          <div className="animate-[bp-fade_0.2s_ease-out] border-t border-slate-100 bg-[#f8fafb] px-4 py-3 lg:px-5">
            <ul className="space-y-1.5 text-[13px]">
              {f.payments.map((p) => (
                <li key={p.id} className="flex items-center gap-x-3 rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200">
                  <span className="font-semibold tabular-nums text-[#15803d]">{money(p.amount)}</span>
                  <span className="min-w-0 flex-1 text-slate-500">
                    <span className="block text-[#0b1f3a]">{dayLong(p.paid_on)}{p.time ? `, ${hourText(p.time)}` : ""}{p.vendor ? <b className="font-semibold"> · {p.vendor}</b> : ""}{p.kind === "down" ? ` · ${tt("downPayment")}` : ""}</span>
                    <span className="block break-words text-[12.5px]">{[p.payment_mode ? fx.pay(p.payment_mode) : "", p.reference, p.kind !== "down" ? p.notes : ""].filter(Boolean).join(" · ")}{p.created_by_name && <span className="hidden sm:inline"> · {tt("by", { name: p.created_by_name })}</span>}</span>
                  </span>
                  <span className="ml-auto flex shrink-0 items-center gap-0.5">
                    <button type="button" aria-label={tt("edit")} title={tt("edit")} onClick={() => (p.expense_id || p.kind === "installment" ? setEditPay({ f, p }) : setForm(f))} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-[#e9f7f4] hover:text-[#0f766e]"><svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg></button>
                    {p.kind === "installment" && <button type="button" aria-label={tt("delete")} title={tt("delete")} onClick={() => undo(f, p)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-[#fff1f2] hover:text-[#be123c]"><svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg></button>}
                  </span>
                </li>
              ))}
              {f.down_payment > 0 && !f.payments.some((p) => p.kind === "down") && <li className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-slate-500 ring-1 ring-slate-200"><b className="tabular-nums text-[#0b1f3a]">{money(f.down_payment)}</b> · {tt("downPayment")}{f.purchased_on ? ` · ${dayLong(f.purchased_on)}` : ""} · {tt("notInExpenses")} <button type="button" aria-label={tt("edit")} title={tt("edit")} onClick={() => setForm(f)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors ml-auto hover:bg-[#e9f7f4] hover:text-[#0f766e]"><svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg></button></li>}
              {f.opening_paid > 0 && <li className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-slate-500 ring-1 ring-slate-200"><b className="tabular-nums text-[#0b1f3a]">{money(f.opening_paid)}</b> · {tt("openingPaid")} · {tt("notInExpenses")} <button type="button" aria-label={tt("edit")} title={tt("edit")} onClick={() => setForm(f)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors ml-auto hover:bg-[#e9f7f4] hover:text-[#0f766e]"><svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg></button></li>}
              {!f.payments.length && !f.down_payment && !f.opening_paid && <li className="text-slate-500">{tt("noPayments")}</li>}
            </ul>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#f4f6f8] px-3 pb-24 pt-4 lg:px-6 lg:pb-8 lg:pt-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0">
          <h1 className="text-[19px] lg:text-[21px] font-semibold tracking-tight text-[#0b1f3a]">{tt("title")}</h1>
          <p className="text-[13px] text-slate-500">{tt("subtitle")}</p>
        </div>
        {!needsSql && !error && <button type="button" onClick={() => setForm("new")} className={tealBtn}>
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 4.5v11M4.5 10h11" /></svg>{tt("newPurchase")}
        </button>}
      </div>
      {note && <p role="status" className="mt-3 animate-[bp-fade_0.2s_ease-out] rounded-xl border border-[#b7e4c7] bg-[#f0fbf4] px-4 py-2.5 text-[13.5px] font-medium text-[#15803d]">{note}</p>}
      {fail && <p role="alert" className="mt-3 rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-2.5 text-[13.5px] text-[#be123c]">{fail}</p>}

      {needsSql ? (
        <div className={`${card} mt-5 px-5 py-10 text-center`}>
          <p className="text-[15px] font-semibold text-[#0b1f3a]">{tt("oneStep")}</p>
          <p className="mx-auto mt-1 max-w-md text-[13.5px] text-slate-500">{tt.rich("runSql", { b: (c) => <b>{c}</b> })}</p>
        </div>
      ) : error ? (
        <div className={`${card} mt-5 px-5 py-8 text-center`}><p role="alert" className="text-[14px] text-[#be123c]">{err(error)}</p></div>
      ) : (
        <div className={`transition-opacity duration-200 ${pending ? "opacity-60" : ""}`}>
          <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Kpi art="value" title={tt("stillOwed")} value={money(t.owed)} hint={tt("kBeingPaid", { n: t.open })} tone={t.owed > 0 ? "text-[#be123c]" : "text-[#0b1f3a]"} />
            <Kpi art="done" title={tt("paidSoFar")} value={money(t.paid)} hint={tt("kOfTotal", { amt: money(t.total) })} tone="text-[#15803d]" />
            <Kpi art="revenue" title={tt("perMonth")} value={money(t.monthly)} hint={tt("kAdding")} />
            <Kpi art={t.overdue ? "held" : "ontime"} title={tt("dueNow")} value={t.overdue ? tt("kPastDue", { n: t.overdue }) : t.dueSoon ? tt("kDueSoon", { n: t.dueSoon }) : tt("kUpToDate")} hint={tt("kBell")} tone={t.overdue ? "text-[#be123c]" : "text-[#0b1f3a]"} />
          </div>
          {list.length === 0 ? (
            <div className={`${card} mt-4 px-5 py-12 text-center`}>
              <p className="text-[15px] font-semibold text-[#0b1f3a]">{tt("emptyTitle")}</p>
              <p className="mx-auto mt-1 max-w-md text-[13.5px] text-slate-500">{tt("emptyText")}</p>
              <button type="button" onClick={() => setForm("new")} className={`${tealBtn} mt-4`}>{tt("addFirst")}</button>
            </div>
          ) : <ul className="mt-4 grid items-start gap-4 lg:grid-cols-2">{list.map(one)}</ul>}
          <p className="mt-4 text-[12.5px] leading-relaxed text-slate-500">
            {tt.rich("footer", {
              ex: (c) => <Link prefetch={false} href="/dashboard/expenses" className="font-semibold text-[#0f766e] hover:underline">{c}</Link>,
              rp: (c) => <Link prefetch={false} href="/dashboard/reports" className="font-semibold text-[#0f766e] hover:underline">{c}</Link>,
            })}
          </p>
        </div>
      )}
      {form && <PurchaseForm companyId={companyId} today={today} purchase={form === "new" ? null : form} onCancel={() => setForm(null)} onDone={(m, id, show) => { refresh(m); if (id) setPastId(id); if (show) setOpenIds((o) => [...o, show]); }} />}
      {past && <PastPayments key={past.id} companyId={companyId} purchase={past} today={today} onClose={() => setPastId(null)} onDone={(m) => { setOpenIds((o) => (o.includes(past.id) ? o : [...o, past.id])); setPastId(null); refresh(m); }} />}
      {report && <PaymentReport purchase={report} company={companyName} onClose={() => setReport(null)} />}
      {move && <MoveDialog kind="financing" ids={[move.id]} what={move.name} companies={moveTo} onClose={() => setMove(null)} onDone={refresh} />}
      {pay && <PayDialog purchase={pay} today={today} onClose={() => setPay(null)} onDone={refresh} />}
      {editPay && <PayDialog purchase={editPay.f} edit={editPay.p} today={today} onClose={() => setEditPay(null)} onDone={(m) => { setEditPay(null); refresh(m); }} />}
    </div>
  );
}

// Crear o editar: ventana flotante (Paso F.4). Si ya se escribió algo, pregunta antes de cerrar para no perderlo.
function PurchaseForm({ companyId, today, purchase, onCancel, onDone }: { companyId: string; today: string; purchase: Financed | null; onCancel: () => void; onDone: (msg: string, openPast?: string, showPays?: string) => void }) {
  const { t: tt, fx, money, err } = useFinanceTx();
  const [name, setName] = useState(purchase?.name ?? "");
  const [vendor, setVendor] = useState(purchase?.vendor ?? "");
  const [category, setCategory] = useState(purchase?.category ?? "Equipment & Tools");
  const [bought, setBought] = useState(purchase?.purchased_on ?? today);
  const [total, setTotal] = useState(purchase ? String(purchase.total) : "");
  const [down, setDown] = useState(purchase ? String(purchase.down_payment || "") : "");
  const [downExpense, setDownExpense] = useState(true);
  const [monthly, setMonthly] = useState(purchase ? String(purchase.monthly_payment) : "");
  const [opening, setOpening] = useState(purchase ? String(purchase.opening_paid || "") : "");
  // En el formulario se escribe la fecha del PRÓXIMO pago (la que sigue); se guarda como la primera fecha quitando las cuotas ya anotadas
  const [firstDue, setFirstDue] = useState(purchase ? (purchase.next_due ?? purchase.first_due ?? "") : "");
  const [notes, setNotes] = useState(purchase?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const T = num(total), D = num(down), O = num(opening), Mo = num(monthly), tracked = purchase?.tracked ?? 0;
  // Paso F.4: en una compra nueva los pagos anteriores se ponen aquí mismo, cada uno con su fecha
  const past = usePastPayments({ companyId, today, fresh: true, enabled: !purchase, purchase: {
    name, vendor, purchased_on: bought || null, total: T, down_payment: D, opening_paid: O, paid: r2(D + O),
    payments: downExpense && D > 0 ? [{ kind: "down", amount: D, paid_on: bought || today, expense_id: "new", notes: "Down payment" }] : [],
  } });
  const before = purchase ? 0 : past.sum;
  const owed = r2(Math.max(0, T - D - O - tracked - before)), left = Mo > 0 ? Math.ceil(owed / Mo - 0.0001) : 0;

  async function save(withPast = false) {
    if (!name.trim()) return setError(tt("eName"));
    if (!T) return setError(tt("eTotal"));
    if (!Mo) return setError(tt("eMonthly"));
    if (!firstDue) return setError(tt("eFirstDue"));
    if (D + O + tracked > T + 0.004) return setError(tt("eTooMuch"));
    if (!purchase) {
      const bad = past.count ? past.check() : null;
      if (bad) return setError(bad);
      setBusy(true); setError("");
      const { data: id, error: e } = await createClient().rpc("financing_create", {
        p_company: companyId, p_name: name, p_vendor: vendor, p_category: category, p_purchased_on: bought || null, p_total: T, p_down: D, p_opening_paid: O, p_monthly: Mo,
        p_first_due: firstDue, p_notes: notes, p_down_expense: downExpense && D > 0, ...past.args(),
      });
      if (e) { setBusy(false); return setError(past.count ? past.errorOf(e.message) : err(e)); }
      return onDone(tt("added"), undefined, past.count ? String(id) : undefined);
    }
    setBusy(true); setError("");
    const { data: savedId, error: e } = await createClient().rpc("financing_save", {
      p_id: purchase.id, p_company: companyId, p_name: name, p_vendor: vendor, p_category: category, p_purchased_on: bought || null,
      p_total: T, p_down: D, p_opening_paid: O, p_monthly: Mo, p_first_due: addMonthsIso(firstDue, -shiftOf(tracked, Mo)), p_notes: notes, p_down_expense: false,
    });
    if (e) { setBusy(false); return setError(err(e)); }
    onDone(tt("updated"), withPast ? String(savedId) : undefined);
  }
  const touched = useRef(false), asking = useRef(false);
  async function close() {
    if (busy || asking.current) return;
    if (touched.current || past.count) {
      asking.current = true;
      const ok = await askConfirm({ title: tt("leaveTitle"), message: tt("leaveMsg"), confirmLabel: tt("leaveYes"), tone: "danger" });
      asking.current = false;
      if (!ok) return;
    }
    onCancel();
  }
  const field = (label: string, hint: string | null, child: React.ReactNode, wide = false) => (
    <div className={wide ? "sm:col-span-2" : ""}><p className="mb-1 text-[12.5px] font-medium text-slate-600">{label}{hint && <span className="font-normal text-slate-400"> · {hint}</span>}</p>{child}</div>
  );
  const moneyInput = (value: string, set: (v: string) => void, label: string) => (
    <div className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">$</span>
      <input inputMode="decimal" value={value} onChange={(e) => set(e.target.value)} placeholder="0.00" aria-label={label} className={`${inputClass} pl-7`} /></div>
  );

  return (
    <FloatModal open onClose={close} label={purchase ? tt("editName", { name: purchase.name }) : tt("newTitle")} width={720}>
      <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0"><h2 className="text-[18px] font-semibold text-[#0b1f3a]">{purchase ? tt("editName", { name: purchase.name }) : tt("newTitle")}</h2>
          <p className="text-[13px] text-slate-500">{tt("formSub")}</p></div>
        <FloatClose onClick={close} label={tt("cancel")} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5" onChange={() => { touched.current = true; }}>
        <div className="grid gap-4 sm:grid-cols-2">
          {field(tt("fWhat"), null, <input value={name} onChange={(e) => setName(e.target.value)} placeholder={tt("fWhatPh")} aria-label={tt("fWhat")} autoFocus={!purchase} className={inputClass} />, true)}
          {field(tt("fWho"), tt("optional"), <input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder={tt("fWhoPh")} aria-label={tt("fWho")} className={inputClass} />)}
          {field(tt("fCategory"), tt("fCategoryHint"), <SelectMenu ariaLabel={tt("fCategory")} value={category} onChange={setCategory} options={CATEGORIES.map((c) => ({ value: c.name, label: fx.cat(c.name) }))} />)}
          {field(tt("fTotal"), tt("fTotalHint"), moneyInput(total, setTotal, tt("fTotal")))}
          {field(tt("fDate"), tt("optional"), <DatePicker value={bought} onChange={setBought} />)}
          {field(tt("downPaymentCap"), tt("optional"), <>
            {moneyInput(down, setDown, tt("downPaymentCap"))}
            {!purchase && D > 0 && <label className="mt-2 flex items-start gap-2 text-[12.5px] text-slate-600"><input type="checkbox" checked={downExpense} onChange={(e) => setDownExpense(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#0f766e]" />{tt("fDownExpense")}</label>}
          </>)}
          {field(tt("monthly"), null, moneyInput(monthly, setMonthly, tt("monthly")))}
          {field(tt("fNext"), tt("fNextHint"), <DatePicker value={firstDue} onChange={setFirstDue} />)}
          {field(tt("fOpening"), tt("optional"), <>
            {moneyInput(opening, setOpening, tt("fOpening"))}
            <p className="mt-1 text-[12px] text-slate-500">{purchase ? tt("fOpeningHint2") : tt("fOpeningNew")}</p>
            {purchase && <button type="button" onClick={() => save(true)} disabled={busy} className="mt-1 text-left text-[13px] font-semibold text-[#0f766e] hover:underline disabled:opacity-50">{tt("saveAndPast")}</button>}
          </>)}
          {!purchase && (
            <section aria-label={tt("pastTitle")} className="border-t border-slate-200 pt-4 sm:col-span-2">
              <h3 className="text-[15px] font-semibold text-[#0b1f3a]">{past.count ? `${tt("pastCount", { n: past.count })} · ${money(before)}` : tt("pastTitle")}</h3>
              <p className="text-[12.5px] text-slate-500">{tt("pastHint")}</p>
              {past.added}
              <div className="mt-4">{past.found}</div>
              {past.extra}
            </section>
          )}
          {field(tt("notes"), tt("optional"), <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tt("notesPh")} aria-label={tt("notes")} className={inputClass} />, true)}
        </div>
      </div>
      {/* Cómo va a quedar: siempre a la vista, antes de guardar */}
      <div className="border-t border-slate-200 px-5 pb-5 pt-3">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1 sm:gap-x-7">
          <div><p className="text-[12px] font-medium text-slate-500">{tt("paid")}</p><p className="text-[16px] font-bold leading-tight sm:text-[18px] tabular-nums text-[#15803d]">{money(r2(D + O + tracked + before))}</p></div>
          <div><p className="text-[12px] font-medium text-slate-500">{tt("stillOwed")}</p><p className="text-[16px] font-bold leading-tight sm:text-[18px] tabular-nums text-[#be123c]">{money(owed)}</p></div>
          {Mo > 0 && T > 0 && <div><p className="text-[12px] font-medium text-slate-500">{tt("left")}</p><p className="text-[16px] font-bold leading-tight sm:text-[18px] tabular-nums text-[#0b1f3a]">{left}</p></div>}
        </div>
        {error && <p role="alert" className="mt-2 text-[13px] text-[#be123c]">{error}</p>}
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={close} disabled={busy} className={ghostBtn}>{tt("cancel")}</button>
          <button type="button" onClick={() => save()} disabled={busy} className={tealBtn}>{busy ? tt("saving") : tt("save")}</button>
        </div>
      </div>
    </FloatModal>
  );
}

// Al eliminar o editar un pago, la fecha del próximo pago NO cambia (la puso Juan a mano): se recalcula la primera fecha
async function keepNextDue(companyId: string, f: Financed, newTracked: number) {
  if (!f.next_due || !(Number(f.monthly_payment) > 0)) return;
  await createClient().rpc("financing_save", {
    p_id: f.id, p_company: companyId, p_name: f.name, p_vendor: f.vendor ?? "", p_category: f.category, p_purchased_on: f.purchased_on || null,
    p_total: Number(f.total), p_down: Number(f.down_payment), p_opening_paid: Number(f.opening_paid), p_monthly: Number(f.monthly_payment),
    p_first_due: addMonthsIso(f.next_due, -shiftOf(Math.max(0, newTracked), Number(f.monthly_payment))), p_notes: f.notes ?? "", p_down_expense: false,
  }).then(() => undefined, () => undefined);
}

function PayDialog({ purchase: f, edit, today, onClose, onDone }: { purchase: Financed; edit?: FinPayment; today: string; onClose: () => void; onDone: (msg: string) => void }) {
  const { t: tt, fx, money, dayLong, err } = useFinanceTx();
  // Editar = el mismo pago con sus datos; se puede subir hasta lo que se debe + lo que ya tenía
  const limit = r2(f.owed + (edit ? Number(edit.amount) || 0 : 0));
  const [amount, setAmount] = useState(edit ? Number(edit.amount).toFixed(2) : nextAmount(f).toFixed(2));
  const [date, setDate] = useState(edit?.paid_on?.slice(0, 10) ?? today);
  const [mode, setMode] = useState(edit ? edit.payment_mode ?? "" : "Bank Transfer");
  const [who, setWho] = useState(edit?.vendor ?? f.vendor ?? ""); // Paso F.2
  const [time, setTime] = useState(edit?.time ?? ""); // Paso F.3
  const [ref, setRef] = useState(edit?.reference ?? "");
  const [notes, setNotes] = useState(edit?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  async function save() {
    const a = num(amount);
    if (!a) return setError(tt("eAmount"));
    if (a > limit + 0.004) return setError(tt("eOverOwed", { amt: money(limit) }));
    if (!date) return setError(tt("eDate"));
    setBusy(true); setError("");
    const sb = createClient();
    if (edit) {
      // Paso F.3: se corrige en su lugar (conserva su gasto, su recibo y la fecha del próximo pago)
      const { error: e1 } = await sb.rpc("financing_edit_payment", { p_payment: edit.id, p_amount: a, p_paid_on: date, p_time: time, p_mode: mode, p_reference: ref, p_notes: notes, p_vendor: who });
      if (e1) { setBusy(false); return setError(/BAD_DATE/.test(e1.message) ? tt("eDate") : /TOO_MUCH/.test(e1.message) ? tt("eOverOwed", { amt: money(limit) }) : err(e1)); }
      return onDone(tt("payEdited", { amt: money(a) }));
    }
    const { error: e } = await sb.rpc("financing_pay", { p_purchase: f.id, p_amount: a, p_paid_on: date, p_mode: mode, p_reference: ref, p_notes: notes, p_vendor: who, p_time: time });
    if (e) { setBusy(false); return setError(err(e)); }
    onDone(a >= f.owed - 0.004 ? tt("paidOffName", { name: f.name }) : tt("recorded", { amt: money(a) }));
  }
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#0b1f3a]/45 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={edit ? tt("editPayment") : tt("recordPayment")} className="max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl animate-[bp-sheet-up_0.22s_ease-out] sm:max-w-md sm:rounded-2xl">
        <p className="text-[17px] font-semibold text-[#0b1f3a]">{edit ? tt("editPayment") : tt("recordA")}</p>
        <p className="mt-0.5 text-[13px] text-slate-500">{f.name} · {tt("owedShort", { amt: money(f.owed) })}{f.next_due ? ` · ${tt("nextOne", { date: dayLong(f.next_due) })}` : ""}</p>
        <div className="mt-4 space-y-3">
          <div><p className="mb-1 text-[12.5px] font-medium text-slate-500">{tt("amountPaid")}</p>
            <div className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">$</span>
              <input inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} aria-label={tt("amountPaid")} className={`${inputClass} pl-7`} /></div>
            {!edit && <p className="mt-1 text-[12px] text-slate-500">{tt("payMoreHint", { amt: money(limit) })}</p>}</div>
          <div className="grid grid-cols-2 gap-3">
            <div><p className="mb-1 text-[12.5px] font-medium text-slate-500">{tt("datePaid")}</p><DatePicker value={date} onChange={setDate} /></div>
            <div><p className="mb-1 text-[12.5px] font-medium text-slate-500">{tt("time")} <span className="font-normal text-slate-400">· {tt("optional")}</span></p><input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={tt("time")} className={`${inputClass} h-[46px] min-w-0 appearance-none !px-3`} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><p className="mb-1 text-[12.5px] font-medium text-slate-500">{tt("paidWith")}</p><SelectMenu ariaLabel={tt("paidWith")} value={mode} onChange={setMode} options={fx.payModes} /></div>
            <div><p className="mb-1 text-[12.5px] font-medium text-slate-500">{tt("who")}</p><input value={who} onChange={(e) => setWho(e.target.value)} aria-label={tt("who")} className={inputClass} /></div>
          </div>
          <div><p className="mb-1 text-[12.5px] font-medium text-slate-500">{tt("reference")} <span className="font-normal text-slate-400">· {tt("optional")}</span></p>
            <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder={tt("confNumber")} aria-label={tt("reference")} className={inputClass} /></div>
          {edit?.kind !== "down" && <div><p className="mb-1 text-[12.5px] font-medium text-slate-500">{tt("note")} <span className="font-normal text-slate-400">· {tt("optional")}</span></p>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} aria-label={tt("note")} className={inputClass} /></div>}
        </div>
        {!edit && <p className="mt-3 rounded-xl bg-[#e9f7f4] px-3.5 py-2.5 text-[12.5px] text-[#0f5f59]">{tt("addsAs", { cat: fx.cat(f.category) })}</p>}
        {error && <p role="alert" className="mt-3 text-[13px] text-[#be123c]">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={ghostBtn}>{tt("cancel")}</button>
          <button type="button" onClick={save} disabled={busy} className={tealBtn}>{busy ? tt("saving") : edit ? tt("saveChanges") : tt("recordPayment")}</button>
        </div>
      </div>
    </div>
  );
}
