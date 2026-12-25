"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useFormTx } from "@/i18n/useFormTx";
import { askConfirm } from "@/lib/confirm";
import { Field, FieldType, FormDef, Ranges, Section, localizeSections, rangeText } from "@/lib/job-forms";
import { FORM_ICONS, PALETTE, Spot, healConditions, insertField, isYesNo, moveField, newField, newStep, ownField, shownLimits, uid } from "@/lib/form-builder";
import { FormKindArt } from "@/components/jobs/forms/FormArt";
import { saveFormDef } from "@/components/jobs/forms/form-defs";
import PopLayer from "@/components/jobs/forms/PopLayer";

// =====================================================================
// Paso M.1b · Constructor de formularios (diseño aprobado): preguntas a la izquierda, pasos al centro
// y a la derecha cómo lo ve el técnico. En el celular: una columna, con "+ Paso" y "Guardar" abajo.
//  · Tocar una pregunta de la lista la agrega; también se arrastra al paso donde va.
//  · Los puntitos mueven una pregunta (mouse y dedo). Tocar la pregunta la abre para editarla.
// =====================================================================
const ico = (d: string, cls = "h-[18px] w-[18px]") => <svg viewBox="0 0 24 24" className={`shrink-0 ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const inp = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0b1f3a]";
const small = "h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:border-slate-400 disabled:opacity-40";
const numIn = (v: string) => { const n = Number(v.replace(",", ".")); return v.trim() === "" || !Number.isFinite(n) ? null : n; };

type Drag = { label: string; x: number; y: number; at: Spot | null };

export default function FormBuilder({ companyId, initial, ranges, usedBy = [], backLabel, z = 99, onClose, onSaved }: {
  companyId: string; initial: FormDef; ranges: Ranges; usedBy?: string[]; backLabel: string; z?: number; onClose: () => void; onSaved: (d: FormDef) => void;
}) {
  const t = useTranslations("customForms");
  const tc = useTranslations("common");
  const tx = useFormTx();
  const kind = initial.base ?? "custom";
  const [d, setD] = useState<FormDef>(initial);
  const [sel, setSel] = useState<string | null>(null); // pregunta abierta
  const [at, setAt] = useState(0);                     // paso activo (el que se ve en el teléfono)
  const [adding, setAdding] = useState<number | null>(null);
  const [icons, setIcons] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const dirty = useRef(false);
  const fresh = useRef<string | null>(null); // recién agregada: el cursor va a su texto
  const view = useMemo(() => localizeSections(kind, d.steps, tx), [kind, d.steps, tx]);
  const steps = (fn: (s: Section[]) => Section[]) => { dirty.current = true; setErr(""); setD((x) => ({ ...x, steps: fn(x.steps) })); };
  const active = Math.min(at, Math.max(0, d.steps.length - 1));

  const patchField = (key: string, p: Partial<Field> | ((f: Field) => Partial<Field>), text = false) => steps((l) => l.map((s) => ({
    ...s, fields: s.fields.map((f) => { if (f.key !== key) return f; const b = text ? ownField(kind, f, tx) : f; return { ...b, ...(typeof p === "function" ? p(b) : p) }; }),
  })));
  const add = (type: FieldType, spot?: Spot) => {
    const f = newField(type, t);
    const s = spot?.s ?? active;
    steps((l) => (l.length ? insertField(l, spot ?? { s, f: l[s].fields.length }, f) : [{ ...newStep(t("stepN", { n: 1 })), fields: [f] }]));
    fresh.current = f.key; setAt(s); setSel(f.key); setAdding(null);
    setTimeout(() => document.querySelector(`[data-qkey="${f.key}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 40);
  };
  const removeField = (key: string) => { setSel(null); steps((l) => healConditions(l.map((s) => ({ ...s, fields: s.fields.filter((f) => f.key !== key) })))); };
  const nudge = (key: string, by: -1 | 1) => steps((l) => {
    const s = l.findIndex((x) => x.fields.some((f) => f.key === key)), i = l[s].fields.findIndex((f) => f.key === key);
    if (by < 0) return i > 0 ? moveField(l, key, { s, f: i - 1 }) : s > 0 ? moveField(l, key, { s: s - 1, f: l[s - 1].fields.length }) : l;
    return i < l[s].fields.length - 1 ? moveField(l, key, { s, f: i + 2 }) : s < l.length - 1 ? moveField(l, key, { s: s + 1, f: 0 }) : l;
  });
  const addStep = () => { steps((l) => [...l, newStep(t("stepN", { n: l.length + 1 }))]); setAt(d.steps.length); setSel(null); };
  const renameStep = (i: number, title: string) => steps((l) => l.map((s, j) => (j === i ? { ...s, title, own: true } : s)));
  const moveStep = (i: number, by: number) => { steps((l) => { const n = [...l]; const [x] = n.splice(i, 1); n.splice(i + by, 0, x); return n; }); setAt(i + by); };
  async function removeStep(i: number) {
    if (d.steps[i].fields.length && !(await askConfirm({ title: t("delStepQ", { name: view[i].title }), message: t("delStepMsg", { n: d.steps[i].fields.length }), confirmLabel: tc("delete"), tone: "danger" }))) return;
    steps((l) => healConditions(l.filter((_, j) => j !== i))); setAt(Math.max(0, i - 1)); setSel(null);
  }

  // ---------- Arrastrar (mouse y dedo) ----------
  const [drag, setDrag] = useState<Drag | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);
  const spotAt = (x: number, y: number): Spot | null => {
    const step = document.elementsFromPoint(x, y).map((e) => (e as HTMLElement).closest?.<HTMLElement>("[data-bstep]")).find(Boolean);
    if (!step) return null;
    const rows = Array.from(step.querySelectorAll<HTMLElement>("[data-qkey]"));
    const i = rows.findIndex((r) => { const b = r.getBoundingClientRect(); return y < b.top + b.height / 2; });
    return { s: Number(step.dataset.bstep), f: i < 0 ? rows.length : i };
  };
  function startDrag(e: React.PointerEvent, label: string, drop: (s: Spot) => void) {
    if (e.button !== 0) return;
    const x0 = e.clientX, y0 = e.clientY; let on = false, spot: Spot | null = null;
    const move = (ev: PointerEvent) => {
      if (!on && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      on = true; ev.preventDefault();
      const box = scroller.current?.getBoundingClientRect();
      if (box && scroller.current) { if (ev.clientY < box.top + 50) scroller.current.scrollTop -= 12; else if (ev.clientY > box.bottom - 50) scroller.current.scrollTop += 12; }
      spot = spotAt(ev.clientX, ev.clientY);
      setDrag({ label, x: ev.clientX, y: ev.clientY, at: spot });
    };
    const end = (ev: PointerEvent) => {
      stopDrag.current?.();
      if (!on) return;
      // Que soltar no cuente también como un toque
      const eat = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener("click", eat, true);
      setTimeout(() => window.removeEventListener("click", eat, true), 0);
      if (ev.type === "pointerup" && spot) { drop(spot); setAt(spot.s); }
    };
    stopDrag.current = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end); setDrag(null); stopDrag.current = null; };
    window.addEventListener("pointermove", move, { passive: false }); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
  }

  async function close() {
    if (dirty.current && !(await askConfirm({ title: t("leaveQ"), message: t("leaveMsg"), confirmLabel: t("leave"), cancelLabel: t("stay"), tone: "danger" }))) return;
    onClose();
  }
  async function save() {
    if (busy) return;
    if (!d.name.trim()) return setErr(t("eName"));
    const full = d.steps.filter((s) => s.fields.length);
    if (!full.length) return setErr(t("eEmpty"));
    for (const f of view.flatMap((s) => s.fields)) {
      if (!f.label.trim()) { setSel(f.key); return setErr(t("eLabel")); }
      if ((f.type === "choice" || f.type === "tasks") && (!f.options?.length || f.options.some((o) => !o.label.trim()))) { setSel(f.key); return setErr(t("eOptions", { name: f.label })); }
      if (typeof f.min === "number" && typeof f.max === "number" && f.min > f.max) { setSel(f.key); return setErr(t("eLimits", { name: f.label })); }
    }
    setBusy(true); setErr("");
    const r = await saveFormDef(companyId, { ...d, steps: full.map((s, i) => (s.title.trim() ? s : { ...s, title: t("stepN", { n: i + 1 }), own: true })) });
    setBusy(false);
    if (!r.def) return setErr(t("eSave"));
    onSaved(r.def);
  }

  // Lo que dice debajo de cada pregunta
  const TYPE = (f: Field) => (f.type === "tasks" ? t("kTasks", { n: f.options?.length ?? 0 }) : f.type === "choice" ? (isYesNo(f) ? t("p.check") : t("kChoice", { list: (f.options ?? []).slice(0, 6).map((o) => o.label).join(" · ") + ((f.options?.length ?? 0) > 6 ? "…" : "") }))
    : f.type === "number" ? (f.unit ? t("kNumber", { unit: f.unit }) : t("p.number")) : f.type === "check" ? t("kCheck") : f.type === "text" ? t("p.textarea") : f.type === "made" ? t("kMade") : f.type === "drain" ? t("kDrain")
      : f.type === "photos" || f.type === "media" ? (f.shots?.length === 1 ? t(f.shots[0] === "before" ? "kBefore" : "kAfter") : t("p.photos")) + (f.type === "media" && (!f.shots || f.video) ? ` · ${t("p.video").toLowerCase()}` : "") : f.type === "plate" ? t("kPlate") : t(`p.${f.type}`));
  const red = (f: Field) => {
    if (f.type === "choice") { const l = (f.options ?? []).filter((o) => o.bad).map((o) => o.label); return l.length ? t("redIf", { list: l.join(", ") }) : ""; }
    if (f.type === "plate" || f.type === "made") { const n = f.max ?? (f.type === "made" ? ranges.heater_age?.max : null); return typeof n === "number" ? t("redAge", { n }) : ""; }
    if (f.type !== "number") return "";
    const l = shownLimits(f, ranges);
    return l.min === null && l.max === null ? "" : l.min !== null && l.max !== null ? t("redOut", { range: `${l.min}–${l.max}` }) : t("redOut", { range: rangeText(l, "", tx.words) });
  };

  const editor = (f: Field) => {
    const lim = shownLimits(f, ranges);
    const setOpts = (fn: (l: NonNullable<Field["options"]>) => NonNullable<Field["options"]>) => patchField(f.key, (b) => ({ options: fn(b.options ?? []) }), true);
    const years = f.type === "plate" || f.type === "made";
    return (
      <div className="space-y-3 border-t border-slate-200 bg-[#f7f9fc] px-4 py-3.5">
        <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-slate-600">{t("question")}</span>
          <input autoFocus={fresh.current === f.key} onFocus={(e) => { if (fresh.current === f.key) { e.target.select(); fresh.current = null; } }} value={f.label} maxLength={90} onChange={(e) => patchField(f.key, { label: e.target.value }, true)} className={inp} /></label>
        {(f.type === "choice" || f.type === "tasks") && (
          <div>
            <span className="mb-1 block text-[12.5px] font-semibold text-slate-600">{f.type === "tasks" ? t("tasks") : t("options")}</span>
            <div className="space-y-1.5">
              {(f.options ?? []).map((o, i) => (
                <div key={o.value} className="flex items-center gap-2">
                  <input value={o.label} maxLength={80} aria-label={`${f.type === "tasks" ? t("tasks") : t("options")} ${i + 1}`} onChange={(e) => setOpts((l) => l.map((x) => (x.value === o.value ? { ...x, label: e.target.value } : x)))} className={inp} />
                  {f.type === "choice" && (
                    <button type="button" aria-pressed={Boolean(o.bad)} onClick={() => patchField(f.key, (b) => ({ options: b.options?.map((x) => (x.value === o.value ? { ...x, bad: !x.bad } : x)) }))}
                      className={`h-9 shrink-0 rounded-lg border px-2.5 text-[12.5px] font-semibold ${o.bad ? "border-[#be123c] bg-[#fff1f2] text-[#be123c]" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"}`}>{t("inRed")}</button>
                  )}
                  <button type="button" aria-label={tc("delete")} disabled={(f.options?.length ?? 0) <= (f.type === "choice" ? 2 : 1)} onClick={() => setOpts((l) => l.filter((x) => x.value !== o.value))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 disabled:opacity-30">{ico("M6 6l12 12M18 6 6 18", "h-4 w-4")}</button>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setOpts((l) => [...l, { value: uid("o"), label: f.type === "tasks" ? t("newTask") : t("newOption") }])} className="mt-1.5 rounded-lg px-2 py-1.5 text-[13px] font-semibold text-[#0b1f3a] hover:bg-slate-200">+ {f.type === "tasks" ? t("addTask") : t("addOption")}</button>
          </div>
        )}
        {f.type === "number" && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="w-28"><span className="mb-1 block text-[12.5px] font-semibold text-slate-600">{t("unit")}</span><input value={f.unit ?? ""} maxLength={12} placeholder="PSI" onChange={(e) => patchField(f.key, { unit: e.target.value || undefined })} className={inp} /></label>
            <div><span className="mb-1 block text-[12.5px] font-semibold text-slate-600">{t("redOutside")}</span>
              <div className="flex items-center gap-2">
                {(["min", "max"] as const).map((k) => (
                  <NumBox key={`${f.key}-${k}`} label={t(k)} value={lim[k]} onChange={(n) => patchField(f.key, { range: undefined, min: lim.min, max: lim.max, [k]: n })} />
                ))}
              </div></div>
          </div>
        )}
        {years && (
          <div><span className="mb-1 block text-[12.5px] font-semibold text-slate-600">{t("redYears")}</span>
            <NumBox label={t("years")} value={f.max ?? (f.type === "made" ? ranges.heater_age?.max ?? null : null)} onChange={(n) => patchField(f.key, { max: n })} /></div>
        )}
        {(f.type === "photos" || (f.type === "media" && f.shots)) && (
          <div className="flex flex-wrap gap-2">
            {([["before"], ["after"], ["before", "after"]] as ("before" | "after")[][]).map((v) => {
              const on = (f.shots ?? []).join() === v.join();
              return <button key={v.join()} type="button" aria-pressed={on} onClick={() => patchField(f.key, { shots: v })} className={`h-9 rounded-lg border px-3 text-[13px] font-semibold ${on ? "border-[#0b1f3a] bg-[#0b1f3a] text-white" : "border-slate-200 bg-white text-slate-700"}`}>{t(v.length === 2 ? "p.photos" : v[0] === "before" ? "kBefore" : "kAfter")}</button>;
            })}
          </div>
        )}
        {f.showIf && <p className="text-[12.5px] text-slate-600">{t("conditional")}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {f.type !== "made" && f.type !== "drain" && (
            <button type="button" role="switch" aria-checked={Boolean(f.required)} onClick={() => patchField(f.key, { required: !f.required })} className="mr-auto flex h-9 items-center gap-2 text-[13.5px] font-semibold text-[#0b1f3a]">
              <span className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${f.required ? "bg-[#0b1f3a]" : "bg-slate-300"}`}><span className={`h-4 w-4 rounded-full bg-white transition-transform ${f.required ? "translate-x-4" : ""}`} /></span>{t("required")}
            </button>
          )}
          <button type="button" onClick={() => nudge(f.key, -1)} aria-label={t("up")} className={small}>↑</button>
          <button type="button" onClick={() => nudge(f.key, 1)} aria-label={t("down")} className={small}>↓</button>
          <button type="button" onClick={() => removeField(f.key)} className={`${small} !text-[#be123c]`}>{tc("delete")}</button>
          <button type="button" onClick={() => setSel(null)} className="h-9 rounded-lg bg-[#0b1f3a] px-4 text-[13px] font-semibold text-white hover:bg-[#152b4d]">{t("done")}</button>
        </div>
      </div>
    );
  };

  const line = <div className="mx-1 h-1 rounded-full bg-[#0b1f3a]" aria-hidden="true" />;
  const palette = (onPick: (k: FieldType) => void, draggable: boolean) => PALETTE.map((p) => (
    <button key={p.type} type="button" onClick={() => onPick(p.type)} onPointerDown={draggable ? (e) => { if (e.pointerType === "mouse") startDrag(e, t(`p.${p.type}`), (s) => add(p.type, s)); } : undefined}
      className="flex min-h-[44px] w-full select-none items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-left text-[13.5px] font-medium text-[#0b1f3a] transition-colors hover:border-[#0b1f3a]">
      <span className="text-slate-600">{ico(p.icon)}</span>{t(`p.${p.type}`)}
    </button>
  ));

  return (
    <PopLayer onClose={close} label={d.name || t("newForm")} z={z} className="bg-[#0b1f3a]/60 lg:items-center lg:justify-center lg:p-7">
      <div className="flex h-full w-full flex-col overflow-hidden bg-white lg:max-h-[1000px] lg:max-w-[1240px] lg:rounded-[22px] lg:shadow-[0_30px_80px_rgba(11,31,58,0.4)]">
        {/* Encabezado */}
        <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:gap-3 sm:px-5 lg:py-3.5">
          <button type="button" onClick={close} aria-label={backLabel} className="flex h-11 shrink-0 items-center gap-2 rounded-xl px-2 text-[14px] font-semibold text-slate-700 hover:bg-slate-100">
            {ico("m14 6-6 6 6 6", "h-5 w-5")}<span className="hidden lg:inline">{backLabel}</span>
          </button>
          <span className="hidden h-8 w-px bg-slate-200 lg:block" />
          <div className="relative">
            <button type="button" onClick={() => setIcons((x) => !x)} aria-label={t("changeIcon")} title={t("changeIcon")} aria-expanded={icons} className="block rounded-full transition-shadow hover:ring-2 hover:ring-slate-300"><FormKindArt kind={d.icon} size={38} /></button>
            {icons && (
              <div className="absolute left-0 top-12 z-10 flex gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                {FORM_ICONS.map((k) => <button key={k} type="button" aria-label={t("changeIcon")} aria-pressed={d.icon === k} onClick={() => { dirty.current = true; setD((x) => ({ ...x, icon: k })); setIcons(false); }} className={`rounded-full ${d.icon === k ? "ring-2 ring-[#0b1f3a]" : ""}`}><FormKindArt kind={k} size={38} /></button>)}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <input value={d.name} maxLength={60} placeholder={t("namePh")} aria-label={t("formName")} onChange={(e) => { dirty.current = true; setErr(""); setD((x) => ({ ...x, name: e.target.value })); }}
              className="w-full rounded-md bg-transparent px-1 text-[17px] font-bold text-[#0b1f3a] outline-none placeholder:text-slate-500 hover:bg-slate-50 focus:bg-slate-100" />
            <p className="truncate px-1 text-[12.5px] text-slate-600">{usedBy.length ? t("usedBy", { list: usedBy.join(", ") }) : t("usedByNone")}</p>
          </div>
          <button type="button" onClick={save} disabled={busy} className="hidden h-11 shrink-0 rounded-xl bg-[#0b1f3a] px-5 text-[14px] font-semibold text-white hover:bg-[#152b4d] disabled:opacity-60 lg:block">{busy ? tc("saving") : t("saveUse")}</button>
        </div>
        {err && <p role="alert" className="shrink-0 bg-[#fff1f2] px-5 py-2.5 text-[13.5px] font-semibold text-[#be123c]">{err}</p>}

        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] lg:grid-cols-[236px_minmax(0,1fr)_316px]">
          <aside className="hidden overflow-y-auto border-r border-slate-200 bg-[#f3f5f9] p-4 lg:block">
            <p className="mb-2.5 text-[14px] font-semibold text-[#0b1f3a]">{t("addQuestion")}</p>
            <div className="space-y-2">{palette((k) => add(k), true)}</div>
            <p className="mt-3 text-[12.5px] text-slate-600">{t("paletteHint")}</p>
          </aside>

          {/* Pasos */}
          <div ref={scroller} className="overflow-y-auto overscroll-contain bg-[#eef1f6] p-3.5 lg:bg-white lg:p-6">
            {view.map((s, si) => (
              <section key={s.id} data-bstep={si} onFocusCapture={() => setAt(si)} className="mb-3.5 rounded-2xl border border-slate-200 bg-white px-3.5 pb-2 pt-3 lg:mb-6 lg:rounded-none lg:border-0 lg:p-0">
                <div className="flex items-center gap-2 pb-2 lg:pb-3">
                  <button type="button" onClick={() => setAt(si)} aria-label={t("stepN", { n: si + 1 })} className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white ${si === active ? "bg-[#0b1f3a]" : "bg-slate-500"}`}>{si + 1}</button>
                  <input value={s.title} maxLength={60} aria-label={t("stepName")} placeholder={t("stepN", { n: si + 1 })} onChange={(e) => renameStep(si, e.target.value)} className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-1 text-[15px] font-bold text-[#0b1f3a] outline-none placeholder:text-slate-500 hover:bg-slate-50 focus:bg-slate-100" />
                  <span className="hidden items-center sm:flex">
                    <button type="button" disabled={si === 0} onClick={() => moveStep(si, -1)} aria-label={t("up")} className="h-8 w-8 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30">↑</button>
                    <button type="button" disabled={si === view.length - 1} onClick={() => moveStep(si, 1)} aria-label={t("down")} className="h-8 w-8 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30">↓</button>
                  </span>
                  <button type="button" onClick={() => removeStep(si)} aria-label={t("delStep")} title={t("delStep")} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#be123c]">{ico("M5 7h14M9 7V5h6v2M7 7l1 12h8l1-12", "h-4 w-4")}</button>
                  <button type="button" onClick={() => { setAt(si); setAdding(si); }} className="h-9 shrink-0 rounded-lg px-1.5 text-[13px] font-semibold text-[#0b1f3a] hover:bg-slate-100">+ {t("questionShort")}</button>
                </div>
                <div className="divide-y divide-slate-200 lg:space-y-2 lg:divide-y-0">
                  {s.fields.map((f, fi) => {
                    const open = sel === f.key, r = red(f);
                    return (
                      <div key={f.key} data-qkey={f.key}>
                        {drag?.at?.s === si && drag.at.f === fi && line}
                        <div className={`overflow-hidden bg-white lg:rounded-xl lg:border ${open ? "lg:border-[#0b1f3a] lg:ring-1 lg:ring-[#0b1f3a]" : "lg:border-slate-200 lg:hover:border-slate-400"}`}>
                          <div className="flex items-center">
                            <span onPointerDown={(e) => { e.preventDefault(); startDrag(e, f.label, (sp) => steps((l) => moveField(l, f.key, sp))); }} title={t("dragHint")} aria-hidden="true"
                              className="flex h-14 w-9 shrink-0 cursor-grab touch-none items-center justify-center text-slate-400 hover:text-slate-700 lg:w-11">
                              <svg viewBox="0 0 12 18" className="h-4 w-3" fill="currentColor">{[3, 9, 15].map((y) => [3, 9].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.5" />))}</svg>
                            </span>
                            <button type="button" aria-expanded={open} onClick={() => { setAt(si); setSel(open ? null : f.key); }} className="flex min-w-0 flex-1 items-center gap-2 py-2.5 pr-3 text-left lg:pr-5">
                              <span className="min-w-0 flex-1">
                                <span className="block text-[14.5px] font-semibold text-[#0b1f3a]">{f.label || "…"}</span>
                                <span className="block text-[12.5px] text-slate-600">{TYPE(f)}{f.required ? ` · ${t("mandatory")}` : ""}{r && <b className="font-semibold text-[#be123c]"> · {r}</b>}</span>
                              </span>
                              <span className="text-slate-600">{ico("M16.5 4.5l3 3L8 19l-4 1 1-4z", "h-[17px] w-[17px]")}</span>
                            </button>
                          </div>
                          {open && editor(f)}
                        </div>
                      </div>
                    );
                  })}
                  {drag?.at?.s === si && drag.at.f === s.fields.length && line}
                  {!s.fields.length && <button type="button" onClick={() => { setAt(si); setAdding(si); }} className="h-16 w-full rounded-xl border border-dashed border-slate-300 text-[13.5px] font-medium text-slate-600 hover:border-[#0b1f3a]">{t("emptyStep")}</button>}
                </div>
              </section>
            ))}
            <button type="button" onClick={addStep} className="hidden h-11 w-full rounded-xl border border-dashed border-slate-300 text-[14px] font-semibold text-[#0b1f3a] hover:border-[#0b1f3a] lg:block">+ {t("addStep")}</button>
          </div>

          {/* Así lo ve el técnico */}
          <aside className="hidden overflow-y-auto border-l border-slate-200 bg-[#e8ecf1] p-6 lg:block">
            <p className="mb-3 text-[14px] font-semibold text-[#0b1f3a]">{t("preview")}</p>
            <Phone steps={view} at={active} onStep={setAt} />
            <p className="mt-3 text-[12.5px] text-slate-600">{t("snapshotNote")}</p>
          </aside>
        </div>

        <div className="flex shrink-0 gap-2.5 border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:hidden">
          <button type="button" onClick={addStep} className="h-12 rounded-xl border border-slate-300 px-4 text-[14.5px] font-semibold text-[#0b1f3a]">+ {t("step")}</button>
          <button type="button" onClick={save} disabled={busy} className="h-12 flex-1 rounded-xl bg-[#0b1f3a] text-[14.5px] font-semibold text-white disabled:opacity-60">{busy ? tc("saving") : t("saveUse")}</button>
        </div>
      </div>
      {drag && <div className="pointer-events-none fixed z-[5] max-w-[240px] truncate rounded-xl border border-[#0b1f3a] bg-white px-3.5 py-2.5 text-[13.5px] font-semibold text-[#0b1f3a] shadow-xl" style={{ left: drag.x + 10, top: drag.y + 8 }}>{drag.label}</div>}
      {adding !== null && (
        <PopLayer onClose={() => setAdding(null)} label={t("addQuestion")} z={z} className="items-end justify-center bg-[#0b1f3a]/45 sm:items-center sm:p-5">
          <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-[460px] sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between"><h3 className="text-[17px] font-bold text-[#0b1f3a]">{t("addTo", { name: view[adding]?.title || t("stepN", { n: adding + 1 }) })}</h3>
              <button type="button" onClick={() => setAdding(null)} aria-label={tc("close")} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100">{ico("M6 6l12 12M18 6 6 18")}</button></div>
            <div className="grid grid-cols-2 gap-2">{palette((k) => add(k, { s: adding, f: d.steps[adding]?.fields.length ?? 0 }), false)}</div>
          </div>
        </PopLayer>
      )}
    </PopLayer>
  );
}

// Número que se puede borrar y escribir con decimales sin que brinque
function NumBox({ label, value, onChange }: { label: string; value: number | null; onChange: (n: number | null) => void }) {
  const [v, setV] = useState(value === null ? "" : String(value));
  return <input inputMode="decimal" value={v} placeholder={label} aria-label={label} onChange={(e) => { const x = e.target.value.replace(/[^\d.,-]/g, "").slice(0, 8); setV(x); onChange(numIn(x)); }} className={`${inp} !w-24`} />;
}

// ---------- Teléfono de muestra ----------
function Phone({ steps, at, onStep }: { steps: Section[]; at: number; onStep: (i: number) => void }) {
  const t = useTranslations("customForms");
  const s = steps[at];
  const box = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-600";
  return (
    <div className="flex h-[560px] flex-col rounded-[34px] border-[7px] border-[#1b2430] bg-[#f3f5f9] p-4">
      <p className="text-[12px] font-semibold text-slate-600">{t("stepOf", { n: Math.min(at + 1, steps.length), total: steps.length })}</p>
      <div className="mt-1.5 flex gap-1">{steps.map((x, i) => <span key={x.id} className={`h-1.5 flex-1 rounded-full ${i <= at ? "bg-[#0b1f3a]" : "bg-slate-300"}`} />)}</div>
      <p className="mt-3.5 text-[17px] font-bold text-[#0b1f3a]">{s?.title}</p>
      <div className="mt-2.5 min-h-0 flex-1 space-y-3 overflow-y-auto">
        {s?.fields.map((f) => (
          <div key={f.key}>
            {f.type !== "check" && <p className="mb-1 text-[12.5px] font-semibold text-slate-700">{f.label}{f.required && <span className="text-[#a8470f]"> *</span>}</p>}
            {f.type === "tasks" ? <div className="divide-y divide-slate-200 rounded-lg border border-slate-300 bg-white px-3">{(f.options ?? []).map((o) => <p key={o.value} className="flex items-center gap-2 py-2 text-[13px] text-[#0b1f3a]"><span className="h-4 w-4 shrink-0 rounded-full border-2 border-slate-400" />{o.label}</p>)}</div>
              : f.type === "check" ? <p className="flex items-center gap-2 text-[13px] text-[#0b1f3a]"><span className="h-4 w-4 rounded border-2 border-slate-400" />{f.label}</p>
              : f.type === "choice" ? (isYesNo(f) ? <div className="grid grid-cols-2 gap-1.5">{f.options!.map((o) => <span key={o.value} className={`${box} text-center font-semibold`}>{o.label}</span>)}</div> : <p className={`${box} flex justify-between`}>{t("choose")}<span aria-hidden="true">⌄</span></p>)
              : f.type === "number" ? <p className={`${box} flex justify-between`}><span>0</span><span>{f.unit}</span></p>
              : f.type === "photos" || f.type === "media" ? <div className="grid grid-cols-2 gap-1.5">{(f.shots?.length ? f.shots : ["before", "after"] as const).map((k) => <span key={k} className="flex h-16 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-400 bg-white text-[11.5px] font-semibold text-slate-600">{ico(PALETTE[5].icon)}{t(k)}</span>)}</div>
              : f.type === "video" ? <p className={`${box} flex items-center gap-2`}>{ico(PALETTE[6].icon)}{t("p.video")}</p>
              : f.type === "signature" ? <p className="flex h-16 items-center justify-center rounded-lg border border-dashed border-slate-400 bg-white text-[12.5px] text-slate-600">{t("signHere")}</p>
              : f.type === "plate" ? <div className="grid gap-1.5"><p className={box}>{t("brand")}</p><p className={box}>{t("serial")}</p></div>
              : <p className={`${box} ${f.type === "textarea" ? "h-14" : ""}`}>{f.placeholder ?? "…"}</p>}
          </div>
        ))}
      </div>
      <button type="button" onClick={() => onStep(at < steps.length - 1 ? at + 1 : 0)} className="mt-3 h-11 shrink-0 rounded-xl bg-[#0b1f3a] text-[14px] font-semibold text-white">{at < steps.length - 1 ? t("next") : t("send")}</button>
    </div>
  );
}
