import { HEATER_BRANDS, Made, heaterAge, heaterMadeFromSerial } from "@/lib/heater-serial";
// =====================================================================
// Formularios del técnico (Paso 5.5): Work form y Tune-Up de HVAC.
//  · Los campos viven aquí (una sola definición para el teléfono, el iPad y la ficha de oficina).
//  · Las lecturas fuera de rango se calculan aquí mismo: salen en rojo y se guardan en "alerts".
//  · Los rangos son valores de partida; cada compañía los ajusta en Job settings (job_settings.tuneup_ranges).
// =====================================================================
export type FormKind = "work" | "tune_up" | "plumbing" | "drain_camera" | "water_heater" | "electrical" | "custom"; // custom = formulario hecho por la compañía (Paso M.1b)
// Paso M.0 · Formularios de cada oficio. HVAC (y "general") usan Work + Tune-Up; Plomería los suyos.
// Electricidad, Pool y Jardinería por ahora el formulario de trabajo (los suyos llegan en M.2–M.4).
export const MODULE_FORMS: Record<string, FormKind[]> = {
  hvac: ["work", "tune_up"], general: ["work", "tune_up"],
  plumbing: ["plumbing", "drain_camera", "water_heater", "work"],
  electrical: ["electrical", "work"], // Paso M.2
};
// Construcción, Restauración y otros: igual que antes (Work + Tune-Up). Oficios nuevos sin formulario propio todavía: Work.
export const formsOfModule = (mod: string): FormKind[] => MODULE_FORMS[mod] ?? (["pool", "landscaping", "cleaning"].includes(mod) ? ["work"] : ["work", "tune_up"]);
// Formularios nuevos (de oficio): alertas con círculo rojo que parpadea, fotos y video dentro del formulario
export const TRADE_FORMS: FormKind[] = ["plumbing", "drain_camera", "water_heater", "electrical", "custom"];
export const isTradeForm = (k: string | null | undefined) => TRADE_FORMS.includes(k as FormKind);
export type FormData = Record<string, string | boolean | null | undefined>;
export type Range = { min?: number | null; max?: number | null };
export type Ranges = Record<string, Range>;

export type Choice = { value: string; label: string; bad?: boolean };
// Paso M.1b · Condición guardable ("sale solo si…"): el campo k tiene uno de "in" / no tiene ninguno de "not"
export type Cond = { k: string; in?: string[]; not?: string[] };
export type Shot = "before" | "after";
export type Field = {
  // Paso M.1: "media" = fotos antes/después + video corto o link · "drain" = problemas en la línea con sus pies · "made" = año del calentador
  key: string; label: string; type: FieldType;
  unit?: string; placeholder?: string; options?: Choice[]; required?: boolean; wide?: boolean;
  range?: string;                       // llave del rango que la revisa
  showIf?: Cond[];                      // campo condicional (se cumplen todas)
  // Paso M.1b · formularios personalizables
  min?: number | null; max?: number | null; // número: fuera de esto sale en rojo (manda sobre "range") · plate/made: años máximos
  shots?: Shot[]; video?: boolean;      // fotos: antes / después · con o sin video
  fx?: FormKind;                        // texto de fábrica (se traduce solo) aunque viva en el formulario de una compañía
  own?: boolean;                        // texto escrito por la compañía: se muestra tal cual
};
// tasks = lista de tareas con palomita · photos/video/signature/plate = piezas nuevas de M.1b
export const OFFICE_NOTE = "Notes for the office"; // las notas con este nombre nunca salen en el reporte del cliente
export type FieldType = "number" | "choice" | "text" | "textarea" | "check" | "media" | "drain" | "made" | "tasks" | "photos" | "video" | "signature" | "plate";
export type Section = { id: string; title: string; note?: string; showIf?: Cond[]; fields: Field[]; fx?: FormKind; own?: boolean };
// Formulario de la compañía: base = el de BrightPro que se cambió (null = hecho por ella)
export type FormDef = { id: string; base: FormKind | null; name: string; icon: string; steps: Section[] };
export const passes = (c: Cond[] | undefined, d: FormData) => !c || c.every((x) => {
  const v = typeof d[x.k] === "string" ? (d[x.k] as string) : "";
  return (!x.in || x.in.includes(v)) && (!x.not || !x.not.includes(v));
});

export type JobFormRow = {
  id: string; kind: FormKind; data: FormData; alerts: string[]; equipment_id: string | null;
  submitted_by_name: string | null; submitted_at: string | null; created_at: string; updated_at: string | null;
  form_def_id?: string | null; def?: FormDef | null; // copia del formulario con el que se empezó (Paso M.1b)
};

// ---------- Rangos (valores de partida, se pueden cambiar por compañía) ----------
export const RANGE_DEFS: { key: string; label: string; unit: string; help?: string }[] = [
  { key: "delta_t", label: "Delta T (cooling)", unit: "°F", help: "Return minus supply air" },
  { key: "temp_rise", label: "Temperature rise (heating)", unit: "°F", help: "Supply minus return air" },
  { key: "line_voltage", label: "Line voltage", unit: "V" },
  { key: "control_voltage", label: "Control voltage", unit: "V" },
  { key: "cap_tolerance", label: "Capacitor tolerance", unit: "%", help: "How far from the rated µF is still OK (only the max is used)" },
  { key: "superheat", label: "Superheat", unit: "°F" },
  { key: "subcooling", label: "Subcooling", unit: "°F" },
  { key: "suction_pressure", label: "Suction pressure", unit: "psi", help: "Empty = not checked (it depends on the refrigerant)" },
  { key: "liquid_pressure", label: "Liquid pressure", unit: "psi", help: "Empty = not checked (it depends on the refrigerant)" },
  { key: "gas_pressure_nat", label: "Gas pressure · natural gas", unit: "in. w.c." },
  { key: "gas_pressure_lp", label: "Gas pressure · propane", unit: "in. w.c." },
  { key: "flame_sensor", label: "Flame sensor", unit: "µA" },
  { key: "co_ppm", label: "Carbon monoxide", unit: "ppm" },
];
// Paso M.1 · Lo que sale en rojo en Plomería (se ajusta en Configuración de Trabajos)
export const TRADE_RANGE_DEFS: Record<string, { key: string; label: string; unit: string; help?: string }[]> = {
  plumbing: [
    { key: "water_psi", label: "Water pressure", unit: "PSI" },
    { key: "heater_age", label: "Old water heater", unit: "years", help: "Only the max is used" },
  ],
  electrical: [
    { key: "volt_ln", label: "Voltage, leg to neutral", unit: "V" },
    { key: "volt_ll", label: "Voltage, leg to leg", unit: "V" },
  ],
};
export const DEFAULT_RANGES: Ranges = {
  water_psi: { min: 40, max: 80 },
  heater_age: { max: 10 },
  volt_ln: { min: 114, max: 126 }, volt_ll: { min: 228, max: 252 }, // Paso M.2: 120/240 V ±5%
  delta_t: { min: 16, max: 22 },
  temp_rise: { min: 30, max: 70 },
  line_voltage: { min: 197, max: 253 },
  control_voltage: { min: 22, max: 28 },
  cap_tolerance: { max: 6 },
  superheat: { min: 8, max: 18 },
  subcooling: { min: 8, max: 14 },
  suction_pressure: {},
  liquid_pressure: {},
  gas_pressure_nat: { min: 3.2, max: 3.8 },
  gas_pressure_lp: { min: 10, max: 11 },
  flame_sensor: { min: 2 },
  co_ppm: { max: 9 },
};
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
// Rangos de la compañía encima de los de la app (solo se aceptan números)
export function mergeRanges(custom: unknown): Ranges {
  const out: Ranges = {};
  const c = (custom && typeof custom === "object" ? custom : {}) as Record<string, Range | undefined>;
  for (const d of [...RANGE_DEFS, ...Object.values(TRADE_RANGE_DEFS).flat()]) {
    const base = DEFAULT_RANGES[d.key] ?? {}, mine = c[d.key];
    out[d.key] = mine && typeof mine === "object"
      ? { min: isNum(mine.min) ? mine.min : mine.min === null ? null : base.min, max: isNum(mine.max) ? mine.max : mine.max === null ? null : base.max }
      : { ...base };
  }
  return out;
}
export const rangeText = (r: Range | undefined, unit = "", words?: { orMore: string; orLess: string }) => {
  if (!r) return "";
  const u = unit ? ` ${unit}` : "";
  if (isNum(r.min) && isNum(r.max)) return `${r.min}–${r.max}${u}`;
  if (isNum(r.min)) return `${r.min}${u} ${words?.orMore ?? "or more"}`;
  if (isNum(r.max)) return `${r.max}${u} ${words?.orLess ?? "or less"}`;
  return "";
};

// =====================================================================
// Paso 6.1 — Textos del formulario en el idioma de la persona.
// Solo cambia lo que se VE (nombres de campos, opciones, avisos en rojo). Las alertas que se guardan
// para la oficina (p_alerts) siguen en inglés hasta el Paso 6.2.
// =====================================================================
export type FormTx = {
  section: (kind: FormKind, s: Section) => string;
  label: (kind: FormKind, f: Field) => string;
  option: (kind: FormKind, f: Field, o: Choice) => string;
  placeholder: (kind: FormKind, f: Field) => string | undefined;
  words: { orMore: string; orLess: string };
  attention: string;
  outOfRange: (range: string) => string;
  above: (tag: string, value: string) => string;
  capOff: (off: string, tol: string) => string;
  deltaT: string;
  tempRise: string;
  // Paso M.1
  oldHeater?: (age: number, max: number) => string;
  finding?: (ft: number, problem: string) => string;
};
// Copia de las secciones con los textos traducidos (condiciones y llaves no cambian).
// Paso M.1b: lo que escribió la compañía (own) se queda como está; lo de fábrica se traduce con su formulario de origen (fx).
export function localizeField(kind: FormKind, f: Field, tx: FormTx): Field {
  if (f.own) return f;
  const k = f.fx ?? kind;
  return { ...f, label: tx.label(k, f), placeholder: tx.placeholder(k, f), options: f.options?.map((o) => ({ ...o, label: tx.option(k, f, o) })) };
}
export function localizeSections<T extends Section>(kind: FormKind, list: T[], tx?: FormTx): T[] {
  if (!tx) return list;
  return list.map((s) => ({ ...s, title: s.title && !s.own ? tx.section(s.fx ?? kind, s) : s.title, fields: s.fields.map((f) => localizeField(kind, f, tx)) }));
}

// ---------- Campos ----------
const cooling: Cond[] = [{ k: "mode", not: ["heating"] }];
const heating: Cond[] = [{ k: "mode", in: ["heating"] }];
const gas: Cond[] = [{ k: "mode", in: ["heating"] }, { k: "heat_type", in: ["gas"] }];
const compressor: Cond[] = [{ k: "heat_type", not: ["gas", "electric"] }];

export const TUNE_UP: Section[] = [
  {
    id: "system", title: "System", fields: [
      { key: "mode", label: "Tune-Up for", type: "choice", required: true, options: [{ value: "cooling", label: "Cooling" }, { value: "heating", label: "Heating" }] },
      { key: "refrigerant", label: "Refrigerant", type: "choice", showIf: cooling, options: [{ value: "R-410A", label: "R-410A" }, { value: "R-22", label: "R-22" }, { value: "R-32", label: "R-32" }, { value: "R-454B", label: "R-454B" }, { value: "other", label: "Other" }] },
      { key: "metering", label: "Metering device", type: "choice", showIf: cooling, options: [{ value: "txv", label: "TXV" }, { value: "fixed", label: "Fixed orifice / piston" }] },
      { key: "heat_type", label: "Heat source", type: "choice", showIf: heating, required: true, options: [{ value: "gas", label: "Gas furnace" }, { value: "heat_pump", label: "Heat pump" }, { value: "electric", label: "Electric heat" }] },
      { key: "gas_type", label: "Gas", type: "choice", showIf: gas, options: [{ value: "natural", label: "Natural gas" }, { value: "lp", label: "Propane (LP)" }] },
    ],
  },
  {
    id: "air", title: "Airflow & temperatures", fields: [
      { key: "outdoor_temp", label: "Outdoor", type: "number", unit: "°F" },
      { key: "return_temp", label: "Return air", type: "number", unit: "°F", required: true },
      { key: "supply_temp", label: "Supply air", type: "number", unit: "°F", required: true },
      { key: "filter", label: "Air filter", type: "choice", required: true, options: [{ value: "clean", label: "Clean" }, { value: "replaced", label: "Replaced today" }, { value: "dirty", label: "Dirty — needs a new one", bad: true }] },
      { key: "filter_size", label: "Filter size", type: "text", placeholder: "20x25x1" },
      { key: "thermostat", label: "Thermostat", type: "choice", options: [{ value: "ok", label: "Working" }, { value: "batteries", label: "Batteries replaced" }, { value: "bad", label: "Not working right", bad: true }] },
    ],
  },
  {
    id: "electrical", title: "Electrical", fields: [
      { key: "line_voltage", label: "Line voltage", type: "number", unit: "V", range: "line_voltage" },
      { key: "control_voltage", label: "Control voltage", type: "number", unit: "V", range: "control_voltage" },
      { key: "comp_amps", label: "Compressor amps", type: "number", unit: "A", showIf: compressor },
      { key: "comp_rla", label: "Compressor RLA (label)", type: "number", unit: "A", showIf: compressor },
      { key: "fan_amps", label: "Condenser fan amps", type: "number", unit: "A", showIf: compressor },
      { key: "fan_fla", label: "Condenser fan FLA (label)", type: "number", unit: "A", showIf: compressor },
      { key: "blower_amps", label: "Blower amps", type: "number", unit: "A" },
      { key: "blower_fla", label: "Blower FLA (label)", type: "number", unit: "A" },
      { key: "cap_comp_rated", label: "Compressor capacitor · rated", type: "number", unit: "µF", showIf: compressor },
      { key: "cap_comp_actual", label: "Compressor capacitor · reading", type: "number", unit: "µF", showIf: compressor },
      { key: "cap_fan_rated", label: "Fan capacitor · rated", type: "number", unit: "µF" },
      { key: "cap_fan_actual", label: "Fan capacitor · reading", type: "number", unit: "µF" },
      { key: "contactor", label: "Contactor", type: "choice", showIf: compressor, options: [{ value: "good", label: "Good" }, { value: "worn", label: "Pitted / worn", bad: true }] },
      { key: "wiring", label: "Wiring & connections", type: "choice", options: [{ value: "good", label: "Tight and clean" }, { value: "tightened", label: "Tightened today" }, { value: "bad", label: "Burnt or loose", bad: true }] },
    ],
  },
  {
    id: "refrigerant", title: "Refrigerant", showIf: compressor, fields: [
      { key: "suction_pressure", label: "Suction pressure", type: "number", unit: "psi", range: "suction_pressure" },
      { key: "liquid_pressure", label: "Liquid pressure", type: "number", unit: "psi", range: "liquid_pressure" },
      { key: "superheat", label: "Superheat", type: "number", unit: "°F", range: "superheat" },
      { key: "subcooling", label: "Subcooling", type: "number", unit: "°F", range: "subcooling" },
    ],
  },
  {
    id: "drain", title: "Coils & drain", showIf: cooling, fields: [
      { key: "evap_coil", label: "Evaporator coil", type: "choice", options: [{ value: "clean", label: "Clean" }, { value: "cleaned", label: "Cleaned today" }, { value: "dirty", label: "Dirty", bad: true }] },
      { key: "cond_coil", label: "Condenser coil", type: "choice", options: [{ value: "clean", label: "Clean" }, { value: "cleaned", label: "Cleaned today" }, { value: "dirty", label: "Dirty", bad: true }] },
      { key: "drain", label: "Drain line", type: "choice", required: true, options: [{ value: "clear", label: "Clear" }, { value: "cleared", label: "Cleared today" }, { value: "clogged", label: "Clogged", bad: true }] },
      { key: "drain_pan", label: "Drain pan", type: "choice", options: [{ value: "dry", label: "Dry and clean" }, { value: "water", label: "Standing water", bad: true }, { value: "rust", label: "Rusted", bad: true }] },
      { key: "float_switch", label: "Float switch", type: "choice", options: [{ value: "ok", label: "Tested — works" }, { value: "none", label: "None installed" }, { value: "failed", label: "Failed", bad: true }] },
    ],
  },
  {
    id: "heat", title: "Heating safety", showIf: heating, fields: [
      { key: "gas_pressure", label: "Gas pressure", type: "number", unit: "in. w.c.", showIf: gas },
      { key: "flame_sensor", label: "Flame sensor", type: "number", unit: "µA", showIf: gas, range: "flame_sensor" },
      { key: "co_ppm", label: "Carbon monoxide", type: "number", unit: "ppm", showIf: gas, range: "co_ppm" },
      { key: "igniter", label: "Igniter", type: "choice", showIf: gas, options: [{ value: "good", label: "Good" }, { value: "weak", label: "Weak / cracked", bad: true }] },
      { key: "heat_exchanger", label: "Heat exchanger", type: "choice", showIf: gas, options: [{ value: "good", label: "No cracks seen" }, { value: "bad", label: "Cracks or heavy rust", bad: true }] },
      { key: "burners", label: "Burners", type: "choice", showIf: gas, options: [{ value: "clean", label: "Clean" }, { value: "cleaned", label: "Cleaned today" }, { value: "dirty", label: "Dirty / rusted", bad: true }] },
      { key: "heat_strips", label: "Heat strips", type: "choice", showIf: [{ k: "mode", in: ["heating"] }, { k: "heat_type", not: ["gas"] }], options: [{ value: "ok", label: "Working" }, { value: "none", label: "None installed" }, { value: "bad", label: "Not heating", bad: true }] },
      { key: "defrost", label: "Defrost cycle", type: "choice", showIf: [{ k: "mode", in: ["heating"] }, { k: "heat_type", in: ["heat_pump"] }], options: [{ value: "ok", label: "Working" }, { value: "bad", label: "Not working", bad: true }] },
    ],
  },
  {
    id: "summary", title: "Summary", fields: [
      { key: "condition", label: "System condition", type: "choice", required: true, options: [{ value: "good", label: "Good" }, { value: "attention", label: "Needs attention soon" }, { value: "repair", label: "Needs repair now", bad: true }] },
      { key: "recommendations", label: "Recommendations for the customer", type: "textarea", placeholder: "Repairs or parts you recommend", wide: true },
      { key: "customer_informed", label: "Reviewed with the customer", type: "check", wide: true },
    ],
  },
];

export const WORK: Section[] = [
  {
    id: "work", title: "", fields: [
      { key: "found", label: "What you found", type: "textarea", required: true, placeholder: "The problem and where it is", wide: true },
      { key: "cause", label: "Cause", type: "textarea", placeholder: "Why it happened (if you know)", wide: true },
      { key: "done", label: "Work performed", type: "textarea", required: true, placeholder: "What you repaired, replaced or adjusted", wide: true },
      { key: "condition", label: "How it was left", type: "choice", required: true, options: [{ value: "working", label: "Working properly" }, { value: "temporary", label: "Working — temporary fix" }, { value: "not_working", label: "Not working", bad: true }] },
      { key: "followup", label: "Follow-up visit", type: "choice", options: [{ value: "no", label: "Not needed" }, { value: "yes", label: "Needed" }] },
      { key: "recommendations", label: "Recommendations for the customer", type: "textarea", placeholder: "Repairs, parts or maintenance you recommend", wide: true },
      { key: "customer_informed", label: "Reviewed with the customer", type: "check", wide: true },
    ],
  },
];

// ---------- Paso M.1 · Plomería ----------
const HEATER_FIELDS: Field[] = [
  { key: "heater_brand", label: "Brand", type: "choice", options: HEATER_BRANDS.map((b) => ({ value: b.value, label: b.label })) },
  { key: "heater_gallons", label: "Gallons", type: "number", unit: "gal" },
  { key: "heater_model", label: "Model", type: "text" },
  { key: "heater_serial", label: "Serial", type: "text" },
  { key: "heater_year", label: "Made (from the serial)", type: "made", wide: true },
  { key: "heater_fuel", label: "Type", type: "choice", options: [{ value: "gas", label: "Gas" }, { value: "electric", label: "Electric" }, { value: "tankless", label: "Tankless" }] },
];
const MEDIA: Field = { key: "media", label: "Photos", type: "media", wide: true };
export const PLUMBING: Section[] = [
  { id: "pressure", title: "Water pressure", fields: [{ key: "water_psi", label: "Water pressure", type: "number", unit: "PSI", range: "water_psi", required: true }] },
  {
    id: "pipe", title: "Pipe", fields: [
      { key: "pipe_type", label: "Pipe type", type: "choice", required: true, options: [{ value: "copper", label: "Copper" }, { value: "pex", label: "PEX" }, { value: "pvc", label: "PVC" }, { value: "cpvc", label: "CPVC" }, { value: "galvanized", label: "Galvanized" }, { value: "cast_iron", label: "Cast iron" }] },
    ],
  },
  { id: "heater", title: "Water heater", fields: HEATER_FIELDS },
  {
    id: "valve", title: "Main valve & leaks", fields: [
      { key: "main_valve", label: "Main shut-off valve", type: "choice", options: [{ value: "ok", label: "Closes well" }, { value: "bad", label: "Doesn't close", bad: true }] },
      { key: "leaks", label: "Leaks found?", type: "choice", required: true, options: [{ value: "no", label: "No" }, { value: "yes", label: "Yes", bad: true }] },
      { key: "leak_where", label: "Where?", type: "text", placeholder: "Bathroom sink, under the kitchen…", showIf: [{ k: "leaks", in: ["yes"] }], wide: true },
    ],
  },
  { id: "media", title: "Photos", fields: [MEDIA] },
  { id: "notes", title: "", fields: [{ key: "notes", label: OFFICE_NOTE, type: "textarea", placeholder: "What you did and what you recommend", wide: true }] },
];
export const WATER_HEATER: Section[] = [
  {
    id: "arrive", title: "On arrival", fields: [
      { key: "arrive_tasks", label: "Before you start", type: "tasks", required: true, wide: true, options: [{ value: "water", label: "Shut off the water" }, { value: "energy", label: "Turn off the gas or the breaker" }, { value: "floor", label: "Protect the floor" }] },
      { key: "photos_before", label: "Photos of how it was", type: "photos", shots: ["before"], required: true, wide: true },
    ],
  },
  { id: "heater", title: "Water heater", fields: [...HEATER_FIELDS, { key: "heater_location", label: "Location", type: "text", placeholder: "Garage, attic, closet…" }] },
  {
    id: "safety", title: "Install & safety", fields: [
      { key: "heater_work", label: "Work done", type: "choice", required: true, options: [{ value: "install", label: "New install" }, { value: "replace", label: "Replacement" }, { value: "repair", label: "Repair" }, { value: "flush", label: "Flush / maintenance" }] },
      { key: "tp_valve", label: "T&P relief valve", type: "choice", options: [{ value: "ok", label: "Works" }, { value: "bad", label: "Bad / missing", bad: true }] },
      { key: "expansion_tank", label: "Expansion tank", type: "choice", options: [{ value: "ok", label: "Installed" }, { value: "missing", label: "Missing", bad: true }] },
      { key: "venting", label: "Venting", type: "choice", options: [{ value: "ok", label: "OK" }, { value: "na", label: "Not needed (electric)" }, { value: "bad", label: "Needs work", bad: true }] },
      { key: "drain_pan", label: "Drain pan", type: "choice", options: [{ value: "ok", label: "OK" }, { value: "none", label: "None" }, { value: "bad", label: "Rusted / leaking", bad: true }] },
    ],
  },
  { id: "finish", title: "Finish", fields: [{ key: "media", label: "Photos of how it looks now", type: "media", shots: ["after"], video: true, required: true, wide: true }, { key: "notes", label: OFFICE_NOTE, type: "textarea", placeholder: "What you did and what you recommend", wide: true }] },
];
// ---------- Paso M.2 · Electricidad ----------
// Las marcas en rojo son paneles con problemas conocidos; cada compañía las cambia en Trabajos → Formularios.
export const ELECTRICAL: Section[] = [
  {
    id: "arrive", title: "On arrival", fields: [
      { key: "arrive_tasks", label: "Before you start", type: "tasks", required: true, wide: true, options: [{ value: "customer", label: "Tell the customer the power will go off" }, { value: "off", label: "Turn off the power where you will work" }, { value: "tested", label: "Test that there is no voltage" }] },
      { key: "photos_before", label: "Photos of how it was", type: "photos", shots: ["before"], wide: true },
    ],
  },
  {
    id: "panel", title: "Panel", fields: [
      { key: "panel_brand", label: "Brand", type: "choice", options: [{ value: "square_d", label: "Square D" }, { value: "eaton", label: "Eaton / Cutler-Hammer" }, { value: "siemens", label: "Siemens" }, { value: "ge", label: "GE" }, { value: "leviton", label: "Leviton" }, { value: "murray", label: "Murray" },
        { value: "federal_pacific", label: "Federal Pacific", bad: true }, { value: "zinsco", label: "Zinsco", bad: true }, { value: "challenger", label: "Challenger", bad: true }, { value: "pushmatic", label: "Pushmatic", bad: true }, { value: "other", label: "Other" }] },
      { key: "panel_amps", label: "Size", type: "choice", options: [{ value: "100", label: "100 A" }, { value: "125", label: "125 A" }, { value: "150", label: "150 A" }, { value: "200", label: "200 A" }, { value: "400", label: "400 A" }] },
      { key: "panel_spaces", label: "Free spaces", type: "number", min: 1 },
    ],
  },
  {
    id: "voltage", title: "Voltage", fields: [
      { key: "volt_l1", label: "L1 to neutral", type: "number", unit: "V", range: "volt_ln" },
      { key: "volt_l2", label: "L2 to neutral", type: "number", unit: "V", range: "volt_ln" },
      { key: "volt_ll", label: "L1 to L2", type: "number", unit: "V", range: "volt_ll" },
      { key: "breakers_bad", label: "Damaged breakers?", type: "choice", options: [{ value: "no", label: "No" }, { value: "yes", label: "Yes", bad: true }] },
      { key: "breakers_which", label: "Which ones?", type: "text", placeholder: "Kitchen, 20 A…", showIf: [{ k: "breakers_bad", in: ["yes"] }], wide: true },
    ],
  },
  {
    id: "esafety", title: "Safety", fields: [
      { key: "gfci", label: "GFCI (bathrooms, kitchen, outside)", type: "choice", options: [{ value: "ok", label: "OK" }, { value: "missing", label: "Missing", bad: true }, { value: "na", label: "Doesn't apply" }] },
      { key: "afci", label: "AFCI (bedrooms)", type: "choice", options: [{ value: "ok", label: "OK" }, { value: "missing", label: "Missing", bad: true }, { value: "na", label: "Doesn't apply" }] },
      { key: "ground", label: "Grounding", type: "choice", options: [{ value: "ok", label: "OK" }, { value: "bad", label: "Bad / missing", bad: true }] },
    ],
  },
  { id: "finish", title: "Finish", fields: [{ key: "media", label: "Photos of how it looks now", type: "media", shots: ["after"], video: true, required: true, wide: true }, { key: "notes", label: OFFICE_NOTE, type: "textarea", placeholder: "What you did and what you recommend", wide: true }] },
];
export const DRAIN_PROBLEMS: Choice[] = [
  { value: "roots", label: "Roots" }, { value: "belly", label: "Belly (water sits)" }, { value: "crack", label: "Crack" },
  { value: "offset", label: "Offset joint" }, { value: "grease", label: "Grease" }, { value: "collapse", label: "Collapsed pipe" },
  { value: "debris", label: "Debris / blockage" }, { value: "other", label: "Other" },
];
export const DRAIN_CAMERA: Section[] = [
  {
    id: "line", title: "Line", fields: [
      { key: "line", label: "Line", type: "choice", required: true, options: [{ value: "main", label: "Main line" }, { value: "kitchen", label: "Kitchen" }, { value: "bath", label: "Bathroom" }, { value: "laundry", label: "Laundry" }, { value: "other", label: "Other" }] },
      { key: "line_length", label: "Feet checked", type: "number", unit: "ft", required: true },
    ],
  },
  { id: "findings", title: "Problems and where (feet)", fields: [{ key: "findings", label: "Problems", type: "drain", wide: true }] },
  { id: "media", title: "Camera photos & video", fields: [MEDIA] },
  {
    id: "notes", title: "", fields: [
      { key: "in_report", label: "Show in the customer report (line, photos and distances)", type: "check", wide: true },
      { key: "notes", label: OFFICE_NOTE, type: "textarea", placeholder: "What you found and what you recommend", wide: true },
    ],
  },
];

export const sectionsOf = (kind: FormKind, def?: FormDef | null): Section[] =>
  def ? def.steps : kind === "tune_up" ? TUNE_UP : kind === "plumbing" ? PLUMBING : kind === "water_heater" ? WATER_HEATER : kind === "drain_camera" ? DRAIN_CAMERA : kind === "electrical" ? ELECTRICAL : WORK;
export const formTitle = (kind: FormKind) =>
  ({ tune_up: "Tune-Up", plumbing: "Plumbing form", drain_camera: "Drain camera", water_heater: "Water heater", electrical: "Electrical form", work: "Work form", custom: "Form" } as Record<FormKind, string>)[kind] ?? "Work form";

// ---------- Paso M.1 · Fotos/video y hallazgos guardados dentro del formulario (como texto JSON) ----------
export type FormPhoto = { p: string; t: "before" | "after" | "camera"; ft?: number | null };
export type FormMedia = { photos: FormPhoto[]; video: string | null; link: string | null };
export type DrainFinding = { ft: number; problem: string; note?: string };
export const readMedia = (v: unknown): FormMedia => {
  try { const o = typeof v === "string" && v ? JSON.parse(v) : null; return { photos: Array.isArray(o?.photos) ? o.photos : [], video: o?.video ?? null, link: o?.link ?? null }; }
  catch { return { photos: [], video: null, link: null }; }
};
export const readFindings = (v: unknown): DrainFinding[] => {
  try { const o = typeof v === "string" && v ? JSON.parse(v) : []; return Array.isArray(o) ? o.filter((x) => x && Number.isFinite(Number(x.ft)) && x.problem) : []; }
  catch { return []; }
};
// Año del calentador: lo escrito a mano o lo calculado de la serie
export const heaterMade = (d: FormData): Made | null => {
  const y = num(d.heater_year), m = num(d.heater_month);
  if (y && y >= 1950) return { year: y, month: m && m >= 1 && m <= 12 ? m : null };
  return heaterMadeFromSerial(typeof d.heater_brand === "string" ? d.heater_brand : null, typeof d.heater_serial === "string" ? d.heater_serial : null);
};
export const visibleSections = (kind: FormKind, d: FormData, def?: FormDef | null) =>
  sectionsOf(kind, def).filter((s) => passes(s.showIf, d)).map((s) => ({ ...s, fields: s.fields.filter((f) => passes(f.showIf, d)) })).filter((s) => s.fields.length);
// Pasos para llenarlo: una sección sin título (ej. las notas) va junto con la anterior
export function stepsOf<T extends Section>(list: T[]): T[][] {
  const out: T[][] = [];
  for (const s of list) { if (!s.title && out.length) out[out.length - 1].push(s); else out.push([s]); }
  return out;
}

// ---------- Paso M.1b · Valores de las piezas nuevas (se guardan como texto JSON) ----------
export const readTasks = (v: unknown): string[] => { try { const o = typeof v === "string" && v ? JSON.parse(v) : []; return Array.isArray(o) ? o.map(String) : []; } catch { return []; } };
export type Plate = { brand?: string; model?: string; serial?: string; year?: string; month?: string };
export const readPlate = (v: unknown): Plate => { try { const o = typeof v === "string" && v ? JSON.parse(v) : {}; return o && typeof o === "object" ? o as Plate : {}; } catch { return {}; } };
export const plateMade = (p: Plate): Made | null => {
  const y = num(p.year), m = num(p.month);
  if (y && y >= 1950) return { year: y, month: m && m >= 1 && m <= 12 ? m : null };
  return heaterMadeFromSerial(p.brand ?? null, p.serial ?? null);
};
export type Signature = { p: string; n?: string };
export const readSignature = (v: unknown): Signature | null => { try { const o = typeof v === "string" && v ? JSON.parse(v) : null; return o?.p ? o as Signature : null; } catch { return null; } };
// ¿Ya está contestado? (lista: todas las tareas · fotos: al menos una de cada momento)
export function answered(f: Field, v: unknown): boolean {
  if (v === undefined || v === null || v === "" || v === false) return false;
  if (f.type === "tasks") { const done = readTasks(v); return (f.options ?? []).every((o) => done.includes(o.value)); }
  if (f.type === "photos" || f.type === "media") { const m = readMedia(v); return (f.shots?.length ? f.shots : [null]).every((k) => m.photos.some((p) => !k || p.t === k)); }
  if (f.type === "video") { const m = readMedia(v); return Boolean(m.video || m.link); }
  if (f.type === "signature") return Boolean(readSignature(v));
  if (f.type === "plate") { const p = readPlate(v); return Boolean(p.brand || p.serial || p.model); }
  return true;
}
export const limitsOf = (f: Field, ranges: Ranges): Range | undefined => (isNum(f.min) || isNum(f.max) ? { min: f.min, max: f.max } : f.range ? ranges[f.range] : undefined);

export const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const fmt = (n: number) => String(Math.round(n * 10) / 10);
const outOf = (n: number, r: Range | undefined) => Boolean(r) && ((isNum(r!.min) && n < r!.min) || (isNum(r!.max) && n > r!.max));

export type Review = {
  bad: Record<string, string>;     // llave del campo → por qué está en rojo
  alerts: string[];                // lo que ve la oficina
  delta: { label: string; value: number; bad: string | null } | null; // Delta T / Temp rise calculado
  missing: string[];               // obligatorios sin llenar
};

// Revisa el formulario: campos en rojo, alertas para la oficina y lo que falta para enviarlo
// tx (Paso 6.1): traduce los avisos en rojo y la lista de lo que falta; las alertas para la oficina quedan en inglés
export function reviewForm(kind: FormKind, raw: FormData, ranges: Ranges, tx?: FormTx, def?: FormDef | null): Review {
  const d = cleanForm(kind, raw, def); // lo escondido (otro modo) no cuenta
  const bad: Record<string, string> = {}, alerts: string[] = [], missing: string[] = [];
  const sections = visibleSections(kind, d, def);
  const has = (type: FieldType) => sections.some((s) => s.fields.some((f) => f.type === type));
  const flag = (key: string, why: string, alert: string) => { bad[key] = why; alerts.push(alert); };
  const oor = (r: Range | undefined, unit?: string) => (tx ? tx.outOfRange(rangeText(r, unit, tx.words)) : `Out of range · ${rangeText(r, unit)}`);

  for (const s of sections) for (const f of s.fields) {
    const v = d[f.key];
    if (f.required && !answered(f, v)) missing.push(tx ? localizeField(kind, f, tx).label : f.label);
    if (f.type === "choice") {
      const o = f.options?.find((x) => x.value === v);
      if (o?.bad) flag(f.key, tx ? tx.attention : "Needs attention", `${f.label}: ${o.label}`);
    }
    const lim = f.type === "number" ? limitsOf(f, ranges) : undefined;
    if (f.type === "number" && lim) {
      const n = num(v), r = lim;
      if (n !== null && outOf(n, r)) flag(f.key, oor(r, f.unit), `${f.label} ${fmt(n)} ${f.unit ?? ""} (${rangeText(r)})`.replace(/\s+/g, " "));
    }
  }
  // Paso M.1b · Marca y serie: equipo de más de X años
  for (const s of sections) for (const f of s.fields) if (f.type === "plate" && isNum(f.max)) {
    const age = heaterAge(plateMade(readPlate(d[f.key])));
    if (age !== null && age > f.max) flag(f.key, tx?.oldHeater ? tx.oldHeater(age, f.max) : `Older than ${f.max} years`, `${f.label}: ${age} years old (more than ${f.max})`);
  }
  // Paso M.1 · Plomería: calentador viejo y problemas de la cámara de drenaje
  if (has("made")) {
    const own = sections.flatMap((s) => s.fields).find((f) => f.type === "made")?.max;
    const max = isNum(own) ? own : ranges.heater_age?.max, age = heaterAge(heaterMade(d));
    if (age !== null && isNum(max) && age > max) flag("heater_year", tx?.oldHeater ? tx.oldHeater(age, max) : `Older than ${max} years`, `Water heater ${age} years old (more than ${max})`);
  }
  if (has("drain")) {
    for (const f of readFindings(d.findings)) {
      const lab = DRAIN_PROBLEMS.find((o) => o.value === f.problem)?.label ?? f.problem;
      bad.findings = tx?.finding ? tx.finding(f.ft, lab) : `${f.ft} ft · ${lab}`;
      alerts.push(`${f.ft} ft · ${lab}${f.note ? ` (${f.note})` : ""}`);
    }
  }
  // Delta T (enfriando) o Temperature rise (calentando)
  let delta: Review["delta"] = null;
  const ret = num(d.return_temp), sup = num(d.supply_temp);
  if (ret !== null && sup !== null) {
    const heat = d.mode === "heating", value = Math.round((heat ? sup - ret : ret - sup) * 10) / 10;
    const key = heat ? "temp_rise" : "delta_t", r = ranges[key], label = heat ? "Temperature rise" : "Delta T";
    const why = outOf(value, r) ? oor(r, "°F") : null;
    delta = { label: tx ? (heat ? tx.tempRise : tx.deltaT) : label, value, bad: why };
    if (why) alerts.push(`${label} ${fmt(value)} °F (${rangeText(r)})`);
  }
  // Amperaje contra la etiqueta
  ([["comp_amps", "comp_rla", "Compressor amps", "RLA"], ["fan_amps", "fan_fla", "Condenser fan amps", "FLA"], ["blower_amps", "blower_fla", "Blower amps", "FLA"]] as const).forEach(([a, b, label, tag]) => {
    const x = num(d[a]), y = num(d[b]);
    if (x !== null && y !== null && y > 0 && x > y) flag(a, tx ? tx.above(tag, `${fmt(y)} A`) : `Above the ${tag} (${fmt(y)} A)`, `${label} ${fmt(x)} A (${tag} ${fmt(y)})`);
  });
  // Capacitores: lectura contra el valor de la etiqueta
  const tol = isNum(ranges.cap_tolerance?.max) ? (ranges.cap_tolerance!.max as number) : 6;
  ([["cap_comp_rated", "cap_comp_actual", "Compressor capacitor"], ["cap_fan_rated", "cap_fan_actual", "Fan capacitor"]] as const).forEach(([a, b, label]) => {
    const rated = num(d[a]), actual = num(d[b]);
    if (rated === null || actual === null || rated <= 0) return;
    const off = ((actual - rated) / rated) * 100;
    if (Math.abs(off) > tol) flag(b, tx ? tx.capOff(`${off > 0 ? "+" : "−"}${fmt(Math.abs(off))}%`, `±${tol}%`) : `${off > 0 ? "+" : "−"}${fmt(Math.abs(off))}% from rated · max ±${tol}%`, `${label} ${fmt(actual)} µF (rated ${fmt(rated)}, ${off > 0 ? "+" : "−"}${fmt(Math.abs(off))}%)`);
  });
  // Presión de gas según el tipo de gas
  const gp = num(d.gas_pressure);
  if (gp !== null && d.mode === "heating" && d.heat_type === "gas") {
    const r = ranges[d.gas_type === "lp" ? "gas_pressure_lp" : "gas_pressure_nat"];
    if (outOf(gp, r)) flag("gas_pressure", oor(r, "in. w.c."), `Gas pressure ${fmt(gp)} in. w.c. (${rangeText(r)})`);
  }
  return { bad, alerts, delta, missing };
}

// Solo lo que se ve en pantalla se guarda (si cambia de Cooling a Heating no quedan lecturas viejas escondidas)
export function cleanForm(kind: FormKind, d: FormData, def?: FormDef | null): FormData {
  const out: FormData = {};
  for (const s of visibleSections(kind, d, def)) for (const f of s.fields) {
    const v = d[f.key];
    if (f.type === "made" && d.heater_month) out.heater_month = d.heater_month; // el mes va con el año
    if (v === undefined || v === null || v === "" || v === false) continue;
    out[f.key] = typeof v === "string" ? v.trim() : v;
  }
  return out;
}

// Valor listo para mostrar en la ficha de oficina
export function displayValue(f: Field, v: unknown, yes = "Yes"): string {
  if (v === undefined || v === null || v === "") return "";
  if (f.type === "media" || f.type === "photos" || f.type === "video" || f.type === "signature" || f.type === "drain") return ""; // se ven aparte (fotos, firma, línea de la cámara)
  if (f.type === "tasks") { const done = readTasks(v), all = f.options ?? []; const ok = all.filter((o) => done.includes(o.value)); return ok.length ? `${ok.length}/${all.length} · ${ok.map((o) => o.label).join(", ")}` : ""; }
  if (f.type === "plate") { const p = readPlate(v), m = plateMade(p); return [p.brand, p.model, p.serial ? `S/N ${p.serial}` : "", m ? String(m.year) : ""].filter(Boolean).join(" · "); }
  if (f.type === "check") return v ? yes : "";
  if (f.type === "choice") return f.options?.find((o) => o.value === v)?.label ?? String(v);
  if (f.type === "number") return `${v}${f.unit ? ` ${f.unit}` : ""}`;
  return String(v);
}

// ---------- Equipos del cliente (viven en el Job Site) ----------
export type Equipment = {
  id: string; address_id: string | null; kind: string; brand: string | null; model: string | null; serial: string | null;
  tonnage: number | null; seer: number | null; refrigerant: string | null; mfg_year?: number | null; created_by?: string | null; location_note: string | null; install_date: string | null;
  parts_warranty_until: string | null; labor_warranty_until: string | null; registered: boolean; notes: string | null; is_active: boolean;
  created_by_name: string | null; updated_at: string | null;
};
export const EQUIPMENT_COLS = "id, address_id, kind, brand, model, serial, tonnage, seer, refrigerant, mfg_year, location_note, install_date, parts_warranty_until, labor_warranty_until, registered, notes, is_active, created_by, created_by_name, updated_at";
export const EQUIPMENT_KINDS: { value: string; label: string }[] = [
  { value: "condenser", label: "Condenser (outdoor unit)" }, { value: "air_handler", label: "Air handler" }, { value: "furnace", label: "Furnace" },
  { value: "heat_pump", label: "Heat pump" }, { value: "package_unit", label: "Package unit" }, { value: "mini_split", label: "Mini split" },
  { value: "coil", label: "Evaporator coil" }, { value: "thermostat", label: "Thermostat" }, { value: "water_heater", label: "Water heater" }, { value: "other", label: "Other" },
];
export const kindLabel = (k: string) => EQUIPMENT_KINDS.find((x) => x.value === k)?.label.replace(/ \(.*\)$/, "") ?? "Equipment";
export const equipmentName = (e: Pick<Equipment, "kind" | "brand" | "model">) => [kindLabel(e.kind), [e.brand, e.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ");

export type Warranty = "active" | "expiring" | "expired" | "check" | "unknown";
const dayOf = (s: string) => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const fmtDate = (s: string | null) => (s ? dayOf(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");
// Garantía de piezas de HVAC. Lo normal del fabricante: 5 años desde la instalación, 10 si se registró a tiempo (Carrier: 90 días).
export const PARTS_YEARS = (registered: boolean) => (registered ? 10 : 5);
const AUTO_KINDS = ["condenser", "air_handler", "furnace", "heat_pump", "package_unit", "mini_split", "coil"];
export const addYears = (s: string, n: number) => { const [y, m, d] = s.slice(0, 10).split("-").map(Number), last = new Date(Date.UTC(y + n, m, 0)).getUTCDate(); return `${y + n}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`; };
type WarrantyIn = Pick<Equipment, "parts_warranty_until" | "labor_warranty_until"> & Partial<Pick<Equipment, "kind" | "install_date" | "mfg_year" | "registered">>;
// until = hasta cuándo · auto = la calculó BrightPro (nadie escribió la fecha) · guess = estimada con el año de fabricación, porque falta la fecha de instalación
// Manda la fecha escrita a mano (la que dure más, piezas o mano de obra). "Por vencer" = le quedan menos de 60 días.
export function warrantyOf(e: WarrantyIn, today = new Date()): { status: Warranty; until: string | null; auto: boolean; guess: boolean; years: number } {
  const years = PARTS_YEARS(Boolean(e.registered)), base = { auto: false, guess: false, years }, autoOk = Boolean(e.kind && AUTO_KINDS.includes(e.kind));
  const typed = [e.parts_warranty_until, e.labor_warranty_until].filter(Boolean) as string[], calc = autoOk && !e.parts_warranty_until && e.install_date ? addYears(e.install_date, years) : null;
  const dates = [...typed, ...(calc ? [calc] : [])].sort();
  if (dates.length) {
    const until = dates[dates.length - 1], t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime(), end = dayOf(until).getTime();
    return { ...base, status: end < t ? "expired" : end < t + 60 * 86400000 ? "expiring" : "active", until, auto: until === calc };
  }
  // Sin fecha de instalación: casi siempre se instala el año en que se fabricó o el siguiente. Si con eso no se puede saber, "por confirmar".
  if (autoOk && e.mfg_year) {
    const left = e.mfg_year + years - today.getFullYear();
    return { ...base, auto: true, guess: true, until: null, status: left < -1 ? "expired" : left < 1 ? "check" : left === 1 && today.getMonth() >= 10 ? "expiring" : "active" };
  }
  return { ...base, status: "unknown", until: null };
}
export const WARRANTY_META: Record<Warranty, { label: string; cls: string }> = {
  active: { label: "Under warranty", cls: "bg-[#e7f6f1] text-[#0f766e]" },
  expiring: { label: "Warranty ends soon", cls: "bg-[#fff6e6] text-[#b45309]" },
  check: { label: "Warranty to confirm", cls: "bg-[#fff6e6] text-[#b45309]" },
  expired: { label: "Warranty expired", cls: "bg-[#fff1f2] text-[#be123c]" },
  unknown: { label: "Warranty not on file", cls: "bg-slate-100 text-slate-500" },
};
