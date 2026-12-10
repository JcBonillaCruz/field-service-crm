"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { money } from "@/lib/finance-period";
import { PAYMENT_MODES } from "@/lib/sales";
import { CATEGORY_BY_TYPE } from "@/lib/construction-costs";
import { scanReceipt } from "@/lib/receipt-scan-client";
import { tinyDay, todayStr } from "@/lib/construction-projects";
import SelectMenu from "@/components/ui/SelectMenu";
import MoneyInput from "@/components/ui/MoneyInput";
import DatePicker from "@/components/ui/DatePicker";
import ReceiptCamera from "@/components/expenses/ReceiptCamera";
import { OutlineTag } from "@/components/AppIcons";
import { ORDER_EXP_COLS, findDuplicateExpense, normalizeOrderExp, type OrderExp } from "@/lib/order-expenses";
export type { OrderExp };
import { Icon, btn, btnPri, fld, lbl } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.10b · Gastos de una orden del taller (o de un proyecto): cada compra con su recibo.
//   Escanear recibo (cámara de BrightPro en el celular; foto o PDF en la computadora) → se llena solo
//   (dónde, fecha, total, forma de pago). Se guarda en Gastos de la compañía ligado a la orden,
//   así suma al gasto total de la empresa y al costo real de esta orden.
// =====================================================================

const TYPES = ["material", "labor", "other"] as const;
type Draft = { ref: string; fromInitial: boolean; id: string | null; date: string; vendor: string; amount: number; type: string; mode: string; notes: string; file: File | null; scanned: boolean; tax: number | null; lines: unknown[] | null; last4: string | null };
const r2 = (n: number) => Math.round(n * 100) / 100;

export function ScanReceiptButton({ label, onFile, busy = false }: { label: string; onFile: (f?: File) => void; busy?: boolean }) {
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
      <button type="button" onClick={open} disabled={busy} className={btn}>
        {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#14a39a]/30 border-t-[#14a39a]" />
          : <Icon d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9h8M8 12h8M8 15h5" />}
        {label}
      </button>
    </>
  );
}

export default function OrderExpenses({ companyId, target, customerId, reference, actor, initial, onTotal, initialId = null, initialLeft = 0, onUseInitial }: {
  companyId: string; target: { col: "cabinet_order_id" | "project_id"; id: string }; customerId: string | null; reference: string; actor: string;
  initial: OrderExp[]; onTotal?: (n: number) => void;
  // Paso C.10f: si hay "material inicial", cada gasto nuevo pregunta si ya venía dentro de él (se le resta) o es nuevo (se suma)
  initialId?: string | null; initialLeft?: number; onUseInitial?: (amount: number) => Promise<number | null>;
}) {
  const t = useTranslations("oexp");
  const [rows, setRows] = useState<OrderExp[]>(initial);
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { if (msg) { const tm = setTimeout(() => setMsg(""), 3000); return () => clearTimeout(tm); } }, [msg]);
  const total = r2(rows.reduce((a, x) => a + x.amount, 0));
  useEffect(() => { onTotal?.(total); }, [total, onTotal]);
  const set = (x: Partial<Draft>) => d && setD({ ...d, ...x });
  const blank = (): Draft => ({ ref: "", fromInitial: false, id: null, date: todayStr(), vendor: "", amount: 0, type: "material", mode: "Credit Card", notes: "", file: null, scanned: false, tax: null, lines: null, last4: null });
  const scrollEd = () => requestAnimationFrame(() => document.getElementById(`oexp-${target.id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }));

  async function scan(file?: File) {
    if (!file) return;
    setReading(true);
    const res = await scanReceipt(file);
    setReading(false);
    const base = blank();
    if (res.ok) {
      const s = res.scan;
      setD({ ...base, file, scanned: true, vendor: s.vendor ?? "", date: s.date ?? base.date, amount: s.total ?? 0,
        mode: s.payMode && PAYMENT_MODES.includes(s.payMode) ? s.payMode : base.mode, ref: s.reference ?? "", tax: s.tax, lines: s.lines?.length ? s.lines : null, last4: s.last4 });
      setMsg(s.total ? t("scanOk") : t("scanPartial"));
    } else { setD({ ...base, file }); setMsg(t("scanFail")); }
    scrollEd();
  }
  function edit(x: OrderExp) {
    if (d?.id === x.id) { setD(null); return; }
    setD({ ...blank(), id: x.id, date: x.expense_date, vendor: x.vendor, amount: x.amount, type: x.cost_type, mode: x.payment_mode, notes: x.notes });
    scrollEd();
  }
  async function save() {
    if (!d) return;
    if (!(d.amount > 0)) { setMsg(t("eAmount")); return; }
    setBusy(true);
    const sb = createClient();
    // Paso C.10h: el mismo recibo no se anota dos veces (mismo No. de recibo, o misma fecha + monto + tienda)
    if (!d.id) {
      const dup = await findDuplicateExpense(sb, companyId, { date: d.date, amount: r2(d.amount), vendor: d.vendor.trim() || null, reference: d.ref || null });
      if (dup) { setBusy(false); setMsg(t("dupExists", { date: tinyDay(dup.expense_date), vendor: dup.vendor || "—", amount: money(Number(dup.amount)) })); return; }
    }
    // Ya venía dentro del material inicial: primero se le resta a ese gasto
    if (!d.id && d.fromInitial && initialId && onUseInitial) {
      const left = await onUseInitial(d.amount);
      if (left == null) { setBusy(false); setMsg(t("eSave")); return; }
      setRows((rs) => (left > 0 ? rs.map((y) => (y.id === initialId ? { ...y, amount: left } : y)) : rs.filter((y) => y.id !== initialId)));
    }
    let receipt: Record<string, unknown> = {};
    if (d.file) {
      if (d.file.size > 10 * 1024 * 1024) { setBusy(false); setMsg(t("eBig")); return; }
      const path = `${companyId}/expenses/${Date.now()}-${d.file.name.replace(/[^\w.\-]+/g, "_")}`;
      const up = await sb.storage.from("sales-attachments").upload(path, d.file);
      if (!up.error) receipt = { receipt_path: path, receipt_name: d.file.name };
    }
    const row: Record<string, unknown> = {
      expense_date: d.date, category: CATEGORY_BY_TYPE[d.type] ?? "Other", vendor: d.vendor.trim() || null, amount: r2(d.amount), cost_type: d.type,
      payment_mode: d.mode || null, notes: d.notes.trim() || null, [target.col]: target.id, customer_id: customerId, reference: d.ref || reference,
      updated_at: new Date().toISOString(), ...receipt,
      ...(d.scanned ? { scanned_at: new Date().toISOString(), tax_amount: d.tax, line_items: d.lines, card_last4: d.last4 } : {}),
    };
    const res = d.id ? await sb.from("expenses").update(row).eq("id", d.id).select(ORDER_EXP_COLS).single()
      : await sb.from("expenses").insert({ ...row, company_id: companyId, created_by_name: actor }).select(ORDER_EXP_COLS).single();
    setBusy(false);
    if (res.error || !res.data) { setMsg(t("eSave")); return; }
    const x = normalizeOrderExp(res.data as Record<string, unknown>);
    setRows(d.id ? rows.map((y) => (y.id === x.id ? x : y)) : [x, ...rows]);
    setD(null); setMsg(t("saved"));
  }
  async function remove() {
    const x = rows.find((y) => y.id === d?.id); if (!x) return;
    if (!(await confirmDelete({ title: t("delQ", { amount: money(x.amount) }), message: t("delMsg"), download: { filename: `gasto-${x.expense_date}`, data: x } }))) return;
    const sb = createClient();
    const { error } = await sb.from("expenses").delete().eq("id", x.id);
    if (error) { setMsg(t("eSave")); return; }
    if (x.receipt_path) await sb.storage.from("sales-attachments").remove([x.receipt_path]);
    setRows(rows.filter((y) => y.id !== x.id)); setD(null);
  }
  async function openReceipt(x: OrderExp) {
    if (!x.receipt_path) return;
    const w = window.open("", "_blank");
    const { data } = await createClient().storage.from("sales-attachments").createSignedUrl(x.receipt_path, 600);
    if (data?.signedUrl && w) w.location.href = data.signedUrl; else w?.close();
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <ScanReceiptButton label={reading ? t("reading") : t("scan")} onFile={scan} busy={reading} />
        <button type="button" className={btnPri} onClick={() => { setD(d && !d.id ? null : blank()); scrollEd(); }}><Icon d="M12 5v14M5 12h14" />{t("add")}</button>
        {msg && <span className="text-[12.5px] font-semibold text-[#0f766e]">{msg}</span>}
      </div>

      {d && (
        <div id={`oexp-${target.id}`} className="mt-3 scroll-mt-4 rounded-2xl border-2 border-[#14a39a] bg-white p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <b className="text-[14px] text-[#0b1f3a]">{d.id ? t("editTitle") : t("newTitle")}</b>
            {d.scanned && <OutlineTag tone="teal">{t("fromScan")}</OutlineTag>}
          </div>
          {!d.id && initialId && initialLeft > 0 && (
            <div className="mt-3 rounded-xl border border-[#e3e9ec] bg-[#f8fafb] px-3 py-2.5">
              <span className={`${lbl} mb-2 block`}>{t("whichQ", { amount: money(initialLeft) })}</span>
              <div className="flex flex-col gap-2 sm:flex-row sm:gap-5">
                {([false, true] as const).map((v) => {
                  const on = d.fromInitial === v;
                  return (
                    <button key={String(v)} type="button" onClick={() => set({ fromInitial: v })} className="flex items-start gap-2 text-left text-[13px] font-semibold text-[#0b1f3a]">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-[#0f766e] transition-colors" style={{ background: on ? "#0f766e" : "#fff" }}>
                        {on && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                      </span>
                      <span>{v ? t("fromInitial") : t("newExpense")}<span className="block text-[11.5px] font-normal text-[#5b6b80]">{v ? t("fromInitialHint") : t("newExpenseHint")}</span></span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("vendor")}</span>
              <input className={fld} value={d.vendor} placeholder={t("vendorPh")} onChange={(e) => set({ vendor: e.target.value })} /></label>
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("amount")}</span><MoneyInput value={d.amount} onChange={(v) => set({ amount: v })} ariaLabel={t("amount")} /></div>
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("date")}</span><DatePicker value={d.date} onChange={(v) => set({ date: v || todayStr() })} /></div>
            <div className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-2 block`}>{t("type")}</span>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {TYPES.map((v) => {
                  const on = d.type === v;
                  return (
                    <button key={v} type="button" onClick={() => set({ type: v })} className="flex items-center gap-2 text-[13.5px] font-semibold text-[#0b1f3a]">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#0f766e] transition-colors" style={{ background: on ? "#0f766e" : "#fff" }}>
                        {on && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                      </span>{t(`types.${v}`)}
                    </button>
                  );
                })}
              </div></div>
            <div className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("mode")}</span>
              <SelectMenu value={d.mode} onChange={(v) => set({ mode: v })} ariaLabel={t("mode")} options={PAYMENT_MODES.map((m) => ({ value: m, label: m }))} /></div>
            <label className="min-w-0 sm:col-span-2 xl:col-span-4"><span className={`${lbl} mb-1 block`}>{t("notes")}</span>
              <input className={fld} value={d.notes} placeholder={t("notesPh")} onChange={(e) => set({ notes: e.target.value })} /></label>
          </div>
          {d.file && <p className="mt-2 text-[12px] text-[#5b6b80]"><Icon d="M21 12.5 12.6 21a5 5 0 0 1-7.1-7.1l8.5-8.5a3.4 3.4 0 0 1 4.8 4.8L10.3 18.6a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7" className="mr-1 inline h-3.5 w-3.5" />{t("receiptAttached", { name: d.file.name })}</p>}
          <p className="mt-2 text-[11.5px] text-[#94a3b8]">{t("goesToExpenses")}</p>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            {d.id && <button type="button" onClick={remove} className="mr-auto text-[12.5px] font-semibold text-slate-400 transition-colors hover:text-[#be123c]">{t("delete")}</button>}
            <button type="button" className={btn} onClick={() => setD(null)}>{t("cancel")}</button>
            <button type="button" className={btnPri} disabled={busy} onClick={save}><Icon d="M5 12.5 10 17 19 7.5" />{busy ? t("saving") : t("save")}</button>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-col">
        {rows.length === 0 && !d && <p className="rounded-xl bg-[#f8fafb] px-3 py-2.5 text-[12.5px] text-[#5b6b80]">{t("empty")}</p>}
        {rows.map((x) => (
          <div key={x.id} className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-[#f3fbf8] ${d?.id === x.id ? "bg-[#f3fbf8]" : ""}`}>
            <button type="button" onClick={() => edit(x)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#f1f5f9] text-[#64748b]"><Icon d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3" /></span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[13px] text-[#0b1f3a]">{x.vendor || t(`types.${x.cost_type}`)}</b>
                <span className="block truncate text-[11.5px] text-[#5b6b80]">{[tinyDay(x.expense_date), t.has(`types.${x.cost_type}`) ? t(`types.${x.cost_type}`) : x.cost_type, x.payment_mode, x.notes].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
            {x.receipt_path && <button type="button" title={t("seeReceipt")} aria-label={t("seeReceipt")} onClick={() => openReceipt(x)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white hover:text-[#0f766e]"><Icon d="M21 12.5 12.6 21a5 5 0 0 1-7.1-7.1l8.5-8.5a3.4 3.4 0 0 1 4.8 4.8L10.3 18.6a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7" /></button>}
            <b className="shrink-0 text-[13.5px] text-[#be123c]">{money(x.amount)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
