import { Field, FieldType, FormDef, FormKind, FormTx, Ranges, Section, formsOfModule, localizeField, sectionsOf, stepsOf } from "@/lib/job-forms";
import type { JobType } from "@/lib/jobs";

// =====================================================================
// Paso M.1b · Personalizar los formularios de trabajo
//  · Un formulario es una lista de PASOS y cada paso trae sus PREGUNTAS (los mismos campos de job-forms.ts).
//  · Los de BrightPro viven en el código; al editarlos la compañía guarda su versión (job_form_defs.base).
//  · Lo de fábrica conserva su llave: así siguen funcionando el año del calentador, el Delta T y los reportes.
// =====================================================================
export const FORM_ICONS = ["plumbing", "drain_camera", "water_heater", "electrical", "tune_up", "work"] as const;
export const PALETTE: { type: FieldType; icon: string }[] = [
  { type: "tasks", icon: "M4 7l2 2 3-4M4 16l2 2 3-4M13 7h7M13 17h7" },
  { type: "check", icon: "M5 12.5l4 4L19 7" }, // en pantalla es Sí / No (se guarda como opción)
  { type: "choice", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" },
  { type: "number", icon: "M4 17L17 4l3 3L7 20zM9 12l2 2M12 9l2 2" },
  { type: "textarea", icon: "M5 6h14M12 6v13" },
  { type: "photos", icon: "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" },
  { type: "video", icon: "M3 7h12v10H3zM15 11l6-3v8l-6-3" },
  { type: "signature", icon: "M3 18c4 0 5-12 8-12s-2 11 1 11 3-5 5-5 1 4 4 4" },
  { type: "plate", icon: "M4 6v12M8 6v12M11 6v12M15 6v12M20 6v12" },
];
export const uid = (p = "q") => `${p}_${Math.random().toString(36).slice(2, 9)}`;

type T = (k: string) => string;
export function newField(type: FieldType, t: T): Field {
  const base = { key: uid(), own: true, wide: true, label: t(`new.${type}`) };
  if (type === "tasks") return { ...base, type, required: true, options: [{ value: uid("t"), label: t("new.task1") }, { value: uid("t"), label: t("new.task2") }] };
  if (type === "check") return { ...base, type: "choice", wide: false, options: [{ value: "yes", label: t("yes") }, { value: "no", label: t("no") }] };
  if (type === "choice") return { ...base, type, wide: false, options: [{ value: uid("o"), label: t("new.opt1") }, { value: uid("o"), label: t("new.opt2") }] };
  if (type === "number") return { ...base, type, wide: false };
  if (type === "photos") return { ...base, type, shots: ["before", "after"] };
  return { ...base, type };
}
export const newStep = (title: string): Section => ({ id: uid("s"), title, own: true, fields: [] });

// El formulario de BrightPro como formulario editable (mismas llaves; los textos se siguen traduciendo solos)
export function defFromFactory(kind: FormKind, name: string): FormDef {
  const steps = stepsOf(sectionsOf(kind)).map((g) => ({ ...g[0], fx: kind, fields: g.flatMap((s) => s.fields.map((f) => ({ ...f, fx: kind, ...(s !== g[0] && s.showIf ? { showIf: [...s.showIf, ...(f.showIf ?? [])] } : {}) }))) }));
  return { id: "", base: kind, name, icon: kind, steps: JSON.parse(JSON.stringify(steps)) as Section[] };
}
// Al cambiar un texto, el campo deja de traducirse: queda exactamente lo que escribió la compañía
export const ownField = (kind: FormKind, f: Field, tx: FormTx): Field => { if (f.own) return f; const { fx: _fx, ...x } = localizeField(kind, f, tx); return { ...x, own: true }; }; // eslint-disable-line @typescript-eslint/no-unused-vars
export const isYesNo = (f: Field) => f.type === "choice" && f.options?.length === 2 && f.options[0].value === "yes" && f.options[1].value === "no";

// ---------- Formularios que puede escoger una compañía ----------
export type FormChoice = { value: string; kind: FormKind; def: FormDef | null; name: string; icon: string; steps: number; questions: number; origin: "bright" | "changed" | "own"; usedBy: string[] };
export const typeFormValue = (x: Pick<JobType, "form_kind" | "form_def_id"> | undefined | null) => (!x ? "work" : x.form_kind === "custom" ? (x.form_def_id ? `def:${x.form_def_id}` : "work") : x.form_kind);
export const formCols = (value: string) => (value.startsWith("def:") ? { form_kind: "custom" as const, form_def_id: value.slice(4) } : { form_kind: value as Exclude<FormKind, "custom">, form_def_id: null });
export function choicesOf(mod: string, defs: FormDef[], types: JobType[], titleOf: (k: FormKind) => string): FormChoice[] {
  const used = (v: string) => types.filter((x) => x.is_active && typeFormValue(x) === v).map((x) => x.name);
  const size = (k: FormKind, d: FormDef | null) => { const g = stepsOf(sectionsOf(k, d)); return { steps: g.length, questions: g.flat().reduce((n, s) => n + s.fields.length, 0) }; };
  return [
    ...[...formsOfModule(mod), ...(["tune_up", "plumbing", "drain_camera", "water_heater", "electrical"] as FormKind[]).filter((k) => !formsOfModule(mod).includes(k) && (defs.some((x) => x.base === k) || types.some((x) => x.is_active && x.form_kind === k)))].map((k) => { const d = defs.find((x) => x.base === k) ?? null; return { value: k, kind: k, def: d, name: d?.name ?? titleOf(k), icon: d?.icon ?? k, ...size(k, d), origin: d ? "changed" as const : "bright" as const, usedBy: used(k) }; }),
    ...defs.filter((d) => !d.base).map((d) => ({ value: `def:${d.id}`, kind: "custom" as const, def: d, name: d.name, icon: d.icon, ...size("custom", d), origin: "own" as const, usedBy: used(`def:${d.id}`) })),
  ];
}
// Límites que hoy usa un número (los suyos o los de la compañía), para enseñarlos al editar
export const shownLimits = (f: Field, ranges: Ranges) => (typeof f.min === "number" || typeof f.max === "number" ? { min: f.min ?? null, max: f.max ?? null } : f.range ? { min: ranges[f.range]?.min ?? null, max: ranges[f.range]?.max ?? null } : { min: null, max: null });

// ---------- Editar sin romper las condiciones ("sale solo si…") ----------
// Si se borra una pregunta (o la opción de la que depende otra), la otra deja de depender de ella: nunca queda escondida para siempre.
export function healConditions(steps: Section[]): Section[] {
  const all = new Map(steps.flatMap((s) => s.fields).map((f) => [f.key, f]));
  const heal = <X extends { showIf?: Section["showIf"] }>(x: X): X => {
    if (!x.showIf) return x;
    const keep = x.showIf.filter((c) => { const f = all.get(c.k); return f && (!c.in || c.in.some((v) => f.options?.some((o) => o.value === v))); });
    return keep.length === x.showIf.length ? x : { ...x, showIf: keep.length ? keep : undefined };
  };
  return steps.map((s) => ({ ...heal(s), fields: s.fields.map(heal) }));
}
export type Spot = { s: number; f: number }; // paso y posición dentro del paso
export function insertField(steps: Section[], at: Spot, f: Field): Section[] {
  return steps.map((s, i) => (i === at.s ? { ...s, fields: [...s.fields.slice(0, at.f), f, ...s.fields.slice(at.f)] } : s));
}
export function moveField(steps: Section[], key: string, at: Spot): Section[] {
  const from = steps.findIndex((s) => s.fields.some((f) => f.key === key));
  if (from < 0) return steps;
  const idx = steps[from].fields.findIndex((f) => f.key === key), f = steps[from].fields[idx];
  const cut = steps.map((s, i) => (i === from ? { ...s, fields: s.fields.filter((x) => x.key !== key) } : s));
  return insertField(cut, { s: at.s, f: at.s === from && at.f > idx ? at.f - 1 : at.f }, f);
}
