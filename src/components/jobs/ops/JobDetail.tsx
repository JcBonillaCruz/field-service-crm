"use client";
import { NEW_TRADES } from "@/lib/admin-data";
import { useCompanyModule } from "@/components/module-ctx";

import CrewAttendance from "@/components/jobs/crews/CrewAttendance";
import JobLinkChip from "@/components/construction/JobLinkChip";
import { ArrivalCard, FinalCard, RoomChecklist, useCleanReview } from "@/components/jobs/cleaning/CleanChecks";
import ServiceReportStudio from "@/components/jobs/report/ServiceReportStudio";
import { PlanTag } from "@/components/jobs/plans/PlanArt";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import {
  JobSettings, JobStatus, Priority, SiteAddress, TechChip, VisitStatus, addressLine, afterHoursFee, afterHoursOf,
  isoDay, mapsLink,
} from "@/lib/jobs";
import { OpsJob, groupOf, progressOf } from "@/lib/operations";
import { AfterHoursMoon, StatusArt, TechDot } from "@/components/jobs/EventBar";
import { DelayTag, ProgressRing } from "@/components/jobs/ops/OpsBits";
import { JobStatusBadge, useGroupTones } from "@/components/StatusColors";
import { Timeline } from "@/components/catalog/DetailBits";
import JobChat from "@/components/jobs/JobChat";
import JobPhases from "@/components/jobs/JobPhases";
import JobFiles from "@/components/jobs/JobFiles";
import PermitCard from "@/components/permits/PermitCard";
import type { Permit } from "@/lib/permits";
import JobForms from "@/components/jobs/forms/JobForms";
import PoolVisit from "@/components/pools/PoolVisit";
import TreeJob from "@/components/trees/TreeJob";
import SiteEquipment from "@/components/jobs/forms/SiteEquipment";
import JobNumberGear from "@/components/jobs/ops/JobNumberGear";
import JobCoupon from "@/components/jobs/JobCoupon";
import JobInvoice, { AddServiceSheet, InvoiceNudge } from "@/components/jobs/JobInvoice";
import CustomerNotices, { RescheduleBanner, useCustomerNotices } from "@/components/jobs/CustomerNotices";
import JobProfit from "@/components/jobs/JobProfit";

import { useTranslations } from "next-intl";
import { useJobsTx } from "@/i18n/useJobsTx";
import { useJobError } from "@/i18n/useFmt";
import { onLive } from "@/lib/live";
type Visit = {
  id: string; visit_no: number; status: VisitStatus; starts_at: string | null; ends_at: string | null; arrival_window_min: number; techs: TechChip[];
  on_my_way_at: string | null; started_at: string | null; finished_at: string | null;
};
type Line = { id: string; name: string; description: string | null; quantity: number; unit: string | null; kind: string; source: string; rate?: number; amount?: number; created_by_name?: string | null };
type Check = { id: string; label: string; is_required: boolean; done: boolean; done_by_name: string | null; done_at: string | null };
type Part = { movement_id: string; name: string; sku: string | null; qty: number; at: string; by: string | null };
type Ev = { id: string; kind: string; message: string; detail: string | null; actor_name: string | null; created_at: string };
type Form = { id: string; kind: "work" | "tune_up" | "plumbing" | "drain_camera" | "water_heater" | "electrical"; data: Record<string, unknown>; alerts: string[]; submitted_by_name: string | null; submitted_at: string | null; created_at: string };
type Photo = { id: string; path: string; kind: string; caption: string | null; uploaded_by_name: string | null; created_at: string };
type Equip = { id: string; kind: string; brand: string | null; model: string | null; serial: string | null; location_note: string | null; warranty: string; is_active: boolean };
export type JobDetailDoc = { id: string; kind: string; number: string; status: string; total: number; amount_paid: number };
export type JobDetailData = {
  job: {
    id: string; company_id: string; number: string; status: JobStatus; title: string | null; description: string | null; tech_notes: string | null; office_notes: string | null;
    customer_id: string | null; customer_name: string; customer_phone: string | null; address_id?: string | null; site_address: SiteAddress; priority: Priority;
    hold_reason: string | null; hold_note: string | null; hold_by_name: string | null; needs_followup: boolean; estimated_total: number | null;
    quote_id: string | null; invoice_id: string | null; source: string; created_at: string; created_by_name: string | null;
    scheduled_at: string | null; on_my_way_at: string | null; started_at: string | null; finished_at: string | null; invoiced_at: string | null; paid_at: string | null; completed_at: string | null;
    cancelled_at: string | null; cancelled_by_name: string | null; cancel_reason: string | null;
  };
  prices_visible: boolean; type: { name: string; color: string; form_kind: string } | null; tags: { id: string; name: string; color: string }[];
  visits: Visit[]; lines: Line[]; checklist: Check[]; parts: Part[]; events: Ev[]; forms: Form[]; photos: Photo[]; equipment: Equip[];
};

const card = "rounded-2xl border border-slate-200 bg-white";
const Icon = ({ d, className = "h-[18px] w-[18px]" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

// La visita "actual", igual que en Operations: la que está en curso → la próxima → la que falta agendar → la última
function currentVisit(vs: Visit[]): Visit | null {
  const open = vs.filter((v) => v.status !== "cancelled");
  return open.find((v) => ["on_my_way", "in_progress", "paused"].includes(v.status))
    ?? [...open].filter((v) => v.status === "scheduled").sort((a, b) => (a.starts_at ?? "").localeCompare(b.starts_at ?? ""))[0]
    ?? open.find((v) => v.status === "unscheduled") ?? open.find((v) => v.status === "on_hold") ?? open[open.length - 1] ?? null;
}

export default function JobDetail({ companyId, data, docs, photoUrls, isOwner, seeProfit = isOwner, settings, plan = null }: {
  companyId: string; data: JobDetailData; docs: JobDetailDoc[]; photoUrls: Record<string, string>; isOwner: boolean; seeProfit?: boolean; settings: JobSettings;
  plan?: { id: string; name: string } | null; // Paso 5.11: el plan de mantenimiento que creó este trabajo
}) {
  const mod = useCompanyModule(); // Paso M.0: oficio de la compañía
  const T = useTranslations("jobDetail");
  const jt = useJobsTx();
  const groupTone = useGroupTones();
  const jobError = useJobError();
  const { usd, dayShort: fmtDayShort, time: fmtTime, businessHours: businessHoursLabel } = jt;
  const when = (iso: string | null) => (iso ? jt.dateTime(new Date(iso)) : null);
  // Paso 10h: "Asignar" abre Asignar trabajos en el DÍA de esa visita y con esa visita ya escogida (cada visita puede llevar otra gente)
  const assignHref = (v: { id: string; starts_at: string | null }) => `/dashboard/jobs/assign?${v.starts_at ? `date=${isoDay(new Date(v.starts_at))}&` : ""}visit=${v.id}`;
  const router = useRouter();
  const j = data.job;
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState<{ m: string; err?: boolean } | null>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [phasePct, setPhasePct] = useState<number | null>(null); // Paso 5.4: avance por fases
  const [openPermits, setOpenPermits] = useState<Permit[]>([]); // Paso M.0b
  const [serviceOpen, setServiceOpen] = useState(false); // Paso 5.6: servicios editables
  const [invKey, setInvKey] = useState(0);
  const flash = (m: string, err = false) => { setToast({ m, err }); setTimeout(() => setToast((x) => (x?.m === m ? null : x)), err ? 5000 : 2600); };

  // En vivo: si el colaborador cambia el estado o la oficina lo mueve, la ficha se actualiza sola
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const again = () => { clearTimeout(t); t = setTimeout(() => router.refresh(), 700); };
    const off = onLive(["jobs", "job_visits", "job_visit_techs"], again, { job: j.id });
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => { clearTimeout(t); clearInterval(tick); off(); };
  }, [j.id, companyId, router]);

  const cv = useMemo(() => currentVisit(data.visits), [data.visits]);
  const clean = useCleanReview(j.id, cv?.id); // Paso 7.5
  // Paso 5.13 → 7.5b: estudio del reporte de servicio (plantilla, qué incluir, historial)
  const [sr, setSr] = useState(false);
  const srBusy = false;
  const openReport = () => setSr(true);
  // Paso 5.8: avisos al cliente (se vuelve a leer cuando cambia el historial, la fecha o el estado)
  const notices = useCustomerNotices(j.id, `${data.events.length}-${cv?.starts_at ?? ""}-${j.status}`);
  const ops: OpsJob = useMemo(() => ({
    id: j.id, number: j.number, title: j.title, status: j.status, priority: j.priority, customer_id: j.customer_id, customer_name: j.customer_name,
    customer_phone: j.customer_phone, site_address: j.site_address, type_name: data.type?.name ?? null, type_color: data.type?.color ?? null,
    hold_reason: j.hold_reason, needs_followup: j.needs_followup, estimated_total: Number(j.estimated_total ?? 0), created_at: j.created_at,
    completed_at: j.completed_at, invoiced_at: j.invoiced_at, paid_at: j.paid_at,
    visit: cv ? { id: cv.id, visit_no: cv.visit_no, status: cv.status, starts_at: cv.starts_at, ends_at: cv.ends_at, arrival_window_min: cv.arrival_window_min, on_my_way_at: cv.on_my_way_at, started_at: cv.started_at, finished_at: cv.finished_at } : null,
    techs: cv?.techs ?? [], checklist_total: data.checklist.length, checklist_done: data.checklist.filter((c) => c.done).length,
    photos: data.photos.length, visits_total: data.visits.filter((v) => v.status !== "cancelled").length, visits_done: data.visits.filter((v) => v.status === "completed").length,
    phase_pct: phasePct,
  }), [j, data, cv, phasePct]);
  const group = groupOf(ops, now);
  const pct = progressOf(ops);
  const cancelled = Boolean(j.cancelled_at);

  // Todos los colaboradores que han estado en el trabajo (de todas las visitas)
  const people = useMemo(() => {
    const m = new Map<string, TechChip & { visits: number[] }>();
    data.visits.forEach((v) => v.techs.forEach((t) => { const x = m.get(t.user_id) ?? { ...t, visits: [] }; x.visits.push(v.visit_no); if (t.is_lead) x.is_lead = true; m.set(t.user_id, x); }));
    return Array.from(m.values());
  }, [data.visits]);

  const assignedAt = data.events.find((e) => e.kind === "assigned")?.created_at ?? (people.length ? j.scheduled_at ?? j.created_at : null);
  const steps: { label: string; at: string | null }[] = [
    { label: T("steps.created"), at: j.created_at }, { label: T("steps.assigned"), at: assignedAt }, { label: T("steps.scheduled"), at: j.scheduled_at },
    { label: T("steps.omw"), at: j.on_my_way_at }, { label: T("steps.started"), at: j.started_at }, { label: T("steps.finished"), at: j.completed_at ?? j.finished_at },
    { label: T("steps.invoiced"), at: j.invoiced_at }, { label: T("steps.paid"), at: j.paid_at },
  ];
  const reached = steps.reduce((n, s, i) => (s.at ? i : n), 0);
  const quote = docs.find((d) => d.kind === "quote"), invoice = docs.find((d) => d.kind === "invoice");
  const linesTotal = data.lines.reduce((a, l) => a + Number(l.amount ?? 0), 0);
  const map = mapsLink(j.site_address);
  // Fuera de horario: alguna visita abierta (o la actual) cae fuera del horario de oficina
  const afterHours = data.visits.some((v) => v.status !== "cancelled" && afterHoursOf(v.starts_at ? new Date(v.starts_at) : null, v.ends_at ? new Date(v.ends_at) : null, settings));
  const feeBase = linesTotal || Number(j.estimated_total ?? 0);
  const fee = afterHoursFee(settings, feeBase);
  const feeAdded = data.lines.some((l) => /after-hours/i.test(l.name));
  async function addFee() {
    if (!fee) return;
    if (!(await askConfirm({ title: T("feeQ", { fee: fee.label }), message: T("feeMsg", { amt: usd(fee.amount) }), confirmLabel: T("addFee"), tone: "green" }))) return;
    setBusy("fee");
    const { error } = await createClient().from("job_lines").insert({
      company_id: companyId, job_id: j.id, position: data.lines.length, kind: "service", name: "After-hours service fee",
      description: `Outside business hours (${businessHoursLabel(settings)})`, quantity: 1, rate: fee.amount, amount: fee.amount, source: "office",
    });
    setBusy("");
    if (error) return flash(jobError(error), true);
    flash(T("feeAdded")); router.refresh();
  }
  // Paso M.0b: el permiso como un renglón más de lo que se le cobra al cliente
  async function addPermitLine(name: string, amount: number) {
    if (data.lines.some((l) => l.name === name) && !(await askConfirm({ title: T("permitTwiceQ"), message: T("permitTwiceMsg"), confirmLabel: T("addFee") }))) return false;
    const { error } = await createClient().from("job_lines").insert({ company_id: companyId, job_id: j.id, position: data.lines.length, kind: "service", name, quantity: 1, rate: amount, amount, source: "office" });
    if (error) { flash(jobError(error), true); return false; }
    setInvKey((k) => k + 1); router.refresh(); return true;
  }
  const phone = j.customer_phone?.replace(/[^\d+]/g, "");

  // Paso 5.6: quitar un servicio del trabajo (las piezas escaneadas son inventario y no se quitan aquí)
  async function removeLine(l: Line) {
    if (!(await askConfirm({ title: T("removeQ", { name: l.name }), message: T("removeMsg"), confirmLabel: T("remove"), tone: "danger" }))) return;
    setBusy(`line-${l.id}`);
    const { error } = await createClient().rpc("job_line_remove", { p_line: l.id });
    setBusy("");
    if (error) return flash(jobError(error), true);
    flash(T("removed")); setInvKey((k) => k + 1); router.refresh();
  }
  async function createInvoice() {
    if (!(await askConfirm({ title: T("invQ"), message: T("invMsg"), confirmLabel: T("createDraft"), tone: "green" }))) return;
    setBusy("invoice");
    const { data: id, error } = await createClient().rpc("job_draft_invoice", { p_job: j.id });
    setBusy("");
    if (error || !id) return flash(jobError(error), true);
    router.push(`/dashboard/invoices/${id}`);
  }
  async function officeAction(a: "finish" | "resume") {
    if (!cv) return;
    if (a === "finish" && !(await askConfirm({ title: T("finishQ", { name: j.customer_name || j.number }), message: openPermits.length && settings.permit_lock !== false ? T("finishPermit") : T("finishMsg"), confirmLabel: T("markFinished"), tone: "green" }))) return;
    setBusy(a);
    const { error } = await createClient().rpc("job_office_action", { p_visit: cv.id, p_action: a, p_reason: null, p_note: null });
    setBusy("");
    if (error) return flash(jobError(error), true);
    flash(a === "finish" ? T("finishedToast") : T("resumedToast")); router.refresh();
  }

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#f4f6f8] pb-24 lg:pb-10">
      {/* Encabezado */}
      <div className="border-b border-slate-200 bg-white px-4 py-4 lg:px-8">
        {/* Paso 10.5g: en el celular → fila 1: atrás · ícono chico · número · Llamar/Editar; abajo el resto a todo lo ancho */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-3 lg:items-start lg:gap-4">
          <Link prefetch={false} href="/dashboard/jobs/operations" aria-label={T("back")}
            className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition-all hover:-translate-x-0.5 hover:border-[#14a39a] hover:text-[#0f766e]">
            <Icon d="M15 5 8 12l7 7" />
          </Link>
          <span className="lg:hidden">{group === "done" && !cancelled ? <StatusArt s="completed" size={34} /> : <ProgressRing pct={cancelled ? 0 : pct} size={34} stroke={4} color={cancelled ? "#94a3b8" : groupTone[group]} />}</span>
          <span className="hidden lg:block">{group === "done" && !cancelled ? <StatusArt s="completed" size={58} /> : <ProgressRing pct={cancelled ? 0 : pct} size={58} stroke={5} color={cancelled ? "#94a3b8" : groupTone[group]} />}</span>
          <span className="flex min-w-0 flex-1 items-center gap-1 lg:hidden"><span className="truncate whitespace-nowrap text-[13px] font-semibold text-slate-400">{T("jobNum", { n: j.number })}</span><JobNumberGear companyId={companyId} jobId={j.id} number={j.number} prefix={settings.job_prefix} next={settings.job_next} /></span>
          <div className="order-last min-w-0 basis-full lg:order-none lg:basis-auto lg:flex-1">
            <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-slate-400">
              <span className="hidden lg:inline">{T("jobNum", { n: j.number })}</span>
              {/* Paso M.1: número de trabajo editable con el engranaje */}
              <span className="hidden lg:inline-flex"><JobNumberGear companyId={companyId} jobId={j.id} number={j.number} prefix={settings.job_prefix} next={settings.job_next} /></span>
              <JobLinkChip jobId={j.id} />
              {plan && <Link prefetch={false} href={`/dashboard/jobs/plans/${plan.id}`} title={T("planTitle", { name: plan.name })} className="transition-transform hover:-translate-y-px"><PlanTag label={T("planLabel")} /></Link>}
              {data.type && <span className="rounded-full px-2 py-0.5 text-[11.5px]" style={{ background: `${data.type.color}18`, color: data.type.color }}>{data.type.name}</span>}
              {(j.priority === "urgent" || j.priority === "high") && <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase ${j.priority === "urgent" ? "bg-[#ffe4e6] text-[#be123c]" : "bg-[#fff4e0] text-[#b45309]"}`}>{jt.priority(j.priority)}</span>}
              {data.tags.map((t) => <span key={t.id} className="rounded-full px-2 py-0.5 text-[11px]" style={{ background: `${t.color}18`, color: t.color }}>{t.name}</span>)}
            </p>
            <h1 className="mt-0.5 truncate text-[19px] lg:text-[21px] font-semibold tracking-tight text-[#0b1f3a]">{j.customer_name || j.title || T("job")}</h1>
            {j.title && j.customer_name && <p className="truncate text-[14px] text-slate-500">{j.title}</p>}
            <div className="mt-2 flex items-center gap-2 overflow-x-auto [scrollbar-width:none] lg:flex-wrap lg:overflow-visible">
              <span className="shrink-0"><JobStatusBadge s={j.status} /></span>
              {!cancelled && (
                <button type="button" disabled={srBusy} onClick={openReport} title={T("reportTitle")}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[12.5px] font-semibold text-[#0f766e] transition-colors hover:border-[#0f766e] disabled:opacity-50">
                  <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 2.5h7l3.5 3.5V17a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5zM11.5 2.5v4h4M7.5 10.5h5M7.5 13.5h5" /></svg>
                  {srBusy ? T("preparing") : T("report")}
                </button>
              )}
              <DelayTag job={ops} now={now} />
              {j.status === "on_hold" && j.hold_reason && <span className="rounded-full bg-[#fff1f2] px-2.5 py-0.5 text-[12px] font-semibold text-[#be123c]">{jt.hold(j.hold_reason)}</span>}
              {afterHours && <AfterHoursMoon withText size={18} />}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {phone && <a href={`tel:${phone}`} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-[13.5px] lg:h-10 lg:gap-2 lg:px-3 lg:text-[14px] font-medium text-slate-700 transition-colors hover:border-[#14a39a] hover:text-[#0f766e]"><Icon d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />{T("call")}</a>}
            {!cancelled && cv && ["paused", "on_hold"].includes(cv.status) && <button type="button" disabled={busy === "resume"} onClick={() => officeAction("resume")} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-[14px] font-medium text-slate-700 transition-colors hover:border-[#14a39a] hover:text-[#0f766e] disabled:opacity-60"><Icon d="M8 5v14l11-7z" />{T("resume")}</button>}
            {!cancelled && cv && ["on_my_way", "in_progress", "paused"].includes(cv.status) && <button type="button" disabled={busy === "finish"} onClick={() => officeAction("finish")} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-[14px] font-medium text-slate-700 transition-colors hover:border-[#14a39a] hover:text-[#0f766e] disabled:opacity-60"><Icon d="m5 12.5 4.5 4.5L19 7" />{T("finish")}</button>}
            {!cancelled && !j.invoice_id && j.customer_id && (j.status === "completed" || data.lines.length > 0) && (
              <button type="button" disabled={busy === "invoice"} onClick={createInvoice} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-[14px] font-medium text-slate-700 transition-colors hover:border-[#14a39a] hover:text-[#0f766e] disabled:opacity-60"><Icon d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4" />{T("createInvoice")}</button>
            )}
            <Link prefetch={false} href={`/dashboard/jobs/${j.id}/edit`} className="group inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b1f3a] px-3 text-[13.5px] font-semibold text-white lg:h-10 lg:gap-2 lg:px-4 lg:text-[14px] shadow-sm shadow-[#0b1f3a]/30 transition-colors hover:bg-[#152b4d]">
              <span className="transition-transform duration-200 group-hover:-rotate-12 group-hover:scale-110"><Icon d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></span>{T("edit")}
            </Link>
          </div>
        </div>

        {/* Barra de pasos */}
        {!cancelled && (
          <>
          <MobileSteps steps={steps} reached={reached} when={when} />
          <ol className="mt-5 hidden grid-cols-8 sm:grid">
            {steps.map((s, i) => (
              <li key={s.label} className="relative flex flex-col items-center text-center">
                {i > 0 && <span className={`absolute right-1/2 top-[11px] h-[3px] w-full ${i <= reached && s.at ? "bg-[#14a39a]" : "bg-slate-200"}`} style={{ transformOrigin: "left", animation: s.at ? `bp-bar-in .5s ${i * 0.06}s ease-out both` : undefined }} />}
                <span className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 bg-white ${s.at ? "border-[#14a39a] text-[#0f766e]" : "border-slate-200 text-slate-300"}`}>
                  {s.at ? <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 10.5 3 3 7-7" /></svg> : <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />}
                </span>
                <span className={`mt-1 text-[12px] font-semibold ${s.at ? "text-[#0b1f3a]" : "text-slate-400"}`}>{s.label}</span>
                <span className="text-[11px] text-slate-400">{when(s.at) ?? "—"}</span>
              </li>
            ))}
          </ol>
          </>
        )}
        {cancelled && <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[14px] text-slate-600">{T("cancelledLine", { when: when(j.cancelled_at) ?? "" })}{j.cancelled_by_name ? T("byX", { name: j.cancelled_by_name }) : ""}{j.cancel_reason ? ` — ${j.cancel_reason}` : ""}</p>}
      </div>

      <div className="grid gap-4 px-3 pt-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:px-8">
        <div className="min-w-0 space-y-4">
          {/* Paso 5.6b: el técnico terminó, pero falta enviar la factura */}
          {!cancelled && j.status === "completed" && <InvoiceNudge jobId={j.id} refreshKey={invKey + data.lines.length + (invoice ? 1 : 0)} onToast={flash} onChanged={() => router.refresh()} />}
          {/* Paso M.0b: permiso de la ciudad, arriba para que siempre se vea qué falta */}
          <PermitCard companyId={companyId} jobId={j.id} seeMoney={isOwner || seeProfit} readOnly={cancelled} onToast={flash} onOpen={setOpenPermits} onChanged={() => router.refresh()}
            onAddLine={cancelled ? undefined : addPermitLine} />
          {/* Paso 5.8: el cliente pidió otro horario desde el recordatorio */}
          {!cancelled && <RescheduleBanner state={notices.state} jobId={j.id} phone={j.customer_phone} />}
          {afterHours && !cancelled && (
            <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#c7d2fe] bg-[#f5f6ff] px-4 py-3.5">
              <AfterHoursMoon size={34} />
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-semibold text-[#312e81]">{T("ahJob")}</p>
                <p className="text-[13px] text-[#4338ca]">{T("ahOutside", { hours: businessHoursLabel(settings) })}{fee ? T("ahFee", { fee: fee.label, amt: settings.after_hours_fee_type === "percent" ? ` (${usd(fee.amount)})` : "" }) : T("ahNoFee")}</p>
              </div>
              {fee && !feeAdded && <button type="button" disabled={busy === "fee"} onClick={addFee} className="rounded-lg bg-[#4f46e5] px-4 py-2 text-[14px] font-semibold text-white transition-colors hover:bg-[#4338ca] disabled:opacity-60">{T("addFeeAmt", { amt: usd(fee.amount) })}</button>}
              {feeAdded && <span className="rounded-full bg-white px-3 py-1 text-[12.5px] font-semibold text-[#4338ca] ring-1 ring-[#c7d2fe]">{T("feeAddedTag")}</span>}
            </section>
          )}
          {/* Paso M.4b: árboles, arriba para que se vea lo que espera por los cables o lo que falta agendar */}
          {mod === "landscaping" && <TreeJob office jobId={j.id} companyId={companyId} visitId={cv?.id ?? null} customer={j.customer_name} onToast={flash} />}
          {/* Lo que hay que hacer */}
          {(j.description || j.tech_notes || j.office_notes || (j.status === "on_hold" && j.hold_note)) && (
            <section className={`${card} p-5`}>
              <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("notes")}</h2>
              {j.description && <p className="mt-2 whitespace-pre-line text-[14.5px] text-slate-700">{j.description}</p>}
              {j.status === "on_hold" && j.hold_note && (
                <div className="mt-3 rounded-xl bg-[#fff7f8] px-3.5 py-2.5 text-[14px] text-[#9f1239]"><b>{T("leftFollow")}</b>{j.hold_by_name ? T("byX", { name: j.hold_by_name }) : ""}: {j.hold_note}</div>
              )}
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {j.tech_notes && <div className="rounded-xl bg-[#f6f9fc] px-3.5 py-2.5"><p className="text-[12px] font-semibold text-slate-500">{T("forCollabs")}</p><p className="mt-0.5 whitespace-pre-line text-[14px] text-slate-700">{j.tech_notes}</p></div>}
                {j.office_notes && <div className="rounded-xl bg-[#fffaf0] px-3.5 py-2.5"><p className="text-[12px] font-semibold text-[#b45309]">{T("officeOnly")}</p><p className="mt-0.5 whitespace-pre-line text-[14px] text-slate-700">{j.office_notes}</p></div>}
              </div>
            </section>
          )}

          {/* Visitas */}
          <section className={`${card} p-5`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("visits")} <span className="font-normal text-slate-400">({data.visits.length})</span></h2>
              <Link prefetch={false} href="/dashboard/jobs/schedule" className="text-[13.5px] font-semibold text-[#0f766e] hover:underline">{T("openSchedule")}</Link>
            </div>
            <ul className="mt-3 space-y-2.5">
              {data.visits.map((v) => (
                // Paso 10.8f: tarjeta de visita compacta (2 líneas): número · título y estado · fecha y hora; a la derecha las caras del equipo y Cambiar
                <li key={v.id} className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${v.id === cv?.id ? "border-[#bfe6da] bg-[#f6fcfa]" : "border-slate-100"}`}>
                  {["on_my_way", "in_progress", "paused", "on_hold", "completed"].includes(v.status) ? <StatusArt s={v.status} size={30} /> :
                    <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-slate-100 text-[12px] font-bold text-slate-500">{v.visit_no}</span>}
                  <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-center gap-1.5">
                      <span className="whitespace-nowrap text-[14px] font-semibold text-[#0b1f3a]">{T("visitN", { n: v.visit_no })}</span>
                      <span className="truncate rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{jt.visitStatus(v.status)}</span>
                    </p>
                    <p className="mt-0.5 truncate text-[12.5px] text-slate-500">{v.starts_at ? `${fmtDayShort(new Date(v.starts_at))} · ${fmtTime(new Date(v.starts_at))}${v.ends_at ? `–${fmtTime(new Date(v.ends_at))}` : ""}` : T("notScheduled")}</p>
                    {(v.on_my_way_at || v.started_at || v.finished_at) && (
                      <p className="truncate text-[11.5px] text-slate-400">{[v.on_my_way_at && T("onWayAt", { when: when(v.on_my_way_at) ?? "" }), v.started_at && T("startedAt", { when: when(v.started_at) ?? "" }), v.finished_at && T("endedAt", { when: when(v.finished_at) ?? "" })].filter(Boolean).join(" · ")}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {v.techs.length === 0 ? <Link prefetch={false} href={assignHref(v)} className="rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-[12px] font-semibold text-slate-500 hover:border-[#14a39a] hover:text-[#0f766e]">{T("assign")}</Link> : (
                      <span className="flex items-center -space-x-1.5" title={v.techs.map((t) => t.name).join(", ")}>
                        {v.techs.slice(0, 3).map((t) => <span key={t.user_id} className="rounded-full ring-2 ring-white"><TechDot t={t} size={26} ring={false} /></span>)}
                        {v.techs.length > 3 && <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-slate-100 text-[10.5px] font-bold text-slate-600 ring-2 ring-white">+{v.techs.length - 3}</span>}
                      </span>
                    )}
                    {v.techs.length === 1 && <span className="hidden max-w-[90px] truncate pl-1 text-[12.5px] font-medium text-slate-700 sm:inline">{v.techs[0].name.split(" ")[0]}</span>}
                    {v.techs.length > 0 && !["completed", "cancelled"].includes(v.status) && (
                      <Link prefetch={false} href={assignHref(v)} className="rounded-full px-2 py-1 text-[12px] font-semibold text-[#0f766e] hover:bg-[#eefaf6]">{T("change")}</Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Paso 7.4: asistencia de la cuadrilla (solo si la visita tiene cuadrilla) */}
          <CrewAttendance visitId={cv?.id} readOnly={cancelled} onToast={flash} />

          {/* Fases con peso (Paso 5.4) */}
          <JobPhases jobId={j.id} canEdit readOnly={cancelled || j.status === "completed"} onProgress={setPhasePct} onToast={flash} />

          {/* Paso 7.5 · Limpieza: revisión al llegar, checklist por cuarto, revisión final y firma (la oficina también puede hacerlas) */}
          {clean.data?.enabled && (
            <div className="space-y-4 [&>section]:!mt-0">
              <ArrivalCard variant="office" jobId={j.id} companyId={j.company_id} visitId={cv?.id} data={clean.data} reload={clean.reload} readOnly={cancelled} onToast={flash} />
              <RoomChecklist variant="office" items={data.checklist} readOnly />
              <FinalCard variant="office" jobId={j.id} companyId={j.company_id} visitId={cv?.id} data={clean.data} reload={clean.reload}
                missing={data.checklist.filter((c) => c.is_required && !c.done).length} readOnly={cancelled} onToast={flash} />
            </div>
          )}

          {/* Checklist */}
          {!clean.data?.enabled && data.checklist.length > 0 && (
            <section className={`${card} p-5`}>
              <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("checklist")} <span className="font-normal text-slate-400">{ops.checklist_done}/{ops.checklist_total}</span></h2>
              <ul className="mt-3 divide-y divide-slate-100">
                {data.checklist.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 py-2.5">
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${c.done ? "border-[#14a39a] bg-[#14a39a] text-white" : "border-slate-300"}`}>
                      {c.done && <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3"><path d="m5 10.5 3 3 7-7" /></svg>}
                    </span>
                    <span className={`min-w-0 flex-1 text-[14.5px] ${c.done ? "text-slate-500" : "text-[#0b1f3a]"}`}>{c.label}{c.is_required && !c.done && <span className="ml-1.5 text-[11px] font-semibold text-[#be123c]">{T("required")}</span>}</span>
                    {c.done && <span className="text-right text-[12px] text-slate-400">{c.done_by_name}<br className="sm:hidden" /> {when(c.done_at)}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Servicios y materiales */}
          <section className={`${card} p-5`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("services")}</h2>
              {!cancelled && <button type="button" onClick={() => setServiceOpen(true)} className="group inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13.5px] font-semibold text-[#0f766e] transition-colors hover:border-[#14a39a]">
                <span className="transition-transform duration-200 group-hover:rotate-90"><Icon d="M12 5v14M5 12h14" className="h-4 w-4" /></span>{T("addService")}</button>}
            </div>
            {data.lines.length === 0 ? <p className="mt-2 text-[14px] text-slate-500">{T("noLines")}</p> : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-[14px]">
                  <thead><tr className="border-b border-slate-200 text-[12px] font-semibold uppercase tracking-wide text-slate-400"><th className="py-2 pr-3">{T("thItem")}</th><th className="w-16 py-2 text-right">{T("thQty")}</th>{data.prices_visible && <><th className="w-24 py-2 text-right">{T("thRate")}</th><th className="w-28 py-2 text-right">{T("thAmount")}</th></>}<th className="w-9" /></tr></thead>
                  <tbody>
                    {data.lines.map((l) => (
                      <tr key={l.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-2.5 pr-3"><p className="font-medium text-[#0b1f3a]">{l.name}</p>
                          <p className="text-[12px] text-slate-400">{l.kind === "material" ? T("material") : T("service")}{l.source === "scan" ? T("scanned") : l.source === "tech" ? T("addedBy", { name: l.created_by_name ?? T("aCollab") }) : l.source === "quote" ? T("fromQuote") : ""}</p></td>
                        <td className="py-2.5 text-right tabular-nums text-slate-600">{Number(l.quantity)}{l.unit ? ` ${l.unit}` : ""}</td>
                        {data.prices_visible && <><td className="py-2.5 text-right tabular-nums text-slate-600">{usd(Number(l.rate ?? 0))}</td><td className="py-2.5 text-right font-semibold tabular-nums text-[#0b1f3a]">{usd(Number(l.amount ?? 0))}</td></>}
                        <td className="py-2.5 text-right">
                          {!cancelled && l.source !== "scan" && (
                            <button type="button" onClick={() => removeLine(l)} disabled={busy === `line-${l.id}`} aria-label={T("removeX", { name: l.name })} title={T("remove")}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-300 transition-all hover:bg-red-50 hover:text-red-600 disabled:opacity-50">
                              <Icon d="M6 7h12M10 7V5h4v2M8 7l.7 12h6.6L16 7M10.5 10.5v5M13.5 10.5v5" className="h-4 w-4" /></button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {data.prices_visible && <tfoot><tr><td colSpan={3} className="pt-3 text-right text-[13px] font-semibold text-slate-500">{T("total")}</td><td className="pt-3 text-right text-[16px] font-semibold tabular-nums text-[#0b1f3a]">{usd(linesTotal)}</td><td /></tr></tfoot>}
                </table>
              </div>
            )}
            {data.parts.length > 0 && (
              <div className="mt-4 rounded-xl bg-[#f8fafb] px-3.5 py-3">
                <p className="text-[12.5px] font-semibold text-slate-500">{T("partsVan")}</p>
                <ul className="mt-1.5 space-y-1">{data.parts.map((p) => <li key={p.movement_id} className="flex justify-between gap-3 text-[13px] text-slate-600"><span className="truncate">{Math.abs(Number(p.qty))} × {p.name}{p.sku ? ` · ${p.sku}` : ""}</span><span className="shrink-0 text-slate-400">{p.by} · {when(p.at)}</span></li>)}</ul>
              </div>
            )}
          </section>

          {/* Fotos, reportes y documentos por fase (Paso 5.4) */}
          <JobFiles jobId={j.id} readOnly={cancelled} />

          {mod === "pool" && <PoolVisit office jobId={j.id} companyId={companyId} visitId={cv?.id ?? null} canFill={!cancelled} onToast={flash} />}
          {/* Formularios del campo y equipos del Job Site (Paso 5.5) */}
          <JobForms jobId={j.id} companyId={companyId} addressId={j.address_id ?? null} formKind={data.type?.form_kind ?? null} visitId={cv?.id ?? null}
            readOnly={cancelled} jobLabel={`${j.customer_name || T("job")} · ${j.number}`} onToast={flash} />
          {!NEW_TRADES.has(mod) && <SiteEquipment companyId={companyId} jobId={j.id} addressId={j.address_id ?? null} readOnly={cancelled} onToast={flash} />}

          {/* Historial */}
          <section className={`${card} p-5`}>
            <h2 className="mb-4 text-[16px] font-semibold text-[#0b1f3a]">{T("activity")}</h2>
            <Timeline rows={[...data.events].reverse().map((e) => ({ id: e.id, title: e.message, who: e.actor_name, when: e.created_at, note: e.detail ?? undefined }))} />
          </section>
        </div>

        {/* Columna derecha */}
        <aside className="space-y-4">
          <section className={`${card} p-5`}>
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">{T("customer")}</h2>
            {j.customer_id ? <Link prefetch={false} href={`/dashboard/customers/${j.customer_id}`} className="mt-1 block text-[16px] font-semibold text-[#0b1f3a] hover:text-[#0f766e]">{j.customer_name}</Link>
              : <p className="mt-1 text-[16px] font-semibold text-[#0b1f3a]">{j.customer_name || T("noCustomer")}</p>}
            {j.customer_phone && <a href={`tel:${phone}`} className="mt-1 block text-[14px] text-slate-600 hover:text-[#0f766e]">{j.customer_phone}</a>}
            <h2 className="mt-4 text-[13px] font-semibold uppercase tracking-wide text-slate-400">{T("site")}</h2>
            {addressLine(j.site_address) ? (
              <>
                <p className="mt-1 text-[14px] text-slate-700">{j.site_address?.label && <span className="block font-semibold">{j.site_address.label}</span>}{addressLine(j.site_address)}</p>
                {map && <a href={map} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#0f766e] hover:underline"><Icon d="M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" className="h-4 w-4" />{T("openMaps")}</a>}
              </>
            ) : <p className="mt-1 text-[14px] text-slate-400">{T("noAddress")}</p>}
          </section>

          {/* Paso 5.8: recordatorio, respuesta del cliente y reseña en Google */}
          {j.customer_id && (
            <section className={`${card} p-5`}>
              <h2 className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">{T("notices")}</h2>
              <CustomerNotices jobId={j.id} state={notices.state} reload={notices.reload} cancelled={cancelled} onToast={flash} />
            </section>
          )}

          <section className={`${card} p-5`}>
            <div className="flex items-center justify-between"><h2 className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">{T("collabs")}</h2>
              <Link prefetch={false} href={(() => { const v = data.visits.find((x) => !x.techs.length && x.status !== "completed" && x.status !== "cancelled") ?? data.visits.find((x) => x.status !== "completed" && x.status !== "cancelled"); return v ? assignHref(v) : "/dashboard/jobs/assign"; })()} className="text-[13px] font-semibold text-[#0f766e] hover:underline">{T("assignLink")}</Link></div>
            {people.length === 0 ? <p className="mt-2 text-[14px] text-slate-500">{T("nobody")}</p> : (
              <ul className="mt-2 space-y-2">
                {people.map((p) => (
                  <li key={p.user_id} className="flex items-center gap-2.5">
                    <TechDot t={p} size={32} ring={false} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-semibold text-[#0b1f3a]">{p.name}</span>
                      <span className="text-[12px] text-slate-500">{p.is_lead ? T("leadDot") : ""}{T("visitList", { list: p.visits.join(", ") })}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`${card} p-5`}>
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">{T("quoteInv")}</h2>
            {data.prices_visible && Number(j.estimated_total ?? 0) > 0 && <p className="mt-1 text-[14px] text-slate-600">{T.rich("estimated", { v: usd(Number(j.estimated_total)), b: (c) => <b className="text-[#0b1f3a]">{c}</b> })}</p>}
            {data.prices_visible && <JobCoupon jobId={j.id} canRemove={!cancelled && !j.invoice_id} onToast={flash} onChanged={() => { setInvKey((k) => k + 1); router.refresh(); }} />}
            <div className="mt-2 space-y-2">
              {quote ? <DocLink href={`/dashboard/quotes/${quote.id}`} label={T("quoteN", { n: quote.number })} status={quote.status} total={quote.total} /> : <p className="text-[13.5px] text-slate-400">{T("noQuote")}</p>}
              {invoice ? <DocLink href={`/dashboard/invoices/${invoice.id}`} label={T("invoiceN", { n: invoice.number })} status={invoice.status} total={invoice.total} paid={invoice.amount_paid} /> : <p className="text-[13.5px] text-slate-400">{T("noInvoice")}</p>}
            </div>
            {/* Paso 5.6: lo que se agregó al trabajo después de crear la factura */}
            <JobInvoice jobId={j.id} variant="office" refreshKey={invKey + data.lines.length} readOnly={cancelled} onToast={flash} onChanged={() => router.refresh()} />
          </section>

          {/* Paso 5.10: ganancia del trabajo (dueño y manager) */}
          {seeProfit && !cancelled && <JobProfit jobId={j.id} refreshKey={invKey + data.lines.length} />}

          <section className={`${card} p-5 text-[13px] text-slate-500`}>
            <p>{T("createdLine", { when: when(j.created_at) ?? "", by: j.created_by_name ? T("byX", { name: j.created_by_name }) : "", fromQuote: j.source === "quote" ? "yes" : "no" })}</p>
            {data.equipment.length > 0 && <p className="mt-1">{T("equipSaved", { n: data.equipment.filter((e) => e.is_active).length })}</p>}
          </section>
        </aside>
      </div>

      {photo && (
        <div className="fixed inset-0 z-[96] flex items-center justify-center bg-slate-950/80 p-4 animate-[bp-fade_0.15s_ease-out]" onClick={() => setPhoto(null)}>
          {photoUrls[photo.path] && <img src={photoUrls[photo.path]} alt={photo.caption ?? photo.kind} className="max-h-[85vh] max-w-full rounded-xl object-contain shadow-2xl" />}
          <p className="absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1.5 text-[13px] text-white">{photo.caption || photo.kind}{photo.uploaded_by_name ? ` · ${photo.uploaded_by_name}` : ""} · {when(photo.created_at)}</p>
        </div>
      )}
      {serviceOpen && <AddServiceSheet companyId={companyId} jobId={j.id} onClose={() => setServiceOpen(false)} onDone={(m) => { setServiceOpen(false); flash(m); setInvKey((k) => k + 1); router.refresh(); }} />}
      {sr && <ServiceReportStudio jobId={j.id} onClose={() => setSr(false)} onSaved={(m) => flash(m)} />}
      <JobChat jobId={j.id} companyId={companyId} title={`${j.customer_name || T("job")} · ${j.number}`} />
      {toast && <div role="status" className={`fixed bottom-5 left-1/2 z-[95] max-w-[92vw] -translate-x-1/2 rounded-xl px-4 py-2.5 text-[13.5px] font-medium text-white shadow-lg animate-[bp-pop-in_0.2s_ease-out] ${toast.err ? "bg-[#be123c]" : "bg-[#0b1f3a]"}`}>{toast.m}</div>}
    </div>
  );
}

function DocLink({ href, label, status, total, paid }: { href: string; label: string; status: string; total: number; paid?: number }) {
  const T = useTranslations("jobDetail");
  const { usd } = useJobsTx();
  return (
    <Link prefetch={false} href={href} className="group flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 transition-all hover:-translate-y-0.5 hover:border-[#14a39a] hover:shadow-[0_8px_18px_rgba(15,40,60,0.07)]">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#eef8f5] text-[#0f766e] transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4" /></svg>
      </span>
      <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold text-[#0b1f3a]">{label}</span>
        <span className="block text-[12px] capitalize text-slate-500">{T.has(`doc.${status}` as never) ? T(`doc.${status}` as never) : status.replace(/_/g, " ")}{paid ? T("paid", { v: usd(paid) }) : ""}</span></span>
      <span className="text-[13.5px] font-semibold tabular-nums text-[#0b1f3a]">{usd(Number(total))}</span>
    </Link>
  );
}

// Paso 10.5g · Pasos del trabajo en el celular: dos filas de 4 unidas por una curva a la derecha (la segunda fila va de derecha a izquierda),
// así la línea nunca se corta: Creado → Asignado → Programado → En camino ↴ Empezó ← Terminó ← Facturado ← Pagado
function MobileSteps({ steps, reached, when }: { steps: { label: string; at: string | null }[]; reached: number; when: (iso: string | null) => string | null }) {
  const ROW = 66, GAP = 14; // alto fijo de cada fila para que la curva caiga exacta en el centro del círculo
  const on = (i: number) => Boolean(i <= reached && steps[i]?.at);
  const Node = ({ i }: { i: number }) => {
    const s = steps[i];
    return (
      <li className="relative flex flex-col items-center text-center" style={{ height: ROW }}>
        <span className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 bg-white ${s.at ? "border-[#14a39a] text-[#0f766e]" : "border-slate-200 text-slate-300"}`}>
          {s.at ? <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 10.5 3 3 7-7" /></svg> : <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />}
        </span>
        <span className={`mt-1 w-full truncate px-0.5 text-[11.5px] font-semibold leading-tight ${s.at ? "text-[#0b1f3a]" : "text-slate-400"}`}>{s.label}</span>
        <span className="w-full truncate px-0.5 text-[10.5px] leading-tight text-slate-400">{when(s.at) ?? "—"}</span>
      </li>
    );
  };
  // segmentos entre círculos de una fila (centros en 12.5 / 37.5 / 62.5 / 87.5 %)
  const Seg = ({ k, top, from }: { k: number; top: number; from: number }) => (
    <span className={`absolute h-[3px] ${on(k) ? "bg-[#14a39a]" : "bg-slate-200"}`} style={{ top: top + 10.5, left: `${12.5 + from * 25}%`, width: "25%" }} />
  );
  return (
    <div className="relative mt-5 sm:hidden" style={{ height: ROW * 2 + GAP }}>
      {/* fila 1: 0→1→2→3 */}
      <Seg k={1} top={0} from={0} /><Seg k={2} top={0} from={1} /><Seg k={3} top={0} from={2} />
      {/* curva: 3 ↴ 4 */}
      <span className={`absolute rounded-r-[22px] border-y-[3px] border-r-[3px] ${on(4) ? "border-[#14a39a]" : "border-slate-200"}`}
        style={{ top: 10.5, left: "87.5%", right: 2, height: ROW + GAP + 3 }} />
      {/* fila 2 (de derecha a izquierda): 4 ← 5 ← 6 ← 7 */}
      <Seg k={5} top={ROW + GAP} from={2} /><Seg k={6} top={ROW + GAP} from={1} /><Seg k={7} top={ROW + GAP} from={0} />
      <ol className="absolute inset-x-0 top-0 grid grid-cols-4">{[0, 1, 2, 3].map((i) => <Node key={i} i={i} />)}</ol>
      <ol className="absolute inset-x-0 grid grid-cols-4" style={{ top: ROW + GAP }}>{[7, 6, 5, 4].map((i) => <Node key={i} i={i} />)}</ol>
    </div>
  );
}
