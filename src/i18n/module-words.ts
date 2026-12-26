// Paso 7.2 · Palabras por módulo: en Limpieza no hay "técnicos" ni "vans".
// Paso M.0 · Diccionario por oficio: cada módulo (plomería, electricidad, pool, jardinería) usa SUS palabras y SUS ejemplos.
// Nada de HVAC (Tune-Up, A/C, refrigerante, capacitor…) se ve en otro oficio. Se aplica a TODOS los textos traducidos
// según la empresa actual (cookie bp_module). HVAC, Construcción y Restauración quedan exactamente como estaban.
type Tree = { [k: string]: string | Tree };
const CLEAN_EN: [RegExp, string][] = [
  // Paso 7.6c: ejemplos de Plantillas para limpieza
  [/Seasonal AC tune-up/g, "Move-out deep cleaning"], [/AC Tune-up/g, "Deep cleaning 3 bedrooms"], [/Check refrigerant/g, "Clean inside the oven"],
  [/\bTechnicians\b/g, "Cleaners"], [/\btechnicians\b/g, "cleaners"], [/\bTechnician\b/g, "Cleaner"], [/\btechnician\b/g, "cleaner"],
  [/\bTechs\b/g, "Cleaners"], [/\btechs\b/g, "cleaners"], [/\bTech\b/g, "Cleaner"], [/\btech\b/g, "cleaner"],
  [/\bVans\b/g, "Cars"], [/\bvans\b/g, "cars"], [/\bVan\b/g, "Car"], [/\bvan\b/g, "car"],
];
const CLEAN_ES: [RegExp, string][] = [
  // Paso 7.6c: ejemplos de Plantillas para limpieza
  [/Tune-up de AC de temporada/g, "Limpieza profunda de mudanza"], [/Tune-up de AC/g, "Limpieza profunda 3 recámaras"], [/Revisar refrigerante/g, "Limpiar adentro del horno"],
  [/\bTécnicos\b/g, "Colaboradores"], [/\btécnicos\b/g, "colaboradores"], [/\bTécnico\b/g, "Colaborador"], [/\btécnico\b/g, "colaborador"],
  // la camioneta → el carro (con su artículo para que concuerde)
  [/\bde la camioneta\b/g, "del carro"], [/\ba la camioneta\b/g, "al carro"],
  [/\b([Ll])as camionetas\b/g, "$1os carros"], [/\bLa camioneta\b/g, "El carro"], [/\bla camioneta\b/g, "el carro"],
  [/\b([Uu])nas camionetas\b/g, "$1nos carros"], [/\b([Uu])na camioneta\b/g, "$1n carro"],
  [/\b([Ee])sta camioneta\b/g, "$1ste carro"], [/\b([Ee])sa camioneta\b/g, "$1se carro"],
  [/\bCamionetas\b/g, "Carros"], [/\bcamionetas\b/g, "carros"], [/\bCamioneta\b/g, "Carro"], [/\bcamioneta\b/g, "carro"],
  [/\bVans\b/g, "Carros"], [/\bvans\b/g, "carros"], [/\bVan\b/g, "Carro"],
];

// ---------- Paso M.0 · Ejemplos de HVAC → ejemplos de cada oficio ----------
type Ex = {
  job: [string, string]; seasonal: [string, string]; task: [string, string]; sells: [string, string]; item: [string, string];
  coupon: [string, string]; worker: [string, string]; workers: [string, string]; biz: string; plan: [string, string]; planAlt: [string, string];
  short: [string, string]; booking: [string, string]; noScan: [string, string]; visits: [string, string]; module: [string, string];
};
// [inglés, español]
const EX: Record<string, Ex> = {
  plumbing: {
    job: ["Water heater flush", "Lavado de calentador"], seasonal: ["Yearly water heater flush", "Lavado anual de calentador"],
    task: ["Check water pressure", "Revisar presión de agua"], sells: ["Water heater install, drain cleaning, leak repair", "Instalación de calentador, limpieza de drenaje, reparación de fuga"],
    item: ["a drain cleaning, a shut-off valve", "una limpieza de drenaje, una válvula"], coupon: ["drain cleaning", "limpieza de drenaje"],
    worker: ["Plumber", "Plomero"], workers: ["Plumber, Dispatcher", "Plomero, Despachador"], biz: "Pedro Plumbing LLC", plan: ["Plumbing Maintenance Plans", "Planes de mantenimiento de plomería"],
    planAlt: ["Yearly Water Heater Flush", "Lavado anual de calentador"], short: ["Kitchen sink leaking", "Fuga en el lavabo de la cocina"],
    booking: ["Drain cleaning, repair, estimate", "Limpieza de drenaje, reparación, estimado"], noScan: ["an inspection", "una inspección"],
    visits: ["water heater flushes, drain cleanings", "lavados de calentador, limpieza de drenajes"], module: ["Plumbing module", "Módulo Plomería"],
  },
  electrical: {
    job: ["Panel inspection", "Revisión del panel"], seasonal: ["Yearly electrical inspection", "Inspección eléctrica anual"],
    task: ["Check breakers", "Revisar breakers"], sells: ["Panel upgrade, outlet install, EV charger", "Cambio de panel, instalar contacto, cargador de carro eléctrico"],
    item: ["an outlet install, a breaker", "instalar un contacto, un breaker"], coupon: ["panel inspection", "revisión del panel"],
    worker: ["Electrician", "Electricista"], workers: ["Electrician, Dispatcher", "Electricista, Despachador"], biz: "Pedro Electric LLC", plan: ["Electrical Maintenance Plans", "Planes de mantenimiento eléctrico"],
    planAlt: ["Yearly Electrical Inspection", "Inspección eléctrica anual"], short: ["Kitchen outlet not working", "No funciona el contacto de la cocina"],
    booking: ["Repair, inspection, estimate", "Reparación, inspección, estimado"], noScan: ["an inspection", "una inspección"],
    visits: ["inspections, generator service", "inspecciones, servicio del generador"], module: ["Electrical module", "Módulo Electricidad"],
  },
  pool: {
    job: ["Weekly pool service", "Servicio semanal de alberca"], seasonal: ["Pool opening", "Apertura de alberca"],
    task: ["Test chlorine and pH", "Medir cloro y pH"], sells: ["Weekly service, filter clean, green-to-clean", "Servicio semanal, limpieza de filtro, alberca verde"],
    item: ["a filter clean, a chlorine tab", "una limpieza de filtro, una pastilla de cloro"], coupon: ["filter clean", "limpieza de filtro"],
    worker: ["Pool Technician", "Técnico de albercas"], workers: ["Pool Technician, Dispatcher", "Técnico de albercas, Despachador"], biz: "Pedro Pools LLC", plan: ["Pool Service Plans", "Planes de servicio de alberca"],
    planAlt: ["Weekly Pool Service", "Servicio semanal de alberca"], short: ["Pool turning green", "La alberca se está poniendo verde"],
    booking: ["Pool service, repair, estimate", "Servicio de alberca, reparación, estimado"], noScan: ["a weekly visit", "una visita semanal"],
    visits: ["weekly pool service, filter cleans", "servicio semanal de alberca, limpieza de filtro"], module: ["Pool module", "Módulo Pool"],
  },
  landscaping: {
    job: ["Weekly mowing", "Corte de pasto semanal"], seasonal: ["Spring cleanup", "Limpieza de primavera"],
    task: ["Edge and blow", "Orillar y soplar"], sells: ["Mowing, tree trimming, sprinkler repair", "Corte de pasto, poda de árboles, reparación de riego"],
    item: ["a mowing, a bag of mulch", "un corte de pasto, una bolsa de mulch"], coupon: ["mowing", "corte de pasto"],
    worker: ["Crew lead", "Líder de cuadrilla"], workers: ["Crew lead, Dispatcher", "Líder de cuadrilla, Despachador"], biz: "Pedro Landscaping LLC", plan: ["Lawn Care Plans", "Planes de jardinería"],
    planAlt: ["Weekly Lawn Care", "Jardinería semanal"], short: ["Trim the oak by the driveway", "Podar el roble de la entrada"],
    booking: ["Mowing, trimming, estimate", "Corte de pasto, poda, estimado"], noScan: ["a mowing", "un corte de pasto"],
    visits: ["mowing, fertilizing", "corte de pasto, fertilizante"], module: ["Landscaping module", "Módulo Jardinería"],
  },
};
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
function tradeRules(e: Ex, es: boolean): [RegExp, string][] {
  const i = es ? 1 : 0, lc = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
  const r: [string, string][] = es ? [
    ["por ejemplo un Tune-Up de A/C cada abril y octubre", `por ejemplo: ${lc(e.job[1])}, una vez al año`],
    [" para la temporada de A/C y de calefacción", ""], ["tune-ups, cambios de filtro, limpiezas semanales", e.visits[1]],
    ["Tune-up de AC de temporada", e.seasonal[1]], ["Tune-Up de A/C · dos veces al año", `${e.job[1]} · una vez al año`], ["Tune-Up de A/C", e.job[1]], ["Tune-up de AC", e.job[1]],
    ["Revisar refrigerante", e.task[1]], ["Tune-up, cambio de capacitor, sistema de 3 toneladas", e.sells[1]],
    ["un tune-up, un capacitor", e.item[1]], ["un tune-up", `una ${lc(e.coupon[1])}`], ["Especial de tune-up de otoño", `Especial de ${lc(e.coupon[1])}`],
    ["Técnico HVAC, Despachador", e.workers[1]], ["Técnico HVAC", e.worker[1]], ["Pedro HVAC LLC", e.biz], ["Planes de mantenimiento HVAC", e.plan[1]],
    ["Plan mensual de mantenimiento de AC", e.planAlt[1]], ["Mantenimiento mensual de AC", e.planAlt[1]], ["Carlos AC Builders", "Carlos Builders"], ["El A/C no enfría arriba", e.short[1]],
    ["Tune-up, reparación, estimado", e.booking[1]], ["tune-ups, cambios de filtro", e.visits[1]], ["Módulo HVAC o Limpieza", e.module[1]],
    [", año y refrigerante", " y año"], [" y refrigerante", ""],
    ["Un tipo Tune-Up abre el formulario de Tune-Up para el técnico.", "Cada tipo abre su propio formulario para el técnico."],
    ["Los tipos con formulario Tune-Up abren la lista de lecturas eléctricas para el técnico.", "Cada tipo abre el formulario que escojas para el técnico."],
  ] : [
    ["for example an AC Tune-Up every April and October", `for example: ${lc(e.job[0])}, once a year`],
    [" for the AC and the heating season", ""], ["tune-ups, filter changes, weekly cleanings", e.visits[0]],
    ["Seasonal AC tune-up", e.seasonal[0]], ["AC Tune-Up · twice a year", `${e.job[0]} · once a year`], ["AC Tune-Up", e.job[0]], ["AC Tune-up", e.job[0]],
    ["Check refrigerant", e.task[0]], ["Tune-up, capacitor replacement, 3-ton system", e.sells[0]],
    ["a tune-up, a capacitor", e.item[0]], ["a tune-up", `a ${lc(e.coupon[0])}`], ["Fall tune-up special", `${e.coupon[0].charAt(0).toUpperCase()}${e.coupon[0].slice(1)} special`],
    ["HVAC Technician, Dispatcher", e.workers[0]], ["HVAC Technician", e.worker[0]], ["Pedro HVAC LLC", e.biz], ["HVAC Maintenance Plans", e.plan[0]],
    ["Monthly AC Maintenance Plan", e.planAlt[0]], ["Monthly AC Maintenance", e.planAlt[0]], ["Carlos AC Builders", "Carlos Builders"], ["AC not cooling upstairs", e.short[0]],
    ["Tune-up, repair, estimate", e.booking[0]], ["tune-ups, filter changes", e.visits[0]], ["HVAC or Cleaning module", e.module[0]],
    [", year and refrigerant", " and year"], [" and refrigerant", ""],
    ["A Tune-Up type opens the Tune-Up form for the technician.", "Each type opens its own form for the technician."],
    ["Types with the Tune-Up form open the electrical readings checklist for the technician.", "Each type opens the form you pick for the technician."],
  ];
  void i;
  return r.map(([a, b]) => [new RegExp(esc(a), "g"), b] as [RegExp, string]);
}
// Vehículo y trabajador por oficio (lo demás igual que HVAC: técnico · van · trabajo)
const VEHICLE_TRUCK_EN: [RegExp, string][] = [[/\bVans\b/g, "Trucks"], [/\bvans\b/g, "trucks"], [/\bVan\b/g, "Truck"], [/\bvan\b/g, "truck"]];
const VEHICLE_TRUCK_ES: [RegExp, string][] = [[/\bVans\b/g, "Trocas"], [/\bvans\b/g, "trocas"], [/\bVan\b/g, "Troca"]];
const ELECTRICIAN_EN: [RegExp, string][] = [[/\bTechnicians\b/g, "Electricians"], [/\btechnicians\b/g, "electricians"], [/\bTechnician\b/g, "Electrician"], [/\btechnician\b/g, "electrician"]];
const ELECTRICIAN_ES: [RegExp, string][] = [[/\bTécnicos\b/g, "Electricistas"], [/\btécnicos\b/g, "electricistas"], [/\bTécnico\b/g, "Electricista"], [/\btécnico\b/g, "electricista"]];
const RULES: Record<string, { en: [RegExp, string][]; es: [RegExp, string][] }> = {
  cleaning: { en: CLEAN_EN, es: CLEAN_ES },
  plumbing: { en: tradeRules(EX.plumbing, false), es: tradeRules(EX.plumbing, true) },
  electrical: { en: [...tradeRules(EX.electrical, false), ...ELECTRICIAN_EN], es: [...tradeRules(EX.electrical, true), ...ELECTRICIAN_ES] },
  pool: { en: [...tradeRules(EX.pool, false), ...VEHICLE_TRUCK_EN], es: [...tradeRules(EX.pool, true), ...VEHICLE_TRUCK_ES] },
  landscaping: { en: [...tradeRules(EX.landscaping, false), ...VEHICLE_TRUCK_EN], es: [...tradeRules(EX.landscaping, true), ...VEHICLE_TRUCK_ES] },
};
// Módulos que cambian palabras (si la empresa cambia a uno de estos, la pantalla se repinta una vez)
export const WORD_MODULES = new Set(Object.keys(RULES));
// 26 dic 2026: casi ningún texto lleva estas palabras. Una sola búsqueda decide si hay que revisarlo regla por regla
// (el resultado es el mismo; el primer uso después de un rato gasta mucho menos procesador).
function walk(t: Tree, rules: [RegExp, string][], any = new RegExp(rules.map(([re]) => `(?:${re.source})`).join("|"))): Tree {
  const out: Tree = {};
  for (const [k, v] of Object.entries(t)) {
    if (typeof v === "string") {
      let s = v;
      if (any.test(v)) for (const [re, to] of rules) s = s.replace(re, to);
      out[k] = s;
    } else out[k] = walk(v, rules, any);
  }
  return out;
}
const cache = new Map<string, Tree>();
export function forModule(messages: Tree, locale: string, mod: string | undefined): Tree {
  const rules = mod ? RULES[mod] : undefined;
  if (!rules) return messages;
  const key = `${locale}-${mod}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const done = walk(messages, locale === "es" ? rules.es : rules.en);
  cache.set(key, done);
  return done;
}
export const MODULE_COOKIE = "bp_module";
