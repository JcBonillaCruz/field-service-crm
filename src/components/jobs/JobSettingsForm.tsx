"use client";

import TypePermit from "@/components/permits/TypePermit";
import { hasPermits } from "@/lib/permits";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { useSubscriptionsOn } from "@/components/module-ctx";
import { createClient } from "@/lib/supabase/client";
import { inputClass } from "@/components/customers/ui";
import PhaseTemplates from "@/components/jobs/PhaseTemplates";
import TuneUpRanges from "@/components/jobs/forms/TuneUpRanges";
import { TradeRanges } from "@/components/jobs/forms/TradeForms";
import Link from "next/link";
import { formCols, typeFormValue } from "@/lib/form-builder";
import { useFormChoices } from "@/components/jobs/forms/JobFormCard";
import { usesTuneUp } from "@/lib/admin-data";
import { useCompanyModule } from "@/components/AppShell";
import CustomerNoticeSettings from "@/components/jobs/CustomerNoticeSettings";
import PoolSettingsBox from "@/components/pools/PoolSettingsBox";
import type { PoolSettings } from "@/lib/pools";
import TreePricesBox from "@/components/trees/TreePricesBox";
import type { TreePrices } from "@/lib/trees";
import SelectMenu from "@/components/ui/SelectMenu";
import ColorPicker from "@/components/ui/ColorPicker";
import { confirmDelete } from "@/lib/confirm";
import { TechDot } from "@/components/jobs/EventBar";
import { ChecklistTemplate, JobSettings, JobTag, JobType, TECH_COLORS, TeamMember, ARRIVAL_WINDOWS, durationLabel, receivesJobs } from "@/lib/jobs";

import { useTranslations } from "next-intl";
import CleaningPricesEditor from "@/components/jobs/CleaningPricesEditor";
import ReportDefaultsSettings from "@/components/jobs/report/ReportDefaultsSettings";
import { useJobsTx } from "@/i18n/useJobsTx";
import { useJobError } from "@/i18n/useFmt";
import BookingSettings from "@/components/jobs/booking/BookingSettings";
const card = "rounded-2xl border border-slate-200 bg-white";
const DURS = [30, 45, 60, 90, 120, 180, 240, 360, 480].map((m) => ({ value: String(m), label: durationLabel(m) }));

function Switch({ on, onChange, label, text }: { on: boolean; onChange: (v: boolean) => void; label: string; text: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
      <span><span className="block text-[15px] font-medium text-[#0b1f3a]">{label}</span><span className="block text-[13px] text-slate-500">{text}</span></span>
      <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-[#0f766e]" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

function Swatch({ value, onChange, small }: { value: string; onChange: (c: string) => void; small?: boolean }) {
  // El color propio se guarda cuando dejas de moverlo (no en cada movimiento)
  const T = useTranslations("jobSettings");
  const t = useRef<ReturnType<typeof setTimeout>>();
  const [live, setLive] = useState(value);
  useEffect(() => setLive(value), [value]);
  const custom = (c: string) => { setLive(c); clearTimeout(t.current); t.current = setTimeout(() => onChange(c), 450); };
  return (
    <Popover className="relative">
      <PopoverButton aria-label={T("changeColor")} className={`${small ? "h-3.5 w-3.5 ring-1" : "h-7 w-7 ring-2"} shrink-0 rounded-full ring-white transition-transform hover:scale-110 focus:outline-none`} style={{ background: live, boxShadow: `0 0 0 1px ${live}55` }} />
      <PopoverPanel anchor="bottom start" transition className="z-[100] mt-1 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-[0_12px_40px_rgba(15,40,60,0.18)] transition data-[closed]:scale-95 data-[closed]:opacity-0">
        {({ close }) => (
          <>
            <div className="grid grid-cols-6 gap-2.5">
              {TECH_COLORS.map((c) => (
                <button key={c} type="button" onClick={() => { onChange(c); close(); }} aria-label={c}
                  className={`h-7 w-7 rounded-full transition-transform hover:scale-110 ${c.toLowerCase() === value.toLowerCase() ? "ring-2 ring-offset-2" : ""}`} style={{ background: c, ["--tw-ring-color" as string]: c }} />
              ))}
            </div>
            <div className="mt-3 border-t border-slate-100 pt-3"><ColorPicker label={T("customColor")} value={live} onChange={custom} /></div>
          </>
        )}
      </PopoverPanel>
    </Popover>
  );
}

export default function JobSettingsForm({ companyId, settings, types: t0, tags: g0, team: m0, templates: c0, initialSec, pools, trees, back }: {
  pools?: PoolSettings; // Paso M.3a: solo el módulo Pool
  trees?: { prices: TreePrices; own: boolean }; // Paso M.4a: solo el módulo Jardinería
  back?: string; // al cerrar regresa a la pantalla que la abrió
  initialSec?: string; // Paso 9: ?sec=booking abre directo "Reservas en línea"
  companyId: string; settings: JobSettings; types: JobType[]; tags: JobTag[]; team: TeamMember[]; templates: ChecklistTemplate[];
}) {
  const T = useTranslations("jobSettings");
  const mod = useCompanyModule();
  const agency = useSubscriptionsOn(); // Paso F.1: en Marketing no salen los tipos de trabajo ni las checklists de los oficios
  const cleaning = mod === "cleaning"; // Paso 7.2: Limpieza no usa el Tune-Up de HVAC
  // Paso M.0: cada oficio escoge entre SUS formularios; el Tune-Up y sus rangos solo en HVAC
  const tune = usesTuneUp(mod);
  // Duraciones: las de la lista + la que tenga guardada el tipo (ej. 2h 30m)
  const durOpts = (v: number) => (DURS.some((d) => d.value === String(v)) ? DURS : [...DURS, { value: String(v), label: durationLabel(v) }].sort((a, b) => Number(a.value) - Number(b.value)));
  const tc = useTranslations("common");
  const FT = useTranslations("tradeForms");
  const CF = useTranslations("customForms");
  const PT = useTranslations("permits");
  const tr = useTranslations("roles");
  const jt = useJobsTx();
  const jobError = useJobError();
  const { arrival: arrivalLabel } = jt;
  const HOURS = Array.from({ length: 25 }, (_, h) => ({ value: `${String(h % 24).padStart(2, "0")}:00`, label: h === 24 ? T("midnight") : jt.hour(h * 60) }));
  const DAYS = jt.dayNames("short");
  const router = useRouter();
  const [s, setS] = useState(settings);
  const [types, setTypes] = useState(t0);
  const forms = useFormChoices(companyId, types); // Paso M.1b: los de BrightPro y los de la compañía
  const [tags, setTags] = useState(g0);
  const [team, setTeam] = useState(m0);
  const [templates, setTemplates] = useState(c0);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  // Secciones del menú (Precios de limpieza solo en empresas de limpieza)
  type Sec = "booking" | "prices" | "general" | "notifications" | "customers" | "report" | "hours" | "calendar" | "colors" | "types" | "tags" | "checklists" | "pools" | "trees";
  const secs: { k: Sec; d: string }[] = [
    ...(cleaning ? [{ k: "prices" as Sec, d: "M4 6.5h16M4 12h16M4 17.5h9M17 15.5v4M15 17.5h4" }] : []),
    // Paso 9: formularios de reserva en línea (links para Google, Facebook, la web…)
    { k: "booking", d: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.8 12h16.4M12 3.5c2.4 2.4 3.4 5.3 3.4 8.5s-1 6.1-3.4 8.5c-2.4-2.4-3.4-5.3-3.4-8.5s1-6.1 3.4-8.5z" },
    { k: "general", d: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4" },
    { k: "notifications", d: "M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 1.5h-15L6 16.5zM10 20.5h4" },
    { k: "customers", d: "M4 6h16v10H8l-4 3.5V6zM8 10h8M8 13h5" },
    { k: "report", d: "M7 3h7l5 5v13H7zM14 3v5h5M9.5 14l2 2 3.5-4" },
    { k: "hours", d: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2" },
    { k: "calendar", d: "M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 3.5v4M15.5 3.5v4" },
    { k: "colors", d: "M12 3.5c4.7 0 8.5 3.4 8.5 7.5 0 2.5-2 3.5-3.5 3.5h-1.6c-1 0-1.6 1.1-1.1 2 .8 1.5-.3 4-2.3 4-4.7 0-8.5-3.8-8.5-8.5S7.3 3.5 12 3.5zM8 10.5h.01M11 7.5h.01M15 8.5h.01" },
    { k: "types", d: "M4 7h16M4 12h16M4 17h10" },
    ...(pools ? [{ k: "pools" as Sec, d: "M3 17.5c1.5 0 1.5 1.2 3 1.2s1.5-1.2 3-1.2 1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2 1.5-1.2 3-1.2M8.5 14.5V6a2 2 0 0 1 4 0M15.5 14.5V6a2 2 0 0 1 4 0M8.5 10h7" }] : []),
    ...(trees ? [{ k: "trees" as Sec, d: "M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 8v13M12 16l4-3M8 21h8" }] : []),
    { k: "tags", d: "M3.5 8.5V5A1.5 1.5 0 0 1 5 3.5h3.5l11 11-5 5-11-11zM7.5 7.5h.01" },
    { k: "checklists", d: "M9 6.5h11M9 12h11M9 17.5h11M4 6.5l1 1 2-2M4 12l1 1 2-2M4 17.5l1 1 2-2" },
  ].filter((x) => !agency || !["types", "tags", "checklists"].includes(x.k)) as { k: Sec; d: string }[];
  const [sec, setSec] = useState<Sec>(initialSec === "booking" ? "booking" : initialSec === "pools" && pools ? "pools" : initialSec === "trees" && trees ? "trees" : cleaning ? "prices" : "general");
  const scrollBox = useRef<HTMLDivElement>(null);
  useEffect(() => { scrollBox.current?.scrollTo({ top: 0 }); document.querySelector(`[data-sec="${sec}"]`)?.scrollIntoView({ inline: "center", block: "nearest" }); }, [sec]);
  const close = () => router.push(back ?? (agency ? "/dashboard/marketing" : "/dashboard/jobs/dashboard"));
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }); // eslint-disable-line react-hooks/exhaustive-deps
  // Paso M.0b: costo normal del permiso de cada tipo (solo dueño y gerente)
  const [permitCosts, setPermitCosts] = useState<Record<string, number | null> | null>(null);
  useEffect(() => { if (hasPermits(mod)) createClient().from("job_type_permit_costs").select("job_type_id, cost").eq("company_id", companyId).then(({ data }) => setPermitCosts(Object.fromEntries((data ?? []).map((x) => [x.job_type_id as string, x.cost === null ? null : Number(x.cost)])))); }, [mod, companyId]);
  const [newType, setNewType] = useState("");
  const [newTag, setNewTag] = useState("");
  const [tplDraft, setTplDraft] = useState<{ id?: string; name: string; items: string } | null>(null);
  const sb = createClient();
  const say = (text: string, error = false) => { setMsg({ text, error }); setTimeout(() => setMsg((m) => (m?.text === text ? null : m)), 2500); };

  async function patch(p: Partial<JobSettings>) {
    const next = { ...s, ...p };
    setS(next);
    const { error } = await sb.from("job_settings").update({ ...p, updated_at: new Date().toISOString() }).eq("company_id", companyId);
    if (error) { setS(s); say(jobError(error), true); } else { say(T("saved")); router.refresh(); }
  }
  async function saveType(id: string, p: Partial<JobType>) {
    setTypes((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
    const { error } = await sb.from("job_types").update(p).eq("id", id);
    if (error) say(jobError(error), true); else say(T("saved"));
  }
  async function addType() {
    const name = newType.trim(); if (!name) return;
    const { data, error } = await sb.from("job_types").insert({ company_id: companyId, name, color: "#64748b", position: types.length, default_duration_min: s.default_duration_min })
      .select("id, name, color, default_duration_min, form_kind, form_def_id, permit, permit_kind, position, is_active").single();
    if (error || !data) return say(jobError(error), true);
    setTypes((l) => [...l, data as JobType]); setNewType(""); say(T("typeAdded"));
  }
  async function addTag() {
    const name = newTag.trim(); if (!name) return;
    const { data, error } = await sb.from("job_tags").insert({ company_id: companyId, name, color: TECH_COLORS[(tags.length + 3) % TECH_COLORS.length] }).select("id, name, color").single();
    if (error || !data) return say(jobError(error), true);
    setTags((l) => [...l, data as JobTag]); setNewTag(""); say(T("tagAdded"));
  }
  async function delTag(t: JobTag) {
    if (!(await confirmDelete({ title: T("delTagQ", { name: t.name }), message: T("delTagMsg") }))) return;
    const { error } = await sb.from("job_tags").delete().eq("id", t.id);
    if (error) return say(jobError(error), true);
    setTags((l) => l.filter((x) => x.id !== t.id));
  }
  async function setColor(m: TeamMember, color: string) {
    setTeam((l) => l.map((x) => (x.user_id === m.user_id ? { ...x, color } : x)));
    const { error } = await sb.rpc("job_set_color", { p_company: companyId, p_user: m.user_id, p_color: color });
    if (error) say(jobError(error), true); else say(T("colorSaved"));
  }
  async function saveTemplate() {
    if (!tplDraft) return;
    const items = tplDraft.items.split("\n").map((l) => l.trim()).filter(Boolean).map((label) => ({ label: label.replace(/^\*\s*/, ""), required: !label.startsWith("*") }));
    if (!tplDraft.name.trim() || !items.length) return say(T("tplNeed"), true);
    const row = { company_id: companyId, name: tplDraft.name.trim(), items };
    const { data, error } = tplDraft.id
      ? await sb.from("job_checklist_templates").update(row).eq("id", tplDraft.id).select("id, name, job_type_id, items").single()
      : await sb.from("job_checklist_templates").insert(row).select("id, name, job_type_id, items").single();
    if (error || !data) return say(jobError(error), true);
    setTemplates((l) => (tplDraft.id ? l.map((x) => (x.id === tplDraft.id ? (data as ChecklistTemplate) : x)) : [...l, data as ChecklistTemplate]));
    setTplDraft(null); say(T("tplSaved"));
  }
  async function delTemplate(t: ChecklistTemplate) {
    if (!(await confirmDelete({ title: T("delTplQ", { name: t.name }), message: T("delTplMsg") }))) return;
    await sb.from("job_checklist_templates").delete().eq("id", t.id);
    setTemplates((l) => l.filter((x) => x.id !== t.id));
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-stretch justify-center bg-slate-900/45 p-0 backdrop-blur-[2px] sm:p-6 lg:p-10" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="flex w-full max-w-[1180px] flex-col overflow-hidden bg-[#f6f8f9] shadow-2xl animate-[bp-pop-in_0.2s_ease-out] sm:rounded-3xl lg:flex-row">
        {/* Paso 7.3f · Configuración de Trabajos en ventana emergente: menú a la izquierda, contenido a la derecha */}
        <aside className="shrink-0 border-b border-slate-200 bg-white lg:w-64 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5">
            <div className="min-w-0"><h1 className="truncate text-[19px] font-semibold text-[#0b1f3a]">{T(agency ? "titleAgency" : "title")}</h1><p className="truncate text-[12.5px] text-slate-500">{T(agency ? "menuSubAgency" : "menuSub")}</p></div>
            <button type="button" onClick={close} aria-label={tc("close")} className="group/x flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-red-50 hover:text-red-600 lg:hidden">
              <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-300 group-hover/x:rotate-90" fill="currentColor"><path d="M5.3 5.3a1 1 0 0 1 1.4 0L10 8.6l3.3-3.3a1 1 0 1 1 1.4 1.4L11.4 10l3.3 3.3a1 1 0 0 1-1.4 1.4L10 11.4l-3.3 3.3a1 1 0 0 1-1.4-1.4L8.6 10 5.3 6.7a1 1 0 0 1 0-1.4z" /></svg>
            </button>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-3 [scrollbar-width:none] lg:flex-col lg:overflow-visible">
            {secs.map((x) => (
              <button key={x.k} data-sec={x.k} type="button" onClick={() => setSec(x.k)} aria-current={sec === x.k}
                className={`group flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-[14px] transition-colors ${sec === x.k ? "bg-[#dcf2ec] font-semibold text-[#0b5e57]" : "text-slate-700 hover:bg-[#eef7f4]"}`}>
                <svg viewBox="0 0 24 24" className="h-[19px] w-[19px] shrink-0 transition-transform duration-200 group-hover:scale-110" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={x.d} /></svg>
                {T(`sec.${x.k}` as never)}
              </button>
            ))}
          </nav>
        </aside>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="hidden items-center justify-between border-b border-slate-200 bg-white px-7 py-4 lg:flex">
            <div><h2 className="text-[18px] font-semibold text-[#0b1f3a]">{T(`sec.${sec}` as never)}</h2><p className="text-[13px] text-slate-500">{T(agency ? "menuSubAgency" : "intro")}</p></div>
            <button type="button" onClick={close} aria-label={tc("close")} className="group/x flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-red-50 hover:text-red-600">
              <svg viewBox="0 0 20 20" className="h-5 w-5 transition-transform duration-300 group-hover/x:rotate-90" fill="currentColor"><path d="M5.3 5.3a1 1 0 0 1 1.4 0L10 8.6l3.3-3.3a1 1 0 1 1 1.4 1.4L11.4 10l3.3 3.3a1 1 0 0 1-1.4 1.4L10 11.4l-3.3 3.3a1 1 0 0 1-1.4-1.4L8.6 10 5.3 6.7a1 1 0 0 1 0-1.4z" /></svg>
            </button>
          </div>
          <div ref={scrollBox} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-7 sm:py-6">
          <div className="grid min-w-0 max-w-[920px] grid-cols-1 gap-5 [&>*]:min-w-0">
            {sec === "booking" && <BookingSettings companyId={companyId} module={agency ? "marketing" : mod} settings={s} patch={patch} canEdit />}
            {sec === "prices" && (<>
        {/* Paso 7.1c: precios de limpieza (solo sale en empresas de limpieza) */}
        <CleaningPricesEditor companyId={companyId} />
            </>)}
            {sec === "pools" && pools && <PoolSettingsBox companyId={companyId} settings={pools} say={say} />}
            {sec === "trees" && trees && <TreePricesBox companyId={companyId} prices={trees.prices} own={trees.own} say={(m, e) => { say(m, e); if (!e) router.refresh(); }} />}
            {sec === "general" && (<>
        <section className={`${card} divide-y divide-slate-100 px-5`}>
          <Switch on={s.tech_can_see_prices} onChange={(v) => patch({ tech_can_see_prices: v })} label={T("prices")}
            text={T("pricesText")} />
          <Switch on={s.require_gps_on_start} onChange={(v) => patch({ require_gps_on_start: v })} label={T("gps")}
            text={T("gpsText")} />
          <Switch on={s.track_location !== false} onChange={(v) => patch({ track_location: v })} label={T("live")}
            text={T("liveText")} />
          <Switch on={s.auto_clock_in} onChange={(v) => patch({ auto_clock_in: v })} label={T("autoClock")}
            text={T("autoClockText")} />
          <Switch on={s.lunch_paid === true} onChange={(v) => patch({ lunch_paid: v })} label={T("lunchPaid")}
            text={T("lunchPaidText")} />
        </section>

            </>)}
            {sec === "notifications" && (<>
        <section className={`${card} px-5 pt-4`}>
          <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("notifications")}</h2>
          <div className="divide-y divide-slate-100">
            <Switch on={s.notify_tech_assign} onChange={(v) => patch({ notify_tech_assign: v })} label={T("nAssign")}
              text={T("nAssignText")} />
            <Switch on={s.notify_tech_agenda} onChange={(v) => patch({ notify_tech_agenda: v })} label={T("nAgenda")}
              text={T("nAgendaText")} />
            <div className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span><span className="block text-[15px] font-medium text-[#0b1f3a]">{T("timeChanges")}</span><span className="block text-[13px] text-slate-500">{T("timeChangesText")}</span></span>
              <div className="w-56"><SelectMenu value={s.notify_customer} ariaLabel={T("custNotif")}
                options={[{ value: "ask", label: T("askEvery") }, { value: "always", label: T("always") }, { value: "never", label: T("neverN") }]}
                onChange={(v) => patch({ notify_customer: v as JobSettings["notify_customer"] })} /></div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span><span className="block text-[15px] font-medium text-[#0b1f3a]">{T("tzLabel")}</span><span className="block text-[13px] text-slate-500">{T("tzText")}</span></span>
              <div className="w-56"><SelectMenu value={s.timezone} ariaLabel={T("tzLabel")}
                options={[["America/Chicago", "chicago"], ["America/New_York", "ny"], ["America/Denver", "denver"], ["America/Phoenix", "phoenix"], ["America/Los_Angeles", "la"], ["America/Anchorage", "anchorage"], ["Pacific/Honolulu", "hawaii"], ["America/Mexico_City", "mx"], ["America/Puerto_Rico", "pr"]].map(([value, k]) => ({ value, label: T(`tz.${k}` as never) }))}
                onChange={(v) => patch({ timezone: v })} /></div>
            </div>
          </div>
        </section>

            </>)}
            {sec === "customers" && (<>
        {/* Paso 5.8: avisos al cliente (va en camino, recordatorio, reseña en Google) */}
        <CustomerNoticeSettings s={s} patch={patch} />

            </>)}
            {sec === "report" && (<>
        {/* Paso 7.7: reporte para el cliente (lo de fábrica de la empresa) */}
        <ReportDefaultsSettings s={s} patch={patch} cleaning={cleaning} />
            </>)}
            {sec === "hours" && (<>
        <section className={`${card} p-5`}>
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef0ff] text-[#4f46e5]">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
            </span>
            <div>
              <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("hours")}</h2>
              <p className="text-[13px] text-slate-500">{T("hoursText")}</p>
            </div>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{T("open")}</span>
              <SelectMenu value={s.day_start} options={HOURS.slice(0, 24)} onChange={(v) => patch({ day_start: v })} /></label>
            <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{T("close")}</span>
              <SelectMenu value={s.day_end} options={HOURS.slice(1).map((h) => (h.label === T("midnight") ? { value: "23:59", label: T("midnight") } : h))} onChange={(v) => patch({ day_end: v })} /></label>
          </div>
          <p className="mb-1.5 mt-4 text-[13px] font-medium text-slate-600">{T("days")}</p>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((d, i) => {
              const on = (s.business_days ?? []).includes(i);
              return (
                <button key={d} type="button" onClick={() => { const next = on ? s.business_days.filter((x) => x !== i) : [...s.business_days, i].sort(); if (next.length) patch({ business_days: next }); }}
                  className={`h-10 min-w-[3.25rem] rounded-xl border px-3 text-[14px] font-semibold transition-all ${on ? "border-[#0f766e] bg-[#e9f7f4] text-[#0f766e]" : "border-slate-200 text-slate-500 hover:border-slate-300"}`}>{d}</button>
              );
            })}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{T("calFrom")}</span>
              <SelectMenu value={s.cal_start} options={HOURS.slice(0, 13)} onChange={(v) => patch({ cal_start: v })} />
              <span className="mt-1 block text-[12px] text-slate-400">{T("calFromHint")}</span></label>
            <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{T("calTo")}</span>
              <SelectMenu value={s.cal_end} options={HOURS.slice(12).map((h) => (h.label === T("midnight") ? { value: "23:59", label: T("midnight24") } : h))} onChange={(v) => patch({ cal_end: v })} />
              <span className="mt-1 block text-[12px] text-slate-400">{T("calToHint")}</span></label>
            <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{T("fee")}</span>
              <SelectMenu value={s.after_hours_fee_type} options={[{ value: "percent", label: T("pctJob") }, { value: "flat", label: T("flat") }]} onChange={(v) => patch({ after_hours_fee_type: v as JobSettings["after_hours_fee_type"] })} /></label>
            <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{s.after_hours_fee_type === "percent" ? T("extraPct") : T("extraAmt")}</span>
              <div className="relative">
                {s.after_hours_fee_type === "flat" && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">$</span>}
                <input key={`${s.after_hours_fee_type}-${s.after_hours_fee}`} inputMode="decimal" defaultValue={s.after_hours_fee ? String(s.after_hours_fee) : ""} placeholder={s.after_hours_fee_type === "percent" ? T("eg25") : T("eg75")}
                  onBlur={(e) => { const v = Number(e.target.value.replace(/[^\d.]/g, "") || 0); if (Number.isFinite(v) && v !== Number(s.after_hours_fee)) patch({ after_hours_fee: v }); }}
                  className={`${inputClass} ${s.after_hours_fee_type === "flat" ? "pl-7" : "pr-8"}`} />
                {s.after_hours_fee_type === "percent" && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">%</span>}
              </div>
              <span className="mt-1 block text-[12px] text-slate-400">{T("feeEmpty")}</span></label>
          </div>
        </section>

            </>)}
            {sec === "calendar" && (<>
        <section className={`${card} p-5`}>
          <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("calendar")}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{T("snap")}</span>
              <SelectMenu value={String(s.slot_minutes)} options={[{ value: "15", label: T("s15") }, { value: "30", label: T("s30") }, { value: "60", label: T("s60") }]} onChange={(v) => patch({ slot_minutes: Number(v) as 15 | 30 | 60 })} /></label>
            <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{T("weekStart")}</span>
              <SelectMenu value={String(s.week_starts_on)} options={[{ value: "0", label: T("sunday") }, { value: "1", label: T("monday") }]} onChange={(v) => patch({ week_starts_on: Number(v) })} /></label>
            <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{T("defLen")}</span>
              <SelectMenu value={String(s.default_duration_min)} options={DURS} onChange={(v) => patch({ default_duration_min: Number(v) })} /></label>
            <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{T("defArrival")}</span>
              <SelectMenu value={String(s.default_arrival_window_min)} options={ARRIVAL_WINDOWS.map((m) => ({ value: String(m), label: arrivalLabel(m) }))} onChange={(v) => patch({ default_arrival_window_min: Number(v) })} /></label>
            <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-slate-600">{T("prefix")}</span>
              <input defaultValue={s.job_prefix} maxLength={8} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== s.job_prefix) patch({ job_prefix: v }); }} className={inputClass} />
              <span className="mt-1 block text-[12px] text-slate-400">{T("nextJob", { n: `${s.job_prefix}${String(s.job_next).padStart(6, "0")}` })}</span></label>
          </div>
        </section>

            </>)}
            {sec === "colors" && (<>
        <section className={`${card} p-5`}>
          <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("techColors")}</h2>
          <p className="text-[13px] text-slate-500">{T("techColorsText")}</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {team.filter(receivesJobs).length === 0 && <p className="text-[13.5px] text-slate-500">{T("noCollabs")}</p>}
            {team.filter(receivesJobs).map((m) => (
              <div key={m.user_id} className="flex items-center gap-3 rounded-xl border border-slate-100 px-3 py-2">
                <TechDot t={m} size={32} ring={false} />
                <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-medium text-[#0b1f3a]">{m.full_name}</span><span className="text-[12px] capitalize text-slate-500">{tr.has(m.role as never) ? tr(m.role as never) : m.role}</span></span>
                <Swatch value={m.color} onChange={(c) => setColor(m, c)} />
              </div>
            ))}
          </div>
        </section>

            </>)}
            {sec === "types" && (<>
        <section className={`${card} p-5`}>
          <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("types")}</h2>
          {hasPermits(mod) && (
            <div className="mb-3 mt-3 rounded-xl border border-slate-200 px-4 py-3"><Switch on={s.permit_lock !== false} onChange={(v) => patch({ permit_lock: v })} label={PT("lock")} text={PT("lockHint")} /></div>
          )}
          <p className="text-[13px] text-slate-500">{cleaning ? T("typesTextClean") : tune ? T("typesText") : FT("typesText")}</p>
          <div className="mt-4 space-y-2">
            {types.map((t) => (
              // Paso 7.2: nombre arriba (Paso M.1b: sin color); abajo duración y (solo HVAC/General) el formulario
              <div key={t.id} className={`rounded-xl border border-slate-100 px-3 py-2.5 ${t.is_active ? "" : "opacity-60"}`}>
                <div className="flex items-center gap-2">
                  <input defaultValue={t.name} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.name) saveType(t.id, { name: v }); }} className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-[14.5px] font-medium text-[#0b1f3a] hover:bg-slate-50 focus:bg-slate-50 focus:outline-none" />
                  <button type="button" onClick={() => saveType(t.id, { is_active: !t.is_active })} className="shrink-0 rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-500 hover:bg-slate-100">{t.is_active ? T("hide") : T("show")}</button>
                </div>
                <div className="mt-2 flex flex-wrap gap-2 pl-1">
                  <div className="w-32"><SelectMenu value={String(t.default_duration_min)} ariaLabel={T("length")} options={durOpts(t.default_duration_min)} onChange={(v) => saveType(t.id, { default_duration_min: Number(v) })} /></div>
                  {forms.choices.length > 1 && <div className="w-56"><SelectMenu value={typeFormValue(t)} ariaLabel={T("form")} options={forms.choices.map((c) => ({ value: c.value, label: c.name }))} onChange={(v) => saveType(t.id, formCols(v))} /></div>}
                </div>
                {hasPermits(mod) && <TypePermit t={t} companyId={companyId} cost={permitCosts?.[t.id]} ready={permitCosts !== null} onType={(p) => saveType(t.id, p)} onError={() => say(CF("eSave"), true)} onSaved={() => say(T("saved"))} />}
              </div>
            ))}
            <div className="flex gap-2 pt-1">
              <input value={newType} onChange={(e) => setNewType(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addType(); } }} placeholder={T("newTypePh")} className={inputClass} />
              <button type="button" onClick={addType} className="shrink-0 rounded-lg bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white hover:bg-[#152b4d]">{tc("add")}</button>
            </div>
          </div>
        </section>

        {/* Paso 5.4: fases con peso por tipo de trabajo */}
        <PhaseTemplates types={types} onSaved={(m, err) => say(m, err)} />

        {/* Paso 5.5: rangos del Tune-Up (lo que sale en rojo) */}
        {tune && <TuneUpRanges value={s.tuneup_ranges} onSave={(r) => patch({ tuneup_ranges: r })} />}
        {/* Paso M.0 / M.1: formularios del oficio y lo que sale en rojo (Plomería) */}
        <Link href="/dashboard/jobs/forms" className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-[#0b1f3a]">
          <span className="min-w-0 flex-1"><span className="block text-[16px] font-semibold text-[#0b1f3a]">{CF("manage")}</span><span className="block text-[13px] text-slate-600">{CF("manageText")}</span></span>
          <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m8 5 5 5-5 5" /></svg>
        </Link>
        {!tune && !cleaning && <TradeRanges mod={mod} value={s.tuneup_ranges} onSave={(r) => patch({ tuneup_ranges: r })} />}

            </>)}
            {sec === "tags" && (<>
        <section className={`${card} p-5`}>
          <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("tags")}</h2>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <span key={t.id} className="group flex items-center gap-1.5 rounded-full py-[3px] pl-2 pr-0.5 text-[12.5px] font-semibold leading-none" style={{ background: `${t.color}18`, color: t.color }}>
                <Swatch small value={t.color} onChange={async (c) => { setTags((l) => l.map((x) => (x.id === t.id ? { ...x, color: c } : x))); await sb.from("job_tags").update({ color: c }).eq("id", t.id); }} />
                {t.name}
                <button type="button" onClick={() => delTag(t)} aria-label={T("deleteX", { name: t.name })} className="flex h-[18px] w-[18px] items-center justify-center rounded-full opacity-50 transition-all hover:rotate-90 hover:bg-white hover:opacity-100">
                  <svg viewBox="0 0 20 20" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
                </button>
              </span>
            ))}
          </div>
          <div className="mt-3 flex max-w-md gap-2">
            <input value={newTag} onChange={(e) => setNewTag(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }} maxLength={30} placeholder={T("newTag")} className={inputClass} />
            <button type="button" onClick={addTag} className="shrink-0 rounded-lg bg-[#0b1f3a] px-4 text-[14px] font-semibold text-white hover:bg-[#152b4d]">{tc("add")}</button>
          </div>
        </section>

            </>)}
            {sec === "checklists" && (<>
        <section className={`${card} p-5`}>
          <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{T("checklists")}</h2>
          <p className="text-[13px] text-slate-500">{T("checklistsText")}</p>
          <div className="mt-3 space-y-2">
            {templates.map((t) => (
              <div key={t.id} className="flex items-center gap-3 rounded-xl border border-slate-100 px-3 py-2">
                <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-medium text-[#0b1f3a]">{t.name}</span><span className="text-[12px] text-slate-500">{T("tasks", { n: t.items.length })}</span></span>
                <button type="button" onClick={() => setTplDraft({ id: t.id, name: t.name, items: t.items.map((i) => `${i.required === false ? "* " : ""}${i.label}`).join("\n") })} className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-[#0f766e] hover:bg-[#f3fbf8]">{tc("edit")}</button>
                <button type="button" onClick={() => delTemplate(t)} className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-red-600 hover:bg-red-50">{tc("delete")}</button>
              </div>
            ))}
            {tplDraft ? (
              <div className="rounded-xl border border-[#bfe7de] bg-[#f6fbfa] p-3.5">
                <input autoFocus value={tplDraft.name} onChange={(e) => setTplDraft({ ...tplDraft, name: e.target.value })} placeholder={T("tplName")} className={inputClass} />
                <textarea value={tplDraft.items} onChange={(e) => setTplDraft({ ...tplDraft, items: e.target.value })} rows={5} placeholder={T("tplItems")} className={`${inputClass} mt-2 resize-y`} />
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={saveTemplate} className="rounded-lg bg-[#0b1f3a] px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#152b4d]">{T("saveTpl")}</button>
                  <button type="button" onClick={() => setTplDraft(null)} className="rounded-lg px-3 py-2 text-[14px] font-medium text-slate-500 hover:bg-white">{tc("cancel")}</button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setTplDraft({ name: "", items: "" })} className="rounded-lg border border-dashed border-slate-300 px-4 py-2 text-[14px] font-semibold text-[#0f766e] hover:border-[#0f766e] hover:bg-[#f3fbf8]">{T("newTpl")}</button>
            )}
          </div>
        </section>
            </>)}
          </div>
          </div>
        </div>
      </div>

      {msg && <div role="status" className={`fixed bottom-5 left-1/2 z-[95] -translate-x-1/2 rounded-xl px-4 py-2.5 text-[13.5px] font-medium text-white shadow-lg animate-[bp-pop-in_0.2s_ease-out] ${msg.error ? "bg-[#be123c]" : "bg-[#0b1f3a]"}`}>{msg.text}</div>}
    </div>
  );
}
