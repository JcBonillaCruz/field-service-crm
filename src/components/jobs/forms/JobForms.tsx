"use client";

import { lockScroll } from "@/lib/use-scroll-lock";
import { useTranslations } from "next-intl";
import { useEquipText, useFormTitle, useFormTx } from "@/i18n/useFormTx";
import { useFmt, useJobError } from "@/i18n/useFmt";
import { cloneElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import SelectMenu from "@/components/ui/SelectMenu";
import {
  Field, FormData, FormDef, FormKind, answered, limitsOf, readSignature, readTasks, stepsOf, JobFormRow, Ranges, cleanForm, displayValue, heaterMade, isTradeForm, localizeSections, mergeRanges, num, rangeText, readFindings, reviewForm, visibleSections,
} from "@/lib/job-forms";
import { FormKindArt } from "@/components/jobs/forms/FormArt";
import { AlertBeacon, AlertNav, DrainField, DrainLine, MadeField, MediaField, MediaView } from "@/components/jobs/forms/TradeFields";
import { PlateField, SignatureField, SignatureView, TasksField } from "@/components/jobs/forms/CustomFields";
import { heaterMadeFromSerial } from "@/lib/heater-serial";
import { scanNameplate } from "@/lib/nameplate-scan-client";

// =====================================================================
// Formularios del trabajo (Paso 5.5) — la misma pieza para el teléfono/iPad del técnico y la ficha de oficina.
//  · Work form: lo que encontró y lo que hizo.  · Tune-Up: lecturas; lo que sale de rango se pinta en rojo al escribir.
//  · Se guarda como borrador al cerrar. Al enviarlo, las lecturas fuera de rango le llegan a la oficina (campana).
//  · En el teléfono y el iPad se abre a pantalla completa; en la computadora, en un panel al centro.
// =====================================================================
type Equip = { id: string; kind: string; brand: string | null; model: string | null; serial: string | null; is_active: boolean };
export type Editing = { id: string | null; kind: FormKind; data: FormData; equipmentId: string; submitted: boolean; dirty: boolean; def?: FormDef | null };
export type FormsState = { tuneUpSubmitted: boolean; workSubmitted: boolean; submitted?: string[]; pending?: "tune" | "trade" | null }; // Paso M.1: qué formularios ya se enviaron

const OWN_CARD: Field["type"][] = ["tasks", "photos", "media", "video", "signature", "plate", "drain"];
const X = "M5 5l10 10M15 5 5 15";

export default function JobForms({ jobId, companyId, addressId, formKind, visitId = null, variant = "office", readOnly = false, jobLabel = "", onToast, onState }: {
  jobId: string; companyId: string; addressId: string | null; formKind: string | null; visitId?: string | null;
  variant?: "tech" | "office"; readOnly?: boolean; jobLabel?: string; onToast?: (m: string, err?: boolean) => void; onState?: (s: FormsState) => void;
}) {
  const t = useTranslations("forms");
  const fmt = useFmt();
  const formTitle = useFormTitle();
  const when = (iso: string | null) => (iso ? fmt.dateTime(new Date(iso)) : "");
  const eq = useEquipText();
  const [forms, setForms] = useState<JobFormRow[] | null>(null);
  const [off, setOff] = useState(false);
  const [ranges, setRanges] = useState<Ranges>(() => mergeRanges(null));
  const [equip, setEquip] = useState<Equip[]>([]);
  const [ed, setEd] = useState<Editing | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // Paso M.1b: el formulario que le toca a este trabajo y los de BrightPro que la compañía cambió
  const [mine, setMine] = useState<{ kind: FormKind | null; def: FormDef | null } | null>(null);
  const [bases, setBases] = useState<FormDef[]>([]);
  useEffect(() => {
    let alive = true;
    const sb = createClient();
    sb.rpc("job_form_for", { p_job: jobId }).then(({ data, error }) => { if (alive) setMine(error || !data ? { kind: formKind as FormKind | null, def: null } : data as { kind: FormKind | null; def: FormDef | null }); });
    sb.from("job_form_defs").select("id, base, name, icon, steps").eq("company_id", companyId).not("base", "is", null).then(({ data }) => { if (alive) setBases((data ?? []) as FormDef[]); });
    return () => { alive = false; };
  }, [jobId, companyId, formKind]);
  const assigned = mine?.kind ?? null;
  const stateCb = useRef(onState); stateCb.current = onState;
  const tech = variant === "tech";

  const load = useCallback(async () => {
    const { data, error } = await createClient().from("job_forms")
      .select("id, kind, data, alerts, equipment_id, submitted_by_name, submitted_at, created_at, updated_at, form_def_id, def").eq("job_id", jobId).order("created_at");
    if (error) { setOff(true); return; }
    setOff(false);
    setForms(((data ?? []) as JobFormRow[]).map((f) => ({ ...f, data: (f.data ?? {}) as FormData, alerts: f.alerts ?? [] })));
  }, [jobId]);
  const loadEquip = useCallback(async () => {
    if (!addressId) { setEquip([]); return; }
    const { data } = await createClient().from("customer_equipment").select("id, kind, brand, model, serial, is_active").eq("address_id", addressId).order("created_at");
    setEquip((data ?? []) as Equip[]);
  }, [addressId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadEquip(); }, [loadEquip]);
  useEffect(() => {
    createClient().from("job_settings").select("tuneup_ranges").eq("company_id", companyId).maybeSingle()
      .then(({ data }) => setRanges(mergeRanges((data as { tuneup_ranges?: unknown } | null)?.tuneup_ranges)));
  }, [companyId]);
  // En vivo: la oficina ve el formulario en cuanto el técnico lo envía (si el SQL del paso 5.5 está corrido)
  useEffect(() => {
    const sb = createClient();
    let t: ReturnType<typeof setTimeout>;
    const ch = sb.channel(`job-forms-${jobId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "job_forms", filter: `job_id=eq.${jobId}` }, () => { clearTimeout(t); t = setTimeout(load, 500); })
      .subscribe();
    return () => { clearTimeout(t); sb.removeChannel(ch); };
  }, [jobId, load]);
  useEffect(() => {
    if (!forms || !mine) return;
    const sent = forms.some((f) => f.submitted_at && f.kind === assigned && (assigned !== "custom" || f.form_def_id === mine.def?.id));
    stateCb.current?.({ pending: sent || !assigned || assigned === "work" ? null : assigned === "tune_up" ? "tune" : "trade", tuneUpSubmitted: forms.some((f) => f.kind === "tune_up" && f.submitted_at), workSubmitted: forms.some((f) => f.kind === "work" && f.submitted_at), submitted: forms.filter((f) => f.submitted_at).map((f) => f.kind) });
  }, [forms, mine, assigned]);

  if (off || !forms || !mine) return null;
  const defFor = (kind: FormKind) => (kind === assigned && mine.def ? mine.def : bases.find((b) => b.base === kind) ?? null);

  const tuneUps = forms.filter((f) => f.kind === "tune_up"), works = forms.filter((f) => f.kind === "work");
  const wantsTuneUp = assigned === "tune_up";
  // Paso M.1: un tipo de trabajo de plomería abre SU formulario (en lugar del Work form). HVAC queda igual.
  const trade = isTradeForm(assigned) ? assigned : null;
  const trades = forms.filter((f) => isTradeForm(f.kind));
  // Filas: los formularios que existen + los que faltan por empezar (si todavía se puede escribir)
  const rows: { key: string; kind: FormKind; form: JobFormRow | null }[] = [
    ...tuneUps.map((f) => ({ key: f.id, kind: "tune_up" as FormKind, form: f })),
    ...(wantsTuneUp && !tuneUps.length && !readOnly ? [{ key: "new-tune", kind: "tune_up" as FormKind, form: null }] : []),
    ...trades.map((f) => ({ key: f.id, kind: f.kind, form: f })),
    ...(trade && !trades.some((f) => f.kind === trade && (trade !== "custom" || f.form_def_id === mine.def?.id)) && !readOnly ? [{ key: "new-trade", kind: trade, form: null }] : []),
    ...works.map((f) => ({ key: f.id, kind: "work" as FormKind, form: f })),
    ...(!works.length && !readOnly && !trade ? [{ key: "new-work", kind: "work" as FormKind, form: null }] : []),
  ];
  if (!rows.length) return null;

  const start = (kind: FormKind, f: JobFormRow | null) => {
    if (kind === "tune_up") loadEquip();
    const only = equip.filter((e) => e.is_active);
    setEd({ id: f?.id ?? null, kind, data: { ...(f?.data ?? (kind === "tune_up" ? { mode: "cooling" } : kind === "drain_camera" ? { in_report: true } : {})) }, equipmentId: f?.equipment_id ?? (kind === "tune_up" && !f && only.length === 1 ? only[0].id : ""), submitted: Boolean(f?.submitted_at), dirty: false, def: f ? f.def ?? null : defFor(kind) });
  };
  const eqName = (id: string | null) => { const e = equip.find((x) => x.id === id); return e ? eq.equipmentName(e) : ""; };

  const box = tech ? "mt-3 rounded-2xl border border-slate-200 bg-white px-4 py-3" : "rounded-2xl border border-slate-200 bg-white p-5";
  const title = tech ? "text-[15px] font-semibold text-[#0b1f3a]" : "text-[16px] font-semibold text-[#0b1f3a]";

  return (
    <section className={box}>
      <div className="flex items-center justify-between gap-3">
        <h2 className={title}>{t("heading")}</h2>
        {wantsTuneUp && tuneUps.length > 0 && !readOnly && (
          <button type="button" onClick={() => start("tune_up", null)} className="rounded-lg px-2 py-1 text-[12.5px] font-semibold text-[#0f766e] transition-colors hover:bg-[#e9f7f4]">+ {t("anotherSystem")}</button>
        )}
      </div>
      <div className="mt-2 space-y-2">
        {rows.map(({ key, kind, form }) => {
          const def = form ? form.def ?? null : defFor(kind);
          const n = form?.alerts.length ?? 0, shown = open[key] ?? !tech;
          const status = !form ? (kind === "tune_up" ? t("notStartedTune") : isTradeForm(kind) ? t("notStartedTrade") : t("notStartedWork"))
            : form.submitted_at ? t("submittedBy", { name: form.submitted_by_name ?? t("member"), when: when(form.submitted_at) }) : t("draftSaved", { when: when(form.updated_at ?? form.created_at) });
          return (
            <div key={key} className="rounded-xl border border-slate-100">
              <div className="flex items-center gap-1 pr-2">
                <button type="button" onClick={() => start(kind, form)} className="group flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 hover:bg-slate-50">
                  <FormKindArt kind={def?.icon ?? kind} size={38} className="shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-[14.5px] font-semibold text-[#0b1f3a]">{def?.name ?? formTitle(kind)}</span>
                      {form?.equipment_id && eqName(form.equipment_id) && <span className="truncate text-[12.5px] text-slate-500">{eqName(form.equipment_id)}</span>}
                      {form && !form.submitted_at && <span className="rounded-full bg-[#fff6e6] px-2 py-0.5 text-[11px] font-semibold text-[#b45309]">{t("draft")}</span>}
                      {n > 0 && <span className="rounded-full bg-[#fff1f2] px-2 py-0.5 text-[11px] font-semibold text-[#be123c]">{t("toReview", { count: n })}</span>}
                      {form?.submitted_at && n === 0 && <span className="rounded-full bg-[#e7f6f1] px-2 py-0.5 text-[11px] font-semibold text-[#0f766e]">{t("allGood")}</span>}
                    </span>
                    <span className="block truncate text-[12.5px] text-slate-500">{status}</span>
                  </span>
                  {!form && <span className="shrink-0 rounded-lg bg-[#0b1f3a] px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors group-hover:bg-[#152b4d]">{t("start")}</span>}
                </button>
                {form && (
                  <button type="button" onClick={() => setOpen((o) => ({ ...o, [key]: !shown }))} aria-label={shown ? t("hideDetails") : t("showDetails")} aria-expanded={shown}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600">
                    <svg viewBox="0 0 20 20" className={`h-4 w-4 transition-transform duration-150 ${shown ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 8 5 5 5-5" /></svg>
                  </button>
                )}
              </div>
              {form && shown && <Readings form={form} ranges={ranges} jobId={jobId} />}
            </div>
          );
        })}
      </div>

      {ed && (
        <FormEditor ed={ed} setEd={setEd} jobId={jobId} companyId={companyId} visitId={visitId} ranges={ranges} equip={equip} readOnly={readOnly} jobLabel={jobLabel}
          onSaved={(m) => { onToast?.(m); load(); }} />
      )}
    </section>
  );
}

// ---------- Lecturas a la vista (ficha de oficina, o al abrir la flecha en el teléfono) ----------
export function Readings({ form, ranges, jobId }: { form: JobFormRow; ranges: Ranges; jobId?: string }) {
  const t = useTranslations("forms");
  const tc = useTranslations("common");
  const tx = useFormTx();
  const rv = useMemo(() => reviewForm(form.kind, form.data, ranges, tx, form.def), [form, ranges, tx]);
  const tf = useTranslations("tradeForms");
  const special = (f: Field) => ["media", "photos", "video", "signature", "drain", "made", "tasks"].includes(f.type);
  const sections = localizeSections(form.kind, visibleSections(form.kind, form.data, form.def), tx)
    .map((s) => ({ ...s, fields: s.fields.filter((f) => (special(f) ? (f.type === "made" ? Boolean(heaterMade(form.data)) : Boolean(form.data[f.key])) : displayValue(f, form.data[f.key]) !== "")) }))
    .filter((s) => s.fields.length);
  const alerts = form.alerts.length ? form.alerts : rv.alerts;
  if (!sections.length) return <p className="border-t border-slate-100 px-3.5 py-3 text-[13px] text-slate-400">{t("nothingYet")}</p>;
  return (
    <div className="border-t border-slate-100 px-3.5 pb-3 pt-2.5">
      {alerts.length > 0 && <div className="mb-2 flex flex-wrap gap-1.5">{alerts.map((a) => <span key={a} className="rounded-full bg-[#fff1f2] px-2 py-0.5 text-[12px] font-semibold text-[#be123c]">{a}</span>)}</div>}
      {sections.map((s) => {
        const long = s.fields.filter((f) => f.type === "textarea"), short = s.fields.filter((f) => f.type !== "textarea" && !special(f));
        const made = s.fields.some((f) => f.type === "made") ? heaterMade(form.data) : null;
        return (
          <div key={s.id} className="mt-2 first:mt-0">
            {s.title && <p className="mb-1 flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-wide text-slate-400"><span className="h-1.5 w-1.5 rounded-full bg-[#e8713a]" />{s.title}</p>}
            {short.length > 0 && (
              <dl className="grid gap-x-6 text-[13px] sm:grid-cols-2">
                {short.map((f) => (
                  <div key={f.key} className="flex items-baseline justify-between gap-3 border-b border-slate-50 py-1">
                    <dt className="text-slate-500">{f.label}</dt>
                    <dd className={`text-right font-semibold ${rv.bad[f.key] ? "text-[#be123c]" : "text-[#0b1f3a]"}`}>{displayValue(f, form.data[f.key], tc("yes"))}</dd>
                  </div>
                ))}
                {s.fields.some((f) => f.key === "supply_temp") && rv.delta && (
                  <div className="flex items-baseline justify-between gap-3 border-b border-slate-50 py-1">
                    <dt className="text-slate-500">{rv.delta.label}</dt><dd className={`text-right font-semibold ${rv.delta.bad ? "text-[#be123c]" : "text-[#0f766e]"}`}>{rv.delta.value} °F</dd>
                  </div>
                )}
              </dl>
            )}
            {/* Paso M.1: año del calentador, línea de la cámara, fotos y video */}
            {made && (
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-50 py-1 text-[13px]">
                <span className="text-slate-500">{tf("madeYear")}</span>
                <span className={`font-semibold ${rv.bad.heater_year ? "text-[#be123c]" : "text-[#0b1f3a]"}`}>{made.month ? `${made.month}/` : ""}{made.year}{rv.bad.heater_year ? ` · ${rv.bad.heater_year}` : ""}</span>
              </div>
            )}
            {s.fields.some((f) => f.type === "drain") && <div className="mt-1"><DrainLine length={num(form.data.line_length)} findings={readFindings(form.data.findings)} /></div>}
            {/* Paso M.1b: tareas hechas, fotos, video y firma */}
            {s.fields.filter((f) => f.type === "tasks").map((f) => (
              <div key={f.key} className="mt-1.5">
                <p className="text-[12px] text-slate-500">{f.label}</p>
                <ul className="mt-0.5 space-y-0.5 text-[13.5px]">
                  {(f.options ?? []).map((o) => { const ok = readTasks(form.data[f.key]).includes(o.value); return <li key={o.value} className={ok ? "text-[#0b1f3a]" : "text-slate-500"}><span className={`mr-1.5 font-bold ${ok ? "text-[#15803d]" : "text-slate-400"}`} aria-hidden="true">{ok ? "✓" : "–"}</span>{o.label}</li>; })}
                </ul>
              </div>
            ))}
            {jobId && s.fields.filter((f) => ["media", "photos", "video"].includes(f.type)).map((f) => <MediaView key={f.key} value={form.data[f.key]} jobId={jobId} />)}
            {jobId && s.fields.filter((f) => f.type === "signature" && readSignature(form.data[f.key])).map((f) => <div key={f.key} className="mt-2"><p className="mb-1 text-[12px] text-slate-500">{f.label}</p><SignatureView value={form.data[f.key]} jobId={jobId} /></div>)}
            {long.map((f) => (
              <div key={f.key} className="mt-1.5"><p className="text-[12px] text-slate-500">{f.label}</p><p className="whitespace-pre-wrap break-words text-[13.5px] text-[#0b1f3a]">{String(form.data[f.key])}</p></div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

// ---------- Llenar el formulario ----------
export function FormEditor({ ed, setEd, jobId, companyId = "", visitId, ranges, equip, readOnly, jobLabel, onSaved }: {
  ed: Editing; setEd: (e: Editing | null) => void; jobId: string; companyId?: string; visitId: string | null; ranges: Ranges; equip: Equip[]; readOnly: boolean; jobLabel: string; onSaved: (msg: string) => void;
}) {
  const t = useTranslations("forms");
  const tc = useTranslations("common");
  const tx = useFormTx();
  const formTitle = useFormTitle();
  const jobErr = useJobError();
  const eq = useEquipText();
  const [busy, setBusy] = useState<"" | "draft" | "submit">("");
  const [err, setErr] = useState("");
  const [showMissing, setShowMissing] = useState(false);
  const def = ed.def ?? null;
  const title = def?.name ?? formTitle(ed.kind);
  const rv = useMemo(() => reviewForm(ed.kind, ed.data, ranges, tx, def), [ed.kind, ed.data, ranges, tx, def]);
  const sections = localizeSections(ed.kind, visibleSections(ed.kind, ed.data, def), tx);
  // ---------- Paso M.1b · Paso a paso: uno por pantalla mientras se llena; ya enviado o cerrado se ve completo ----------
  const steps = stepsOf(sections);
  const stepped = steps.length > 1 && !readOnly && !ed.submitted;
  const [stepAt, setStepAt] = useState(0);
  const step = Math.min(stepAt, steps.length - 1);
  const shown = stepped ? steps[step] : sections;
  const last = !stepped || step === steps.length - 1;
  const lacking = (l: typeof sections) => l.flatMap((s) => s.fields).filter((f) => f.required && !answered(f, ed.data[f.key]));
  const goStep = (n: number) => { setErr(""); setStepAt(Math.max(0, Math.min(n, steps.length - 1))); body.current?.scrollTo({ top: 0 }); };
  const set = (key: string, v: string | boolean) => {
    setErr("");
    const data: FormData = { ...ed.data, [key]: v };
    // Paso M.1: el año del calentador sale solo de la marca + serie (si el formato es conocido)
    if (key === "heater_brand" || key === "heater_serial") {
      const made = heaterMadeFromSerial(String(data.heater_brand ?? ""), String(data.heater_serial ?? ""));
      if (made) { data.heater_year = String(made.year); data.heater_month = made.month ? String(made.month) : ""; }
    }
    setEd({ ...ed, data, dirty: true });
  };
  const setMany = (p: FormData) => { setErr(""); setEd({ ...ed, data: { ...ed.data, ...p }, dirty: true }); };
  // ---------- Paso M.1 · Alertas con círculo rojo: la lista en orden de los campos, y llevar a cada uno ----------
  const trade = isTradeForm(ed.kind);
  const alertItems = trade ? sections.flatMap((s) => s.fields.filter((f) => rv.bad[f.key]).map((f) => ({ key: f.key, label: f.label }))) : [];
  const [alertAt, setAlertAt] = useState(0);
  const beaconUsed = useRef(false); // 1er toque: la alerta 1; los siguientes: la que sigue
  const body = useRef<HTMLDivElement>(null);
  const goAlert = (i: number) => {
    if (!alertItems.length) return;
    const n = ((i % alertItems.length) + alertItems.length) % alertItems.length;
    setAlertAt(n);
    if (stepped) setStepAt(Math.max(0, steps.findIndex((g) => g.some((s) => s.fields.some((f) => f.key === alertItems[n].key)))));
    // Espera a que se dibuje el paso donde está la alerta
    setTimeout(() => {
      const el = body.current?.querySelector<HTMLElement>(`[data-fkey="${alertItems[n].key}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.remove("bp-field-hl"); void el.offsetWidth; el.classList.add("bp-field-hl");
    }, 30);
  };
  // Escanear la etiqueta del calentador: marca, modelo y serie (y el año sale de la serie)
  const scanRef = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const tf = useTranslations("tradeForms");
  const cf = useTranslations("customForms");
  async function scanHeater(file: File | undefined) {
    if (!file) return;
    setScanning(true); setErr("");
    const r = await scanNameplate(file);
    setScanning(false);
    if (!r.ok) { setErr(tf("scanFailed")); return; }
    const brands = (sections.flatMap((x) => x.fields).find((f) => f.key === "heater_brand")?.options ?? []).map((o) => o.value);
    const brand = brands.find((b) => b.toLowerCase() === String(r.scan.brand ?? "").toLowerCase()) ?? (typeof ed.data.heater_brand === "string" ? ed.data.heater_brand : "");
    const next: FormData = { heater_brand: brand, heater_model: r.scan.model ?? ed.data.heater_model ?? "", heater_serial: r.scan.serial ?? ed.data.heater_serial ?? "" };
    const made = heaterMadeFromSerial(String(next.heater_brand ?? ""), String(next.heater_serial ?? ""));
    if (made) { next.heater_year = String(made.year); next.heater_month = made.month ? String(made.month) : ""; }
    else if (r.scan.mfgYear) { next.heater_year = String(r.scan.mfgYear); next.heater_month = ""; }
    setMany(next);
  }
  const empty = Object.keys(cleanForm(ed.kind, ed.data, def)).filter((k) => k !== "mode").length === 0;

  // Sin desplazar la página de atrás mientras el formulario está abierto
  useEffect(() => lockScroll(), []);

  async function save(submit: boolean) {
    if (busy) return false;
    if (submit && rv.missing.length) { setShowMissing(true); const at = steps.findIndex((g) => lacking(g).length); if (stepped && at >= 0) goStep(at); setErr(t("stillMissing", { list: rv.missing.join(", ") })); return false; }
    setBusy(submit ? "submit" : "draft"); setErr("");
    const { error } = await createClient().rpc("tech_save_form", {
      p_job: jobId, p_kind: ed.kind, p_data: cleanForm(ed.kind, ed.data, def), p_alerts: rv.alerts, p_visit: visitId, p_equipment: ed.equipmentId || null, p_form: ed.id, p_submit: submit, p_def: ed.id ? null : def?.id ?? null,
    });
    setBusy("");
    if (error) { setErr(jobErr(error)); return false; }
    const n = rv.alerts.length;
    onSaved(!submit ? t("draftSavedToast") : ed.submitted ? t("changesSaved") : n ? t("submittedReview", { form: title, count: n }) : t("submitted", { form: title }));
    setEd(null);
    return true;
  }
  // Cerrar: lo escrito no se pierde (se guarda como borrador; si ya estaba enviado, se guardan los cambios)
  async function close() {
    if (readOnly || !ed.dirty || empty) return setEd(null);
    if (!(await save(ed.submitted && rv.missing.length === 0))) return; // si falla, se queda abierto con el error
  }

  const lab = "mb-1 flex min-h-[2.25em] items-end text-[12px] font-medium leading-tight text-slate-500";
  const req = <span className="ml-0.5 text-[#e8713a]">*</span>;
  const isMissing = (f: Field) => showMissing && Boolean(f.required) && !answered(f, ed.data[f.key]);

  // Paso M.1b: listas, fotos, firma… van en su propia tarjeta; lo demás junto
  const cards = (l: Field[]) => l.reduce<Field[][]>((out, f) => {
    const prev = out[out.length - 1];
    if (OWN_CARD.includes(f.type) || !prev || OWN_CARD.includes(prev[0].type)) out.push([f]); else prev.push(f);
    return out;
  }, []);
  const field = (f: Field) => {
    const v = ed.data[f.key], bad = rv.bad[f.key], miss = isMissing(f);
    // Paso M.1: piezas de plomería
    if (f.type === "made") {
      const made = heaterMade(ed.data);
      const auto = heaterMadeFromSerial(String(ed.data.heater_brand ?? ""), String(ed.data.heater_serial ?? ""));
      return (
        <div key={f.key} className="col-span-full">
          <MadeField made={made} fromSerial={Boolean(auto && made && auto.year === made.year)} year={String(ed.data.heater_year ?? "")} month={String(ed.data.heater_month ?? "")}
            onChange={(y, m) => setMany({ heater_year: y, heater_month: m })} maxAge={f.max ?? ranges.heater_age?.max} bad={bad} readOnly={readOnly} />
        </div>
      );
    }
    if (f.type === "drain") return <div key={f.key} className="col-span-full"><DrainField value={v} length={num(ed.data.line_length)} onChange={(x) => set(f.key, x)} readOnly={readOnly} /></div>;
    if (f.type === "media") return <div key={f.key} className="col-span-full"><MediaField value={v} onChange={(x) => set(f.key, x)} jobId={jobId} companyId={companyId} readOnly={readOnly} camera={(f.fx ?? def?.base ?? ed.kind) === "drain_camera" && !f.shots} shots={f.shots} video={!f.shots || Boolean(f.video)} /></div>;
    // Paso M.1b: piezas de los formularios personalizables
    if (f.type === "photos" || f.type === "video") return <div key={f.key} className="col-span-full"><MediaField value={v} onChange={(x) => set(f.key, x)} jobId={jobId} companyId={companyId} readOnly={readOnly} shots={f.shots} photos={f.type === "photos"} video={f.type === "video"} /></div>;
    if (f.type === "tasks") return <div key={f.key} className="col-span-full"><TasksField f={f} value={v} onChange={(x) => set(f.key, x)} readOnly={readOnly} miss={miss} /></div>;
    if (f.type === "plate") return <div key={f.key} className="col-span-full"><PlateField f={f} value={v} onChange={(x) => set(f.key, x)} readOnly={readOnly} bad={bad} /></div>;
    if (f.type === "signature") return <div key={f.key} className="col-span-full"><SignatureField value={v} onChange={(x) => set(f.key, x)} jobId={jobId} companyId={companyId} readOnly={readOnly} miss={miss} /></div>;
    if (f.type === "number") {
      const lim = limitsOf(f, ranges), r = lim ? rangeText(lim, f.unit, tx.words) : "";
      return (
        <label key={f.key} className="block">
          <span className={lab}><span>{f.label}{f.required && req}</span></span>
          <span className={`flex items-center rounded-lg border transition-colors ${bad ? "border-[#e11d48] bg-[#fff1f2]" : miss ? "border-[#f59e0b] bg-[#fffaf0]" : "border-slate-200 bg-slate-50 focus-within:border-[#0f766e] focus-within:bg-white"}`}>
            <input inputMode="decimal" disabled={readOnly} value={typeof v === "string" ? v : ""} onChange={(e) => set(f.key, e.target.value.replace(/[^\d.,-]/g, "").slice(0, 8))}
              className={`min-w-0 flex-1 bg-transparent py-2 pl-3 pr-1 text-[16px] font-semibold outline-none ${bad ? "text-[#be123c]" : "text-[#0b1f3a]"}`} />
            {f.unit && <span className={`shrink-0 pr-2.5 text-[12px] ${bad ? "text-[#be123c]" : "text-slate-400"}`}>{f.unit}</span>}
          </span>
          {bad ? <span role="alert" className="mt-1 block text-[11.5px] font-semibold leading-tight text-[#be123c]">{bad}</span>
            : r ? <span className="mt-1 block text-[11px] leading-tight text-slate-400">{r}</span> : null}
        </label>
      );
    }
    if (f.type === "choice") {
      return (
        <div key={f.key} className="col-span-2 sm:col-span-1">
          <span className={lab}><span>{f.label}{f.required && req}</span></span>
          <div className={`rounded-lg ${bad ? "ring-2 ring-[#e11d48]/70" : miss ? "ring-2 ring-[#f59e0b]/70" : ""} ${readOnly ? "pointer-events-none opacity-80" : ""}`}>
            <SelectMenu value={typeof v === "string" ? v : ""} ariaLabel={f.label} options={(f.options ?? []).map((o) => ({ value: o.value, label: o.label }))} onChange={(x) => set(f.key, x)} />
          </div>
          {bad && <span role="alert" className="mt-1 block text-[11.5px] font-semibold text-[#be123c]">{bad}</span>}
        </div>
      );
    }
    if (f.type === "check") {
      return (
        <button key={f.key} type="button" role="checkbox" aria-checked={Boolean(v)} disabled={readOnly} onClick={() => set(f.key, !v)} className="col-span-full flex items-center gap-2.5 rounded-lg py-1 text-left">
          <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors duration-150 ${v ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-slate-300"}`}>
            {v && <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7" /></svg>}
          </span>
          <span className="text-[14.5px] text-[#0b1f3a]">{f.label}</span>
        </button>
      );
    }
    const cls = `w-full rounded-lg border px-3 py-2 text-[16px] text-[#0b1f3a] outline-none transition-colors placeholder:text-slate-400 ${miss ? "border-[#f59e0b] bg-[#fffaf0]" : "border-slate-200 bg-slate-50 focus:border-[#0f766e] focus:bg-white"}`;
    return (
      <label key={f.key} className={f.type === "textarea" || f.wide ? "col-span-full block" : "block"}>
        <span className={f.type === "textarea" ? "mb-1 block text-[12px] font-medium text-slate-500" : lab}><span>{f.label}{f.required && req}</span></span>
        {f.type === "textarea"
          ? <textarea rows={3} maxLength={3000} disabled={readOnly} value={typeof v === "string" ? v : ""} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} className={`${cls} resize-y`} />
          : <input maxLength={60} disabled={readOnly} value={typeof v === "string" ? v : ""} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} className={cls} />}
      </label>
    );
  };

  const active = equip.filter((e) => e.is_active || e.id === ed.equipmentId);
  return (
    <div className="fixed inset-0 z-[96] flex items-stretch justify-center bg-white lg:items-center lg:bg-slate-900/40 lg:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex h-full w-full flex-col bg-white animate-[bp-fade_0.15s_ease-out] lg:h-auto lg:max-h-[92vh] lg:max-w-3xl lg:overflow-hidden lg:rounded-3xl lg:shadow-[0_30px_80px_rgba(15,40,60,0.3)]">
        {/* Encabezado */}
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
          <button type="button" onClick={close} disabled={Boolean(busy)} aria-label={tc("close")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-all duration-200 hover:rotate-90 hover:bg-red-50 hover:text-red-600">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d={X} /></svg>
          </button>
          <FormKindArt kind={def?.icon ?? ed.kind} size={34} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16px] font-semibold leading-tight text-[#0b1f3a]">{title}</p>
            {jobLabel && <p className="truncate text-[12.5px] text-slate-500">{jobLabel}</p>}
          </div>
          {trade ? <AlertBeacon count={alertItems.length} onClick={() => { goAlert(beaconUsed.current ? alertAt + 1 : alertAt); beaconUsed.current = true; }} label={tf("seeAlerts", { count: alertItems.length })} />
            : rv.alerts.length > 0 && <span className="shrink-0 rounded-full bg-[#fff1f2] px-2.5 py-1 text-[12px] font-semibold text-[#be123c]">{t("toReview", { count: rv.alerts.length })}</span>}
        </div>

        {/* Campos */}
        <div ref={body} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-3 ${stepped ? "bg-[#eef1f6]" : ""}`}>
          {stepped && (
            <div className="mb-3">
              <p className="text-[12.5px] font-semibold text-slate-600" aria-live="polite">{cf("stepOf", { n: step + 1, total: steps.length })}</p>
              <div className="mt-1.5 flex gap-1.5">
                {steps.map((g, i) => (
                  <button key={g[0].id} type="button" onClick={() => goStep(i)} aria-label={`${cf("stepOf", { n: i + 1, total: steps.length })} · ${g[0].title}`} aria-current={i === step ? "step" : undefined} className="group -my-2 flex-1 py-2">
                    <span className={`block h-1.5 rounded-full transition-colors ${i <= step ? "bg-[#0b1f3a]" : "bg-slate-300 group-hover:bg-slate-400"}`} />
                  </button>
                ))}
              </div>
            </div>
          )}
          {ed.kind === "tune_up" && step === 0 && active.length > 0 && (
            <div className="mb-4 sm:max-w-sm">
              <span className="mb-1 block text-[12px] font-medium text-slate-500">{t("equipment")}</span>
              <div className={readOnly ? "pointer-events-none opacity-80" : ""}>
                <SelectMenu value={ed.equipmentId} ariaLabel={t("equipment")} placeholder={t("chooseEquipment")}
                  options={[{ value: "", label: t("wholeSystem") }, ...active.map((e) => ({ value: e.id, label: `${eq.equipmentName(e)}${e.serial ? ` · S/N ${e.serial}` : ""}` }))]}
                  onChange={(v) => setEd({ ...ed, equipmentId: v, dirty: true })} />
              </div>
            </div>
          )}
          {shown.map((s) => (
            <section key={s.id} className="mb-5 last:mb-0">
              {s.title && (
                <h3 className={stepped ? "mb-3 flex items-center gap-2 text-[20px] font-bold text-[#0b1f3a]" : "mb-2 flex items-center gap-2 text-[12.5px] font-semibold uppercase tracking-wide text-slate-500"}>{!stepped && <span className="h-1.5 w-1.5 rounded-full bg-[#e8713a]" />}{s.title}
                  {/* Paso M.1: leer la etiqueta del calentador con la cámara */}
                  {s.fields.some((f) => f.key === "heater_serial") && !readOnly && (
                    <button type="button" onClick={() => scanRef.current?.click()} disabled={scanning} className="ml-auto rounded-lg px-2 py-1 text-[12px] font-semibold normal-case tracking-normal text-[#0f766e] hover:bg-[#e9f7f4] disabled:opacity-60">
                      {scanning ? tf("reading") : tf("scanLabel")}
                    </button>
                  )}
                </h3>
              )}
              {cards(s.fields).map((g, gi) => (
              <div key={gi} className={stepped ? "mb-3 rounded-2xl border border-slate-200 bg-white p-4 last:mb-0" : "mb-3 last:mb-0"}>
              {g.length === 1 && OWN_CARD.includes(g[0].type) && (
                <p className="mb-2.5 text-[14.5px] font-semibold text-[#0b1f3a]">{g[0].label}{g[0].required && req}</p>
              )}
              <div className="grid grid-cols-2 items-start gap-x-3 gap-y-3 sm:grid-cols-3">
                {g.map((f) => { const el = field(f); return cloneElement(el, { "data-fkey": f.key } as Record<string, string>); })}
                {g.some((f) => f.key === "supply_temp") && rv.delta && (
                  <p className={`col-span-full flex items-center justify-between rounded-lg px-3 py-2 text-[13.5px] font-semibold ${rv.delta.bad ? "bg-[#fff1f2] text-[#be123c]" : "bg-[#e9f7f4] text-[#0f766e]"}`}>
                    <span>{rv.delta.label}{rv.delta.bad ? ` · ${rv.delta.bad}` : ` · ${t("inRange")}`}</span><span className="text-[16px]">{rv.delta.value} °F</span>
                  </p>
                )}
              </div>
              </div>
              ))}
            </section>
          ))}
          {stepped && lacking(shown).length > 0 && (
            <p className="text-[13.5px] font-semibold text-[#a8470f]">{cf("missingHere", { list: lacking(shown).map((f) => { const left = f.type === "tasks" ? (f.options ?? []).length - readTasks(ed.data[f.key]).length : 0; return left ? `${f.label} (${left})` : f.label; }).join(", ") })}</p>
          )}
          <input ref={scanRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { scanHeater(e.target.files?.[0]); e.target.value = ""; }} />
          {rv.alerts.length > 0 && !trade && last && (
            <div className="mt-5 rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-3.5 py-3">
              <p className="text-[13px] font-semibold text-[#9f1239]">{t("officeWillSee")}</p>
              <ul className="mt-1 space-y-0.5 text-[13px] text-[#be123c]">{rv.alerts.map((a) => <li key={a}>• {a}</li>)}</ul>
            </div>
          )}
        </div>

        {/* Acciones (pequeñas, del ancho de su texto) */}
        <div className="border-t border-slate-200 bg-white px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5">
          {err && <p role="alert" className="mb-2 rounded-lg bg-[#fff1f2] px-3 py-2 text-[13px] font-medium text-[#be123c]">{err}</p>}
          {trade && <AlertNav items={alertItems} at={alertAt} onGo={goAlert} />}
          <div className="flex items-center gap-2">
            <span className={`min-w-0 flex-1 truncate text-[12px] text-slate-500 ${stepped ? "hidden sm:block" : ""}`}>{readOnly ? t("jobClosed") : ed.submitted ? t("alreadySubmitted") : rv.missing.length ? t("requiredLeft", { count: rv.missing.length }) : t("ready")}</span>
            {readOnly ? (
              <button type="button" onClick={() => setEd(null)} className="h-10 rounded-xl border border-slate-200 px-4 text-[13.5px] font-semibold text-slate-700 transition-colors hover:bg-slate-50">{tc("close")}</button>
            ) : ed.submitted ? (
              <button type="button" onClick={() => save(true)} disabled={Boolean(busy)} className="h-10 rounded-xl bg-[#0b1f3a] px-5 text-[14px] font-semibold text-white transition-all duration-150 hover:bg-[#152b4d] active:scale-[0.98] disabled:opacity-60">{busy ? tc("saving") : tc("saveChanges")}</button>
            ) : (
              stepped && !last ? (
              <>
                {step > 0 && <button type="button" onClick={() => goStep(step - 1)} className="h-11 rounded-xl border border-slate-200 px-4 text-[14px] font-semibold text-slate-700 hover:bg-slate-50">{cf("back")}</button>}
                <button type="button" onClick={close} disabled={Boolean(busy)} className="h-11 rounded-xl border border-slate-200 px-4 text-[14px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">{busy === "draft" ? tc("saving") : cf("later")}</button>
                <button type="button" onClick={() => goStep(step + 1)} className="h-11 flex-1 rounded-xl bg-[#0b1f3a] px-5 text-[14.5px] font-semibold text-white transition-all duration-150 hover:bg-[#152b4d] active:scale-[0.98] sm:flex-none sm:px-10">{cf("next")}</button>
              </>
              ) : (
              <>
                {stepped && <button type="button" onClick={() => goStep(step - 1)} className="h-10 rounded-xl border border-slate-200 px-3.5 text-[13.5px] font-semibold text-slate-700 hover:bg-slate-50">{cf("back")}</button>}
                <button type="button" onClick={() => save(false)} disabled={Boolean(busy) || empty} className="h-10 rounded-xl border border-slate-200 px-3.5 text-[13.5px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50">{busy === "draft" ? tc("saving") : t("saveDraft")}</button>
                <button type="button" onClick={() => save(true)} disabled={Boolean(busy)} className="h-10 flex-1 sm:flex-none rounded-xl bg-[#0b1f3a] px-5 text-[14px] font-semibold text-white transition-all duration-150 hover:bg-[#152b4d] active:scale-[0.98] disabled:opacity-60">{busy === "submit" ? t("sending") : t("submit")}</button>
              </>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
