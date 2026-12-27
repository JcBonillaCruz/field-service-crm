"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useCompanyModule } from "@/components/module-ctx";
import { useFormTitle } from "@/i18n/useFormTx";
import SelectMenu from "@/components/ui/SelectMenu";
import { JobType, durationLabel } from "@/lib/jobs";
import { FormDef } from "@/lib/job-forms";
import { FormChoice, choicesOf, defFromFactory, formCols, newStep } from "@/lib/form-builder";
import { FormKindArt } from "@/components/jobs/forms/FormArt";
import FormBuilder from "@/components/jobs/forms/FormBuilder";
import PopLayer from "@/components/jobs/forms/PopLayer";
import { useFormDefs } from "@/components/jobs/forms/form-defs";

// =====================================================================
// Paso M.1b · En el trabajo: qué formulario llena el técnico (Cambiar / Editar) y crear un tipo de trabajo
// sin salir. Todo abre en ventanas encima: al cerrar, el trabajo sigue como se dejó.
// =====================================================================
export function useFormChoices(companyId: string, types: JobType[]) {
  const mod = useCompanyModule();
  const title = useFormTitle();
  const { defs, ready, ranges, reload } = useFormDefs(companyId);
  const choices = useMemo(() => choicesOf(mod, defs, types, title), [mod, defs, types]); // eslint-disable-line react-hooks/exhaustive-deps
  const find = (v: string) => choices.find((c) => c.value === v);
  return { choices, find, ready, ranges, reload, nameOf: (v: string) => find(v)?.name ?? "" };
}
export type FormChoices = ReturnType<typeof useFormChoices>;
export const editableOf = (c: FormChoice): FormDef => c.def ?? defFromFactory(c.kind, c.name);
export const blankForm = (step: string): FormDef => ({ id: "", base: null, name: "", icon: "work", steps: [newStep(step)] });
export const valueOf = (d: FormDef) => d.base ?? `def:${d.id}`;

const ghost = "h-10 shrink-0 rounded-xl border border-slate-300 bg-white px-3.5 text-[13.5px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a]";
const xIcon = <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>;

export default function JobFormCard({ companyId, forms, value, onPick }: { companyId: string; forms: FormChoices; value: string; onPick: (v: string) => void }) {
  const t = useTranslations("customForms");
  const [open, setOpen] = useState(false);
  const [build, setBuild] = useState<{ def: FormDef; usedBy: string[] } | null>(null);
  const cur = forms.find(value) ?? forms.find("work") ?? forms.choices[0];
  if (!forms.ready || !cur) return <div className="h-[70px] animate-pulse rounded-xl bg-slate-100" />;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <FormKindArt kind={cur.icon} size={38} className="shrink-0" />
        <span className="min-w-[150px] flex-1"><span className="block text-[14.5px] font-semibold text-[#0b1f3a]">{cur.name}</span><span className="block text-[12.5px] text-slate-600">{t("meta", { steps: cur.steps, questions: cur.questions })}</span></span>
        <span className="flex gap-2">
          <button type="button" onClick={() => setOpen(true)} className={ghost}>{t("change")}</button>
          <button type="button" onClick={() => setBuild({ def: editableOf(cur), usedBy: cur.usedBy })} className={ghost}>{t("edit")}</button>
        </span>
      </div>
      {open && (
        <PopLayer onClose={() => setOpen(false)} label={t("pickTitle")} className="items-end justify-center bg-[#0b1f3a]/45 sm:items-center sm:p-5">
          <div className="flex max-h-[88vh] w-full flex-col rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-[560px] sm:rounded-3xl sm:p-7">
            <div className="mb-4 flex items-start justify-between gap-3"><div><h3 className="text-[20px] font-bold text-[#0b1f3a]">{t("pickTitle")}</h3><p className="text-[13.5px] text-slate-600">{t("pickSub")}</p></div>
              <button type="button" onClick={() => setOpen(false)} aria-label={t("backJob")} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100">{xIcon}</button></div>
            <div className="overflow-y-auto p-0.5"><FormGrid forms={forms} value={cur.value} onPick={(v) => { onPick(v); setOpen(false); }} onNew={() => setBuild({ def: blankForm(t("stepN", { n: 1 })), usedBy: [] })} /></div>
          </div>
        </PopLayer>
      )}
      {build && <FormBuilder companyId={companyId} initial={build.def} usedBy={build.usedBy} ranges={forms.ranges} backLabel={t("backJob")} onClose={() => setBuild(null)}
        onSaved={async (d) => { const isNew = !build.def.id && !build.def.base; await forms.reload(); setBuild(null); if (isNew) onPick(valueOf(d)); setOpen(false); }} />}
    </>
  );
}

function FormGrid({ forms, value, onPick, onNew }: { forms: FormChoices; value: string; onPick: (v: string) => void; onNew: () => void }) {
  const t = useTranslations("customForms");
  return (
    <>
      <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label={t("form")}>
        {forms.choices.map((c) => {
          const on = c.value === value;
          return (
            <button key={c.value} type="button" role="radio" aria-checked={on} onClick={() => onPick(c.value)}
              className={`flex min-h-[60px] items-center gap-3 rounded-xl border bg-white px-3.5 py-2.5 text-left transition-colors ${on ? "border-[#0b1f3a] ring-1 ring-[#0b1f3a]" : "border-slate-300 hover:border-slate-500"}`}>
              <FormKindArt kind={c.icon} size={34} className="shrink-0" /><span className={`min-w-0 text-[14px] text-[#0b1f3a] ${on ? "font-bold" : "font-medium"}`}>{c.name}</span>
            </button>
          );
        })}
      </div>
      <button type="button" onClick={onNew} className="mt-2.5 h-11 w-full rounded-xl border border-slate-300 bg-[#eef1f6] text-[14px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a]">+ {t("createForm")}</button>
    </>
  );
}

const DURS = [30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600];
export function NewTypeModal({ companyId, forms, count, duration, onClose, onCreated }: {
  companyId: string; forms: FormChoices; count: number; duration: number; onClose: () => void; onCreated: (x: JobType) => void;
}) {
  const t = useTranslations("customForms");
  const tc = useTranslations("common");
  const quick = [60, 120, 240, 480];
  const [name, setName] = useState("");
  const [dur, setDur] = useState(quick.includes(duration) ? duration : 120), [other, setOther] = useState(false);
  const [form, setForm] = useState(forms.choices[0]?.value ?? "work");
  const [build, setBuild] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  async function save() {
    const n = name.trim();
    if (!n) return setErr(t("eTypeName"));
    setBusy(true); setErr("");
    const { data, error } = await createClient().from("job_types")
      .insert({ company_id: companyId, name: n, color: "#64748b", position: count, default_duration_min: dur, ...formCols(form) })
      .select("id, name, color, default_duration_min, form_kind, form_def_id, permit, permit_kind, position, is_active").single();
    setBusy(false);
    if (error || !data) return setErr(error?.code === "23505" ? t("eTypeDup") : t("eSave"));
    onCreated(data as JobType);
  }
  const chip = (on: boolean, label: string, pick: () => void) => (
    <button key={label} type="button" role="radio" aria-checked={on} onClick={pick} className={`flex h-11 items-center gap-2 rounded-xl border bg-white px-3.5 text-[14px] text-[#0b1f3a] ${on ? "border-[#0b1f3a] font-semibold" : "border-slate-300 hover:border-slate-500"}`}>
      <span className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border ${on ? "border-[#0b1f3a] bg-[#0b1f3a] text-white" : "border-slate-400"}`}>{on && <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 12.5 4 4L18 8" /></svg>}</span>{label}
    </button>
  );
  const lab = "mb-1.5 block text-[13.5px] font-semibold text-slate-700";
  return (
    <PopLayer onClose={onClose} label={t("typeTitle")} className="items-end justify-center bg-[#0b1f3a]/45 sm:items-center sm:p-5">
      <div className="max-h-[94vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-[600px] sm:rounded-3xl sm:p-7">
        <div className="mb-3 flex items-center justify-between">
          <button type="button" onClick={onClose} className="-ml-2 flex h-9 items-center gap-1.5 rounded-lg px-2 text-[14px] font-semibold text-slate-700 hover:bg-slate-100"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>{t("backJob")}</button>
          <button type="button" onClick={onClose} aria-label={tc("close")} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100">{xIcon}</button>
        </div>
        <h3 className="text-[22px] font-bold text-[#0b1f3a]">{t("typeTitle")}</h3>
        <p className="mb-4 text-[14px] text-slate-600">{t("typeSub")}</p>
        <label className="mb-4 block"><span className={lab}>{t("name")}</span>
          <input autoFocus value={name} maxLength={60} placeholder={t("typePh")} onChange={(e) => { setErr(""); setName(e.target.value); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }}
            className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-[16px] font-medium text-[#0b1f3a] outline-none focus:border-[#0b1f3a] focus:bg-white" /></label>
        <span className={lab}>{t("duration")}</span>
        <div className="mb-4 flex flex-wrap gap-2" role="radiogroup" aria-label={t("duration")}>
          {quick.map((m) => chip(!other && dur === m, m === 480 ? t("allDay") : `${m / 60} h`, () => { setOther(false); setDur(m); }))}
          {chip(other, t("other"), () => setOther(true))}
          {other && <div className="w-32"><SelectMenu value={String(dur)} ariaLabel={t("duration")} options={DURS.map((m) => ({ value: String(m), label: durationLabel(m) }))} onChange={(v) => setDur(Number(v))} /></div>}
        </div>
        <span className={lab}>{t("opens")}</span>
        <FormGrid forms={forms} value={form} onPick={setForm} onNew={() => setBuild(true)} />
        {err && <p role="alert" className="mt-3 rounded-lg bg-[#fff1f2] px-3 py-2 text-[13.5px] font-semibold text-[#be123c]">{err}</p>}
        <div className="mt-5 flex justify-end gap-2.5">
          <button type="button" onClick={onClose} className="h-11 rounded-xl border border-slate-300 px-4 text-[14px] font-semibold text-[#0b1f3a]">{tc("cancel")}</button>
          <button type="button" onClick={save} disabled={busy} className="h-11 flex-1 rounded-xl bg-[#0b1f3a] px-5 text-[14px] font-semibold text-white hover:bg-[#152b4d] disabled:opacity-60 sm:flex-none">{busy ? tc("saving") : t("saveUse")}</button>
        </div>
      </div>
      {build && <FormBuilder companyId={companyId} initial={{ ...blankForm(t("stepN", { n: 1 })), name: name.trim() }} usedBy={name.trim() ? [name.trim()] : []} ranges={forms.ranges} backLabel={t("backType")} onClose={() => setBuild(false)}
        onSaved={async (d) => { await forms.reload(); setForm(valueOf(d)); setBuild(false); }} />}
    </PopLayer>
  );
}
