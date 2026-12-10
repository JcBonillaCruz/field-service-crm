"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { money } from "@/lib/finance-period";
import { confirmDelete } from "@/lib/confirm";
import { projectCode, tinyDay, type Project } from "@/lib/construction-projects";
import { SMAT_COLS, initialDetailedAll, normalizeStageMat, type StageMat } from "@/lib/stage-materials";
import { findDuplicateExpense } from "@/lib/order-expenses";
import { scanReceipt } from "@/lib/receipt-scan-client";
import SelectMenu from "@/components/ui/SelectMenu";
import SearchSelect from "@/components/ui/SearchSelect";
import MoneyInput from "@/components/ui/MoneyInput";
import { ScanReceiptButton } from "@/components/construction/OrderExpenses";
import { Icon, btn, btnPri, fld, lbl } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.11b · Material de una etapa (dentro del editor de la etapa; solo dueño y manager)
//   Escribir · Escanear recibo (¿material inicial o gasto nuevo?) · Del inventario (Sacar → se descuenta de la bodega)
//   Gasto nuevo → su gasto real en Gastos ligado al proyecto y a la etapa → suma en Costo vs. presupuesto.
// =====================================================================

export type InvItem = { id: string; name: string; sku: string | null; unit: string | null; cost_price: number };
type Opt = { id: string; name: string };
const r2 = (n: number) => Math.round(n * 100) / 100;
const reloadCosts = () => window.dispatchEvent(new Event("bp:costsReload"));

export default function StageMaterials({ project: p, stageId, stageName, mats, setMats, items, warehouses, estCost, actor, onToast }: {
  project: Project; stageId: string; stageName: string; mats: StageMat[]; setMats: (fn: (v: StageMat[]) => StageMat[]) => void;
  items: InvItem[]; warehouses: Opt[]; estCost: number; actor: string; onToast: (s: string) => void;
}) {
  const t = useTranslations("smat");
  const tk = useTranslations("cshop");
  const te = useTranslations("oexp");
  const sb = () => createClient();
  const mine = mats.filter((m) => m.stage_id === stageId).sort((a, b) => a.position - b.position);
  const [wh, setWh] = useState(warehouses[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const code = projectCode(p.number);

  async function add(itemId: string | null) {
    const it = itemId ? items.find((x) => x.id === itemId) : null;
    const { data, error } = await sb().from("construction_stage_materials").insert({
      company_id: p.company_id, project_id: p.id, stage_id: stageId, item_id: it?.id ?? null, name: it?.name ?? tk("newMaterial"), unit: it?.unit ?? null,
      qty: 1, unit_cost: it?.cost_price ?? 0, position: mine.length, kind: !it && estCost > 0 ? "initial" : "new", created_by_name: actor,
    }).select(SMAT_COLS).single();
    if (error || !data) { onToast(t("err")); return; }
    const m = normalizeStageMat(data as Record<string, unknown>);
    setMats((v) => [...v, m]);
  }

  // Gasto nuevo → su gasto real en Gastos (proyecto + etapa); material inicial → sin gasto
  async function syncExpense(m: StageMat, extra: Record<string, unknown> = {}) {
    if (m.item_id) return;
    const amount = r2(m.qty * m.unit_cost);
    if (m.kind === "new" && amount > 0) {
      const body = { amount, vendor: m.vendor || m.name, notes: m.name, updated_at: new Date().toISOString() };
      if (m.expense_id) await sb().from("expenses").update(body).eq("id", m.expense_id);
      else {
        const { data } = await sb().from("expenses").insert({ ...body, company_id: p.company_id, expense_date: new Date().toISOString().slice(0, 10), category: "Materials & Supplies",
          cost_type: "material", project_id: p.id, stage_id: stageId, customer_id: p.customer_id, reference: code, created_by_name: actor, ...extra }).select("id").single();
        if (data) {
          await sb().from("construction_stage_materials").update({ expense_id: data.id }).eq("id", m.id);
          setMats((v) => v.map((y) => (y.id === m.id ? { ...y, expense_id: String(data.id) } : y)));
        }
      }
    } else if (m.expense_id) {
      await sb().from("expenses").delete().eq("id", m.expense_id);
      await sb().from("construction_stage_materials").update({ expense_id: null }).eq("id", m.id);
      setMats((v) => v.map((y) => (y.id === m.id ? { ...y, expense_id: null } : y)));
    }
    reloadCosts();
  }

  // Cambios de nombre / cantidad / costo: se ven al instante y se guardan solos al dejar de escribir
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const matsRef = useRef(mats);
  matsRef.current = mats;
  function edit(m: StageMat, x: Partial<StageMat>) {
    setMats((v) => v.map((y) => (y.id === m.id ? { ...y, ...x } : y)));
    const k = `${m.id}:${Object.keys(x).join(",")}`;
    clearTimeout(timers.current[k]);
    timers.current[k] = setTimeout(async () => {
      const body = "name" in x ? { ...x, name: String(x.name ?? "").trim() || tk("newMaterial") } : x;
      const { error } = await sb().from("construction_stage_materials").update(body).eq("id", m.id);
      if (error) { onToast(t("err")); return; }
      const cur = matsRef.current.find((y) => y.id === m.id);
      if (!m.item_id && cur) await syncExpense({ ...cur, ...body } as StageMat);
      else if (m.item_id && cur && cur.used_qty > 0 && "unit_cost" in x) reloadCosts();
    }, x.kind ? 0 : 700);
  }
  async function del(m: StageMat) {
    if (!(await confirmDelete({ title: tk("delMatQ", { name: m.name }) }))) return;
    const { error } = await sb().from("construction_stage_materials").delete().eq("id", m.id);
    if (error) { onToast(t("err")); return; }
    setMats((v) => v.filter((x) => x.id !== m.id));
    if (m.expense_id) await sb().from("expenses").delete().eq("id", m.expense_id);
    reloadCosts();
  }
  // Del inventario: sacar lo que falta de la bodega (se descuenta del inventario)
  async function take(m: StageMat) {
    const left = r2(m.qty - m.used_qty);
    if (!m.item_id || left <= 0) return;
    if (!wh) { onToast(tk("e.noWarehouse")); return; }
    setBusy(true);
    const { error } = await sb().rpc("inv_move", { p_company: p.company_id, p_item: m.item_id, p_kind: "use", p_qty: left, p_from: wh, p_to: null,
      p_reason: t("usedReason", { code, stage: stageName }), p_note: p.name, p_job: null, p_customer: p.customer_id });
    if (error) { setBusy(false); onToast(/stock|negative|INSUFFICIENT|check/i.test(error.message) ? tk("e.noStock") : tk("e.use")); return; }
    await sb().from("construction_stage_materials").update({ used_qty: m.qty }).eq("id", m.id);
    setMats((v) => v.map((y) => (y.id === m.id ? { ...y, used_qty: m.qty } : y)));
    setBusy(false);
    onToast(tk("usedOk", { n: left, name: m.name }));
    reloadCosts();
  }

  // Escanear recibo → ¿va dentro del material inicial o es gasto nuevo?
  const [scanning, setScanning] = useState(false);
  type Pending = { file: File; vendor: string; amount: number; date: string; ref: string; tax: number | null; lines: unknown[] | null; last4: string | null; dup: { date: string; vendor: string | null; amount: number } | null };
  const [pending, setPending] = useState<Pending | null>(null);
  async function scan(file?: File) {
    if (!file) return;
    setScanning(true);
    const res = await scanReceipt(file);
    setScanning(false);
    const sc = res.ok ? res.scan : null;
    const today = new Date().toISOString().slice(0, 10);
    const x: Pending = { file, vendor: sc?.vendor ?? "", amount: sc?.total ?? 0, date: sc?.date ?? today, ref: sc?.reference ?? "", tax: sc?.tax ?? null, lines: sc?.lines?.length ? sc.lines : null, last4: sc?.last4 ?? null, dup: null };
    if (!sc || !x.amount) onToast(te("scanFail"));
    if (x.amount > 0) {
      const d = await findDuplicateExpense(sb(), p.company_id, { date: x.date, amount: x.amount, vendor: x.vendor, reference: x.ref });
      if (d) x.dup = { date: d.expense_date, vendor: d.vendor, amount: Number(d.amount) };
    }
    setPending(x);
  }
  async function saveScan(kind: "initial" | "new") {
    const x = pending; if (!x) return;
    if (kind === "new" && x.dup) return;
    if (!(x.amount > 0)) { onToast(te("eAmount")); return; }
    setBusy(true);
    const { data, error } = await sb().from("construction_stage_materials").insert({
      company_id: p.company_id, project_id: p.id, stage_id: stageId, name: x.vendor || tk("newMaterial"), vendor: x.vendor || null, qty: 1, unit_cost: x.amount, kind, position: mine.length, created_by_name: actor,
    }).select(SMAT_COLS).single();
    if (error || !data) { setBusy(false); onToast(t("err")); return; }
    const m = normalizeStageMat(data as Record<string, unknown>);
    setMats((v) => [...v, m]);
    if (kind === "new") {
      let receipt: Record<string, unknown> = {};
      const path = `${p.company_id}/expenses/${Date.now()}-${x.file.name.replace(/[^\w.\-]+/g, "_")}`;
      const up = await sb().storage.from("sales-attachments").upload(path, x.file);
      if (!up.error) receipt = { receipt_path: path, receipt_name: x.file.name };
      await syncExpense(m, { ...receipt, expense_date: x.date, reference: x.ref || code, scanned_at: new Date().toISOString(), tax_amount: x.tax, line_items: x.lines, card_last4: x.last4 });
    }
    setBusy(false); setPending(null);
    onToast(kind === "new" ? tk("scanSavedNew") : tk("scanSavedInitial"));
  }

  // Totales de la etapa: lo que suma (gasto nuevo + lo sacado de la bodega)
  const counts = r2(mine.reduce((a, m) => a + (m.item_id ? m.used_qty * m.unit_cost : m.kind === "new" ? m.qty * m.unit_cost : 0), 0));
  const initAll = initialDetailedAll(mats);
  const grid = "lg:grid-cols-[minmax(0,1fr)_3.5rem_7rem_9.5rem_5.5rem_2rem]";

  return (
    <div className="mt-4 rounded-xl border border-[#e3e9ec] p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <span className={lbl}>{t("title")}</span>
          <p className="text-[11.5px] text-[#94a3b8]">{t("sub")}</p>
        </div>
        {mine.length > 0 && <span className="text-right"><b className="block text-[14px] text-[#be123c]">{money(counts)}</b><span className="text-[11px] text-[#94a3b8]">{t("counts")}</span></span>}
      </div>

      {mine.length > 0 && (
        <div className={`mt-3 hidden gap-2 px-0.5 lg:grid ${grid}`}>
          <span className={lbl}>{tk("matName")}</span><span className={`${lbl} text-right`}>{tk("qtyShort")}</span><span className={lbl}>{tk("unitCost")}</span><span className={lbl}>{tk("matKind")}</span><span className={`${lbl} text-right`}>{tk("total")}</span><span />
        </div>
      )}
      <div className="mt-1.5 flex flex-col gap-2">
        {mine.map((m) => {
          const left = r2(m.qty - m.used_qty);
          const gray = (!m.item_id && m.kind === "initial") || (m.item_id && m.used_qty <= 0);
          return (
            <div key={m.id} className="rounded-xl border border-[#eef2f4] p-2 lg:border-0 lg:p-0">
              <div className={`grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-2 ${grid}`}>
                {m.item_id ? <b className="truncate text-[13px] text-[#0b1f3a]">{m.name}</b>
                  : <input className={`${fld} h-9 text-[13px]`} value={m.name} aria-label={tk("matName")} onChange={(e) => edit(m, { name: e.target.value })} />}
                <input className={`${fld} h-9 px-2 text-right text-[13px]`} type="number" min={m.item_id ? m.used_qty : 0} step="any" inputMode="decimal" aria-label={tk("qty")} value={m.qty || ""} placeholder="0"
                  onChange={(e) => edit(m, { qty: Math.max(m.item_id ? m.used_qty : 0, Number(e.target.value) || 0) })} />
                <MoneyInput value={m.unit_cost} onChange={(v) => edit(m, { unit_cost: v })} ariaLabel={tk("unitCost")} left className="h-9 text-[13px]" />
                {m.item_id
                  ? <span className="truncate text-[12px] font-semibold text-[#5b6b80]">{tk("kind.inventory")}</span>
                  : <SelectMenu value={m.kind} onChange={(v) => edit(m, { kind: v === "initial" ? "initial" : "new" })} ariaLabel={tk("matKind")}
                      options={[{ value: "initial", label: tk("kind.initial") }, { value: "new", label: tk("kind.new") }]} />}
                <span className={`text-right text-[13px] font-bold ${gray ? "text-[#94a3b8]" : "text-[#be123c]"}`}>{money(m.qty * m.unit_cost)}</span>
                <button type="button" aria-label={t("delete")} onClick={() => del(m)} className="flex h-8 w-8 items-center justify-center justify-self-end rounded-lg text-slate-400 transition-colors hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></button>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-[#5b6b80]">
                {m.vendor && <span>{m.vendor}</span>}
                {m.item_id && <span>{m.used_qty >= m.qty && m.qty > 0 ? t("allTaken") : m.used_qty > 0 ? t("takenOf", { n: m.used_qty, m: m.qty }) : t("notTaken")}</span>}
                {m.item_id && left > 0 && <button type="button" disabled={busy} className="font-bold text-[#0f766e] hover:underline" onClick={() => take(m)}>{t("takeBtn", { n: left })}</button>}
                {!m.item_id && <span>{m.kind === "initial" ? t("hint.initial") : t("hint.new")}</span>}
              </div>
            </div>
          );
        })}
        {mine.length === 0 && <p className="text-[12.5px] text-[#94a3b8]">{t("empty")}</p>}
      </div>

      {pending && (
        <div className="mt-3 rounded-xl border-2 border-[#14a39a] bg-white p-3">
          <b className="block text-[13.5px] text-[#0b1f3a]">{pending.vendor || tk("scanNoVendor")} · {money(pending.amount)}</b>
          <span className="block text-[12px] text-[#5b6b80]">{[pending.date ? tinyDay(pending.date) : "", pending.ref ? `#${pending.ref}` : ""].filter(Boolean).join(" · ")}</span>
          {pending.dup && <p className="mt-2 rounded-lg bg-[#fff1f2] px-2.5 py-1.5 text-[12.5px] font-semibold text-[#be123c]">{tk("dupExists", { date: tinyDay(pending.dup.date), vendor: pending.dup.vendor || "—", amount: money(pending.dup.amount) })}</p>}
          <p className="mt-2 text-[12.5px] font-semibold text-[#0b1f3a]">{tk("scanWhich")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={btn} disabled={busy} onClick={() => saveScan("initial")}>{tk("kind.initial")}</button>
            <button type="button" className={btnPri} disabled={busy || Boolean(pending.dup)} onClick={() => saveScan("new")}>{tk("kind.new")}</button>
            <button type="button" className="ml-auto text-[12.5px] font-semibold text-slate-400 hover:text-[#be123c]" onClick={() => setPending(null)}>{t("cancel")}</button>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={btnPri} onClick={() => add(null)}><Icon d="M12 5v14M5 12h14" />{t("write")}</button>
        <ScanReceiptButton label={scanning ? te("reading") : te("scan")} onFile={scan} busy={scanning} />
        {items.length > 0 && <div className="min-w-[12rem] flex-1"><SearchSelect value="" onChange={(v) => { if (v) add(v); }} ariaLabel={tk("addFromInv")} placeholder={tk("addFromInv")}
          options={items.map((x) => ({ value: x.id, label: x.name, hint: x.sku ?? undefined, search: `${x.sku ?? ""}` }))} /></div>}
        {items.length > 0 && warehouses.length > 1 && <div className="w-full sm:w-48"><SelectMenu value={wh} onChange={setWh} ariaLabel={tk("warehouse")} options={warehouses.map((w) => ({ value: w.id, label: tk("takeFrom", { name: w.name }) }))} /></div>}
      </div>
      {estCost > 0 && <p className="mt-2 text-[12px] text-[#5b6b80]">{t("initialDetail", { a: money(initAll), b: money(estCost), c: money(Math.max(0, estCost - initAll)) })}</p>}
    </div>
  );
}
