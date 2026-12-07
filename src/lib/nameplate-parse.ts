// =====================================================================
// Paso 11.8 · Lee la placa (etiqueta de datos) de un equipo HVAC: marca, modelo, serie, año de fabricación,
// refrigerante, tipo de equipo y tonelaje (sacado del modelo). Recibe el texto que devuelve Google Vision.
// Si la placa no trae la fecha, el año se calcula con la serie de las marcas cuyo formato es conocido.
// =====================================================================

export type NameplateScan = {
  brand: string | null; model: string | null; serial: string | null; mfgYear: number | null; yearFromSerial: boolean;
  refrigerant: string | null; kind: string | null; tonnage: string | null;
};

// Marca → nombre bonito y familia (para leer el año en la serie)
type Family = "trane" | "carrier" | "goodman" | "rheem" | "lennox" | null;
const BRANDS: [RegExp, string, Family][] = [
  [/american\s*standard/i, "American Standard", "trane"], [/\btrane\b/i, "Trane", "trane"],
  [/\bcarrier\b/i, "Carrier", "carrier"], [/\bbryant\b/i, "Bryant", "carrier"], [/\bpayne\b/i, "Payne", "carrier"],
  [/\bgoodman\b/i, "Goodman", "goodman"], [/\bamana\b/i, "Amana", "goodman"], [/\bdaikin\b/i, "Daikin", "goodman"],
  [/\brheem\b/i, "Rheem", "rheem"], [/\bruud\b/i, "Ruud", "rheem"], [/weather\s*king/i, "WeatherKing", "rheem"],
  [/\blennox\b/i, "Lennox", "lennox"], [/\barmstrong\b/i, "Armstrong Air", "lennox"], [/\bducane\b/i, "Ducane", "lennox"],
  [/\bairease\b|air\s*ease/i, "AirEase", "lennox"], [/\bconcord\b/i, "Concord", "lennox"],
  [/\byork\b/i, "York", null], [/\bluxaire\b/i, "Luxaire", null], [/\bcoleman\b/i, "Coleman", null],
  [/\bheil\b/i, "Heil", null], [/\btempstar\b/i, "Tempstar", null], [/comfort\s*maker/i, "Comfortmaker", null],
  [/\barcoaire\b/i, "Arcoaire", null], [/day\s*(&|and)\s*night/i, "Day & Night", null], [/\bkeeprite\b/i, "KeepRite", null],
  [/\bfrigidaire\b/i, "Frigidaire", null], [/\bmaytag\b/i, "Maytag", null], [/\bwestinghouse\b/i, "Westinghouse", null],
  [/\bnordyne\b|\bintertherm\b|\bmiller\b/i, "Nordyne", null], [/\bmitsubishi\b/i, "Mitsubishi", null], [/\bfujitsu\b/i, "Fujitsu", null],
  [/\blg\s*electronics\b|\blg\b/i, "LG", null], [/\bsamsung\b/i, "Samsung", null], [/\bgree\b/i, "Gree", null], [/\bbosch\b/i, "Bosch", null],
  [/\bmr\.?\s*cool\b/i, "MrCool", null], [/\bsenville\b/i, "Senville", null], [/\bpioneer\b/i, "Pioneer", null], [/\baaon\b/i, "AAON", null],
  [/\ballied\b/i, "Allied Air", null], [/\brunt?tru\b/i, "RunTru", null], [/\bblueridge\b/i, "Blueridge", null],
];

const BAD_VALUE = /^(no|number|num|nr|n°|#|:|de|serie|serial|model|modele|modelo)$/i;
const clean = (v: string) => v.replace(/^[:#.\s-]+/, "").replace(/[.,;:]+$/, "").trim();

// Valor que va con una etiqueta: en la misma fila después de la etiqueta, o en la fila de abajo
function labeled(rows: string[], label: RegExp): string | null {
  for (let i = 0; i < rows.length; i++) {
    const m = label.exec(rows[i]);
    if (!m) continue;
    const after = rows[i].slice((m.index ?? 0) + m[0].length);
    // "MODEL/MODELE 24ACC636A003" · "MODEL NO.: 4TTR4036" → el primer código con números
    const ok = (x: string) => /\d/.test(x) && x.length >= 4 && /^[A-Z0-9][A-Z0-9\-/.]*$/i.test(x) && !BAD_VALUE.test(x);
    const tok = after.split(/\s+/).map(clean).slice(0, 4).find(ok);
    if (tok) return tok.toUpperCase().slice(0, 40);
    const next = rows[i + 1]?.split(/\s+/).map(clean).find((x) => x && !BAD_VALUE.test(x));
    if (next && /\d/.test(next) && /^[A-Z0-9][A-Z0-9\-/.]{3,}$/i.test(next)) return next.toUpperCase().slice(0, 40);
  }
  return null;
}

// Año impreso en la placa ("MFG DATE 04/2021", "MANUFACTURED: 2021-04", "DATE OF MFG 2021")
function printedYear(rows: string[], now: number): number | null {
  for (const r of rows) {
    if (!/mfg|manuf|fabric|date|fecha|built|made/i.test(r)) continue;
    const m = /\b(19[89]\d|20\d{2})\b/.exec(r) ?? /\b\d{1,2}[/\-.](\d{2})\b(?![/\-.]\d)/.exec(r);
    if (!m) continue;
    let y = Number(m[1]);
    if (y < 100) y += 2000;
    if (y >= 1980 && y <= now) return y;
  }
  return null;
}

// Año a partir de la serie (formatos públicos de cada fabricante)
export function yearFromSerial(serial: string, fam: Family, now: number): number | null {
  const s = serial.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  const yy = (n: number) => { const y = 2000 + n; return y <= now ? y : null; };
  let m: RegExpExecArray | null;
  switch (fam) {
    case "trane": // desde 2002: AASSWW… → los 2 primeros dígitos son el año
      m = /^(\d{2})(\d{2})\d/.exec(s); if (m && Number(m[2]) >= 1 && Number(m[2]) <= 53) return yy(Number(m[1]));
      return null;
    case "carrier": // WWYY + letra de planta: 4521E12345
      m = /^(\d{2})(\d{2})[A-Z]\d/.exec(s); if (m && Number(m[1]) >= 1 && Number(m[1]) <= 53) return yy(Number(m[2]));
      return null;
    case "goodman": // YYMM…: 2105123456
      m = /^(\d{2})(\d{2})\d{4,}/.exec(s); if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return yy(Number(m[1]));
      return null;
    case "rheem": // letra + MMYY: W0421F12345
      m = /^[A-Z](\d{2})(\d{2})/.exec(s); if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return yy(Number(m[2]));
      return null;
    case "lennox": // planta (2) + año (2): 5821C12345
      m = /^(\d{2})(\d{2})[A-Z]\d/.exec(s); if (m) return yy(Number(m[2]));
      return null;
    default: return null;
  }
}

const TONS = ["018", "024", "030", "036", "042", "048", "060"];

export function parseNameplate(rows: string[], plain = "", now = new Date().getFullYear()): NameplateScan {
  rows = rows.map((r) => r.replace(/\s+/g, " ").trim()).filter(Boolean);
  const text = `${rows.join("\n")}\n${plain}`;

  let brand: string | null = null; let fam: Family = null;
  for (const [re, name, f] of BRANDS) if (re.test(text)) { brand = name; fam = f; break; }

  const model = labeled(rows, /\b(?:model|mod[eè]le|modelo|mod\.|m\/n|mdl)\s*(?:no\.?|number|num|#|n°)?\s*[:#.]?/i);
  let serial = labeled(rows, /\b(?:serial|s\/n|ser\.|serie|n°\s*de\s*serie|sn)\s*(?:no\.?|number|num|#|n°)?\s*[:#.]?/i);
  if (serial && model && serial === model) serial = null;

  let mfgYear = printedYear(rows, now);
  let fromSerial = false;
  if (!mfgYear && serial) { mfgYear = yearFromSerial(serial, fam, now); fromSerial = Boolean(mfgYear); }

  // Refrigerante: R-410A, R-454B, R-32, R-22, R-407C, R-134A (también "HFC-410A")
  let refrigerant: string | null = null;
  const rm = /\b(?:R|HFC|HCFC)\s*-?\s*(410\s*A|454\s*B|407\s*C|134\s*A|32|22)\b/i.exec(text);
  if (rm) refrigerant = `R-${rm[1].replace(/\s+/g, "").toUpperCase()}`;

  // Tipo de equipo por lo que dice la placa
  const t = text.toLowerCase();
  const kind = /heat\s*pump|bomba\s*de\s*calor/.test(t) ? "heat_pump"
    : /package|paquete/.test(t) ? "package_unit"
    : /furnace|horno|calefactor/.test(t) ? "furnace"
    : /air\s*handl|manejadora/.test(t) ? "air_handler"
    : /mini\s*-?\s*split|ductless/.test(t) ? "mini_split"
    : /evaporator|\bcoil\b|serpent[ií]n/.test(t) ? "coil"
    : /water\s*heater|calentador/.test(t) ? "water_heater"
    : /condens|outdoor\s*unit|unidad\s*exterior/.test(t) ? "condenser" : null;

  // Tonelaje: casi todos los modelos traen la capacidad en miles de BTU (036 = 36,000 = 3 toneladas)
  let tonnage: string | null = null;
  if (model && kind !== "furnace" && kind !== "water_heater") {
    // 4TTR4036 · GSX140361 · ML14XC1-036 → 036 = 3 toneladas (el primero que aparezca)
    const hit = TONS.map((n) => ({ n, i: model.indexOf(n) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i)[0]?.n;
    if (hit) tonnage = String(Number(hit) / 12);
  }

  return { brand, model, serial, mfgYear, yearFromSerial: fromSerial, refrigerant, kind, tonnage };
}
