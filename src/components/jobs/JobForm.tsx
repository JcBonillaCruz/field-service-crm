"use client";

import { hasPermits } from "@/lib/permits";
import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ArrivalPick, Big, COLS, DayPick, EXTRA, Fold, Folds, LEFT, MoneyCell, NOTE, Options, People, RIGHT, Seg, Small, TimePick, WHAT_CELL, WhatCard, WinFoot, WinHead } from "@/components/ui/WindowKit";
import WhoBlock from "@/components/jobs/WhoBlock";
import SelectMenu from "@/components/ui/SelectMenu";
import type { PayerOption } from "@/components/expenses/ExpensesWorkspace";
import { AfterHoursMoon } from "@/components/jobs/EventBar";
import { CrewPicker, useCrews } from "@/components/jobs/crews/CrewPicker";
import { crewAppIds } from "@/lib/crews";
import {
  ChecklistTemplate, JobSettings, JobTag, JobType, Priority, SiteAddress, TeamMember,
  afterHoursFee, afterHoursOf, atMinute, dayStart, fromIsoDay, isoDay, minutesOf, receivesJobs, timeToMin,
} from "@/lib/jobs";

import { EMPTY_SITE, NewSite, insertSite, siteBlank, siteReady } from "@/components/jobs/NewSiteBox";
import { useTranslations } from "next-intl";
import { useJobsTx } from "@/i18n/useJobsTx";
import { useJobError } from "@/i18n/useFmt";
import { OFF_COLOR, TimeOff, lastDay, overlaps } from "@/lib/time-off";
import JobFormCard, { NewTypeModal, useFormChoices } from "@/components/jobs/forms/JobFormCard";
import { formCols, typeFormValue } from "@/lib/form-builder";
import JobCleaningPrice, { CalcState, PriceResult, serviceForType, useCleaningPrices } from "@/components/jobs/JobCleaningPrice";
import { PriceModal, PriceSummary } from "@/components/jobs/PriceModal";
import { useCompanyModule } from "@/components/module-ctx";
import JobConstructionLink, { type JobLink } from "@/components/construction/JobConstructionLink";
type Addr = { id: string; label: string | null; street: string | null; unit: string | null; city: string | null; state: string | null; zip: string | null; is_primary: boolean };
type CheckRow = { id?: string; label: string; required: boolean; done?: boolean };
export type JobFormInitial = {
  id: string; number: string; status: string; customer_id: string | null; customer_name: string; address_id: string | null; site_address: SiteAddress;
  job_type_id: string | null; form_kind?: string | null; form_def_id?: string | null; title: string | null; description: string | null; office_notes: string | null; tech_notes: string | null;
  priority: Priority; estimated_total: number; tag_ids: string[]; checklist: CheckRow[];
  visit: { id: string; visit_no: number; status: string; starts_at: string | null; ends_at: string | null; arrival_window_min: number; tech_ids: string[]; lead_id: string | null } | null;
  cancelled_at: string | null; cancel_reason: string | null;
};

// El formulario vive SIEMPRE en una ventana flotante. Dos formas:
//  · dentro de NewItemModal (Trabajo / Cotización / Día libre): el encabezado y los botones son de la ventana.
//  · solo (editar): con onClose, el formulario pone su propio encabezado y su barra de guardar.
export type JobFormModal = {
  formId: string; onSaved: (date: string, scheduled: boolean) => void; onClose?: () => void; onDone?: (what: "cancelled" | "restored") => void;
  onState?: (s: { saving: boolean; error: string; sum?: string[] }) => void; onCustomer?: (id: string | null) => void; offs?: TimeOff[];
};

export default function JobForm({ companyId, settings, types: types0, tags, team, templates, customers: initialCustomers, initial, defaults, modal }: {
  companyId: string; settings: JobSettings; types: JobType[]; tags: JobTag[]; team: TeamMember[]; templates: ChecklistTemplate[]; customers: PayerOption[];
  initial?: JobFormInitial; defaults?: { start?: string; end?: string; tech?: string; unscheduled?: boolean; customer?: string; lead?: string; title?: string; description?: string; site?: string; link?: JobLink | null }; modal: JobFormModal;
}) {
  const t = useTranslations("jobForm");
  const w = useTranslations("win");
  const tc = useTranslations("common");
  const jt = useJobsTx();
  const tl = useTranslations("leads");
  const tcj = useTranslations("cjobs");
  const tf = useTranslations("customForms");
  const tp = useTranslations("permits");
  const jobError = useJobError();
  const PRIORITIES = jt.priorities;
  const editing = Boolean(initial);
  const [customers, setCustomers] = useState(initialCustomers);
  const [customerId, setCustomerId] = useState<string | null>(initial?.customer_id ?? defaults?.customer ?? null);
  const [addresses, setAddresses] = useState<Addr[]>([]);
  const [addressId, setAddressId] = useState(initial?.address_id ?? defaults?.site ?? "");
  const [newSite, setNewSite] = useState<NewSite | null>(null);
  const [typeId, setTypeId] = useState(initial?.job_type_id ?? "");
  // Paso M.1b: tipos creados aquí mismo, y el formulario que llena el técnico (null = el del tipo de trabajo)
  const [madeTypes, setMadeTypes] = useState<JobType[]>([]);
  const types = useMemo(() => [...types0, ...madeTypes.filter((x) => !types0.some((y) => y.id === x.id))], [types0, madeTypes]);
  const [typeNew, setTypeNew] = useState(false);
  const [formPick, setFormPick] = useState<string | null>(initial?.form_kind ? typeFormValue({ form_kind: initial.form_kind as JobType["form_kind"], form_def_id: initial.form_def_id }) : null);
  const forms = useFormChoices(companyId, types);
  const [title, setTitle] = useState(initial?.title ?? defaults?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? defaults?.description ?? "");
  // Paso 9.3: trabajo creado desde un lead (reserva en línea) → al guardar el lead queda "Convertido"
  const fromLead = !initial && defaults?.lead ? defaults.lead : null;
  // Paso C.10: trabajo ligado a un proyecto + etapa o a una orden del taller (solo construcción)
  const mod = useCompanyModule(), isCons = mod === "construction";
  const [link, setLink] = useState<JobLink | null>(!initial ? defaults?.link ?? null : null);
  const firstCustomer = useRef(true);
  useEffect(() => { if (firstCustomer.current) { firstCustomer.current = false; return; } setLink(null); }, [customerId]); // otro cliente → se quita el enlace
  // Ligado a etapa / medición / instalación → escoge solo el tipo de trabajo de construcción que corresponde (si no hay uno)
  useEffect(() => {
    if (!isCons || !link || typeId) return;
    const want = link.kind === "project" ? ["trabajo en la obra", "site work"] : link.visit === "measure" ? ["medición", "measurement"] : ["instalación", "install", "entrega", "delivery"];
    const ty = types.find((x) => x.is_active && want.includes(x.name.trim().toLowerCase()));
    if (ty) applyType(ty.id);
  }, [link]); // eslint-disable-line react-hooks/exhaustive-deps
  const [leadNotify, setLeadNotify] = useState(true);
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? "normal");
  const [tagIds, setTagIds] = useState<string[]>(initial?.tag_ids ?? []);
  const [estimate, setEstimate] = useState(initial ? String(initial.estimated_total || "") : "");
  // Paso 7.1e: precio calculado (limpieza) → renglones del trabajo y estimado
  const [calcPrice, setCalcPrice] = useState<PriceResult | null>(null);
  useEffect(() => { if (calcPrice) setEstimate(String(calcPrice.total)); }, [calcPrice]);
  // Paso 7.3b: la calculadora va en una ventana emergente que se abre sola al elegir el tipo (solo Limpieza, trabajo nuevo)
  const [cleanPrices, setCleanPrices] = useCleaningPrices(companyId);
  const [calcState, setCalcState] = useState<CalcState | null>(null);
  const [priceOpen, setPriceOpen] = useState(false);
  const activeTypesAll = types.filter((x) => x.is_active);
  const priceSnap = useRef<{ calcPrice: typeof calcPrice; calcState: CalcState | null; estimate: string } | null>(null);
  // Toda empresa de limpieza: al elegir cualquier tipo se abre la calculadora (el servicio se puede cambiar dentro)
  const hasCalc = (id: string) => Boolean(cleanPrices && id);
  // Guardar precio: si se eligió otro servicio, el tipo de trabajo del formulario cambia al que le corresponde
  function savePrice() {
    setPriceOpen(false);
    const svc = calcPrice?.svc;
    if (!svc || !cleanPrices) return;
    const cur = types.find((x) => x.id === typeId);
    if (cur && serviceForType(cur.name, cleanPrices) === svc) return;
    const match = activeTypesAll.find((x) => serviceForType(x.name, cleanPrices) === svc);
    if (match) applyType(match.id);
  }
  function openPrice() { priceSnap.current = { calcPrice, calcState, estimate }; setPriceOpen(true); }
  function cancelPrice() { const s0 = priceSnap.current; if (s0) { setCalcPrice(s0.calcPrice); setCalcState(s0.calcState); setEstimate(s0.estimate); } setPriceOpen(false); }
  const [techNotes, setTechNotes] = useState(initial?.tech_notes ?? "");
  const [officeNotes, setOfficeNotes] = useState(initial?.office_notes ?? "");
  const [checklist, setChecklist] = useState<CheckRow[]>(initial?.checklist ?? []);
  const autoTpl = useRef<string[] | null>(null);
  const [newCheck, setNewCheck] = useState("");

  // Agenda
  const visit = initial?.visit ?? null;
  const visitLocked = Boolean(visit && !["unscheduled", "scheduled"].includes(visit.status));
  const s0 = visit?.starts_at ? new Date(visit.starts_at) : defaults?.start ? new Date(defaults.start) : null;
  const e0 = visit?.ends_at ? new Date(visit.ends_at) : defaults?.end ? new Date(defaults.end) : null;
  const fallbackStart = Math.max(timeToMin(settings.day_start), 8 * 60);
  const [scheduleNow, setScheduleNow] = useState(editing ? Boolean(visit?.starts_at) || !visit : !defaults?.unscheduled);
  const [date, setDate] = useState(isoDay(s0 ?? dayStart(new Date())));
  const [startMin, setStartMin] = useState(s0 ? minutesOf(s0) : fallbackStart);
  const [endMin, setEndMin] = useState(e0 ? (minutesOf(e0) || 24 * 60 - 15) : (s0 ? minutesOf(s0) : fallbackStart) + settings.default_duration_min);
  const [arrival, setArrival] = useState(visit?.arrival_window_min ?? settings.default_arrival_window_min);
  const [techIds, setTechIds] = useState<string[]>(visit?.tech_ids?.length ? [visit.lead_id ?? visit.tech_ids[0], ...visit.tech_ids.filter((x) => x !== (visit.lead_id ?? visit.tech_ids[0]))] : defaults?.tech ? [defaults.tech] : []);

  // Paso 7.4: cuadrilla (solo Limpieza). Al elegirla, sus miembros con app quedan como colaboradores (la encargada primero).
  const crews = useCrews(companyId);
  const [crewId, setCrewId] = useState("");
  const crewTouched = useRef(false);
  useEffect(() => {
    if (!visit?.id || !crews.length) return;
    createClient().from("job_visits").select("crew_id").eq("id", visit.id).maybeSingle()
      .then(({ data }) => { if (!crewTouched.current && data?.crew_id) setCrewId(data.crew_id as string); }, () => null);
  }, [visit?.id, crews.length]);
  function pickCrew(id: string) {
    crewTouched.current = true;
    setCrewId(id);
    const c = crews.find((x) => x.id === id);
    if (c) setTechIds(crewAppIds(c, new Set(team.filter((m) => receivesJobs(m)).map((m) => m.user_id))));
  }

  const [saving, setSaving] = useState(false);
  // Avisos: técnicos (push + correo) y, si se pide, el cliente
  const notify = (body: Record<string, unknown>) => fetch("/api/jobs/notify", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const [error, setError] = useState("");
  const [cancelAsk, setCancelAsk] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const customer = customers.find((c) => c.id === customerId) ?? null;
  // Modal: el botón Save de arriba necesita saber si se está guardando o si hubo un error
  const onState = modal.onState, onCustomer = modal.onCustomer;
  const sum1 = scheduleNow && date ? `${jt.date(fromIsoDay(date), { weekday: "short", day: "numeric", month: "long" })}, ${jt.range(atMinute(fromIsoDay(date), startMin), atMinute(fromIsoDay(date), endMin))}` : w("noDate");
  const sum2 = [customer?.display_name ?? w("noCustomer"), techIds.map((id) => team.find((m) => m.user_id === id)?.full_name).filter(Boolean).join(", ") || w("noTech")].join(" · ");
  useEffect(() => { onState?.({ saving, error, sum: [sum1.charAt(0).toUpperCase() + sum1.slice(1), sum2] }); }, [saving, error, sum1, sum2, onState]);
  useEffect(() => { onCustomer?.(customerId); }, [customerId, onCustomer]);
  // Solo técnicos (si ya estaba asignado alguien de la oficina, también se muestra para poder quitarlo)
  const techFirst = useMemo(() => team.filter((m) => receivesJobs(m) || (visit?.tech_ids ?? []).includes(m.user_id)), [team, visit]);
  const [notifyCust, setNotifyCust] = useState(settings.notify_customer === "always");
  const activeTypes = types.filter((x) => x.is_active || x.id === typeId);

  // Direcciones (Job Sites) del cliente elegido
  useEffect(() => {
    if (!customerId) { setAddresses([]); return; }
    let alive = true;
    createClient().from("customer_addresses").select("id, label, street, unit, city, state, zip, is_primary").eq("customer_id", customerId)
      .order("is_primary", { ascending: false }).order("created_at").then(({ data }) => {
        if (!alive) return;
        const list = (data ?? []) as Addr[];
        setAddresses(list);
        setAddressId((cur) => (cur && list.some((a) => a.id === cur) ? cur : list[0]?.id ?? ""));
        // Paso 6.28: cliente sin direcciones → se abre de una vez el campo con sugerencias de Google
        setNewSite((s) => (list.length === 0 ? s ?? EMPTY_SITE : null));
      });
    return () => { alive = false; };
  }, [customerId]);

  function applyType(id: string) {
    setTypeId(id);
    const ty = types.find((x) => x.id === id);
    if (ty && !editing) setEndMin(Math.min(24 * 60 - 15, startMin + ty.default_duration_min));
    if (!editing) typeChecklist(id);
  }
  function pickType(id: string) {
    if (id === "__new") { setTypeNew(true); return; }
    if (id !== typeId) setFormPick(null); // el formulario se escoge solo según el tipo
    applyType(id);
    // Paso 10.5e: también al editar (ej. trabajo que viene de una cotización) se abre la calculadora al cambiar el tipo
    if (id !== typeId) {
      setCalcPrice(null);
      if (hasCalc(id)) { priceSnap.current = { calcPrice: null, calcState, estimate: "" }; setPriceOpen(true); }
    }
  }
  // Paso 7.1: el tipo de trabajo trae su checklist (ej. Deep cleaning → horno, refrigerador, baseboards…).
  // Si el checklist todavía es el que puso el tipo anterior, se cambia por el del nuevo tipo.
  function typeChecklist(id: string) {
    {
      const tp = templates.find((x) => x.job_type_id === id);
      setChecklist((l) => {
        const prev = autoTpl.current;
        const untouched = !l.length || (prev !== null && l.length === prev.length && l.every((c, i) => c.label === prev[i]));
        if (!untouched) return l;
        const next = tp ? tp.items.filter((i) => i.label?.trim()).map((i) => ({ label: i.label, required: i.required !== false })) : [];
        autoTpl.current = next.map((c) => c.label);
        return next;
      });
    }
  }
  // Paso 7.1: si el trabajo nuevo ya viene con un tipo, carga su checklist al abrir
  useEffect(() => { if (!editing && typeId && !checklist.length) typeChecklist(typeId); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  function pickStart(m: number) { const dur = endMin - startMin; setStartMin(m); setEndMin(Math.min(24 * 60 - 15, m + Math.max(15, dur))); }
  function toggleTech(id: string) { setTechIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); }
  function makeLead(id: string) { setTechIds((l) => [id, ...l.filter((x) => x !== id)]); }
  function addCheck() { const v = newCheck.trim(); if (!v) return; setChecklist((l) => [...l, { label: v, required: true }]); setNewCheck(""); }
  function addTemplate(id: string) {
    const tp = templates.find((x) => x.id === id); if (!tp) return;
    setChecklist((l) => [...l, ...tp.items.filter((i) => i.label?.trim() && !l.some((x) => x.label === i.label)).map((i) => ({ label: i.label, required: i.required !== false }))]);
  }

  async function saveSite(): Promise<string | null> {
    if (!newSite || siteBlank(newSite) || !customerId) return addressId || null;
    if (!siteReady(newSite)) { setError(t("eSite")); return null; }
    const id = await insertSite(createClient(), companyId, customerId, newSite, t("jobSiteLabel"), addresses.length === 0);
    if (!id) setError(t("eSiteSave"));
    return id;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!customerId && !title.trim()) return setError(t("eCustomer"));
    if (scheduleNow && endMin <= startMin) return setError(t("eTime"));
    if (estimate && Number.isNaN(Number(estimate))) return setError(t("eEstimate"));
    setSaving(true); setError("");
    const siteId = await saveSite();
    if (newSite && !siteBlank(newSite) && !siteId) { setSaving(false); return; }
    const day = fromIsoDay(date);
    const starts = atMinute(day, startMin), ends = atMinute(day, endMin);
    const sb = createClient();

    if (!editing) {
      const { data, error: err } = await sb.rpc("job_create", {
        p_company: companyId,
        p: {
          customer_id: customerId, address_id: siteId, job_type_id: typeId || null, title: title.trim(), description: description.trim(),
          office_notes: officeNotes.trim(), tech_notes: techNotes.trim(), priority, estimated_total: calcPrice ? calcPrice.total : Number(estimate) || 0, tag_ids: tagIds,
          lines: calcPrice ? calcPrice.lines : [],
          checklist: checklist.map((c) => ({ label: c.label, required: c.required })),
          visit: { starts_at: scheduleNow ? starts.toISOString() : null, ends_at: scheduleNow ? ends.toISOString() : null, arrival_window_min: arrival, tech_ids: techIds, lead_id: techIds[0] ?? null },
        },
      });
      if (err || !data) { setSaving(false); return setError(jobError(err)); }
      // Paso C.10: ligar el trabajo a la etapa del proyecto o a la orden del taller
      if (link) {
        await sb.from("jobs").update(link.kind === "project"
          ? { construction_project_id: link.project_id, construction_stage_id: link.stage_id }
          : { cabinet_order_id: link.order_id, cabinet_visit: link.visit }).eq("id", data).then(() => null, () => null);
      }
      // Paso M.1b: formulario escogido solo para este trabajo
      if (formPick) await sb.from("jobs").update(formCols(formPick)).eq("id", data).then(() => null, () => null);
      // Paso 7.3c: el código promocional cuenta 1 en cuanto se pone en el trabajo
      if (calcPrice?.coupon) await sb.rpc("coupon_apply", { p_company: companyId, p_code: calcPrice.coupon.code, p_kind: "job", p_ref: data, p_amount: calcPrice.coupon.off }).then(() => null, () => null);
      if (crewId) await sb.rpc("visit_set_crew", { p_job: data, p_visit: null, p_crew: crewId }).then(() => null, () => null);
      if (techIds.length) await notify({ jobId: data, assignAll: true });
      if (fromLead) await fetch("/api/leads/converted", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lead: fromLead, job: data, notify: leadNotify && scheduleNow }) }).catch(() => null);
      setSaving(false);
      return modal.onSaved(date, scheduleNow);
    }

    // ----- Editar -----
    const job = initial!;
    let snap: Record<string, unknown> = {};
    if (customerId !== job.customer_id || (siteId ?? null) !== job.address_id) {
      const site = siteId ? (await sb.from("customer_addresses").select("label, street, unit, city, state, zip, country").eq("id", siteId).maybeSingle()).data : null;
      snap = { customer_id: customerId, customer_name: customer?.display_name ?? "", customer_phone: customer?.phone ?? null, address_id: siteId, site_address: site };
    }
    const { error: upErr } = await sb.from("jobs").update({
      ...snap, job_type_id: typeId || null, title: title.trim() || null, description: description.trim() || null, priority,
      office_notes: officeNotes.trim() || null, tech_notes: techNotes.trim() || null, estimated_total: Number(estimate) || 0, ...(formPick ? formCols(formPick) : { form_kind: null, form_def_id: null }), updated_at: new Date().toISOString(),
    }).eq("id", job.id);
    if (upErr) { setSaving(false); return setError(jobError(upErr)); }
    // Paso 10.5e: precio de la calculadora → renglones del trabajo (cambia los de oficina/cotización) y estimado
    if (calcPrice) {
      const { error: lnErr } = await sb.rpc("job_replace_lines", { p_job: job.id, p_lines: calcPrice.lines, p_total: calcPrice.total });
      if (lnErr && !/does not exist|schema cache/i.test(lnErr.message)) { setSaving(false); return setError(jobError(lnErr)); }
      if (calcPrice.coupon) await sb.rpc("coupon_apply", { p_company: companyId, p_code: calcPrice.coupon.code, p_kind: "job", p_ref: job.id, p_amount: calcPrice.coupon.off }).then(() => null, () => null);
    }

    // Etiquetas
    const gone = job.tag_ids.filter((x) => !tagIds.includes(x)), added = tagIds.filter((x) => !job.tag_ids.includes(x));
    if (gone.length) await sb.from("job_tag_links").delete().eq("job_id", job.id).in("tag_id", gone);
    if (added.length) await sb.from("job_tag_links").insert(added.map((tag_id) => ({ job_id: job.id, tag_id })));
    // Checklist
    const keep = checklist.filter((c) => c.id).map((c) => c.id as string);
    const removed = job.checklist.filter((c) => c.id && !keep.includes(c.id)).map((c) => c.id as string);
    if (removed.length) await sb.from("job_checklist").delete().in("id", removed);
    await Promise.all(checklist.map((c, i) => (c.id
      ? sb.from("job_checklist").update({ label: c.label, is_required: c.required, position: i }).eq("id", c.id)
      : sb.from("job_checklist").insert({ company_id: companyId, job_id: job.id, label: c.label, is_required: c.required, position: i }))));
    // Agenda y técnicos
    let schedErr = null;
    if (!visitLocked) {
      if (scheduleNow) {
        const r = visit
          ? await sb.rpc("visit_schedule", { p_visit: visit.id, p_starts: starts.toISOString(), p_ends: ends.toISOString(), p_window: arrival, p_techs: techIds, p_lead: techIds[0] ?? null })
          : await sb.rpc("job_schedule", { p_job: job.id, p_starts: starts.toISOString(), p_ends: ends.toISOString(), p_window: arrival, p_techs: techIds, p_lead: techIds[0] ?? null });
        schedErr = r.error;
      } else if (visit) {
        if (visit.starts_at) schedErr = (await sb.rpc("visit_unschedule", { p_visit: visit.id })).error;
        if (!schedErr) {
          await sb.from("job_visit_techs").delete().eq("visit_id", visit.id);
          if (techIds.length) await sb.from("job_visit_techs").insert(techIds.map((user_id, i) => ({ visit_id: visit.id, user_id, company_id: companyId, is_lead: i === 0 })));
          await sb.from("job_visits").update({ arrival_window_min: arrival }).eq("id", visit.id);
        }
      }
    }
    if (schedErr) { setSaving(false); return setError(jobError(schedErr)); }
    if (crewTouched.current) await sb.rpc("visit_set_crew", { p_job: job.id, p_visit: visit?.id ?? null, p_crew: crewId || null }).then(() => null, () => null);
    if (!visitLocked) {
      const was = visit?.tech_ids ?? [];
      const moved = scheduleNow && (!visit?.starts_at || new Date(visit.starts_at).getTime() !== starts.getTime() || new Date(visit.ends_at ?? 0).getTime() !== ends.getTime());
      const assigned = techIds.filter((x) => !was.includes(x)), unassigned = was.filter((x) => !techIds.includes(x));
      if (assigned.length || unassigned.length || moved) {
        await notify({ ...(visit ? { visitId: visit.id } : { jobId: job.id }), assigned, unassigned, moved, notifyCustomer: Boolean(moved && visit?.starts_at && notifyCust && customerId) });
      }
    }
    setSaving(false);
    modal.onSaved(date, scheduleNow);
  }

  async function cancelJob() {
    if (!initial) return;
    if (!cancelReason.trim()) return setError(t("eCancel"));
    setSaving(true);
    const { error: err } = await createClient().rpc("job_cancel", { p_job: initial.id, p_reason: cancelReason.trim() });
    setSaving(false);
    if (err) return setError(jobError(err));
    modal.onDone?.("cancelled");
  }
  async function restoreJob() {
    if (!initial) return;
    setSaving(true);
    const { error: err } = await createClient().rpc("job_restore", { p_job: initial.id });
    setSaving(false);
    if (err) return setError(jobError(err));
    modal.onDone?.("restored");
  }

  // Paso 6.5: aviso si alguien elegido está de descanso a esa hora
  const offHits = useMemo(() => {
    if (!modal.offs?.length || !scheduleNow || !techIds.length) return [];
    const day = fromIsoDay(date), a = atMinute(day, startMin), b = atMinute(day, endMin);
    return modal.offs.filter((o) => techIds.includes(o.user_id) && overlaps(o, a, b));
  }, [modal.offs, scheduleNow, techIds, date, startMin, endMin]);

  const formNow = forms.find(formPick ?? typeFormValue(types.find((x) => x.id === typeId))) ?? forms.find("work") ?? forms.choices[0];
  const lateNow = afterHoursOf(atMinute(fromIsoDay(date), startMin), atMinute(fromIsoDay(date), endMin), settings);
  const body = (
    <>
      <div className={LEFT}>
        {initial?.cancelled_at && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-[14px] text-slate-700"><b className="font-semibold">{t("cancelledB")}</b> {initial.cancel_reason}</p>
            <button type="button" onClick={restoreJob} className="ml-auto rounded-lg border border-[#0f766e] px-3 py-1.5 text-[13px] font-semibold text-[#0f766e] hover:bg-[#f3fbf8]">{t("restore")}</button>
          </div>
        )}
        {fromLead && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-[#bfe7de] bg-[#f6fbfa] px-4 py-3">
            <p className="text-[14px] font-medium text-[#0b5e57]">{tl("fromLead")}</p>
            <label className="flex items-center gap-2 text-[13.5px] text-slate-700">
              <input type="checkbox" checked={leadNotify} onChange={(e) => setLeadNotify(e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-[#0f766e]" />{tl("emailConfirm")}
            </label>
          </div>
        )}
        <WhoBlock title={w("who")} companyId={companyId} customers={customers} customerId={customerId} onPick={setCustomerId}
          onCreated={(c) => { setCustomers((l) => [c, ...l]); setCustomerId(c.id); }}
          site={{ addresses, id: addressId, onId: setAddressId, draft: newSite, onDraft: setNewSite }} />
        {isCons && !editing && customerId && (
          <JobConstructionLink customerId={customerId} value={link} onChange={setLink} onSuggestTitle={(x) => setTitle((cur) => cur.trim() ? cur : x)} />
        )}
        <WhatCard id="j-title" label={w("what")} value={title} onChange={setTitle} placeholder={w("whatPh")} details={description} onDetails={setDescription} detailsLabel={t("details")} detailsPh={w("detailsPh")}>
          <div className={WHAT_CELL}>
            <SelectMenu size="cell" cellLabel={t("type")} value={typeId} ariaLabel={t("type")} placeholder={t("chooseType")}
              options={[{ value: "", label: t("noType") }, ...activeTypes.map((x) => ({ value: x.id, label: x.name, note: forms.nameOf(typeFormValue(x)) })), { value: "__new", label: `+ ${tf("newType")}`, divider: true }]} onChange={pickType} />
          </div>
          {/* Paso C.10f: en construcción no hay "Estimado" (se cobra con la cotización / factura de avance o la orden) */}
          {!isCons && <MoneyCell id="j-est" label={w("estimate")} value={estimate} onChange={setEstimate} readOnly={Boolean(calcPrice)} />}
        </WhatCard>
        {/* Paso M.0b: el tipo dice si lleva permiso de la ciudad */}
        {hasPermits(mod) && !link && ["yes", "depends"].includes(types.find((x) => x.id === typeId)?.permit ?? "") && typeId !== (initial?.job_type_id ?? "") && (
          <p className="rounded-2xl border border-[#e8713a] bg-[#fff4ea] px-4 py-2.5 text-[14px] font-semibold text-[#a8470f]">{tp(types.find((x) => x.id === typeId)?.permit === "yes" ? "willCreate" : "willCheck")}</p>
        )}
        {typeNew && (
          <NewTypeModal companyId={companyId} forms={forms} count={types.length} duration={settings.default_duration_min} onClose={() => setTypeNew(false)}
            onCreated={(ty) => {
              setTypeNew(false); setMadeTypes((l) => [...l, ty]); setTypeId(ty.id); setFormPick(null);
              if (!editing) setEndMin(Math.min(24 * 60 - 15, startMin + ty.default_duration_min));
            }} />
        )}
        {typeId && hasCalc(typeId) && cleanPrices && (
          <div>
            <PriceSummary total={calcPrice?.total ?? null} lines={calcPrice?.lines ?? []} onEdit={openPrice} emptyText={calcState && !calcState.on ? t("priceManual") : editing ? t("priceKeep", { amt: `$${(Number(estimate) || 0).toFixed(2)}` }) : undefined} />
            <PriceModal open={priceOpen} title={types.find((x) => x.id === typeId)?.name ?? ""} subtitle={t("priceSub")} onClose={cancelPrice} onSave={savePrice}
              canSave={!(calcState?.on && !calcPrice)} saveHint={t("priceNeedSqft")}>
              <JobCleaningPrice companyId={companyId} typeName={types.find((x) => x.id === typeId)?.name ?? ""} onChange={setCalcPrice}
                prices={cleanPrices} onPrices={setCleanPrices} embedded initial={calcState} onState={setCalcState} />
            </PriceModal>
          </div>
        )}
        <section>
          <Options label={t("priority")} kind="radio" items={PRIORITIES} isOn={(v) => v === priority} onPick={(v) => setPriority(v as Priority)} />
          {tags.length > 0 && <Options label={t("tags")} kind="checkbox" items={tags.map((x) => ({ value: x.id, label: x.name, color: x.color }))} isOn={(v) => tagIds.includes(v)}
            onPick={(v) => setTagIds((l) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]))} />}
        </section>

        <section className={EXTRA}>
          <Small>{w("extras")}</Small>
          <Folds>
            <Fold icon="form" title={tf("form")} sum={formNow ? `${formNow.name} · ${w("nQuestions", { n: formNow.questions })}` : ""} hint={tf("formHint")}>
              <JobFormCard companyId={companyId} forms={forms} value={formPick ?? typeFormValue(types.find((x) => x.id === typeId))} onPick={setFormPick} />
            </Fold>
            <Fold icon="list" title={t("checklist")} sum={checklist.length ? w("nTasks", { n: checklist.length }) : w("none")} hint={t("checklistHint")}>
              <div className="space-y-2">
                {checklist.map((c, i) => (
                  <div key={c.id ?? `n${i}`} className="flex items-center gap-2 rounded-[11px] border border-slate-200 bg-white px-3 py-2">
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${c.done ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-slate-300"}`}>
                      {c.done && <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.6"><path d="m5 10.5 3 3 7-7" /></svg>}
                    </span>
                    <input value={c.label} aria-label={t("checklist")} onChange={(e) => setChecklist((l) => l.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} className="min-w-0 flex-1 bg-transparent text-[14px] text-[#0b1f3a] focus:outline-none" />
                    <button type="button" onClick={() => setChecklist((l) => l.map((x, j) => (j === i ? { ...x, required: !x.required } : x)))}
                      className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${c.required ? "bg-[#fff1f2] text-[#be123c]" : "bg-slate-100 text-slate-600"}`}>{c.required ? tc("required") : tc("optional")}</button>
                    <button type="button" onClick={() => setChecklist((l) => l.filter((_, j) => j !== i))} aria-label={t("removeTask")} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600">
                      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
                    </button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <input value={newCheck} onChange={(e) => setNewCheck(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCheck(); } }} aria-label={t("addTaskPh")} placeholder={t("addTaskPh")} className={`${NOTE} h-11 !py-0`} />
                  <button type="button" onClick={addCheck} className="shrink-0 rounded-[11px] bg-[#d3eee6] px-4 text-[14px] font-bold text-[#0b5a54] transition-colors hover:bg-[#bfe5da]">{tc("add")}</button>
                </div>
                {templates.length > 0 && <SelectMenu value="" ariaLabel={t("fromTpl")} placeholder={t("fromTplPh")} options={templates.map((x) => ({ value: x.id, label: x.name }))} onChange={addTemplate} />}
              </div>
            </Fold>
            {/* Paso C.10f: construcción → una sola nota (la ve todo el equipo que va) */}
            <Fold icon="note" title={isCons ? tcj("notesLabel") : w("noteTech")} sum={techNotes.trim() || w("empty")} hint={isCons ? tcj("notesHint") : t("forTechHint")}>
              <textarea aria-label={w("noteTech")} value={techNotes} onChange={(e) => setTechNotes(e.target.value)} rows={3} className={NOTE} />
            </Fold>
            {!isCons && (
              <Fold icon="lock" title={w("noteOffice")} sum={officeNotes.trim() || w("empty")} hint={t("officeOnlyHint")}>
                <textarea aria-label={w("noteOffice")} value={officeNotes} onChange={(e) => setOfficeNotes(e.target.value)} rows={3} className={NOTE} />
              </Fold>
            )}
          </Folds>
        </section>
      </div>

      <div className={RIGHT}>
        {visitLocked ? (
          <p className="rounded-[14px] bg-white px-[18px] py-4 text-[14px] text-slate-700">{t("locked", { n: visit!.visit_no })}</p>
        ) : (
          <>
            <Seg aria={t("schedule")} value={scheduleNow} onChange={setScheduleNow} opts={[{ value: true, label: w("setDate") }, { value: false, label: w("noDate") }]} />
            {scheduleNow ? (
              <>
                <DayPick title={w("day")} value={date} onChange={setDate} workDays={settings.business_days} />
                <div>
                  <Big>{w("time")}</Big>
                  <TimePick start={startMin} end={endMin} onStart={pickStart} onEnd={setEndMin} />
                  {lateNow && (
                    <p className="mt-2 flex items-center gap-2.5 rounded-xl bg-[#e8e6fb] px-3 py-2 text-[13px] text-[#322c86]">
                      <AfterHoursMoon size={18} /><span><b className="font-bold">{w("after")}</b> {w("afterText", { fee: afterHoursFee(settings, 100)?.label ?? "none" })}</span>
                    </p>
                  )}
                </div>
                <ArrivalPick value={arrival} onChange={setArrival} start={startMin} />
                {editing && visit?.starts_at && customerId && settings.notify_customer !== "never" && (
                  <label className="flex cursor-pointer items-start gap-2.5 text-[14px] text-slate-700">
                    <input type="checkbox" checked={notifyCust} onChange={(e) => setNotifyCust(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#0f766e]" />{t("emailCust")}
                  </label>
                )}
              </>
            ) : (
              <p className="rounded-[14px] bg-white px-[18px] py-4 text-[14px] text-slate-700">{t.rich("toSchedule", { b: (c) => <b className="font-semibold text-[#0b1f3a]">{c}</b> })}</p>
            )}
            <div>
              <Big>{w("team")}</Big>
              {crews.length > 0 && <div className="mb-2.5"><CrewPicker crews={crews} value={crewId} onChange={pickCrew} /></div>}
              {techFirst.length === 0 ? <p className="text-[13.5px] text-slate-600">{t("noCollabs")}</p> : <People team={techFirst} ids={techIds} onToggle={toggleTech} onLead={makeLead} />}
              {offHits.map((o) => {
                const m = team.find((x) => x.user_id === o.user_id);
                const s = new Date(o.starts_at), l = lastDay(o);
                return (
                  <p key={o.id} role="alert" className="mt-2 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: OFF_COLOR[o.kind] }} />
                    {t("offWarn", { name: m?.full_name ?? "", kind: t(`offKind.${o.kind}` as never), when: o.all_day ? (s.toDateString() === l.toDateString() ? jt.dayShort(s) : `${jt.dayShort(s)} – ${jt.dayShort(l)}`) : `${jt.time(s)} – ${jt.time(new Date(o.ends_at))}` })}
                  </p>
                );
              })}
            </div>
          </>
        )}
      </div>
    </>
  );

  // Dentro de "Nuevo" el encabezado y el pie son de la ventana; al editar los pone el formulario
  if (!modal.onClose) return <form id={modal.formId} onSubmit={submit} noValidate autoComplete="off" className={`${COLS} h-full`}>{body}</form>;
  return (
    <form id={modal.formId} onSubmit={submit} noValidate autoComplete="off" className="flex h-full min-h-0 flex-col bg-white">
      <WinHead title={editing ? t("editTitle", { n: initial!.number }) : t("newTitle")} onClose={modal.onClose} />
      <div className={COLS}>{body}</div>
      {cancelAsk && (
        <div className="shrink-0 border-t border-red-200 bg-red-50 px-[18px] py-4 md:px-7">
          <p className="text-[14px] font-semibold text-[#0b1f3a]">{t("cancelQ")}</p>
          <p className="text-[13px] text-slate-600">{t("cancelText")}</p>
          <textarea autoFocus value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} rows={2} placeholder={t("reasonPh")} aria-label={t("reasonPh")} className={`${NOTE} mt-2.5`} />
          <div className="mt-2.5 flex gap-2">
            <button type="button" onClick={cancelJob} disabled={saving} className="h-11 rounded-[11px] bg-[#be123c] px-4 text-[14px] font-semibold text-white hover:bg-[#9f1239] disabled:opacity-60">{t("cancelJob")}</button>
            <button type="button" onClick={() => setCancelAsk(false)} className="h-11 rounded-[11px] px-3 text-[14px] font-medium text-slate-700 hover:bg-white">{t("keep")}</button>
          </div>
        </div>
      )}
      <WinFoot sum={[sum1.charAt(0).toUpperCase() + sum1.slice(1), sum2]} error={error} saving={saving} save={editing ? tc("saveChanges") : t("createJob")} onCancel={modal.onClose}
        danger={editing && !cancelAsk && !initial?.cancelled_at && initial?.status !== "completed" ? { label: t("cancelJob"), onClick: () => setCancelAsk(true) } : undefined} />
    </form>
  );
}
