"use client";

import { lockScroll } from "@/lib/use-scroll-lock";
import type { JobLink } from "@/components/construction/JobConstructionLink";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { askConfirm } from "@/lib/confirm";
import { Big, COLS, DayPick, LEFT, NOTE, Options, People, RIGHT, Seg, Small, TimePick, WIN_BOX, WinFoot, WinHead } from "@/components/ui/WindowKit";
import WhoBlock from "@/components/jobs/WhoBlock";
import DatePicker from "@/components/ui/DatePicker";
import type { PayerOption } from "@/components/expenses/ExpensesWorkspace";
import JobForm from "@/components/jobs/JobForm";
import {
  CalVisit, ChecklistTemplate, JobSettings, JobTag, JobType, TeamMember,
  addDays, atMinute, dayStart, fromIsoDay, isoDay, minutesOf, receivesJobs,
} from "@/lib/jobs";
import { OFF_COLOR, OFF_KINDS, OffKind, TimeOff, lastDay, overlaps } from "@/lib/time-off";

// =====================================================================
// Paso 6.5 — Modal grande con fondo gris (al arrastrar en el calendario o con "+ New job")
// Pestañas: Job (nuestro formulario de siempre, ya lleno) · Quote · Time off. Save / Cancel arriba.
// Abre al instante: todo lo que necesita ya viene cargado con el calendario.
// =====================================================================
type TabState = { saving: boolean; error: string; sum?: string[] };
export type NewTab = "job" | "quote" | "off";
export type NewSlot = { day: Date; startMin: number; endMin: number; techId: string | null; dragged: boolean; unscheduled?: boolean;
  extra?: { customer?: string; lead?: string; title?: string; description?: string; site?: string; link?: JobLink | null } }; // Paso 9.3b: trabajo desde un lead · C.10f: ligado a etapa/orden

export default function NewItemModal({
  companyId, settings, types, tags, team, templates, customers, offs, visits, canQuote, offReady,
  slot, tab: tab0, editOff, onClose: close, onSaved,
}: {
  companyId: string; settings: JobSettings; types: JobType[]; tags: JobTag[]; team: TeamMember[]; templates: ChecklistTemplate[];
  customers: PayerOption[]; offs: TimeOff[]; visits: CalVisit[]; canQuote: boolean; offReady: boolean;
  slot: NewSlot; tab?: NewTab; editOff?: TimeOff | null;
  onClose: () => void; onSaved: (msg: string, date?: string) => void;
}) {
  const t = useTranslations("newItem");
  const tc = useTranslations("common");
  const [tab, setTab] = useState<NewTab>(editOff ? "off" : tab0 ?? "job");
  const [state, setState] = useState<Record<NewTab, TabState>>({
    job: { saving: false, error: "" }, quote: { saving: false, error: "" }, off: { saving: false, error: "" },
  });
  const [custId, setCustId] = useState<string | null>(null);
  const setJobState = useCallback((s: TabState) => setState((x) => ({ ...x, job: s })), []);
  const setOffState = useCallback((s: TabState) => setState((x) => ({ ...x, off: s })), []);
  const setQuoteState = useCallback((s: TabState) => setState((x) => ({ ...x, quote: s })), []);

  // X, Cancelar o Esc: si ya escribió algo, primero pregunta
  const tw = useTranslations("formWin");
  const dirty = useRef(false);
  const onClose = useCallback(async () => {
    if (dirty.current && !(await askConfirm({ title: tw("leaveQ"), message: tw("leaveMsg"), confirmLabel: tw("leave"), cancelLabel: tw("stay") }))) return;
    close();
  }, [close, tw]);
  // Esc cierra (si un menú abierto no lo usó antes) · sin desplazar la página de atrás
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[data-confirm-open]")) onClose(); };
    window.addEventListener("keydown", esc);
    const unlock = lockScroll();
    return () => { window.removeEventListener("keydown", esc); unlock(); };
  }, [onClose]);

  const s = atMinute(slot.day, slot.startMin), e = atMinute(slot.day, slot.endMin);
  const jobDefaults = useMemo(() => ({ start: s.toISOString(), end: e.toISOString(), tech: slot.techId ?? undefined, unscheduled: slot.unscheduled, ...(slot.extra ?? {}) }),
    [slot]); // eslint-disable-line react-hooks/exhaustive-deps

  const TABS: { id: NewTab; label: string }[] = editOff ? [{ id: "off", label: t("tabOff") }] : [
    { id: "job", label: t("tabJob") },
    ...(canQuote ? [{ id: "quote" as const, label: t("tabQuote") }] : []),
    { id: "off", label: t("tabOff") },
  ];
  const cur = state[tab];
  const saveLabel = tab === "job" ? t("createJob") : tab === "quote" ? t("toQuote") : editOff ? tc("saveChanges") : t("saveOff");

  return (
    <div className="fixed inset-0 z-[97] flex items-stretch justify-center bg-slate-900/45 backdrop-blur-[2px] animate-[bp-fade_0.15s_ease-out] sm:items-center sm:p-4"
      onPointerDown={(ev) => ev.stopPropagation()}>
      <div role="dialog" aria-modal="true" aria-labelledby="new-item-title" onInput={() => { dirty.current = true; }} className={`${WIN_BOX} flex flex-col animate-[bp-pop-in_0.18s_ease-out]`}>
        <WinHead id="new-item-title" title={editOff ? t("editOff") : t("title")} onClose={onClose} tabs={TABS} tab={tab} onTab={setTab} />
        {/* Las pestañas se quedan montadas para no perder lo escrito al cambiar */}
        {!editOff && (
          <div className={tab === "job" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            <JobForm companyId={companyId} settings={settings} types={types} tags={tags} team={team} templates={templates} customers={customers}
              defaults={jobDefaults}
              modal={{ formId: "new-job", onState: setJobState, onCustomer: setCustId, offs, onSaved: (date, scheduled) => onSaved(scheduled ? t("jobCreated") : t("jobUnscheduled"), date) }} />
          </div>
        )}
        {!editOff && canQuote && (
          <div className={tab === "quote" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            <QuoteTab companyId={companyId} customers={customers} jobCustomer={custId} onState={setQuoteState} />
          </div>
        )}
        <div className={tab === "off" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
          <TimeOffForm companyId={companyId} team={team} slot={slot} offs={offs} visits={visits} editOff={editOff ?? null} ready={offReady}
            onState={setOffState} onSaved={(msg) => onSaved(msg)} />
        </div>
        <WinFoot sum={cur.sum} error={cur.error} saving={cur.saving} save={saveLabel} onCancel={onClose} form={`new-${tab}`} />
      </div>
    </div>
  );
}

// ---------- Pestaña Quote: elige cliente y sigue en el editor completo de cotizaciones ----------
function QuoteTab({ companyId, customers: initial, jobCustomer, onState }: {
  companyId: string; customers: PayerOption[]; jobCustomer: string | null; onState: (s: TabState) => void;
}) {
  const t = useTranslations("newItem");
  const w = useTranslations("win");
  const router = useRouter();
  const [customers, setCustomers] = useState(initial);
  const [customerId, setCustomerId] = useState<string | null>(jobCustomer);
  const [touched, setTouched] = useState(false);
  // Si ya elegiste cliente en la pestaña Job, aquí sale el mismo
  useEffect(() => { if (!touched) setCustomerId(jobCustomer); }, [jobCustomer, touched]);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!customerId) { onState({ saving: false, error: t("eQuoteCustomer") }); return; }
    onState({ saving: true, error: "" });
    router.push(`/dashboard/quotes/new?customer=${customerId}`);
  }
  return (
    <form id="new-quote" onSubmit={submit} noValidate autoComplete="off" className={`${COLS} h-full`}>
      <div className={LEFT}>
        <WhoBlock title={w("whoQuote")} companyId={companyId} customers={customers} customerId={customerId}
          onPick={(id) => { setTouched(true); setCustomerId(id); onState({ saving: false, error: "" }); }}
          onCreated={(c) => { setCustomers((l) => [c, ...l]); setTouched(true); setCustomerId(c.id); }} />
        <p className="text-[14px] leading-relaxed text-slate-700">{t("quoteHow")}</p>
      </div>
    </form>
  );
}

// ---------- Pestaña Time off: días libres de una o varias personas ----------
export function TimeOffForm({ companyId, team, slot, offs, visits, editOff, ready, onState, onSaved }: {
  companyId: string; team: TeamMember[]; slot: NewSlot; offs: TimeOff[]; visits: CalVisit[]; editOff: TimeOff | null; ready: boolean;
  onState: (s: TabState) => void; onSaved: (msg: string) => void;
}) {
  const t = useTranslations("newItem");
  const tj = useTranslations("jobForm");
  const w = useTranslations("win");
  const tc = useTranslations("common");
  // Primero los colaboradores, luego el resto del equipo
  const people = useMemo(() => [...team].sort((a, b) => Number(receivesJobs(b)) - Number(receivesJobs(a)) || a.full_name.localeCompare(b.full_name)), [team]);
  const s0 = editOff ? new Date(editOff.starts_at) : null;
  const [ids, setIds] = useState<string[]>(editOff ? [editOff.user_id] : slot.techId ? [slot.techId] : []);
  const [kind, setKind] = useState<OffKind>(editOff?.kind ?? "day_off");
  const [allDay, setAllDay] = useState(editOff ? editOff.all_day : !slot.dragged);
  const [from, setFrom] = useState(isoDay(s0 ? dayStart(s0) : slot.day));
  const [to, setTo] = useState(isoDay(editOff ? lastDay(editOff) : slot.day));
  // Por horas: la hora donde tocaste (o lo que arrastraste); si solo tocaste, 4 horas
  const [startMin, setStartMin] = useState(s0 && !editOff?.all_day ? minutesOf(s0) : slot.startMin);
  const [endMin, setEndMin] = useState(editOff && !editOff.all_day ? (minutesOf(new Date(editOff.ends_at)) || 24 * 60 - 15) : slot.dragged ? slot.endMin : Math.min(24 * 60 - 15, slot.startMin + 4 * 60));
  const [note, setNote] = useState(editOff?.note ?? "");
  const [saving, setSaving] = useState(false);

  const range = useMemo(() => {
    if (allDay) { const a = fromIsoDay(from), b = addDays(fromIsoDay(to < from ? from : to), 1); return [a, b] as const; }
    const d = fromIsoDay(from); return [atMinute(d, startMin), atMinute(d, endMin)] as const;
  }, [allDay, from, to, startMin, endMin]);

  // Avisos: trabajos que ya tiene esa persona y días libres que se enciman
  const clashes = useMemo(() => ids.map((id) => {
    const m = team.find((x) => x.user_id === id);
    const jobs = visits.filter((v) => v.tech_ids.includes(id) && v.visit_status !== "cancelled" && v.visit_status !== "completed" && overlaps(v, range[0], range[1]));
    const dup = offs.some((o) => o.user_id === id && o.id !== editOff?.id && overlaps(o, range[0], range[1]));
    return { id, name: m?.full_name ?? "", jobs: jobs.length, dup };
  }).filter((c) => c.jobs || c.dup), [ids, team, visits, offs, range, editOff]);

  function toggle(id: string) { if (editOff) return; setIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); onState({ saving, error: "" }); }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return onState({ saving: false, error: t("eOffSql") });
    if (!ids.length) return onState({ saving: false, error: t("eOffWho") });
    if (allDay && to < from) return onState({ saving: false, error: t("eOffDates") });
    if (!allDay && endMin <= startMin) return onState({ saving: false, error: tj("eTime") });
    setSaving(true); onState({ saving: true, error: "" });
    const sb = createClient();
    const row = { kind, all_day: allDay, starts_at: range[0].toISOString(), ends_at: range[1].toISOString(), note: note.trim() || null };
    const { error } = editOff
      ? await sb.from("team_time_off").update(row).eq("id", editOff.id)
      : await sb.from("team_time_off").insert(ids.map((user_id) => ({ ...row, company_id: companyId, user_id })));
    setSaving(false);
    if (error) return onState({ saving: false, error: /team_time_off_kind|check constraint/i.test(error.message) ? t("eOffKindSql") : t("eOffSave") });
    onState({ saving: false, error: "" });
    const names = ids.map((id) => team.find((m) => m.user_id === id)?.full_name ?? "").filter(Boolean);
    onSaved(editOff ? t("offUpdated") : t("offSaved", { names: names.length > 2 ? t("nPeople", { n: names.length }) : names.join(" & ") }));
  }

  async function remove() {
    if (!editOff) return;
    const name = team.find((m) => m.user_id === editOff.user_id)?.full_name ?? "";
    if (!(await askConfirm({ title: t("delOffQ", { name }), message: t("delOffMsg"), confirmLabel: tc("delete"), tone: "danger" }))) return;
    setSaving(true); onState({ saving: true, error: "" });
    const { error } = await createClient().from("team_time_off").delete().eq("id", editOff.id);
    setSaving(false);
    if (error) return onState({ saving: false, error: t("eOffSave") });
    onState({ saving: false, error: "" });
    onSaved(t("offDeleted"));
  }

  return (
    <form id="new-off" onSubmit={submit} noValidate autoComplete="off" className={`${COLS} h-full`}>
      <div className={LEFT}>
        {!ready && <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">{t("offNeedsSql")}</p>}
        <section>
          <Big>{w("offWho")}</Big>
          <People team={editOff ? people.filter((m) => m.user_id === editOff.user_id) : people} ids={ids} onToggle={toggle} disabled={Boolean(editOff)} />
          {editOff && <p className="mt-1.5 text-[13px] text-slate-600">{t("onePerson")}</p>}
        </section>
        <Options label={t("reason")} kind="radio" items={OFF_KINDS.map((k) => ({ value: k, label: tj(`offKind.${k}` as never), color: OFF_COLOR[k] }))} isOn={(v) => v === kind} onPick={(v) => setKind(v as OffKind)} />
        <section>
          <Small>{t("note")}</Small>
          <textarea id="off-note" aria-label={t("note")} value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder={t("notePh")} className={NOTE} />
        </section>
        {editOff && <div><button type="button" onClick={remove} disabled={saving} className="h-11 rounded-xl px-3 text-[14px] font-semibold text-[#b91c30] transition-colors hover:bg-[#fdeef0] disabled:opacity-60">{t("deleteOff")}</button></div>}
      </div>
      <div className={RIGHT}>
        <Seg aria={t("when")} value={allDay} onChange={setAllDay} opts={[{ value: true, label: t("allDay") }, { value: false, label: t("someHours") }]} />
        {allDay ? (
          <>
            <DayPick title={t("from")} value={from} onChange={(v) => { setFrom(v); if (to < v) setTo(v); }} workDays={[0, 1, 2, 3, 4, 5, 6]} />
            <div><Big>{t("to")}</Big><DatePicker value={to} minDate={from} onChange={(v) => setTo(v || from)} /></div>
          </>
        ) : (
          <>
            <DayPick title={w("day")} value={from} onChange={setFrom} workDays={[0, 1, 2, 3, 4, 5, 6]} />
            <div><Big>{w("time")}</Big><TimePick start={startMin} end={endMin} onStart={(n) => { const d = endMin - startMin; setStartMin(n); setEndMin(Math.min(24 * 60 - 15, n + Math.max(15, d))); }} onEnd={setEndMin} /></div>
          </>
        )}
        {clashes.map((c) => (
          <p key={c.id} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
            {c.jobs ? t("hasJobs", { name: c.name, n: c.jobs }) : ""}{c.jobs && c.dup ? " " : ""}{c.dup ? t("alreadyOff", { name: c.name }) : ""}
          </p>
        ))}
      </div>
    </form>
  );
}
