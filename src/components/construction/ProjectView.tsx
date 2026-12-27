"use client";

import { useToday } from "@/components/Clock";
import PermitCard from "@/components/permits/PermitCard";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { money } from "@/lib/finance-period";
import { WHO_STYLE, type Who } from "@/lib/construction";
import {
  AddressOpt, HEALTH_COLOR, PROJECT_STATUS, Project, ProjectStage, ProjectStatus, STAGE_STATUS, StageStatus,
  addDays, addrText, diffDays, lastDay, moneySummary, projectCode, projectProgress, shortDay, stageCounts, tinyDay, todayStr,
} from "@/lib/construction-projects";
import SelectMenu from "@/components/ui/SelectMenu";
import MoneyInput from "@/components/ui/MoneyInput";
import DatePicker from "@/components/ui/DatePicker";
import { Toast } from "@/components/sales/SalesBits";
import { invoiceStatus } from "@/lib/sales";
import { invoiceArgs } from "@/lib/progress-invoice";
import { Icon, NumInput, WhoPicker, btn, btnPri, card, fld, lbl } from "@/components/construction/TemplatesWorkspace";
import { CO_STATE_TONE, coState } from "@/lib/change-orders";
import type { CoDocRow } from "@/components/construction/ChangeOrderForm";
import { OutlineTag } from "@/components/AppIcons";
import ProjectCosts from "@/components/construction/ProjectCosts";
import StageMaterials, { type InvItem } from "@/components/construction/StageMaterials";
import StageCrewBox from "@/components/construction/StageCrew";
import { hoursMap, laborTotal, type CrewOption, type StageCrew, type StageHours } from "@/lib/stage-crew";
import type { StageMat } from "@/lib/stage-materials";
import { effectiveCost, type CostExp, type Sub, type Vendor } from "@/lib/construction-costs";
import SearchSelect from "@/components/ui/SearchSelect";
// Paso C.8: fotos por etapa, diario de obra y punch list / quejas
import type { PunchItem, SiteLog, SitePhoto } from "@/lib/construction-site";
import { SitePhotoGrid, PHOTO_ICON } from "@/components/construction/SitePhotos";
import PunchList from "@/components/construction/PunchList";
import { LogRow } from "@/components/construction/SiteDiary";
// Paso C.10: visitas (trabajos) ligadas a cada etapa
import { LinkedJob, newJobHref, pendingChecks } from "@/lib/construction-jobs";
import LinkedVisits, { CAL_ICON, visitWhen } from "@/components/construction/LinkedVisits";

// =====================================================================
// Paso C.2 · Proyecto (pantalla 2 del diseño aprobado 7 dic 2026)
//   Avance total (verde / naranja 1–5 días atrasado / rojo +5) con marca de "dónde debería ir hoy"
//   Contrato (dona de etapas) · costo y ganancia (solo dueño/manager) · Cobrado · Saldo
//   Etapas: tarjetas con estado y %; al tocar una se edita ABAJO de las tarjetas (sin ventana flotante)
//   Pagos: verde = cobrado · teal = listo para cobrar · gris = pendiente. Toda la tarjeta es clic.
// Cobrar (factura de avance) llega en C.3; órdenes de cambio en C.5; subcontratistas, fotos y diario en C.7–C.8.
// =====================================================================

const ST_COLOR: Record<StageStatus, { ring: string; bg: string; icBg: string; ic: string; bar: string }> = {
  done: { ring: "#bfe6d6", bg: "#ffffff", icBg: "#059669", ic: "#ffffff", bar: "#059669" },
  run: { ring: "#14a39a", bg: "#f3fbf8", icBg: "#e9f7f4", ic: "#0f766e", bar: "#0f766e" },
  stop: { ring: "#fde2c3", bg: "#fffaf3", icBg: "#fff7ed", ic: "#ea580c", bar: "#ea580c" },
  wait: { ring: "#e3e9ec", bg: "#ffffff", icBg: "#f1f5f9", ic: "#94a3b8", bar: "#cbd5e1" },
};
const STATUS_PILL: Record<ProjectStatus, [string, string]> = {
  active: ["#e9f7f4", "#0f766e"], paused: ["#fff7ed", "#c2410c"], done: ["#ecfdf5", "#047857"], cancelled: ["#f1f5f9", "#475569"],
};

function StageIcon({ s, size = 30 }: { s: StageStatus; size?: number }) {
  const c = ST_COLOR[s];
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: size, height: size, background: c.icBg, color: c.ic }}>
      {s === "done" && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
      {s === "run" && <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="animate-[spin_2.4s_linear_infinite]" aria-hidden="true"><path d="M12 3a9 9 0 1 1-9 9" /><path d="M12 8v4l3 2" /></svg>}
      {s === "stop" && <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>}
      {s === "wait" && <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="7" /></svg>}
    </span>
  );
}

// Escoger una opción de pocas: círculos que se llenan con el color de la opción, en línea
function StatusChoice({ value, onChange, label }: { value: StageStatus; onChange: (s: StageStatus) => void; label: (s: StageStatus) => string }) {
  const col: Record<StageStatus, string> = { wait: "#94a3b8", run: "#0f766e", stop: "#ea580c", done: "#059669" };
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {STAGE_STATUS.map((s) => {
        const on = s === value;
        return (
          <button key={s} type="button" onClick={() => onChange(s)} className="flex items-center gap-2 text-[13.5px] font-semibold text-[#0b1f3a]">
            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 transition-colors" style={{ borderColor: col[s], background: on ? col[s] : "#fff" }}>
              {on && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
            </span>
            {label(s)}
          </button>
        );
      })}
    </div>
  );
}

type StageDraft = ProjectStage & { shift: boolean };
// Paso C.3: factura de avance ligada a un pago
export type ProjInvoice = { id: string; number: string; status: string; total: number; amount_paid: number; written_off: number; due_date: string | null; construction_payment_id: string | null };
type InfoDraft = { name: string; address_id: string; start_date: string; due_date: string; contract_amount: number; est_cost: number; reference: string; notes: string; shift: boolean };

export type SiteData = { me: string; photos: SitePhoto[]; punch: PunchItem[]; logs: SiteLog[]; logCount: number };
export default function ProjectView({ project, addresses, canCost, canDelete, estCost, invoices = [], actor = "", quote = null, changeOrders = [], costData = null, site = null, visits = null, matData = null, crewData = null }: {
  project: Project; addresses: AddressOpt[]; canCost: boolean; canDelete: boolean; estCost: number | null; invoices?: ProjInvoice[]; actor?: string; changeOrders?: CoDocRow[];
  costData?: { budgets: Record<string, number>; subs: Sub[]; expenses: CostExp[]; spent: number; projected: number; vendors: Vendor[] } | null; // Paso C.7 (solo dueño/manager)
  quote?: { id: string; number: string } | null; // Paso C.4: cotización por etapas de donde salió el proyecto
  site?: SiteData | null; // Paso C.8 (null si falta el SQL de C.8)
  visits?: LinkedJob[] | null; // Paso C.10 (null si falta el SQL de C.10)
  matData?: { mats: StageMat[]; items: InvItem[]; warehouses: { id: string; name: string }[] } | null; // Paso C.11b (solo dueño/manager)
  crewData?: { crew: StageCrew[]; hours: StageHours[]; options: CrewOption[] } | null; // Paso C.11c (solo dueño/manager)
}) {
  const t = useTranslations("cproj");
  const tc = useTranslations("construction");
  const tcc = useTranslations("ccost");
  const router = useRouter();
  const fromDash = useSearchParams().get("from") === "dash"; // Paso C.6b: si vino del Tablero, regresar al Tablero
  const [p, setP] = useState<Project>(project);
  const [cost, setCost] = useState(estCost ?? 0);
  useEffect(() => { setP(project); }, [project]);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (toast) { const tm = setTimeout(() => setToast(""), 3200); return () => clearTimeout(tm); } }, [toast]);

  // Paso C.10: visitas ligadas y "¿la etapa quedó terminada?"
  const tj = useTranslations("cjobs");
  const [jobs, setJobs] = useState<LinkedJob[]>(visits ?? []);
  useEffect(() => { setJobs(visits ?? []); }, [visits]);
  const jobsBy = useMemo(() => { const m = new Map<string, LinkedJob[]>(); jobs.forEach((j) => { if (j.stage_id) m.set(j.stage_id, [...(m.get(j.stage_id) ?? []), j]); }); return m; }, [jobs]);
  const [stageDraft, setStageDraft] = useState<StageDraft | null>(null);
  // Paso C.11b: material por etapa
  const [mats, setMats] = useState<StageMat[]>(matData?.mats ?? []);
  // Paso C.11c: gente por etapa y horas del reloj → mano de obra
  const [crew, setCrew] = useState<StageCrew[]>(crewData?.crew ?? []);
  const hrs = useMemo(() => hoursMap(crewData?.hours ?? []), [crewData]);
  const labor = useMemo(() => laborTotal(crew, hrs), [crew, hrs]);
  const [payOpen, setPayOpen] = useState<string | null>(null);
  const [info, setInfo] = useState<InfoDraft | null>(null);
  // Paso C.8: fotos, punch list y diario
  const ts = useTranslations("csite");
  const [photos, setPhotos] = useState<SitePhoto[]>(site?.photos ?? []);
  const [punch, setPunch] = useState<PunchItem[]>(site?.punch ?? []);
  const [photoStage, setPhotoStage] = useState<string>("all");
  const photosBy = useMemo(() => { const m = new Map<string, number>(); photos.forEach((x) => { if (x.stage_id) m.set(x.stage_id, (m.get(x.stage_id) ?? 0) + 1); }); return m; }, [photos]);
  const siteCtx = site ? { companyId: project.company_id, projectId: project.id, actor, me: site.me, canManage: true, stages: project.stages.map((s) => ({ id: s.id, name: s.name })) } : null;
  // Fotos de una etapa (o de "todas"), sin perder las demás al subir o borrar
  // stage: null = todas · "" = sin etapa · id = esa etapa
  const mergeStage = (stage: string | null) => (next: SitePhoto[]) => setPhotos((all) => {
    const keep = all.filter((x) => (stage === null ? false : stage === "" ? !!x.stage_id : x.stage_id !== stage));
    const ids = new Set(next.map((x) => x.id));
    return [...next, ...keep.filter((x) => !ids.has(x.id))].sort((a, b) => b.created_at.localeCompare(a.created_at));
  });

  const today = todayStr();
  const prog = useMemo(() => projectProgress(p, today), [p, today]);
  // C.11a: fecha de entrega prometida (si no hay, la del plan de etapas)
  const due = p.due_date ?? prog.end;
  const dueLeft = diffDays(today, due);
  const planOver = diffDays(due, prog.end);
  const m = useMemo(() => moneySummary(p), [p]);
  const counts = stageCounts(p.stages);
  const address = addresses.find((a) => a.id === p.address_id) ?? null;
  // Paso C.7: lo gastado de verdad (Gastos ligados a la obra + lo que falta pagar a subs). Si ya se pasó del estimado, la ganancia usa lo proyectado.
  const [real, setReal] = useState({ spent: costData?.spent ?? 0, projected: costData?.projected ?? 0 });
  // C.11c: la mano de obra se cuenta aparte del material y también baja la ganancia
  const profit = p.contract_amount + p.change_orders_total - effectiveCost(cost, real.projected) - (crewData ? labor : 0);
  const tco = useTranslations("co");
  // C.5: lo cobrado de las órdenes que se facturaron aparte
  const coSepPaid = invoices.filter((x) => !x.construction_payment_id).reduce((a, x) => a + Number(x.amount_paid || 0), 0);
  const whoText = (w: Who) => tc(`who.${w}`);
  const stLabel = (s: StageStatus) => t(`st.${s}`);
  const invOf = (payId: string, invId: string | null) => invoices.find((x) => x.id === invId) ?? invoices.find((x) => x.construction_payment_id === payId) ?? null;
  const hoy = useToday();
  const invLabel = (x: ProjInvoice) => { const st = invoiceStatus(x, hoy); return t("invLine", { n: x.number, st: t.has(`invSt.${st.key}`) ? t(`invSt.${st.key}`) : st.label }); };

  // ---------- Paso C.3: factura de avance ----------
  // Crea la factura (o, si ya existe en borrador, le pone al día el avance) y la abre
  async function openInvoice(r: ReturnType<typeof moneySummary>["rows"][number]) {
    const ex = invOf(r.id, r.invoice_id);
    if (ex && ex.status !== "draft") { router.push(`/dashboard/invoices/${ex.id}`); return; }
    setBusy(true);
    const { data, error } = await createClient().rpc("construction_progress_invoice", { ...invoiceArgs(p, r), p_actor: actor });
    setBusy(false);
    if (error || !data) { setToast(t("invErr")); return; }
    router.push(`/dashboard/invoices/${data as string}`);
  }

  async function persist(patch: Partial<Project>, okText?: string) {
    setBusy(true);
    const next = { ...p, ...patch };
    // Todas las etapas terminadas → proyecto terminado (y al revés)
    const allDone = next.stages.length > 0 && next.stages.every((s) => s.status === "done");
    if (patch.stages && allDone && next.status === "active") next.status = "done";
    if (patch.stages && !allDone && next.status === "done") next.status = "active";
    const row = {
      name: next.name, address_id: next.address_id, status: next.status, reference: next.reference || null, notes: next.notes || null,
      start_date: next.start_date, end_date: lastDay(next.stages, next.start_date), due_date: next.due_date, contract_amount: next.contract_amount,
      stages: next.stages, payments: next.payments,
    };
    const { error } = await createClient().from("construction_projects").update(row).eq("id", p.id);
    setBusy(false);
    if (error) { setToast(t("err.save")); return false; }
    const before = moneySummary(p).ready.map((r) => r.id);
    const after = moneySummary(next);
    const fresh = after.ready.filter((r) => !before.includes(r.id));
    setP({ ...next, end_date: row.end_date });
    setToast(fresh.length ? t("payReadyToast", { n: fresh[0].n, amount: money(fresh[0].amount) }) : okText ?? t("saved"));
    router.refresh();
    return true;
  }

  // ---------- etapa ----------
  function openStage(s: ProjectStage) {
    setPayOpen(null); setInfo(null);
    if (stageDraft?.id === s.id) { setStageDraft(null); return; }
    setStageDraft({ ...s, shift: true });
    requestAnimationFrame(() => document.getElementById("stage-editor")?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }
  async function saveStage() {
    if (!stageDraft) return;
    const d = stageDraft;
    const idx = p.stages.findIndex((s) => s.id === d.id);
    const old = p.stages[idx];
    const end = d.end < d.start ? d.start : d.end;
    const fixed: ProjectStage = {
      ...old, who: d.who, crew: d.crew.trim(), note: d.note.trim(), start: d.start, end, status: d.status,
      progress: d.status === "done" ? 100 : Math.min(100, Math.max(0, Math.round(d.progress))),
      done_at: d.status === "done" ? old.done_at ?? today : null,
    };
    if (d.status !== "done" && fixed.progress === 100) fixed.progress = 99;
    const delta = diffDays(old.end, end);
    const stages = p.stages.map((s, i) => {
      if (i === idx) return fixed;
      if (d.shift && delta !== 0 && i > idx && s.status !== "done") return { ...s, start: addDays(s.start, delta), end: addDays(s.end, delta) };
      return s;
    });
    if (await persist({ stages }, t("stageSaved"))) {
      setStageDraft(null);
      if (fixed.status === "done" && visits) createClient().rpc("construction_stage_ack", { p_project: p.id, p_stage: fixed.id }).then(() => null, () => null);
    }
  }
  // La oficina responde "¿la etapa quedó terminada?" (sí = etapa terminada y su pago listo para cobrar)
  async function answerCheck(stageId: string, done: boolean) {
    const s = p.stages.find((x) => x.id === stageId);
    if (done && s && s.status !== "done") { const ok = await persistDone(s); if (!ok) return; }
    await createClient().rpc("construction_stage_ack", { p_project: p.id, p_stage: stageId });
    setJobs((l) => l.map((j) => (j.stage_id === stageId && j.status === "completed" ? { ...j, stage_check_at: new Date().toISOString() } : j)));
    if (!done) setToast(tj("checkLater"));
  }
  async function persistDone(s: ProjectStage) {
    const stages = p.stages.map((x) => (x.id === s.id ? { ...x, status: "done" as const, progress: 100, done_at: x.done_at ?? today } : x));
    return persist({ stages }, t("stageSaved"));
  }
  async function quickDone(s: ProjectStage) {
    const stages = p.stages.map((x) => (x.id === s.id ? { ...x, status: "done" as const, progress: 100, done_at: x.done_at ?? today } : x));
    if (await persist({ stages }, t("stageSaved"))) {
      setStageDraft(null);
      if (visits) createClient().rpc("construction_stage_ack", { p_project: p.id, p_stage: s.id }).then(() => null, () => null);
    }
  }

  // ---------- datos del proyecto ----------
  function openInfo() {
    setStageDraft(null); setPayOpen(null);
    setInfo(info ? null : { name: p.name, address_id: p.address_id ?? "", start_date: p.start_date, due_date: due, contract_amount: p.contract_amount, est_cost: cost, reference: p.reference, notes: p.notes, shift: true });
  }
  async function saveInfo() {
    if (!info) return;
    if (!info.name.trim()) { setToast(t("err.name")); return; }
    const delta = diffDays(p.start_date, info.start_date);
    const stages = info.shift && delta !== 0 ? p.stages.map((s) => (s.status === "done" ? s : { ...s, start: addDays(s.start, delta), end: addDays(s.end, delta) })) : p.stages;
    // C.11a: si se recorre todo y la entrega no se tocó, la entrega también se recorre
    const dueDate = info.shift && delta !== 0 && info.due_date === due ? addDays(info.due_date, delta) : info.due_date;
    if (dueDate && dueDate < info.start_date) { setToast(t("err.dueBefore")); return; }
    const ok = await persist({ name: info.name.trim(), address_id: info.address_id || null, start_date: info.start_date, due_date: dueDate || null, contract_amount: Math.round(info.contract_amount * 100) / 100, reference: info.reference.trim(), notes: info.notes.trim(), stages });
    if (ok && canCost && info.est_cost !== cost) {
      await createClient().from("construction_project_costs").upsert({ project_id: p.id, company_id: p.company_id, est_cost: Math.round(info.est_cost * 100) / 100, updated_at: new Date().toISOString() });
      setCost(info.est_cost);
    }
    if (ok) setInfo(null);
  }
  async function remove() {
    if (!(await confirmDelete({ title: t("deleteQ", { name: p.name }), download: { filename: p.name, data: p } }))) return;
    setBusy(true);
    const { error } = await createClient().from("construction_projects").delete().eq("id", p.id);
    setBusy(false);
    if (error) { setToast(t("err.save")); return; }
    router.push("/dashboard/construction/projects");
    router.refresh();
  }

  // Dona del contrato: etapas terminadas / en curso / pendientes
  const C = 2 * Math.PI * 25;
  const tot = p.stages.length || 1;
  const seg = (n: number) => (n / tot) * C;
  const maxPay = Math.max(1, ...m.rows.map((r) => r.amount));
  const unpaid = m.rows.filter((r) => !r.paid_at);
  const fillColor = HEALTH_COLOR[prog.health];

  return (
    <section className="flex flex-col gap-4 px-4 pb-16 pt-5 sm:px-6 lg:px-7">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link prefetch={false} href={fromDash ? "/dashboard/construction/dashboard" : "/dashboard/construction/projects"} className="text-[12.5px] font-bold text-[#0f766e] hover:underline">← {fromDash ? t("backDash") : t("title")}</Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[21px] font-extrabold tracking-tight text-[#0b1f3a]">
            {p.name}
            {p.status === "active" && prog.late > 0
              ? <span className="rounded-full px-2.5 py-0.5 text-[11.5px] font-bold" style={{ background: prog.health === "very_late" ? "#fff1f2" : "#fff7ed", color: prog.health === "very_late" ? "#be123c" : "#c2410c" }}>{t("lateDays", { n: prog.late })}</span>
              : <span className="rounded-full px-2.5 py-0.5 text-[11.5px] font-bold" style={{ background: STATUS_PILL[p.status][0], color: STATUS_PILL[p.status][1] }}>{p.status === "active" ? t("onTime") : t(`ps.${p.status}`)}</span>}
          </h1>
          <p className="mt-0.5 text-[13px] text-[#5b6b80]">
            {[p.customer_name, addrText(address), projectCode(p.number), p.reference ? `PO ${p.reference}` : null, `${shortDay(p.start_date)} → ${shortDay(due)}`].filter(Boolean).join(" · ")}
            {quote && <> · <Link prefetch={false} href={`/dashboard/quotes/${quote.id}`} className="font-bold text-[#0f766e] hover:underline">{t("fromQuote", { n: quote.number })}</Link></>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-40"><SelectMenu value={p.status} onChange={(v) => persist({ status: v as ProjectStatus })} ariaLabel={t("status")}
            options={PROJECT_STATUS.map((s) => ({ value: s, label: t(`ps.${s}`) }))} /></div>
          {site && <button type="button" className={btn} onClick={() => document.getElementById("photos")?.scrollIntoView({ behavior: "smooth", block: "start" })}><Icon d={PHOTO_ICON} />{ts("photosN", { n: photos.length })}</button>}
          {site && <Link prefetch={false} href={`/dashboard/construction/diary?project=${p.id}`} className={btn}><Icon d="M5 4h11l3 3v13H5zM9 9h6M9 13h6M9 17h3" />{ts("diaryTitle")}</Link>}
          {(() => {
            const cur = p.stages.find((x) => x.status === "run" || x.status === "stop") ?? p.stages.find((x) => x.status !== "done");
            return cur ? <Link prefetch={false} href={newJobHref({ project: p.id, stage: cur.id })} className={btnPri}><Icon d={CAL_ICON} />{tj("scheduleCurrent")}</Link> : null;
          })()}
          <button type="button" className={btn} onClick={openInfo}><Icon d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />{t("editInfo")}</button>
        </div>
      </div>

      {/* Datos del proyecto (se editan aquí mismo, sin ventana flotante). C.11a: fechas y dinero en una línea, cajas cortas */}
      {info && (
        <div className={`${card} flex flex-col gap-4 border-[#14a39a] p-4 sm:p-5`}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("name")}</span>
              <input className={fld} value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} /></label>
            <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("jobAddress")}</span>
              <SelectMenu value={info.address_id} onChange={(v) => setInfo({ ...info, address_id: v })} ariaLabel={t("jobAddress")} placeholder={t("noAddressShort")}
                options={addresses.map((a) => ({ value: a.id, label: `${a.label ? `${a.label} · ` : ""}${addrText(a)}` }))} /></div>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:flex lg:flex-wrap lg:items-start">
            <div className="min-w-0 lg:w-[11.5rem]"><span className={`${lbl} mb-1 block`}>{t("start")}</span>
              <DatePicker value={info.start_date} onChange={(v) => setInfo({ ...info, start_date: v })} />
              {info.start_date !== p.start_date && (
                <label className="mt-1.5 flex items-center gap-2 text-[12px] text-[#5b6b80]"><input type="checkbox" className="accent-[#0f766e]" checked={info.shift} onChange={(e) => setInfo({ ...info, shift: e.target.checked })} />{t("shiftAll")}</label>
              )}
            </div>
            <div className="min-w-0 lg:w-[11.5rem]"><span className={`${lbl} mb-1 block`}>{t("dueDate")}</span>
              <DatePicker value={info.due_date} minDate={info.start_date} onChange={(v) => setInfo({ ...info, due_date: v })} />
              {info.due_date && info.due_date < prog.end && <span className="mt-1 block text-[11.5px] font-semibold text-[#c2410c]">{t("planEndsAfter", { d: shortDay(prog.end) })}</span>}
            </div>
            <div className="min-w-0 lg:w-[11rem]"><span className={`${lbl} mb-1 block`}>{t("contract")}</span>
              <MoneyInput value={info.contract_amount} onChange={(n) => setInfo({ ...info, contract_amount: n })} ariaLabel={t("contract")} left className="!text-[16px] !font-extrabold" /></div>
            {canCost && <div className="min-w-0 lg:w-[12rem]"><span className={`${lbl} mb-1 block`}>{t("estCost")} <span className="font-medium text-[#94a3b8]">· {t("onlyYou")}</span></span>
              <MoneyInput value={info.est_cost} onChange={(n) => setInfo({ ...info, est_cost: n })} ariaLabel={t("estCost")} left className="!text-[16px] !font-extrabold" />
              <span className="mt-1 block text-[11.5px] text-[#94a3b8]">{t("estCostHint")}</span></div>}
          </div>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("reference")}</span>
              <input className={fld} value={info.reference} onChange={(e) => setInfo({ ...info, reference: e.target.value })} /></label>
            <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("notes")}</span>
              <textarea rows={1} className={`${fld} h-auto min-h-10 py-2`} value={info.notes} onChange={(e) => setInfo({ ...info, notes: e.target.value })} /></label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canDelete && <button type="button" onClick={remove} disabled={busy} className="mr-auto text-[12.5px] font-semibold text-slate-400 transition-colors hover:text-[#be123c]">{t("delete")}</button>}
            <button type="button" className={`${btn} ${canDelete ? "" : "ml-auto"}`} onClick={() => setInfo(null)}>{t("cancel")}</button>
            <button type="button" className={btnPri} disabled={busy} onClick={saveInfo}>{busy ? t("saving") : t("save")}</button>
          </div>
        </div>
      )}

      {/* Avance total */}
      <div className={`${card} px-5 py-4`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("totalProgress")} · {prog.actual}%</h2>
          <span className="text-[12.5px] text-[#5b6b80]">
            {prog.started ? t("dayOf", { n: prog.dayN, total: prog.totalDays }) : t("startsOn", { d: shortDay(p.start_date) })}
            {prog.started && p.status === "active" && <> · {t("plannedToday")} <b className="text-[#0b1f3a]">{prog.planned}%</b></>}
            {p.status === "active" && prog.late > 0 && <> · <b style={{ color: prog.health === "very_late" ? "#be123c" : "#c2410c" }}>{t("lateDays", { n: prog.late })}</b></>}
            {/* C.11a: entrega prometida */}
            {p.status === "active" && <> · {t("dueOn", { d: shortDay(due) })} {dueLeft < 0
              ? <b className="text-[#be123c]">{t("duePassed", { n: -dueLeft })}</b>
              : <b className={dueLeft <= 3 ? "text-[#c2410c]" : "text-[#0b1f3a]"}>{t("dueLeft", { n: dueLeft })}</b>}</>}
            {p.status === "active" && planOver > 0 && <> · <b className="text-[#c2410c]">{t("planOver", { n: planOver })}</b></>}
          </span>
        </div>
        <div className="relative mt-3 h-4 overflow-hidden rounded-full bg-[#edf1f3]">
          <div className="h-4 rounded-full transition-[width] duration-700 ease-out" style={{ width: `${prog.actual}%`, background: fillColor }} />
          {prog.started && p.status === "active" && <span className="absolute -top-0.5 h-5 w-0.5 bg-[#0b1f3a]" style={{ left: `${Math.min(99.5, prog.planned)}%` }} title={t("whereToday")} />}
        </div>
        <div className="mt-1.5 grid text-center text-[10.5px] font-bold" style={{ gridTemplateColumns: `repeat(${Math.max(1, p.stages.length)},minmax(0,1fr))` }}>
          {p.stages.map((s, i) => <button key={s.id} type="button" onClick={() => openStage(s)} title={s.name} style={{ color: ST_COLOR[s.status].bar === "#cbd5e1" ? "#94a3b8" : ST_COLOR[s.status].bar }} className="hover:underline">{i + 1}</button>)}
        </div>
        <div className="mt-2 flex flex-wrap gap-4 text-[12px] text-[#5b6b80]">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[#059669]" />{t("legOk")}</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[#f59e0b]" />{t("legLate")}</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[#e11d48]" />{t("legVeryLate")}</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-0.5 bg-[#0b1f3a]" />{t("whereToday")}</span>
        </div>
      </div>

      {/* Dinero */}
      <div className="grid gap-3.5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className={`grid gap-3.5 ${canCost ? "sm:grid-cols-2" : ""}`}>
          <button type="button" onClick={openInfo} className={`${card} p-4 text-left transition hover:-translate-y-0.5 hover:border-[#b9e3da] hover:shadow-[0_12px_28px_rgba(15,40,60,0.08)]`}>
            <div className={lbl}>{p.change_orders_total ? tco("currentContract") : t("contract")}</div>
            <div className="mt-0.5 text-[20px] font-extrabold text-[#0b1f3a]">{money(m.current)}</div>
            {p.change_orders_total !== 0 && <div className="mt-0.5 text-[11.5px] text-[#5b6b80]">{tco("contractSplit", { a: money(p.contract_amount), b: money(p.change_orders_total) })}</div>}
            <div className="mt-2.5 flex items-center gap-3">
              <svg viewBox="0 0 64 64" width="60" height="60" aria-hidden="true">
                <circle cx="32" cy="32" r="25" fill="none" stroke="#eef2f4" strokeWidth="9" />
                <circle cx="32" cy="32" r="25" fill="none" stroke="#059669" strokeWidth="9" strokeDasharray={`${seg(counts.done)} ${C}`} transform="rotate(-90 32 32)" />
                <circle cx="32" cy="32" r="25" fill="none" stroke="#14a39a" strokeWidth="9" strokeDasharray={`${seg(counts.run + counts.stop)} ${C}`} strokeDashoffset={-seg(counts.done)} transform="rotate(-90 32 32)" />
                <text x="32" y="36" textAnchor="middle" fontSize="12" fontWeight="800" fill="#0b1f3a">{Math.round((counts.done / tot) * 100)}%</text>
              </svg>
              <div className="text-[11.5px] leading-relaxed text-[#3b4c63]">
                <div><b className="text-[#059669]">●</b> {t("cDone", { n: counts.done })}</div>
                <div><b className="text-[#14a39a]">●</b> {t("cRun", { n: counts.run + counts.stop })}</div>
                <div><b className="text-[#cbd5e1]">●</b> {t("cWait", { n: counts.wait })}</div>
              </div>
            </div>
          </button>
          {canCost && (
            <button type="button" onClick={openInfo} className={`${card} p-4 text-left transition hover:-translate-y-0.5 hover:border-[#b9e3da] hover:shadow-[0_12px_28px_rgba(15,40,60,0.08)]`}>
              <div className={lbl}>{t("profitTitle")} <span className="font-medium text-[#94a3b8]">· {t("onlyYou")}</span></div>
              <div className="mt-0.5 text-[20px] font-extrabold" style={{ color: profit >= 0 ? "#047857" : "#be123c" }}>{money(profit)}{m.current > 0 && <span className="ml-1.5 text-[13px] font-bold">· {Math.round((profit / m.current) * 100)}%</span>}</div>
              <div className="mt-3 flex flex-col gap-1.5 text-[12.5px] text-[#3b4c63]">
                <span className="flex justify-between"><span>{p.change_orders_total ? tco("currentContract") : t("contract")}</span><b className="text-[#0b1f3a]">{money(m.current)}</b></span>
                <span className="flex justify-between"><span>{t("estCost")}</span><b className="text-[#be123c]">{money(cost)}</b></span>
                {costData && <span className="flex justify-between"><span>{t("spentSoFar")}</span><b className="text-[#be123c]">{money(real.spent)}</b></span>}
                {costData && real.projected > real.spent && <span className="flex justify-between"><span>{t("projectedCost")}</span><b className="text-[#be123c]">{money(real.projected)}</b></span>}
                {crewData && labor > 0 && <span className="flex justify-between"><span>{t("laborCost")}</span><b className="text-[#be123c]">{money(labor)}</b></span>}
                {costData && real.projected > cost && cost > 0 && <span className="text-[11.5px] font-semibold text-[#be123c]">{t("overEstimate", { amount: money(real.projected - cost) })}</span>}
                {cost === 0 && real.projected === 0 && <span className="text-[11.5px] text-[#94a3b8]">{t("addCostHint")}</span>}
              </div>
            </button>
          )}
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className={`${card} p-4`}>
            <div className={lbl}>{t("collected")}</div>
            <div className="mt-0.5 text-[20px] font-extrabold text-[#0b1f3a]">{money(m.collected + coSepPaid)}</div>
            <div className="mt-2.5 flex h-[68px] items-end gap-2">
              {m.rows.map((r) => (
                <button key={r.id} type="button" onClick={() => { setPayOpen(r.id); setStageDraft(null); document.getElementById("payments")?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }}
                  className="flex flex-1 flex-col items-center gap-1" title={`${t("payN", { n: r.n })} · ${money(r.amount)}`}>
                  <span className="w-full max-w-[22px] rounded-md" style={{ height: r.paid_at ? Math.max(8, (r.amount / maxPay) * 52) : 6, background: r.paid_at ? "#059669" : "#cbd5e1" }} />
                  <span className="text-[10px] text-[#94a3b8]">{r.paid_at ? tinyDay(r.paid_at.slice(0, 10)) : `#${r.n}`}</span>
                </button>
              ))}
            </div>
            <div className="mt-1.5 text-[11.5px] text-[#5b6b80]">{m.collected + coSepPaid > 0 ? t("collectedOf", { pct: Math.round(((m.collected + coSepPaid) / Math.max(1, m.current)) * 100) }) : t("nothingCollected")}</div>
          </div>
          <div className={`${card} p-4`}>
            <div className={lbl}>{t("balance")}</div>
            <div className="mt-0.5 text-[20px] font-extrabold text-[#0b1f3a]">{money(Math.max(0, m.balance + m.separate - coSepPaid))}</div>
            <div className="mt-2.5 flex flex-col gap-2 text-[11.5px]">
              {unpaid.slice(0, 4).map((r) => (
                <button key={r.id} type="button" className="text-left" onClick={() => { setPayOpen(r.id); setStageDraft(null); document.getElementById("payments")?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }}>
                  <div className="flex justify-between text-[#3b4c63]"><span>{t("payN", { n: r.n })}{r.state === "ready" ? ` · ${t("readyShort")}` : ""}</span><b className="text-[#0b1f3a]">{money(r.amount)}</b></div>
                  <div className="mt-1 h-1.5 rounded-full bg-[#edf1f3]"><div className="h-1.5 rounded-full" style={{ width: `${Math.round((r.amount / Math.max(1, m.current)) * 100)}%`, background: r.state === "ready" ? "#0f766e" : "#94a3b8" }} /></div>
                </button>
              ))}
              {unpaid.length === 0 && <span className="text-[#047857]">{t("allPaid")}</span>}
            </div>
          </div>
        </div>
      </div>

      {/* Etapas */}
      <div id="stages" className={`${card} scroll-mt-4 px-4 py-4 sm:px-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("stages")}</h2>
          <span className="flex flex-wrap items-center gap-3.5 text-[12px] text-[#5b6b80]">
            {STAGE_STATUS.slice().reverse().map((s) => <span key={s} className="flex items-center gap-1.5"><StageIcon s={s} size={18} />{stLabel(s)}</span>)}
          </span>
        </div>
        {/* Paso C.10: terminó una visita → la oficina confirma si la etapa quedó terminada */}
        {(() => {
          const pend = pendingChecks(jobs, new Set(p.stages.filter((x) => x.status === "done").map((x) => x.id)));
          const stageIds = Array.from(new Set(pend.map((j) => j.stage_id as string)));
          if (!stageIds.length) return null;
          return (
            <div className="mt-3 flex flex-col gap-2">
              {stageIds.map((sid) => {
                const i = p.stages.findIndex((x) => x.id === sid); const s = p.stages[i]; if (!s) return null;
                const js = pend.filter((j) => j.stage_id === sid);
                return (
                  <div key={sid} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#fde2c3] bg-[#fffaf3] px-3.5 py-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[#ea580c]/12 text-[#c2410c]"><Icon d="M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11" /></span>
                    <span className="min-w-0 flex-1 text-[13px] text-[#0b1f3a]">
                      <b className="block">{tj("checkQ", { n: i + 1, name: s.name })}</b>
                      <span className="block text-[12px] text-[#5b6b80]">{tj("checkSub", { jobs: js.map((j) => `#${j.number}`).join(", "), who: Array.from(new Set(js.flatMap((j) => j.techs))).join(", ") || "—" })}</span>
                    </span>
                    <button type="button" className={btn} disabled={busy} onClick={() => answerCheck(sid, false)}>{tj("notYet")}</button>
                    <button type="button" className={btnPri} disabled={busy} onClick={() => answerCheck(sid, true)}><Icon d="m5 12 5 5 9-10" />{tj("yesDone")}</button>
                  </div>
                );
              })}
            </div>
          );
        })()}
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {p.stages.map((s, i) => {
            const c = ST_COLOR[s.status]; const on = stageDraft?.id === s.id;
            const late = s.status !== "done" && s.end < today;
            return (
              <div key={s.id} role="button" tabIndex={0} onClick={() => openStage(s)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openStage(s); } }}
                className={`flex cursor-pointer flex-col gap-2 rounded-2xl border px-3.5 py-3 text-left transition hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(15,40,60,0.08)] ${on ? "ring-2 ring-[#14a39a]" : ""}`}
                style={{ borderColor: c.ring, background: c.bg }}>
                <div className="flex items-center gap-2.5">
                  <StageIcon s={s.status} />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase text-[#5b6b80]">{t("stageN", { n: i + 1 })} · {s.progress}%</div>
                    <div className="truncate text-[13.5px] font-bold leading-tight text-[#0b1f3a]">{s.name}</div>
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-[#edf1f3]"><div className="h-1.5 rounded-full transition-[width] duration-500" style={{ width: `${s.progress}%`, background: c.bar }} /></div>
                <div className="flex items-center justify-between gap-2 text-[11.5px] font-semibold">
                  <span className="truncate opacity-70" style={{ color: WHO_STYLE[s.who].color }}>{s.crew || whoText(s.who)}</span>
                  {site && (photosBy.get(s.id) ?? 0) > 0 && <span className="flex shrink-0 items-center gap-1 text-[#5b6b80]"><Icon d={PHOTO_ICON} className="h-3.5 w-3.5" />{ts("nPhotos", { n: photosBy.get(s.id) ?? 0 })}</span>}
                </div>
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-[#5b6b80]">{tinyDay(s.start)} → {tinyDay(s.end)}</span>
                  {s.status === "stop" ? <span className="font-bold text-[#ea580c]">{t("st.stop")}</span> : late ? <span className="font-bold text-[#c2410c]">{t("pastDue")}</span> : s.status === "done" && s.done_at ? <span className="font-bold text-[#047857]">✓ {tinyDay(s.done_at)}</span> : null}
                </div>
                {/* Paso C.10d: agendar desde la misma tarjeta (sin abrir la etapa) */}
                {(() => {
                  const vs = jobsBy.get(s.id) ?? []; const nx = vs.find((j) => j.status !== "completed" && j.starts_at);
                  return (
                    <div className="flex items-center gap-2 border-t border-[#eef2f4] pt-2 text-[11.5px] font-semibold text-[#5b6b80]">
                      <Icon d={CAL_ICON} className="h-3.5 w-3.5 shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{vs.length === 0 ? tj("noVisitsShort") : nx ? tj("nextVisit", { d: visitWhen(nx.starts_at) }) : tj("nVisits", { n: vs.length })}</span>
                      {s.status !== "done" && <Link prefetch={false} href={newJobHref({ project: p.id, stage: s.id })} onClick={(e) => e.stopPropagation()}
                        className="shrink-0 rounded-[8px] border border-[#14a39a] px-2 py-0.5 font-bold text-[#0f766e] transition-colors hover:bg-[#e9f7f4]">{tj("scheduleShort")}</Link>}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>

        {/* Editor de la etapa: abajo de las tarjetas */}
        {stageDraft && (() => {
          const i = p.stages.findIndex((s) => s.id === stageDraft.id);
          const d = stageDraft; const set = (x: Partial<StageDraft>) => setStageDraft({ ...d, ...x });
          const old = p.stages[i];
          const dirty = JSON.stringify({ ...old, shift: true }) !== JSON.stringify({ ...d, shift: true });
          return (
            <div id="stage-editor" className="mt-4 rounded-2xl border-2 border-[#14a39a] bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2.5"><StageIcon s={d.status} /><div>
                  <div className="text-[11px] font-bold uppercase text-[#5b6b80]">{t("stageN", { n: i + 1 })} · {t("weightOf", { n: old.weight })}</div>
                  <div className="text-[15px] font-bold text-[#0b1f3a]">{d.name}</div></div></div>
                <button type="button" aria-label={t("close")} onClick={() => setStageDraft(null)} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:rotate-90 hover:bg-[#fff1f2] hover:text-[#be123c]"><Icon d="M6 6l12 12M18 6 6 18" /></button>
              </div>
              {(old.includes || old.excludes) && (
                <div className="mt-3 grid gap-2 text-[12.5px] sm:grid-cols-2">
                  {old.includes && <p className="rounded-xl bg-[#f6fbfa] px-3 py-2 text-[#3b4c63]"><b className="text-[#047857]">{tc("col.includes")}:</b> {old.includes}</p>}
                  {old.excludes && <p className="rounded-xl bg-[#f8fafb] px-3 py-2 text-[#3b4c63]"><b className="text-[#be123c]">{tc("col.excludes")}:</b> {old.excludes}</p>}
                </div>
              )}
              <div className="mt-4"><span className={`${lbl} mb-2 block`}>{t("stageStatus")}</span>
                <StatusChoice value={d.status} label={stLabel} onChange={(s) => set({ status: s, progress: s === "done" ? 100 : s === "wait" && d.progress === 100 ? 0 : d.status === "done" ? 90 : d.progress })} /></div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("progress")}</span>
                  <div className="flex items-center gap-2">
                    <input type="range" min={0} max={100} step={5} value={d.progress} disabled={d.status === "done"} onChange={(e) => set({ progress: Number(e.target.value), status: d.status === "wait" && Number(e.target.value) > 0 ? "run" : d.status })} className="min-w-0 flex-1 accent-[#0f766e]" aria-label={t("progress")} />
                    <div className="w-20 shrink-0"><NumInput value={d.progress} max={100} onChange={(n) => set({ progress: Math.round(n), status: d.status === "wait" && n > 0 ? "run" : d.status })} suffix="%" ariaLabel={t("progress")} /></div>
                  </div></div>
                <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{tc("col.who")}</span><WhoPicker value={d.who} onChange={(w) => set({ who: w })} label={whoText} /></div>
                <label className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("crew")}</span>
                  <input className={fld} value={d.crew} placeholder={t("crewPh")} onChange={(e) => set({ crew: e.target.value })} style={{ color: d.crew ? WHO_STYLE[d.who].color : undefined }} /></label>
                <div className="grid min-w-0 grid-cols-2 gap-2">
                  <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("from")}</span><DatePicker value={d.start} onChange={(v) => set({ start: v, end: v > d.end ? v : d.end })} /></div>
                  <div className="min-w-0"><span className={`${lbl} mb-1 block`}>{t("to")}</span><DatePicker value={d.end} minDate={d.start} onChange={(v) => set({ end: v })} /></div>
                </div>
              </div>
              {d.end !== old.end && i < p.stages.length - 1 && (
                <label className="mt-2 flex items-center gap-2 text-[12.5px] text-[#5b6b80]"><input type="checkbox" className="accent-[#0f766e]" checked={d.shift} onChange={(e) => set({ shift: e.target.checked })} />{t("shiftNext", { n: Math.abs(diffDays(old.end, d.end)), dir: diffDays(old.end, d.end) > 0 ? t("later") : t("earlier") })}</label>
              )}
              {/* Paso C.7b: si esta etapa la hace un subcontratista, desde aquí mismo se agrega o se abre (solo dueño/manager) */}
              {canCost && costData && d.who === "sub" && (() => {
                const mine = costData.subs.filter((x) => x.stage_ids.includes(d.id));
                return (
                  <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#e3e9ec] bg-[#f8fafb] px-3 py-2.5 text-[12.5px]">
                    <span className="font-semibold text-[#5b6b80]">{mine.length ? t("subsOfStage") : t("noSubOfStage")}</span>
                    {mine.map((x) => (
                      <button key={x.id} type="button" onClick={() => window.dispatchEvent(new CustomEvent("bp:openSub", { detail: { id: x.id } }))}
                        className="rounded-[10px] border-[1.5px] border-[#14a39a] px-2.5 py-[3px] font-bold text-[#0f766e] hover:bg-[#e9f7f4]">{x.name}</button>
                    ))}
                    {/* Paso C.7b: escoger de tu lista (por oficio) o crear uno nuevo */}
                    <div className="ml-auto w-full sm:w-72">
                      <SearchSelect value="" placeholder={t("pickSubStage")} ariaLabel={t("addSubStage")}
                        options={[{ value: "__new", label: `+ ${t("addSubStage")}` }, ...costData.vendors.filter((v) => !mine.some((x) => x.vendor_id === v.id)).map((v) => ({ value: v.id, label: v.name, hint: v.trade ? tcc.has(`trades.${v.trade}`) ? tcc(`trades.${v.trade}`) : v.trade : "", search: v.trade ? (tcc.has(`trades.${v.trade}`) ? tcc(`trades.${v.trade}`) : v.trade) : "" }))]}
                        onChange={(v) => window.dispatchEvent(new CustomEvent("bp:openSub", { detail: v === "__new" ? { stage: d.id } : { stage: d.id, vendor: v } }))} />
                    </div>
                  </div>
                );
              })()}
              {/* Paso C.11b: material de esta etapa (solo dueño/manager) */}
              {canCost && matData && (
                <StageMaterials project={p} stageId={d.id} stageName={old.name} mats={mats} setMats={setMats} items={matData.items} warehouses={matData.warehouses}
                  estCost={cost} actor={actor} onToast={setToast} />
              )}
              {/* Paso C.11c: gente de esta etapa → mano de obra (solo dueño/manager) */}
              {canCost && crewData && (
                <StageCrewBox project={p} stageId={d.id} crew={crew} setCrew={setCrew} hours={hrs} options={crewData.options} actor={actor} onToast={setToast} />
              )}
              {/* Paso C.10: visitas agendadas de esta etapa */}
              {visits && (
                <div className="mt-4">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className={lbl}>{tj("stageVisits")}</span>
                    <Link prefetch={false} href={newJobHref({ project: p.id, stage: d.id })} className={btnPri}><Icon d={CAL_ICON} />{tj("schedule")}</Link>
                  </div>
                  <LinkedVisits jobs={jobsBy.get(d.id) ?? []} empty={tj("noVisits")} />
                </div>
              )}
              {/* Paso C.8: fotos de esta etapa */}
              {siteCtx && (
                <div className="mt-4"><span className={`${lbl} mb-2 block`}>{ts("stagePhotos")}</span>
                  <SitePhotoGrid ctx={siteCtx} items={photos.filter((x) => x.stage_id === d.id)} onItems={mergeStage(d.id)} defaults={{ stageId: d.id }} size={72} max={11} onToast={setToast} /></div>
              )}
              <label className="mt-4 block"><span className={`${lbl} mb-1 block`}>{d.status === "stop" ? t("stopWhy") : t("stageNote")}</span>
                <textarea rows={2} className={`${fld} h-auto py-2`} value={d.note} placeholder={d.status === "stop" ? t("stopWhyPh") : ""} onChange={(e) => set({ note: e.target.value })} /></label>
              <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                {old.status !== "done" && d.status !== "done" && <button type="button" className={`${btn} mr-auto`} disabled={busy} onClick={() => quickDone(old)}><Icon d="m5 12 5 5 9-10" />{t("markDone")}</button>}
                <button type="button" className={btn} onClick={() => setStageDraft(null)}>{t("close")}</button>
                <button type="button" className={btnPri} disabled={busy || !dirty} onClick={saveStage}>{busy ? t("saving") : t("saveStage")}</button>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Pagos del contrato */}
      <div id="payments" className={`${card} px-4 py-4 sm:px-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("payments")}</h2>
            <p className="text-[12px] text-[#5b6b80]">{t("payTapHint")}</p>
          </div>
          {(() => {
            // Botón directo: el primer pago listo para cobrar (crea su factura o abre la que ya tiene)
            const r = m.rows.find((x) => x.state === "ready");
            if (!r) return <span className="text-[12px] text-[#5b6b80]">{t("payRule")}</span>;
            const x = invOf(r.id, r.invoice_id);
            return (
              <button type="button" disabled={busy} onClick={() => { setPayOpen(r.id); setStageDraft(null); openInvoice(r); }} className={btnPri}>
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h4" /></svg>
                {busy ? t("invCreating") : x ? t("topOpen", { n: r.n }) : t("topCreate", { n: r.n })}
              </button>
            );
          })()}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {m.rows.map((r) => {
            const sty = r.state === "paid" ? { b: "#059669", bg: "#f6fdf9", ib: "#059669", col: "#047857" } : r.state === "ready" ? { b: "#14a39a", bg: "#f3fbf8", ib: "#0f766e", col: "#0b1f3a" } : { b: "#e3e9ec", bg: "#f8fafb", ib: "#cbd5e1", col: "#94a3b8" };
            const on = payOpen === r.id;
            const range = r.stageIdx == null ? "" : r.stageFrom === r.stageTo ? `${r.stageTo + 1}` : `${r.stageFrom + 1}–${r.stageTo + 1}`;
            return (
              <button key={r.id} type="button" onClick={() => { setPayOpen(on ? null : r.id); setStageDraft(null); }}
                className={`flex flex-col gap-1.5 rounded-2xl border-2 p-3.5 text-left transition hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(15,40,60,0.08)] ${on ? "ring-2 ring-[#14a39a]/40" : ""}`}
                style={{ borderColor: sty.b, background: sty.bg }}>
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-extrabold uppercase text-[#5b6b80]">{t("payN", { n: r.n })} · {r.percent}%</span>
                  <span className="flex h-6 w-6 items-center justify-center rounded-full text-white" style={{ background: sty.ib }}>
                    <Icon className="h-3.5 w-3.5" d={r.state === "paid" ? "m5 12 5 5 9-10" : r.state === "ready" ? "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" : "M12 7v5l3 2"} />
                  </span>
                </div>
                <div className="text-[19px] font-extrabold" style={{ color: sty.col }}>{money(r.amount)}</div>
                {r.co_amount > 0 && <div className="text-[11.5px] font-semibold text-[#b45309]">{tco("payIncludes", { a: money(r.co_amount), n: r.co.map((c) => c.number).join(", ") })}</div>}
                <div className="text-[12px] font-bold" style={{ color: r.state === "paid" ? "#047857" : r.state === "ready" ? "#0f766e" : "#94a3b8" }}>
                  {r.state === "paid" ? t("paidOn", { d: shortDay(r.paid_at!.slice(0, 10)) }) : r.state === "ready" ? (r.stageIdx == null ? t("readySign") : t("readyStages", { r: range })) : t("missingN", { n: r.missing.length })}
                </div>
                <div className="text-[11.5px] text-[#5b6b80]">{t("released")}: {r.stageIdx == null ? tc("paySign") : tc("payAfter", { n: r.stageIdx + 1, name: p.stages[r.stageIdx]?.name ?? "" })}</div>
                {(() => { const x = invOf(r.id, r.invoice_id); return x ? <div className="truncate text-[11.5px] font-semibold" style={{ color: r.state === "paid" ? "#047857" : "#0f766e" }}>{invLabel(x)}</div> : null; })()}
              </button>
            );
          })}
        </div>
        <div className="mt-2.5 flex items-center justify-between rounded-xl bg-[#f6f9fa] px-3 py-2 text-[12.5px]">
          <span className="font-semibold text-[#5b6b80]">{t("payTotal", { pct: Math.round(m.rows.reduce((a, r) => a + r.percent, 0) * 100) / 100 })}</span>
          <b className="text-[#0b1f3a]">{money(m.rows.reduce((a, r) => a + r.amount, 0))}</b>
        </div>
        {payOpen && (() => {
          const r = m.rows.find((x) => x.id === payOpen); if (!r) return null;
          const list = r.stageIdx == null ? [] : p.stages.slice(r.stageFrom, r.stageTo + 1);
          return (
            <div className="mt-4 rounded-2xl border border-[#dfe7ee] bg-[#fbfdfd] p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-[14px] font-bold text-[#0b1f3a]">{t("payN", { n: r.n })} · {money(r.amount)}</h3>
                <span className="text-[12px] text-[#5b6b80]">{r.state === "ready" ? t("readyNext") : r.state === "paid" ? t("paidOn", { d: shortDay(r.paid_at!.slice(0, 10)) }) : t("whenDone")}</span>
              </div>
              {(() => {
                const x = invOf(r.id, r.invoice_id);
                const bal = x ? Math.round((Number(x.total) - Number(x.amount_paid) - Number(x.written_off)) * 100) / 100 : 0;
                if (!x && r.state === "paid") return null;
                return (
                  <div className={`mt-3 flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2.5 ${r.state === "wait" && !x ? "border-[#e3e9ec] bg-white" : "border-[#bfe6d6] bg-[#f3fbf8]"}`}>
                    <div className="min-w-0 flex-1 text-[12.5px] text-[#3b4c63]">
                      {x ? <><b className="text-[#0b1f3a]">{invLabel(x)}</b>{bal > 0 && x.status !== "draft" ? <span> · {t("invBal", { a: money(bal) })}</span> : null}</>
                        : r.state === "ready" ? t("invNote") : t("earlyNote")}
                    </div>
                    <button type="button" disabled={busy} onClick={() => openInvoice(r)}
                      className={`${x || r.state === "ready" ? btnPri : btn} whitespace-nowrap`}>
                      {busy ? t("invCreating") : x ? t("invOpen", { n: x.number }) : r.state === "ready" ? `${t("invCreate")} · ${money(r.amount)}` : t("invEarly")}
                    </button>
                  </div>
                );
              })()}
              {list.length === 0
                ? <p className="mt-2 text-[12.5px] text-[#5b6b80]">{t("signPayText")}</p>
                : <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                    {list.map((s) => {
                      const i = p.stages.findIndex((x) => x.id === s.id);
                      return (
                        <button key={s.id} type="button" onClick={() => openStage(s)} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-[#e9f7f4]">
                          <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border-2 ${s.status === "done" ? "border-[#059669] bg-[#059669]" : "border-[#cbd5e1] bg-white"}`}>
                            {s.status === "done" && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[#0b1f3a]">{i + 1}. {s.name}</span>
                          <span className="shrink-0 text-[11.5px] font-bold text-[#5b6b80]">{s.progress}%</span>
                        </button>
                      );
                    })}
                  </div>}
            </div>
          );
        })()}
      </div>

      {/* Paso C.5: órdenes de cambio */}
      <div id="change-orders" className={`${card} px-4 py-4 sm:px-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-[#0b1f3a]">{tco("sectionTitle")}</h2>
            <p className="text-[12px] text-[#5b6b80]">{tco("onlySigned")}</p>
          </div>
          <Link prefetch={false} href={`/dashboard/construction/projects/${p.id}/change-orders/new`} className={btnPri}><Icon d="M12 5v14M5 12h14" />{tco("new")}</Link>
        </div>
        {changeOrders.length === 0 ? <p className="mt-3 rounded-xl bg-[#f6f9fa] px-3 py-3 text-[12.5px] text-[#5b6b80]">{tco("emptyProject")}</p> : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {changeOrders.map((x) => {
              const st = coState(x.status);
              const ap = p.change_orders.find((c) => c.doc === x.id);
              return (
                <Link prefetch={false} key={x.id} href={`/dashboard/construction/projects/${p.id}/change-orders/${x.id}`}
                  className="flex flex-col gap-1.5 rounded-2xl border border-[#e3e9ec] bg-white p-3.5 transition hover:-translate-y-0.5 hover:border-[#b9e3da] hover:shadow-[0_12px_28px_rgba(15,40,60,0.08)]">
                  <div className="flex items-center justify-between gap-2"><span className="text-[12px] font-extrabold text-[#5b6b80]">{x.number}</span><OutlineTag tone={CO_STATE_TONE[st]}>{tco(`state.${st}`)}</OutlineTag></div>
                  <div className="truncate text-[13.5px] font-bold text-[#0b1f3a]">{x.title || "—"}</div>
                  <div className="flex items-baseline justify-between gap-2"><b className="text-[17px] tabular-nums text-[#0b1f3a]">{money(x.total)}</b>
                    {ap && <span className="text-[11.5px] font-semibold text-[#0f766e]">{tco(`applied.${ap.billing === "separate" ? "separate" : ap.billing === "spread" ? "spread" : "next"}`)}{ap.days > 0 ? ` · +${ap.days}d` : ""}</span>}</div>
                </Link>
              );
            })}
          </div>
        )}
        {p.change_orders_total !== 0 && (
          <div className="mt-2.5 flex items-center justify-between rounded-xl bg-[#f6f9fa] px-3 py-2 text-[12.5px]">
            <span className="font-semibold text-[#5b6b80]">{tco("signedTotal")}</span><b className="text-[#0b1f3a]">+{money(p.change_orders_total)}</b>
          </div>
        )}
      </div>

      {/* Paso M.0b: permisos e inspecciones de la obra */}
      <PermitCard companyId={p.company_id} projectId={p.id} seeMoney={canCost} stageName={(id) => p.stages.find((s) => s.id === id)?.name ?? ""} onToast={(m) => setToast(m)} />

      {/* Paso C.8: quejas del cliente y punch list */}
      {siteCtx && <PunchList ctx={siteCtx} items={punch} onItems={setPunch} onToast={setToast} />}

      {/* Paso C.8: fotos por etapa */}
      {siteCtx && (() => {
        const shown = photoStage === "all" ? photos : photoStage === "none" ? photos.filter((x) => !x.stage_id) : photos.filter((x) => x.stage_id === photoStage);
        const noStage = photos.filter((x) => !x.stage_id).length;
        const chip = (key: string, label: string, n: number) => (
          <button key={key} type="button" onClick={() => setPhotoStage(key)}
            className={`whitespace-nowrap rounded-[10px] border-[1.5px] px-2.5 py-[3px] text-[12px] font-bold transition-colors ${photoStage === key ? "border-[#14a39a] bg-[#e9f7f4] text-[#0f766e]" : "border-[#e3e9ec] text-[#5b6b80] hover:border-[#14a39a]"}`}>{label} · {n}</button>
        );
        return (
          <div id="photos" className={`${card} scroll-mt-4 px-4 py-4 sm:px-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0"><h2 className="text-[15px] font-bold text-[#0b1f3a]">{ts("photosTitle")}</h2><p className="text-[12px] text-[#5b6b80]">{ts("photosHint")}</p></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {chip("all", ts("all"), photos.length)}
              {p.stages.map((s, i) => (photosBy.get(s.id) ?? 0) > 0 || photoStage === s.id ? chip(s.id, `${i + 1} · ${s.name}`, photosBy.get(s.id) ?? 0) : null)}
              {noStage > 0 && chip("none", ts("noStage"), noStage)}
            </div>
            <div className="mt-3">
              <SitePhotoGrid ctx={siteCtx} items={shown} onItems={mergeStage(photoStage === "all" ? null : photoStage === "none" ? "" : photoStage)}
                defaults={{ stageId: photoStage === "none" ? null : photoStage !== "all" ? photoStage : (p.stages.find((s) => s.status === "run")?.id ?? null) }} onToast={setToast} />
            </div>
          </div>
        );
      })()}

      {/* Paso C.8: diario de obra (lo último) */}
      {site && (
        <div id="diary" className={`${card} scroll-mt-4 px-4 py-4 sm:px-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0"><h2 className="text-[15px] font-bold text-[#0b1f3a]">{ts("diaryTitle")}</h2><p className="text-[12px] text-[#5b6b80]">{site.logCount ? ts("diaryCount", { n: site.logCount }) : ts("diaryHint")}</p></div>
            <div className="flex gap-2">
              {site.logCount > site.logs.length && <Link prefetch={false} href={`/dashboard/construction/diary?project=${p.id}`} className={btn}>{ts("seeAll")}</Link>}
              <Link prefetch={false} href={`/dashboard/construction/diary?project=${p.id}`} className={btnPri}><Icon d="M12 5v14M5 12h14" />{site.logs.some((l) => l.log_date === today) ? ts("editToday") : ts("todayDiary")}</Link>
            </div>
          </div>
          {site.logs.length > 0 && (
            <div className="mt-2 flex flex-col">
              {site.logs.map((l) => <LogRow key={l.id} l={l} showProject={false} pName={() => p.name} sName={(_, s) => p.stages.find((x) => x.id === s)?.name ?? ""} href={`/dashboard/construction/diary?project=${p.id}&date=${l.log_date}`} />)}
            </div>
          )}
        </div>
      )}

      {/* Paso C.7: costo vs presupuesto por etapa + subcontratistas (solo dueño/manager) */}
      {canCost && costData && (
        <ProjectCosts project={p} estCost={cost} budgets={costData.budgets} subs={costData.subs} expenses={costData.expenses} vendors={costData.vendors} actor={actor} onTotals={setReal} materials={mats} crew={crewData ? crew : null} hours={hrs} />
      )}

      {p.notes && (
        <div className={`${card} px-5 py-4`}>
          <h2 className="text-[15px] font-bold text-[#0b1f3a]">{t("notes")}</h2>
          <p className="mt-1 whitespace-pre-line text-[13px] text-[#3b4c63]">{p.notes}</p>
        </div>
      )}
      <Toast text={toast} />
    </section>
  );
}
