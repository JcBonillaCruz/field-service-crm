"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { money } from "@/lib/finance-period";
import { useFinTx } from "@/i18n/useFinTx";
import { Project, projectCode, shortDay, tinyDay, todayStr } from "@/lib/construction-projects";
import {
  CATEGORY_BY_TYPE, CostExp, COST_EXP_COLS, SUB_CATEGORY, SUB_COLS, SUB_STATUS, SUB_TONE, Sub, SubStatus, TRADES, Vendor, VENDOR_COLS,
  normalizeExp, normalizeSub, normalizeVendor, r2, stageCosts, subState,
} from "@/lib/construction-costs";
import SelectMenu from "@/components/ui/SelectMenu";
import SearchSelect from "@/components/ui/SearchSelect";
import MoneyInput from "@/components/ui/MoneyInput";
import DatePicker from "@/components/ui/DatePicker";
import { Icon, btn, btnPri, card, fld, lbl } from "@/components/construction/TemplatesWorkspace";
import { OutlineTag } from "@/components/AppIcons";
import { Toast } from "@/components/sales/SalesBits";
import { PAYMENT_MODES } from "@/lib/sales";
import { scanReceipt } from "@/lib/receipt-scan-client";
import { ScanReceiptButton } from "@/components/construction/OrderExpenses";
import { invCostByStage, type StageMat } from "@/lib/stage-materials";
import Link from "next/link";
import { hm } from "@/lib/timesheets";
import { crewCost, crewMinutes, hoursHref, hoursKey, laborByStage, type StageCrew, type StageHours } from "@/lib/stage-crew";

// =====================================================================
// Paso C.7 · En el proyecto (solo dueño y manager):
//   1) Costo vs presupuesto por etapa — presupuesto · gastado · por pagar a subs · diferencia.
//      Tocar una etapa muestra sus gastos ABAJO (sin ventana flotante). "+ Gasto" lo guarda en Gastos ligado a la etapa.
//   2) Subcontratistas de este proyecto — empresa, su cotización y factura, pagado, estado, te cobra / cobras tú / ganancia.
//      Cada pago al sub es un gasto (categoría Subcontratistas): va a Gastos solo y cuenta en la ganancia.
// =====================================================================

const COST_TYPES = ["material", "labor", "other"] as const;
const TYPE_COLOR: Record<string, string> = { material: "#2563eb", labor: "#c2410c", other: "#64748b" };
const SUB_COL: Record<SubStatus, string> = { wait: "#94a3b8", run: "#0f766e", done: "#059669" };

// Pocas opciones: círculos que se llenan con su color, en línea
function Circles<T extends string>({ value, options, color, label, onChange }: { value: T; options: readonly T[]; color: (v: T) => string; label: (v: T) => string; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {options.map((o) => {
        const on = o === value;
        return (
          <button key={o} type="button" onClick={() => onChange(o)} className="flex items-center gap-2 text-[13.5px] font-semibold text-[#0b1f3a]">
            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 transition-colors" style={{ borderColor: color(o), background: on ? color(o) : "#fff" }}>
              {on && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
            </span>
            {label(o)}
          </button>
        );
      })}
    </div>
  );
}

type ExpDraft = { id: string | null; date: string; vendor: string; amount: number; type: string; stage: string; mode: string; notes: string; file?: File | null; scan?: { tax: number | null; lines: unknown[] | null; last4: string | null } | null };
type SubDraft = Omit<Sub, "created_at" | "project_id">;
type PayDraft = { id: string | null; date: string; amount: number; mode: string; stage: string; notes: string };

const emptySub = (): SubDraft => ({ id: "", vendor_id: null, name: "", trade: "", stage_ids: [], quote_ref: "", invoice_ref: "", cost: 0, price: 0, status: "wait", start_date: null, due_date: null, done_at: null, phone: "", email: "", notes: "" });

export default function ProjectCosts({ project, estCost, budgets: budgets0, subs: subs0, expenses: exps0, vendors: vendors0 = [], actor, onTotals, materials = [], crew = null, hours = new Map() }: {
  project: Project; estCost: number; budgets: Record<string, number>; subs: Sub[]; expenses: CostExp[]; vendors?: Vendor[]; actor: string;
  onTotals?: (t: { spent: number; projected: number }) => void;
  materials?: StageMat[]; // Paso C.11b: material por etapa (lo sacado del inventario suma al gastado)
  crew?: StageCrew[] | null; hours?: Map<string, StageHours>; // Paso C.11c: gente por etapa → mano de obra (aparte del material)
}) {
  const t = useTranslations("ccost");
  const to = useTranslations("oexp");
  const fx = useFinTx();
  const router = useRouter();
  const p = project;
  const today = todayStr();
  const [budgets, setBudgets] = useState(budgets0);
  const [subs, setSubs] = useState(subs0);
  const [exps, setExps] = useState(exps0);
  const [vendors, setVendors] = useState(vendors0); // Paso C.7b: tu lista de subcontratistas
  useEffect(() => setVendors(vendors0), [vendors0]);
  const tradeText = (k: string) => (k ? (t.has(`trades.${k}`) ? t(`trades.${k}`) : k) : "");
  const tradeOpts = TRADES.map((k) => ({ value: k, label: t(`trades.${k}`) }));
  const vendorOpts = [{ value: "__new", label: `+ ${t("newVendor")}` }, ...vendors.map((v) => ({ value: v.id, label: v.name, hint: tradeText(v.trade), search: tradeText(v.trade) }))];
  const fromVendor = (v: Vendor) => ({ vendor_id: v.id, name: v.name, trade: v.trade, phone: v.phone, email: v.email });
  useEffect(() => setSubs(subs0), [subs0]);
  useEffect(() => setExps(exps0), [exps0]);
  useEffect(() => setBudgets(budgets0), [budgets0]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { if (msg) { const tm = setTimeout(() => setMsg(""), 3200); return () => clearTimeout(tm); } }, [msg]);

  const [openRow, setOpenRow] = useState<string | null>(null); // stage id · "_" = sin etapa
  const [editB, setEditB] = useState<Record<string, number> | null>(null);
  const [exp, setExp] = useState<ExpDraft | null>(null);
  const [sub, setSub] = useState<SubDraft | null>(null);
  const [pay, setPay] = useState<PayDraft | null>(null);

  const invMap = useMemo(() => invCostByStage(materials), [materials]);
  const c = useMemo(() => stageCosts(p, estCost, budgets, exps, subs, invMap), [p, estCost, budgets, exps, subs, invMap]);
  // Paso C.11c: mano de obra por etapa (horas del reloj o a mano × tarifa, o monto por trabajo)
  const laborMap = useMemo(() => (crew ? laborByStage(crew, hours) : new Map<string, number>()), [crew, hours]);
  const laborOf = (stageId: string | null) => stageId ? laborMap.get(stageId) ?? 0 : r2(Array.from(laborMap).filter(([k]) => !p.stages.some((x) => x.id === k)).reduce((a, [, v]) => a + v, 0));
  const laborAll = r2(Array.from(laborMap.values()).reduce((a, v) => a + v, 0));
  const cols = crew ? "md:grid-cols-[minmax(0,1.5fr)_repeat(5,minmax(0,0.8fr))]" : "md:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,0.8fr))]";
  useEffect(() => { onTotals?.({ spent: c.total.spent, projected: c.total.projected }); }, [c.total.spent, c.total.projected]); // eslint-disable-line react-hooks/exhaustive-deps
  const stageName = (id: string | null) => { const i = p.stages.findIndex((s) => s.id === id); return i >= 0 ? `${i + 1} · ${p.stages[i].name}` : t("noStage"); };
  const stageOpts = [{ value: "", label: t("noStage") }, ...p.stages.map((s, i) => ({ value: s.id, label: `${i + 1} · ${s.name}` }))];
  const sb = () => createClient();
  const scrollTo = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "nearest" }));

  async function reload() {
    const [e, s] = await Promise.all([
      sb().from("expenses").select(COST_EXP_COLS).eq("company_id", p.company_id).eq("project_id", p.id).order("expense_date", { ascending: false }).limit(3000),
      sb().from("construction_subcontracts").select(SUB_COLS).eq("project_id", p.id).order("created_at"),
    ]);
    if (!e.error) setExps((e.data ?? []).map((r) => normalizeExp(r as Record<string, unknown>)));
    if (!s.error) setSubs((s.data ?? []).map((r) => normalizeSub(r as Record<string, unknown>)));
    router.refresh();
  }

  // Paso C.11b: el material de una etapa cambió un gasto → se vuelven a leer los gastos
  useEffect(() => {
    const on = () => { void reload(); };
    window.addEventListener("bp:costsReload", on);
    return () => window.removeEventListener("bp:costsReload", on);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- presupuesto ----------
  function startBudget() {
    setExp(null);
    const cur: Record<string, number> = {};
    c.rows.forEach((r) => { if (r.stage) cur[r.stage.id] = r.budget; });
    setEditB(editB ? null : cur);
  }
  async function saveBudget(next: Record<string, number> | null) {
    setBusy(true);
    const clean: Record<string, number> = {};
    if (next) Object.entries(next).forEach(([k, v]) => { clean[k] = r2(Math.max(0, v)); });
    const { error } = await sb().from("construction_project_costs").upsert({ project_id: p.id, company_id: p.company_id, est_cost: estCost, stage_budgets: clean, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) { setMsg(t("err")); return; }
    setBudgets(clean); setEditB(null); setMsg(t("budgetSaved"));
  }

  // ---------- gastos de la obra ----------
  // Paso C.10b: escanear el recibo → "Nuevo gasto" ya lleno (dónde, fecha, total, forma de pago) y con el recibo adjunto
  const [reading, setReading] = useState(false);
  async function scanExp(file?: File) {
    if (!file) return;
    setReading(true);
    const res = await scanReceipt(file);
    setReading(false);
    const stage = openRow && openRow !== "_" ? openRow : "";
    if (res.ok) {
      const x = res.scan;
      setEditB(null);
      setExp({ id: null, date: x.date ?? today, vendor: x.vendor ?? "", amount: x.total ?? 0, type: "material", stage,
        mode: x.payMode && PAYMENT_MODES.includes(x.payMode) ? x.payMode : "Credit Card", notes: "", file, scan: { tax: x.tax, lines: x.lines?.length ? x.lines : null, last4: x.last4 } });
    } else {
      setEditB(null);
      setExp({ id: null, date: today, vendor: "", amount: 0, type: "material", stage, mode: "Credit Card", notes: "", file, scan: null });
      setMsg(to("scanFail"));
    }
    scrollTo("cost-exp");
  }
  function newExp(stage = "") { setEditB(null); setExp({ id: null, date: today, vendor: "", amount: 0, type: "material", stage, mode: "Credit Card", notes: "" }); scrollTo("cost-exp"); }
  function editExp(e: CostExp) {
    if (e.subcontract_id) { const s = subs.find((x) => x.id === e.subcontract_id); if (s) { openSub(s); editPay(e); } return; }
    setEditB(null); setExp({ id: e.id, date: e.expense_date, vendor: e.vendor ?? "", amount: e.amount, type: e.cost_type, stage: e.stage_id ?? "", mode: e.payment_mode ?? "", notes: e.notes ?? "" });
    scrollTo("cost-exp");
  }
  async function saveExp() {
    if (!exp) return;
    if (!(exp.amount > 0)) { setMsg(t("errAmount")); return; }
    setBusy(true);
    let receipt: Record<string, unknown> = {};
    if (exp.file && !exp.id) {
      const path = `${p.company_id}/expenses/${Date.now()}-${exp.file.name.replace(/[^\w.\-]+/g, "_")}`;
      const up = await sb().storage.from("sales-attachments").upload(path, exp.file);
      if (!up.error) receipt = { receipt_path: path, receipt_name: exp.file.name };
    }
    if (exp.scan && !exp.id) receipt = { ...receipt, scanned_at: new Date().toISOString(), tax_amount: exp.scan.tax, line_items: exp.scan.lines, card_last4: exp.scan.last4 };
    const row = {
      ...receipt,
      expense_date: exp.date, category: CATEGORY_BY_TYPE[exp.type] ?? "Other", vendor: exp.vendor.trim() || null, amount: r2(exp.amount),
      cost_type: exp.type, payment_mode: exp.mode || null, notes: exp.notes.trim() || null, stage_id: exp.stage || null,
      project_id: p.id, customer_id: p.customer_id, reference: projectCode(p.number), updated_at: new Date().toISOString(),
    };
    const { error } = exp.id ? await sb().from("expenses").update(row).eq("id", exp.id)
      : await sb().from("expenses").insert({ ...row, company_id: p.company_id, created_by_name: actor });
    setBusy(false);
    if (error) { setMsg(t("err")); return; }
    if (exp.stage) setOpenRow(exp.stage);
    setExp(null); setMsg(t("expSaved")); reload();
  }
  async function delExp(e: CostExp) {
    if (!(await confirmDelete({ title: t("delExpQ", { amount: money(e.amount) }), message: t("delExpMsg"), download: { filename: `gasto-${e.expense_date}`, data: e } }))) return;
    const { error } = await sb().from("expenses").delete().eq("id", e.id);
    if (error) { setMsg(t("err")); return; }
    setExp(null); setPay(null); reload();
  }

  // ---------- subcontratistas ----------
  function openSub(s: Sub | null) {
    setPay(null); setExp(null);
    if (s && sub?.id === s.id) { setSub(null); return; }
    setSub(s ? { ...s } : emptySub());
    scrollTo("sub-editor");
  }
  async function saveSub() {
    if (!sub) return;
    if (!sub.name.trim()) { setMsg(t("errName")); return; }
    setBusy(true);
    // Paso C.7b: si es nuevo, entra a tu lista (o se liga al que ya tenga ese nombre)
    let vendorId = sub.vendor_id;
    if (!vendorId) {
      const same = vendors.find((v) => v.name.trim().toLowerCase() === sub.name.trim().toLowerCase());
      if (same) vendorId = same.id;
      else {
        const vr = await sb().from("construction_vendors").insert({ company_id: p.company_id, name: sub.name.trim(), trade: sub.trade || null, phone: sub.phone.trim() || null, email: sub.email.trim() || null }).select(VENDOR_COLS).single();
        if (vr.error || !vr.data) { setBusy(false); setMsg(t("err")); return; }
        const nv = normalizeVendor(vr.data as Record<string, unknown>);
        vendorId = nv.id; setVendors((l) => [...l, nv].sort((a, b) => a.name.localeCompare(b.name)));
      }
    }
    const row = {
      vendor_id: vendorId, name: sub.name.trim(), trade: sub.trade.trim() || null, stage_ids: sub.stage_ids, quote_ref: sub.quote_ref.trim() || null, invoice_ref: sub.invoice_ref.trim() || null,
      cost: r2(sub.cost), price: r2(sub.price), status: sub.status, start_date: sub.start_date, due_date: sub.due_date,
      done_at: sub.status === "done" ? sub.done_at ?? today : null, phone: sub.phone.trim() || null, email: sub.email.trim() || null, notes: sub.notes.trim() || null,
    };
    const res = sub.id ? await sb().from("construction_subcontracts").update(row).eq("id", sub.id).select(SUB_COLS).single()
      : await sb().from("construction_subcontracts").insert({ ...row, project_id: p.id, company_id: p.company_id }).select(SUB_COLS).single();
    setBusy(false);
    if (res.error || !res.data) { setMsg(t("err")); return; }
    const saved = normalizeSub(res.data as Record<string, unknown>);
    // Si cambió el nombre, sus pagos en Gastos también
    if (sub.id) { const old = subs.find((x) => x.id === sub.id); if (old && old.name !== saved.name) await sb().from("expenses").update({ vendor: saved.name }).eq("subcontract_id", saved.id); }
    setSub({ ...saved }); setMsg(t("subSaved")); reload();
  }
  async function delSub() {
    if (!sub?.id) return;
    if (!(await confirmDelete({ title: t("delSubQ", { name: sub.name }), message: t("delSubMsg"), download: { filename: sub.name, data: sub } }))) return;
    const { error } = await sb().from("construction_subcontracts").delete().eq("id", sub.id);
    if (error) { setMsg(t("err")); return; }
    setSub(null); reload();
  }
  function newPay() { if (!sub?.id) return; setPay({ id: null, date: today, amount: 0, mode: "Zelle", stage: sub.stage_ids[0] ?? "", notes: "" }); scrollTo("sub-pay"); }
  function editPay(e: CostExp) { setPay({ id: e.id, date: e.expense_date, amount: e.amount, mode: e.payment_mode ?? "", stage: e.stage_id ?? "", notes: e.notes ?? "" }); scrollTo("sub-pay"); }
  async function savePay() {
    if (!sub?.id || !pay) return;
    if (!(pay.amount > 0)) { setMsg(t("errAmount")); return; }
    setBusy(true);
    const row = {
      expense_date: pay.date, category: SUB_CATEGORY, vendor: sub.name, amount: r2(pay.amount), cost_type: "labor", payment_mode: pay.mode || null,
      reference: sub.invoice_ref.trim() || projectCode(p.number), notes: pay.notes.trim() || t("payNote", { p: `${projectCode(p.number)} · ${p.name}` }),
      stage_id: pay.stage || null, project_id: p.id, customer_id: p.customer_id, subcontract_id: sub.id, updated_at: new Date().toISOString(),
    };
    const { error } = pay.id ? await sb().from("expenses").update(row).eq("id", pay.id)
      : await sb().from("expenses").insert({ ...row, company_id: p.company_id, created_by_name: actor });
    setBusy(false);
    if (error) { setMsg(t("err")); return; }
    setPay(null); setMsg(t("paySaved")); reload();
  }

  // Paso C.7b: desde el editor de una etapa (Quién: Subcontratista) se abre el sub o uno nuevo ya ligado a esa etapa
  useEffect(() => {
    const fn = (e: Event) => {
      const dt = (e as CustomEvent<{ id?: string; stage?: string; vendor?: string }>).detail ?? {};
      setPay(null); setExp(null);
      const found = dt.id ? subs.find((x) => x.id === dt.id) : null;
      const v = dt.vendor ? vendors.find((x) => x.id === dt.vendor) : null;
      setSub(found ? { ...found } : { ...emptySub(), ...(v ? fromVendor(v) : {}), stage_ids: dt.stage ? [dt.stage] : [], status: "wait" });
      requestAnimationFrame(() => document.getElementById("sub-editor")?.scrollIntoView({ behavior: "smooth", block: "center" }));
    };
    window.addEventListener("bp:openSub", fn);
    return () => window.removeEventListener("bp:openSub", fn);
  }, [subs, vendors]); // eslint-disable-line react-hooks/exhaustive-deps

  const subPays = sub?.id ? exps.filter((e) => e.subcontract_id === sub.id) : [];
  const subTot = subs.reduce((a, s) => ({ cost: a.cost + s.cost, price: a.price + s.price, paid: a.paid + (c.paid.get(s.id) ?? 0) }), { cost: 0, price: 0, paid: 0 });
  const stLabel = (s: SubStatus) => t(`sst.${s}`);
  const stateText = (s: Sub) => { const x = subState(s, today); return t(`state.${x.key}`, { n: x.days }); };
  const bar = (r: { budget: number; projected: number }) => (r.budget > 0 ? Math.min(100, Math.round((r.projected / r.budget) * 100)) : r.projected > 0 ? 100 : 0);
  const over = (r: { diff: number; projected: number }) => r.diff < -0.004 && r.projected > 0;

  return (
    <>
      {/* 1 · Costo vs presupuesto por etapa */}
      <div id="costs" className={`${card} px-4 py-4 sm:px-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-[#0b1f3a]">{t("title")} <OutlineTag tone="gray">{t("onlyYou")}</OutlineTag></h2>
            <p className="text-[12px] text-[#5b6b80]">{t("subtitle")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={startBudget}><Icon d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />{t("editBudget")}</button>
            <ScanReceiptButton label={reading ? to("reading") : to("scan")} onFile={scanExp} busy={reading} />
            <button type="button" className={btnPri} onClick={() => newExp(openRow && openRow !== "_" ? openRow : "")}><Icon d="M12 5v14M5 12h14" />{t("addExp")}</button>
          </div>
        </div>

        {/* 4 números arriba */}
        <div className={`mt-3 grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-[#f6f9fa] px-3.5 py-3 ${crew ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
          <div><div className={lbl}>{t("budget")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#0b1f3a]">{money(c.total.budget)}</div></div>
          <div><div className={lbl}>{t("spent")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#be123c]">{money(c.total.spent)}</div></div>
          <div><div className={lbl}>{t("subOwed")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#be123c]">{money(c.total.subOwed)}</div></div>
          {crew && <div><div className={lbl}>{t("labor")}</div><div className="text-[17px] font-extrabold tabular-nums text-[#be123c]">{money(laborAll)}</div></div>}
          <div><div className={lbl}>{c.total.diff >= 0 ? t("left") : t("overBy")}</div><div className="text-[17px] font-extrabold tabular-nums" style={{ color: c.total.diff >= 0 ? "#047857" : "#be123c" }}>{money(Math.abs(c.total.diff))}</div></div>
        </div>
        {estCost === 0 && Object.keys(budgets).length === 0 && <p className="mt-2 text-[12px] text-[#94a3b8]">{t("noBudgetHint")}</p>}

        {/* Gasto nuevo / editar */}
        {exp && (
          <div id="cost-exp" className="mt-3 rounded-2xl border-2 border-[#14a39a] bg-white p-4">
            <div className="flex items-center justify-between"><b className="text-[14px] text-[#0b1f3a]">{exp.id ? t("editExp") : t("newExp")}</b>
              <button type="button" aria-label={t("close")} onClick={() => setExp(null)} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:rotate-90 hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d="M6 6l12 12M18 6 6 18" /></button></div>
            <div className="mt-3"><span className={`${lbl} mb-2 block`}>{t("type")}</span>
              <Circles value={exp.type as (typeof COST_TYPES)[number]} options={COST_TYPES} color={(v) => TYPE_COLOR[v]} label={(v) => t(`ct.${v}`)} onChange={(v) => setExp({ ...exp, type: v })} /></div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("stage")}</span><SelectMenu value={exp.stage} onChange={(v) => setExp({ ...exp, stage: v })} ariaLabel={t("stage")} options={stageOpts} /></div>
              <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("vendor")}</span><input className={fld} value={exp.vendor} placeholder={t("vendorPh")} onChange={(e) => setExp({ ...exp, vendor: e.target.value })} /></label>
              <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("amount")}</span><MoneyInput value={exp.amount} onChange={(v) => setExp({ ...exp, amount: v })} ariaLabel={t("amount")} /></div>
              <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("date")}</span><DatePicker value={exp.date} onChange={(v) => setExp({ ...exp, date: v })} /></div>
              <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("paidWith")}</span><SelectMenu value={exp.mode} onChange={(v) => setExp({ ...exp, mode: v })} ariaLabel={t("paidWith")} options={fx.payModes} /></div>
              <label className="min-w-0 sm:col-span-1 xl:col-span-3"><span className={`${lbl} mb-1 block`}>{t("note")}</span><input className={fld} value={exp.notes} onChange={(e) => setExp({ ...exp, notes: e.target.value })} /></label>
            </div>
            {exp.file && <p className="mt-2 text-[12px] text-[#5b6b80]">{to("receiptAttached", { name: exp.file.name })}{exp.scan ? ` · ${to("fromScan")}` : ""}</p>}
            <p className="mt-2 text-[11.5px] text-[#5b6b80]">{t("goesToExpenses", { cat: fx.cat(CATEGORY_BY_TYPE[exp.type] ?? "Other") })}</p>
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              {exp.id && <button type="button" className="mr-auto text-[12.5px] font-semibold text-slate-400 hover:text-[#be123c]" onClick={() => { const e = exps.find((x) => x.id === exp.id); if (e) delExp(e); }}>{t("delete")}</button>}
              <button type="button" className={btn} onClick={() => setExp(null)}>{t("cancel")}</button>
              <button type="button" className={btnPri} disabled={busy} onClick={saveExp}>{busy ? t("saving") : t("save")}</button>
            </div>
          </div>
        )}

        {/* Tabla por etapa */}
        <div className="mt-3">
          <div className={`hidden gap-3 px-2 pb-1.5 text-[11px] font-bold uppercase text-[#5b6b80] md:grid ${cols}`}>
            <span>{t("stage")}</span><span className="text-right">{t("budget")}</span><span className="text-right">{t("spent")}</span><span className="text-right">{t("subOwed")}</span>{crew && <span className="text-right">{t("labor")}</span>}<span className="text-right">{t("diff")}</span>
          </div>
          {c.rows.map((r) => {
            const key = r.stage?.id ?? "_";
            const on = openRow === key;
            const pct = bar(r); const bad = over(r);
            return (
              <div key={key} className="border-t border-[#eef2f4]">
                <div role="button" tabIndex={0} onClick={() => !editB && setOpenRow(on ? null : key)} onKeyDown={(e) => { if (e.key === "Enter" && !editB) setOpenRow(on ? null : key); }}
                  className={`grid cursor-pointer grid-cols-2 items-center gap-x-3 gap-y-1 rounded-xl px-2 py-2.5 text-[13px] transition-colors hover:bg-[#f3fbf8] ${cols} ${on ? "bg-[#f3fbf8]" : ""}`}>
                  <div className="col-span-2 min-w-0 md:col-span-1">
                    <div className="truncate font-bold text-[#0b1f3a]">{r.stage ? `${r.idx + 1} · ${r.stage.name}` : t("noStage")}</div>
                    <div className="mt-1 h-1.5 rounded-full bg-[#edf1f3]"><div className="h-1.5 rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: bad ? "#e11d48" : pct >= 85 ? "#f59e0b" : "#059669" }} /></div>
                  </div>
                  <div className="text-left md:text-right" onClick={(e) => editB && e.stopPropagation()}>
                    <span className="mr-1 text-[11px] font-semibold text-[#94a3b8] md:hidden">{t("budget")}</span>
                    {editB && r.stage
                      ? <MoneyInput value={editB[r.stage.id] ?? 0} onChange={(v) => setEditB({ ...editB, [r.stage!.id]: v })} ariaLabel={t("budget")} />
                      : <b className="tabular-nums text-[#0b1f3a]">{r.stage ? money(r.budget) : "—"}</b>}
                    {!editB && r.stage && r.auto && r.budget > 0 && <span className="block text-[10.5px] text-[#94a3b8]">{t("auto")}</span>}
                  </div>
                  <div className="text-right"><span className="mr-1 text-[11px] font-semibold text-[#94a3b8] md:hidden">{t("spent")}</span><b className="tabular-nums text-[#be123c]">{money(r.spent)}</b></div>
                  <div className="text-left md:text-right"><span className="mr-1 text-[11px] font-semibold text-[#94a3b8] md:hidden">{t("subOwed")}</span><b className="tabular-nums" style={{ color: r.subOwed ? "#be123c" : "#94a3b8" }}>{money(r.subOwed)}</b></div>
                  {crew && (() => { const lb = laborOf(r.stage?.id ?? null); return <div className="text-right md:order-none"><span className="mr-1 text-[11px] font-semibold text-[#94a3b8] md:hidden">{t("labor")}</span><b className="tabular-nums" style={{ color: lb ? "#be123c" : "#94a3b8" }}>{money(lb)}</b></div>; })()}
                  <div className="text-right"><span className="mr-1 text-[11px] font-semibold text-[#94a3b8] md:hidden">{t("diff")}</span>
                    <b className="tabular-nums" style={{ color: r.diff >= 0 ? "#047857" : "#be123c" }}>{r.diff >= 0 ? money(r.diff) : `−${money(-r.diff)}`}</b></div>
                </div>
                {on && !editB && (
                  <div className="mb-2 ml-2 rounded-xl border border-[#e3e9ec] bg-white p-3">
                    {r.exps.length === 0 && !r.inv && !(crew ?? []).some((x) => (r.stage ? x.stage_id === r.stage.id : !p.stages.some((y) => y.id === x.stage_id))) ? <p className="text-[12.5px] text-[#5b6b80]">{t("noExps")}</p> : r.exps.map((e) => (
                      <button key={e.id} type="button" onClick={() => editExp(e)} className="grid w-full grid-cols-[70px_minmax(0,1fr)_auto] items-center gap-3 border-b border-[#f1f4f6] py-2 text-left text-[12.5px] last:border-0 hover:bg-[#f3fbf8]">
                        <span className="text-[#5b6b80]">{shortDay(e.expense_date)}</span>
                        <span className="min-w-0 truncate text-[#0b1f3a]"><b>{e.vendor || fx.cat(e.category)}</b><span className="text-[#5b6b80]"> · {e.subcontract_id ? t("subPayment") : t(`ct.${e.cost_type}`)}{e.notes ? ` · ${e.notes}` : ""}</span></span>
                        <b className="tabular-nums text-[#be123c]">{money(e.amount)}</b>
                      </button>
                    ))}
                    {/* Paso C.11b: material sacado del inventario para esta etapa */}
                    {materials.filter((m) => m.item_id && m.used_qty > 0 && (r.stage ? m.stage_id === r.stage.id : !p.stages.some((x) => x.id === m.stage_id))).map((m) => (
                      <div key={m.id} className="grid w-full grid-cols-[70px_minmax(0,1fr)_auto] items-center gap-3 border-b border-[#f1f4f6] py-2 text-left text-[12.5px] last:border-0">
                        <span className="text-[#5b6b80]">{t("invShort")}</span>
                        <span className="min-w-0 truncate text-[#0b1f3a]"><b>{m.name}</b><span className="text-[#5b6b80]"> · {m.used_qty} × {money(m.unit_cost)}</span></span>
                        <b className="tabular-nums text-[#be123c]">{money(m.used_qty * m.unit_cost)}</b>
                      </div>
                    ))}
                    {/* Paso C.11c: mano de obra de esta etapa (tocar a la persona con app → sus horas en Reportes) */}
                    {(crew ?? []).filter((x) => (r.stage ? x.stage_id === r.stage.id : !p.stages.some((y) => y.id === x.stage_id))).map((x) => {
                      const mm = crewMinutes(x, hours); const hh = x.user_id ? hours.get(hoursKey(x.stage_id, x.user_id)) : undefined;
                      const inner = (<>
                        <span className="text-[#5b6b80]">{t("laborShort")}</span>
                        <span className="min-w-0 truncate text-[#0b1f3a]"><b>{x.name}</b><span className="text-[#5b6b80]"> · {x.pay_type === "per_job" ? t("laborPerJob") : t("laborHours", { h: hm(mm.total, "0h"), rate: money(x.rate) })}</span></span>
                        <b className="tabular-nums text-[#be123c]">{money(crewCost(x, hours))}</b>
                      </>);
                      const cls = "grid w-full grid-cols-[70px_minmax(0,1fr)_auto] items-center gap-3 border-b border-[#f1f4f6] py-2 text-left text-[12.5px] last:border-0";
                      return x.user_id
                        ? <Link key={x.id} prefetch={false} href={hoursHref(x.user_id, hh?.first_day ?? p.start_date)} title={t("seeHours")} className={`${cls} hover:bg-[#f3fbf8]`}>{inner}</Link>
                        : <div key={x.id} className={cls}>{inner}</div>;
                    })}
                    <button type="button" className="mt-2 text-[12.5px] font-bold text-[#0f766e] hover:underline" onClick={() => newExp(r.stage?.id ?? "")}>+ {t("addExpHere")}</button>
                  </div>
                )}
              </div>
            );
          })}
          <div className={`grid grid-cols-2 items-center gap-x-3 border-t-2 border-[#e3e9ec] px-2 pt-2.5 text-[13px] ${cols}`}>
            <b className="col-span-2 text-[#0b1f3a] md:col-span-1">{t("total")}</b>
            <b className="tabular-nums text-[#0b1f3a] md:text-right">{money(c.total.budget)}</b>
            <b className="text-right tabular-nums text-[#be123c]">{money(c.total.spent)}</b>
            <b className="tabular-nums text-[#be123c] md:text-right">{money(c.total.subOwed)}</b>
            {crew && <b className="text-right tabular-nums text-[#be123c]">{money(laborAll)}</b>}
            <b className="text-right tabular-nums" style={{ color: c.total.diff >= 0 ? "#047857" : "#be123c" }}>{c.total.diff >= 0 ? money(c.total.diff) : `−${money(-c.total.diff)}`}</b>
          </div>
        </div>
        {editB && (
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button type="button" className={`${btn} mr-auto`} disabled={busy} onClick={() => saveBudget(null)}>{t("splitEst", { amount: money(estCost) })}</button>
            <span className="text-[12px] text-[#5b6b80]">{t("budgetSum", { amount: money(r2(Object.values(editB).reduce((a, v) => a + v, 0))) })}</span>
            <button type="button" className={btn} onClick={() => setEditB(null)}>{t("cancel")}</button>
            <button type="button" className={btnPri} disabled={busy} onClick={() => saveBudget(editB)}>{busy ? t("saving") : t("saveBudget")}</button>
          </div>
        )}
      </div>

      {/* 2 · Subcontratistas de este proyecto */}
      <div id="subs" className={`${card} px-4 py-4 sm:px-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-[#0b1f3a]">{t("subsTitle")} <OutlineTag tone="gray">{t("subsPrivate")}</OutlineTag></h2>
            <p className="text-[12px] text-[#5b6b80]">{t("subsHint")}</p>
          </div>
          <button type="button" className={btnPri} onClick={() => openSub(null)}><Icon d="M12 5v14M5 12h14" />{t("addSub")}</button>
        </div>
        {subs.length === 0 && !sub && <p className="mt-3 rounded-xl bg-[#f6f9fa] px-3 py-3 text-[12.5px] text-[#5b6b80]">{t("subsEmpty")}</p>}
        {subs.length > 0 && (
          <div className="mt-3">
            <div className="hidden grid-cols-[minmax(0,1.4fr)_90px_90px_minmax(0,1fr)_minmax(0,1fr)_95px_95px_90px] gap-3 px-2 pb-1.5 text-[11px] font-bold uppercase text-[#5b6b80] xl:grid">
              <span>{t("colCompany")}</span><span>{t("colQuote")}</span><span>{t("colInv")}</span><span>{t("colPaid")}</span><span>{t("colStatus")}</span>
              <span className="text-right">{t("colCost")}</span><span className="text-right">{t("colPrice")}</span><span className="text-right">{t("colMargin")}</span>
            </div>
            {subs.map((s) => {
              const st = subState(s, today); const paid = c.paid.get(s.id) ?? 0; const margin = r2(s.price - s.cost);
              const stages = p.stages.map((x, i) => (s.stage_ids.includes(x.id) ? i + 1 : 0)).filter(Boolean);
              return (
                <button key={s.id} type="button" onClick={() => openSub(s)}
                  className={`grid w-full grid-cols-2 items-center gap-x-3 gap-y-1.5 rounded-xl border-t border-[#eef2f4] px-2 py-2.5 text-left text-[13px] transition-colors hover:bg-[#f3fbf8] xl:grid-cols-[minmax(0,1.4fr)_90px_90px_minmax(0,1fr)_minmax(0,1fr)_95px_95px_90px] ${sub?.id === s.id ? "bg-[#f3fbf8]" : ""}`}>
                  <span className="col-span-2 min-w-0 xl:col-span-1"><b className="text-[#0b1f3a]">{s.name}</b>
                    <span className="block truncate text-[11.5px] text-[#5b6b80]">{[tradeText(s.trade), stages.length ? t("stagesN", { list: stages.join(", ") }) : null].filter(Boolean).join(" · ") || "—"}</span></span>
                  <span className="text-[#3b4c63]"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colQuote")}</span>{s.quote_ref || "—"}</span>
                  <span className="text-[#3b4c63]"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colInv")}</span>{s.invoice_ref || "—"}</span>
                  <span className="text-[#3b4c63]"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colPaid")}</span><b className="tabular-nums text-[#be123c]">{money(paid)}</b>{s.cost > 0 && <span className="text-[11px] text-[#94a3b8]"> / {money(s.cost)}</span>}</span>
                  <span><OutlineTag tone={SUB_TONE[st.key]}>{stateText(s)}</OutlineTag></span>
                  <span className="text-right"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colCost")}</span><b className="tabular-nums text-[#be123c]">{money(s.cost)}</b></span>
                  <span className="text-left xl:text-right"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colPrice")}</span><b className="tabular-nums text-[#0b1f3a]">{money(s.price)}</b></span>
                  <span className="text-right"><span className="mr-1 text-[11px] text-[#94a3b8] xl:hidden">{t("colMargin")}</span><b className="tabular-nums" style={{ color: margin >= 0 ? "#047857" : "#be123c" }}>{margin >= 0 ? money(margin) : `−${money(-margin)}`}</b></span>
                </button>
              );
            })}
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f6f9fa] px-3 py-2 text-[12.5px]">
              <span className="font-semibold text-[#5b6b80]">{t("subsTotal", { paid: money(subTot.paid), owed: money(Math.max(0, r2(subTot.cost - subTot.paid))) })}</span>
              <span className="flex gap-4"><span>{t("colCost")} <b className="text-[#be123c]">{money(subTot.cost)}</b></span><span>{t("colPrice")} <b className="text-[#0b1f3a]">{money(subTot.price)}</b></span><span>{t("colMargin")} <b className="text-[#047857]">{money(r2(subTot.price - subTot.cost))}</b></span></span>
            </div>
          </div>
        )}

        {/* Editor del subcontratista: abajo, sin ventana flotante */}
        {sub && (() => {
          const d = sub; const set = (x: Partial<SubDraft>) => setSub({ ...d, ...x });
          const paid = r2(subPays.reduce((a, e) => a + e.amount, 0));
          return (
            <div id="sub-editor" className="mt-4 rounded-2xl border-2 border-[#14a39a] bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2"><b className="text-[15px] text-[#0b1f3a]">{d.id ? d.name : t("newSub")}</b>
                <button type="button" aria-label={t("close")} onClick={() => setSub(null)} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:rotate-90 hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d="M6 6l12 12M18 6 6 18" /></button></div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {/* Paso C.7b: se escoge de tu lista; "+ Nuevo" lo crea y queda guardado para otras obras */}
                <div className="min-w-0 sm:col-span-2"><span className={`${lbl} mb-1 block`}>{t("pickVendor")}</span>
                  <SearchSelect value={d.vendor_id ?? (d.name || d.id ? "__new" : "")} options={vendorOpts} placeholder={t("pickVendorPh")} ariaLabel={t("pickVendor")}
                    onChange={(v) => { if (v === "__new") set({ vendor_id: null, name: "", trade: "", phone: "", email: "" }); else { const x = vendors.find((y) => y.id === v); if (x) set(fromVendor(x)); } }} /></div>
                {d.vendor_id ? (
                  <div className="min-w-0 self-end pb-2 text-[12.5px] text-[#5b6b80] sm:col-span-2"><b className="text-[#0b1f3a]">{tradeText(d.trade) || "—"}</b>{d.phone ? ` · ${d.phone}` : ""}{d.email ? ` · ${d.email}` : ""}</div>
                ) : (<>
                  <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("subName")}</span><input className={fld} value={d.name} placeholder={t("subNamePh")} onChange={(e) => set({ name: e.target.value })} /></label>
                  <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("trade")}</span><SelectMenu value={d.trade} onChange={(v) => set({ trade: v })} ariaLabel={t("trade")} placeholder={t("tradePick")} options={tradeOpts} /></div>
                  <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("phone")}</span><input className={fld} inputMode="tel" value={d.phone} onChange={(e) => set({ phone: e.target.value })} /></label>
                  <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("email")}</span><input className={fld} type="email" value={d.email} onChange={(e) => set({ email: e.target.value })} /></label>
                </>)}
                <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("quoteRef")}</span><input className={fld} value={d.quote_ref} placeholder="Q-118" onChange={(e) => set({ quote_ref: e.target.value })} /></label>
                <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("invRef")}</span><input className={fld} value={d.invoice_ref} placeholder="INV-7781" onChange={(e) => set({ invoice_ref: e.target.value })} /></label>
                <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("cost")}</span><MoneyInput value={d.cost} onChange={(v) => set({ cost: v })} ariaLabel={t("cost")} /></div>
                <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("price")}</span><MoneyInput value={d.price} onChange={(v) => set({ price: v })} ariaLabel={t("price")} /></div>
              </div>
              {(d.cost > 0 || d.price > 0) && <p className="mt-1.5 text-[12px] text-[#5b6b80]">{t("marginLine")} <b style={{ color: d.price - d.cost >= 0 ? "#047857" : "#be123c" }}>{money(r2(d.price - d.cost))}</b>{d.price > 0 && ` · ${Math.round(((d.price - d.cost) / d.price) * 100)}%`}</p>}
              <div className="mt-4"><span className={`${lbl} mb-2 block`}>{t("whichStages")}</span>
                <div className="flex flex-wrap gap-2">
                  {p.stages.map((x, i) => {
                    const on = d.stage_ids.includes(x.id);
                    return (
                      <button key={x.id} type="button" onClick={() => set({ stage_ids: on ? d.stage_ids.filter((y) => y !== x.id) : p.stages.filter((y) => y.id === x.id || d.stage_ids.includes(y.id)).map((y) => y.id) })}
                        className="flex items-center gap-2 rounded-[10px] border px-2.5 py-1.5 text-[12.5px] font-semibold transition-colors"
                        style={{ borderColor: on ? "#14a39a" : "#e3e9ec", background: on ? "#e9f7f4" : "#fff", color: on ? "#0f766e" : "#3b4c63" }}>
                        <span className="flex h-4 w-4 items-center justify-center rounded border-2" style={{ borderColor: on ? "#0f766e" : "#cbd5e1", background: on ? "#0f766e" : "#fff" }}>
                          {on && <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                        </span>{i + 1} · {x.name}
                      </button>
                    );
                  })}
                </div></div>
              <div className="mt-4"><span className={`${lbl} mb-2 block`}>{t("subStatus")}</span>
                <Circles value={d.status} options={SUB_STATUS} color={(v) => SUB_COL[v]} label={stLabel} onChange={(v) => set({ status: v, done_at: v === "done" ? d.done_at ?? today : null })} /></div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("startDate")}</span><DatePicker value={d.start_date ?? ""} onChange={(v) => set({ start_date: v || null })} /></div>
                <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("dueDate")}</span><DatePicker value={d.due_date ?? ""} minDate={d.start_date ?? undefined} onChange={(v) => set({ due_date: v || null })} /></div>
                {d.status === "done" && <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("doneOn")}</span><DatePicker value={d.done_at ?? today} onChange={(v) => set({ done_at: v || today })} /></div>}
                <label className="min-w-0 sm:col-span-2 xl:col-span-4"><span className={`${lbl} mb-1 block`}>{t("note")}</span><textarea rows={2} className={`${fld} h-auto py-2`} value={d.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
              </div>

              {/* Pagos al sub → Gastos */}
              {d.id && (
                <div className="mt-4 rounded-xl border border-[#e3e9ec] bg-[#fbfcfd] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><b className="text-[13.5px] text-[#0b1f3a]">{t("payments")}</b>
                      <span className="block text-[11.5px] text-[#5b6b80]">{t("paidOf", { paid: money(paid), cost: money(d.cost) })} · {t("payToExpenses")}</span></div>
                    <button type="button" className={btn} onClick={newPay}><Icon d="M12 5v14M5 12h14" />{t("addPay")}</button>
                  </div>
                  {subPays.length === 0 && !pay && <p className="mt-2 text-[12.5px] text-[#94a3b8]">{t("noPays")}</p>}
                  {subPays.map((e) => (
                    <div key={e.id} className="grid grid-cols-[70px_minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-[#f1f4f6] py-2 text-[12.5px] last:border-0">
                      <span className="text-[#5b6b80]">{tinyDay(e.expense_date)}</span>
                      <span className="min-w-0 truncate text-[#3b4c63]">{[e.payment_mode ? fx.pay(e.payment_mode) : null, e.stage_id ? stageName(e.stage_id) : null, e.notes].filter(Boolean).join(" · ")}</span>
                      <b className="tabular-nums text-[#be123c]">{money(e.amount)}</b>
                      <span className="flex gap-2">
                        <button type="button" className="text-[12px] font-bold text-[#0f766e] hover:underline" onClick={() => editPay(e)}>{t("edit")}</button>
                        <button type="button" className="text-[12px] font-bold text-slate-400 hover:text-[#be123c]" onClick={() => delExp(e)}>{t("delete")}</button>
                      </span>
                    </div>
                  ))}
                  {pay && (
                    <div id="sub-pay" className="mt-3 grid gap-3 rounded-xl border-2 border-[#14a39a] bg-white p-3 sm:grid-cols-2 xl:grid-cols-4">
                      <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("amount")}</span><MoneyInput value={pay.amount} onChange={(v) => setPay({ ...pay, amount: v })} ariaLabel={t("amount")} /></div>
                      <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("date")}</span><DatePicker value={pay.date} onChange={(v) => setPay({ ...pay, date: v })} /></div>
                      <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("paidWith")}</span><SelectMenu value={pay.mode} onChange={(v) => setPay({ ...pay, mode: v })} ariaLabel={t("paidWith")} options={fx.payModes} /></div>
                      <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("stage")}</span><SelectMenu value={pay.stage} onChange={(v) => setPay({ ...pay, stage: v })} ariaLabel={t("stage")}
                        options={[{ value: "", label: t("noStage") }, ...p.stages.map((x, i) => ({ value: x.id, label: `${i + 1} · ${x.name}` })).filter((o) => !d.stage_ids.length || d.stage_ids.includes(o.value))]} /></div>
                      <label className="min-w-0 sm:col-span-2 xl:col-span-4"><span className={`${lbl} mb-1 block`}>{t("note")}</span><input className={fld} value={pay.notes} placeholder={t("payNotePh")} onChange={(e) => setPay({ ...pay, notes: e.target.value })} /></label>
                      <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2 xl:col-span-4">
                        <button type="button" className={btn} onClick={() => setPay(null)}>{t("cancel")}</button>
                        <button type="button" className={btnPri} disabled={busy} onClick={savePay}>{busy ? t("saving") : pay.id ? t("save") : t("savePay")}</button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                {d.id && <button type="button" onClick={delSub} className="mr-auto text-[12.5px] font-semibold text-slate-400 transition-colors hover:text-[#be123c]">{t("delSub")}</button>}
                <button type="button" className={btn} onClick={() => setSub(null)}>{t("close")}</button>
                <button type="button" className={btnPri} disabled={busy} onClick={saveSub}>{busy ? t("saving") : d.id ? t("save") : t("createSub")}</button>
              </div>
            </div>
          );
        })()}
      </div>
      <Toast text={msg} />
    </>
  );
}
