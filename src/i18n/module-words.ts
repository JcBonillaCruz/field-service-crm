// Paso 7.2 · Palabras por módulo: en Limpieza no hay "técnicos" ni "vans".
// Se aplica a TODOS los textos traducidos cuando la empresa actual es de limpieza (cookie bp_module).
type Tree = { [k: string]: string | Tree };
const EN: [RegExp, string][] = [
  // Paso 7.6c: ejemplos de Plantillas para limpieza
  [/Seasonal AC tune-up/g, "Move-out deep cleaning"], [/AC Tune-up/g, "Deep cleaning 3 bedrooms"], [/Check refrigerant/g, "Clean inside the oven"],
  [/\bTechnicians\b/g, "Cleaners"], [/\btechnicians\b/g, "cleaners"], [/\bTechnician\b/g, "Cleaner"], [/\btechnician\b/g, "cleaner"],
  [/\bTechs\b/g, "Cleaners"], [/\btechs\b/g, "cleaners"], [/\bTech\b/g, "Cleaner"], [/\btech\b/g, "cleaner"],
  [/\bVans\b/g, "Cars"], [/\bvans\b/g, "cars"], [/\bVan\b/g, "Car"], [/\bvan\b/g, "car"],
];
const ES: [RegExp, string][] = [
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
function walk(t: Tree, rules: [RegExp, string][]): Tree {
  const out: Tree = {};
  for (const [k, v] of Object.entries(t)) {
    if (typeof v === "string") {
      let s = v;
      for (const [re, to] of rules) s = s.replace(re, to);
      out[k] = s;
    } else out[k] = walk(v, rules);
  }
  return out;
}
const cache = new Map<string, Tree>();
export function forModule(messages: Tree, locale: string, mod: string | undefined): Tree {
  if (mod !== "cleaning") return messages;
  const key = `${locale}-${mod}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const done = walk(messages, locale === "es" ? ES : EN);
  cache.set(key, done);
  return done;
}
export const MODULE_COOKIE = "bp_module";
