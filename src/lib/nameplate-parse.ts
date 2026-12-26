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
  // Paso M.3a: equipo de alberca
  [/\bpentair\b/i, "Pentair", null], [/\bhayward\b/i, "Hayward", null], [/\bjandy\b/i, "Jandy", null], [/\bzodiac\b/i, "Zodiac", null], [/\braypak\b/i, "Raypak", null],
  [/sta-?\s?rite/i, "Sta-Rite", null], [/\bpolaris\b/i, "Polaris", null], [/\bwaterway\b/i, "Waterway", null],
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
    // Paso 11.8d: nunca el voltaje (208-230, 208/230V) ni números sueltos cortos como modelo/serie
    const volts = (x: string) => /^\d{3}\s*[-/]\s*\d{3}V?$/i.test(x) || /^\d{2,3}V$/i.test(x);
    const ok = (x: string) => /\d/.test(x) && x.length >= 4 && /^[A-Z0-9][A-Z0-9\-/.]*$/i.test(x) && !BAD_VALUE.test(x) && !volts(x);
    const tok = after.split(/\s+/).map(clean).slice(0, 4).find(ok);
    if (tok) return tok.toUpperCase().slice(0, 40);
    const next = rows[i + 1]?.split(/\s+/).map(clean).find((x) => x && !BAD_VALUE.test(x));
    if (next && /\d/.test(next) && /^[A-Z0-9][A-Z0-9\-/.]{3,}$/i.test(next) && !/^\d{3}\s*[-/]\s*\d{3}V?$/i.test(next)) return next.toUpperCase().slice(0, 40);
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

// =====================================================================
// Paso 11.8b · Tonelaje real del equipo. Orden:
//  1) lo que diga la placa ("NOMINAL TONS 5", "COOLING CAPACITY 58,000 BTU/H")
//  2) furnace: la capacidad del soplador (cuántas toneladas de aire mueve) — el BTU de calefacción no son toneladas
//  3) el código de capacidad dentro del modelo, con las reglas de cada marca (miles de BTU ÷ 12 = toneladas)
// =====================================================================
const CODES = [9, 12, 15, 18, 24, 30, 36, 42, 48, 60];
const half = (x: number) => Math.round(x * 2) / 2;
const tons = (kbtu: number) => String(half(kbtu / 12));

export function tonnageOf(model: string | null, kind: string | null, text = ""): string | null {
  // 1) La placa lo dice
  const tt = /(?:nominal|capacity|capacidad|tonnage|tonelaje)?[^\n\d]{0,14}\b([1-6](?:\.5)?)\s*(?:tons?|toneladas?|TR)\b/i.exec(text);
  if (tt && kind !== "furnace") return String(Number(tt[1]));
  const t2 = /\b(?:nominal\s*)?(?:tons?|tonnage|tonelaje)\s*[:.]?\s*([1-6](?:\.5)?)\b/i.exec(text); // "NOMINAL TONS 2.5"
  if (t2 && kind !== "furnace") return String(Number(t2[1]));
  const bt = /(?:cool(?:ing)?|enfriamiento|capacity|capacidad)[^\n\d]{0,18}(\d{2}),?(\d{3})\s*(?:btu)/i.exec(text);
  if (bt && kind !== "furnace") { const b = Number(bt[1] + bt[2]); if (b >= 9000 && b <= 61000) return tons(b / 1000); }
  if (!model) return null;
  const m = model.toUpperCase().replace(/\s+/g, "");

  // 2) Furnace: toneladas de aire del soplador
  if (kind === "furnace") {
    let r: RegExpExecArray | null;
    if ((r = /X[VEC](\d{2})[A-Z]?/.exec(m)) && CODES.includes(Number(r[1]))) return tons(Number(r[1]));          // Lennox EL296UH070XV36B → 36
    if ((r = /-{1,2}(1[0-9]|2[0-2])$/.exec(m))) return String(half((Number(r[1]) * 100) / 400));                   // Carrier 59SC5A080E17--16 → 1600 CFM
    if ((r = /(\d{2})(0[4-9]0|1[0-4]0)[A-Z]/.exec(m)) && CODES.includes(Number(r[1]))) return tons(Number(r[1])); // Carrier 916SB36060E → 36
    if ((r = /(0[4-9]0|1[0-4]0)([A-Z]?)([2-6])(?!\d)/.exec(m))) return r[3];                                     // Goodman GMVC960804 · Trane S9V2B080U4 → 4
    return null;
  }

  const ok = (n: number) => CODES.includes(n) && (n >= 18 || kind === "mini_split");
  let r: RegExpExecArray | null;
  // Coils con rango (Goodman CAPF3743C6 = 3–3.5 toneladas → el mayor)
  if (kind === "coil" && (r = /^[A-Z]{3,5}(\d{2})(\d{2})[A-Z]/.exec(m)) && Number(r[2]) > Number(r[1]) && Number(r[2]) <= 61) return tons(Number(r[2]));
  // Código de 3 dígitos: 4TTR4036 · GSX140361 · ML14XC1-036 · 4A7A3060 → 036 / 060
  const three = /(?:^|[A-Z\-]|\d)(0(?:09|12|15|18|24|30|36|42|48|60))(?!\d{2})/.exec(m) ?? /0(18|24|30|36|42|48|60)/.exec(m);
  if (three) { const n = Number(three[1].replace(/^0/, "")); if (ok(n)) return tons(n); }
  // Letras + 2 dígitos + letra: Goodman ARUF60D14 · ASPT48D14 · AVPTC6030 ; Daikin DX16SA0603 se cubre arriba
  if ((r = /^[A-Z]{2,5}(\d{2})[A-Z]/.exec(m)) && ok(Number(r[1]))) return tons(Number(r[1]));
  // Rheem/Ruud: SEER + capacidad → RA1436AJ1NA = 36
  if ((r = /^[A-Z]{2,4}(1[3-9]|2\d)(\d{2})[A-Z]/.exec(m)) && ok(Number(r[2]))) return tons(Number(r[2]));
  // Carrier/Bryant/Payne: 24ACC636A003 · 25HCB648 → serie + 36/48
  if ((r = /^\d{2,3}[A-Z]{2,4}\d(\d{2})[A-Z\d]/.exec(m)) && ok(Number(r[1]))) return tons(Number(r[1]));
  // Minisplits: MSZ-GL12NA · 12k
  if (kind === "mini_split" && (r = /(09|12|15|18|24|30|36)[A-Z]/.exec(m))) return tons(Number(r[1]));
  // Último recurso: dos dígitos de capacidad seguidos de una letra en cualquier parte
  if ((r = /[A-Z](18|24|30|36|42|48|60)[A-Z]/.exec(m))) return tons(Number(r[1]));
  return null;
}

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

  const tonnage = tonnageOf(model, kind, text);

  return { brand, model, serial, mfgYear, yearFromSerial: fromSerial, refrigerant, kind, tonnage };
}
