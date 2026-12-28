// =====================================================================
// Paso 11.8 · Lee la placa (etiqueta de datos) de un equipo HVAC: marca, modelo, serie, año, refrigerante, tipo y tonelaje.
// Paso 11.8e (28 dic 2026), con dos equipos reales de una casa en Garland:
//  · Recibe el texto de Google Vision ya enderezado Y los códigos de barras de la misma foto, que comprueban la serie y el modelo.
//  · El tipo sale primero del modelo (cada marca tiene sus letras); el texto de la placa engaña ("Section of Heat Pump or Air Conditioner").
//  · Lo que no se pudo comprobar se avisa en "doubt": es mejor pedir que lo revisen que llenar un dato equivocado.
// =====================================================================

export type PlateField = "brand" | "model" | "serial";
export type NameplateScan = {
  brand: string | null; model: string | null; serial: string | null; mfgYear: number | null; yearFromSerial: boolean;
  refrigerant: string | null; kind: string | null; tonnage: string | null; doubt: PlateField[];
};

// Marca → nombre bonito y familia (para leer el año en la serie)
type Family = "trane" | "carrier" | "goodman" | "rheem" | "lennox" | "jci" | "icp" | "nordyne" | null;
const BRANDS: [RegExp, string, Family][] = [
  [/american\s*standard/i, "American Standard", "trane"], [/\btrane\b/i, "Trane", "trane"],
  [/\bbryant\b/i, "Bryant", "carrier"], [/\bpayne\b/i, "Payne", "carrier"],
  [/\bamana\b/i, "Amana", "goodman"], [/\bdaikin\b/i, "Daikin", "goodman"], [/\bgoodman\b/i, "Goodman", "goodman"],
  [/\bruud\b/i, "Ruud", "rheem"], [/weather\s*king/i, "WeatherKing", "rheem"], [/\brheem\b/i, "Rheem", "rheem"],
  [/\barmstrong\b/i, "Armstrong Air", "lennox"], [/\bducane\b/i, "Ducane", "lennox"],
  [/\bairease\b|air\s*ease/i, "AirEase", "lennox"], [/\bconcord\b/i, "Concord", "lennox"], [/\blennox\b/i, "Lennox", "lennox"],
  [/\byork\b/i, "York", "jci"], [/\bluxaire\b/i, "Luxaire", "jci"], [/\bcoleman\b/i, "Coleman", "jci"],
  [/\bheil\b/i, "Heil", "icp"], [/\btempstar\b/i, "Tempstar", "icp"], [/comfort\s*maker/i, "Comfortmaker", "icp"],
  [/\barcoaire\b/i, "Arcoaire", "icp"], [/day\s*(&|and)\s*night/i, "Day & Night", "icp"], [/\bkeeprite\b/i, "KeepRite", "icp"],
  [/\bfrigidaire\b/i, "Frigidaire", "nordyne"], [/\bmaytag\b/i, "Maytag", "nordyne"], [/\bwestinghouse\b/i, "Westinghouse", "nordyne"],
  [/\bnordyne\b|\bintertherm\b|\bmiller\b/i, "Nordyne", "nordyne"], [/\bmitsubishi\b/i, "Mitsubishi", null], [/\bfujitsu\b/i, "Fujitsu", null],
  [/\blg\s*electronics\b|\blg\b/i, "LG", null], [/\bsamsung\b/i, "Samsung", null], [/\bgree\b/i, "Gree", null], [/\bbosch\b/i, "Bosch", null],
  [/\bmr\.?\s*cool\b/i, "MrCool", null], [/\bsenville\b/i, "Senville", null], [/\bpioneer\b/i, "Pioneer", null], [/\baaon\b/i, "AAON", null],
  [/\ballied\b/i, "Allied Air", null], [/\brunt?tru\b/i, "RunTru", null], [/\bblueridge\b/i, "Blueridge", null],
  // Paso M.3a: equipo de alberca
  [/\bpentair\b/i, "Pentair", null], [/\bhayward\b/i, "Hayward", null], [/\bjandy\b/i, "Jandy", null], [/\bzodiac\b/i, "Zodiac", null], [/\braypak\b/i, "Raypak", null],
  [/sta-?\s?rite/i, "Sta-Rite", null], [/\bpolaris\b/i, "Polaris", null], [/\bwaterway\b/i, "Waterway", null],
  // Al final: la fábrica. "CAC/BDP" = Carrier / Bryant, Day & Night, Payne (así viene en muchos serpentines)
  [/\bcarrier\b/i, "Carrier", "carrier"], [/\bCAC\s*\/\s*BDP\b/i, "Carrier", "carrier"],
];


const familyOf = (brand: string | null | undefined): Family => BRANDS.find(([, n]) => n.toLowerCase() === String(brand ?? "").trim().toLowerCase())?.[2] ?? null;

// ---------- Códigos ----------
const BAD_VALUE = /^(no|number|num|nr|n°|#|:|de|serie|serial|model|modele|modelo|series)$/i;
// Normas, voltajes y direcciones que parecen un modelo o una serie
const NOISE = /^(Z\d{2}\b|Z21|CSA|ANSI|UL\d|ARI|AHRI|R-?\d{2,3}[A-Z]?$|\d+(PSIG?|KPA|HZ|VAC|V|AMPS?|HP|RPM|BTUH?|CFM|LBS?|OZ)$|\d{3}[-/]\d{3}V?$)/i;
const clean = (v: string) => v.replace(/^[:#.\s-]+/, "").replace(/[.,;:\s-]+$/, "").trim();
const bare = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
// Letras y números que se confunden al leer una foto
const alike = (v: string) => bare(v).replace(/[OQD]/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8").replace(/Z/g, "2").replace(/G/g, "6");
function near(a: string, b: string): boolean { // iguales salvo lo que se confunde y hasta 1 letra de más, de menos o distinta
  const x = alike(a), y = alike(b); if (x === y) return true;
  if (Math.min(x.length, y.length) < 7 || Math.abs(x.length - y.length) > 1) return false;
  let i = 0, j = 0; while (i < x.length && x[i] === y[i]) i++; while (j < Math.min(x.length, y.length) - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
  return Math.max(x.length, y.length) - i - j <= 1;
}
const CARRIER_SERIAL = /^\d{4}[A-Z]\d{5}$/;
// ¿La serie tiene la forma de esa marca?
const SHAPE: Record<Exclude<Family, null>, RegExp> = {
  carrier: CARRIER_SERIAL, trane: /^(\d{4,5}[A-Z0-9]{4,6}|[A-Z]\d{2}[A-Z0-9]{5,7})$/, goodman: /^\d{10}$/, rheem: /^[A-Z]{1,3}\d{9}$|^[A-Z]\d{4}[A-Z0-9]{5,6}$/, lennox: /^\d{4}[A-Z]\d{5}$/,
  jci: /^[A-Z]\d[A-Z]\d{7}$/, icp: /^[A-Z]\d{9}$/, nordyne: /^[A-Z0-9]{3}\d{9}$/,
};
// Arregla una serie de Carrier mal leída: van 4 números, una letra y 5 números (0217A24397)
function fixCarrier(v: string): string {
  const x = bare(v); if (CARRIER_SERIAL.test(x) || x.length !== 10) return x;
  const y = alike(x), z = y.slice(0, 4) + x[4] + y.slice(5);
  return CARRIER_SERIAL.test(z) ? z : x;
}
// Muchas etiquetas ponen una clave delante dentro del código de barras: "S" + serie, "ZI" + modelo (Carrier), "1P"/"P"/"1T" (norma ANSI).
// Esa clave NO es parte del número.
export function plateCode(raw: string): { kind: "serial" | "model" | "code"; value: string } {
  const v = raw.trim().toUpperCase().replace(/^\*|\*$/g, "");
  if (/^S\d{4}[A-Z]\d{5}$/.test(v)) return { kind: "serial", value: v.slice(1) };
  if (CARRIER_SERIAL.test(v)) return { kind: "serial", value: v };
  const zi = /^(?:ZI|1P)(?=[A-Z0-9]{2,}[A-Z0-9\- ]{3,}$)(.+)$/.exec(v);
  if (zi && /\d/.test(zi[1]) && /[A-Z]/.test(zi[1])) return { kind: "model", value: zi[1].trim() };
  if (kindOfModel(v)) return { kind: "model", value: v };
  return { kind: "code", value: v };
}

// Valores que van con una etiqueta: en la misma fila después de ella, o en la fila de abajo
function labeled(rows: string[], label: RegExp): string[] {
  const out: string[] = [], add = (x: string) => { const v = x.toUpperCase().slice(0, 40); if (!out.includes(v)) out.push(v); };
  const ok = (x: string) => /\d/.test(x) && x.length >= 4 && /^[A-Z0-9][A-Z0-9\-/.]*$/i.test(x) && !BAD_VALUE.test(x) && !NOISE.test(x);
  // "58STA110 — — — 16122" es un solo código: los guiones sueltos se pegan
  const toks = (x: string) => x.replace(/[–—−]/g, "-").replace(/\s*-\s*/g, "-").split(/\s+/).map(clean);
  rows.forEach((r, i) => {
    const m = label.exec(r); if (!m) return;
    const here = toks(r.slice(m.index + m[0].length)).slice(0, 4).filter(ok);
    if (here.length) return here.forEach(add);
    toks(rows[i + 1] ?? "").filter((x) => ok(x)).slice(0, 2).forEach(add);
  });
  return out;
}

// ---------- Año ----------
const MONTH = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|ene|abr|ago|dic)[a-z]*\.?[\s\-/.,]*((?:19|20)\d{2})\b/i;
function printedYear(rows: string[], now: number): number | null {
  const fit = (y: number) => (y >= 1980 && y <= now ? y : null);
  for (const r of rows) { const m = MONTH.exec(r), y = m && fit(Number(m[1])); if (y) return y; } // "Oct-2016", "JAN 2017"
  for (const r of rows) {
    if (!/mfg|mfd|manufactur|fabric|\bdate\b|fecha|built/i.test(r) || /ANSI|CSA|patent|rev\b/i.test(r)) continue;
    const m = /\b(19[89]\d|20\d{2})\b(?!\s*(?:ft|feet|m\b|'))/i.exec(r) ?? /\b(?:0?[1-9]|1[0-2])[/\-.](\d{2})\b(?![/\-.]\d)/.exec(r);
    if (!m) continue;
    const n = Number(m[1]), y = fit(n < 100 ? n + 2000 : n); if (y) return y;
  }
  return null;
}
// Año a partir de la serie (formatos públicos de cada fabricante)
export function yearFromSerial(serial: string, fam: Family, now: number): number | null {
  const s = bare(serial), yy = (n: number) => { const y = 2000 + n; return y <= now ? y : null; };
  let m: RegExpExecArray | null;
  switch (fam) {
    case "trane": // desde 2002: AASSWW… → los 2 primeros dígitos son el año
      m = /^(\d{2})(\d{2})\d/.exec(s); return m && Number(m[2]) >= 1 && Number(m[2]) <= 53 ? yy(Number(m[1])) : null;
    case "carrier": // semana + año + letra de planta: 0217A24397 = semana 2 de 2017
      m = /^(\d{2})(\d{2})[A-Z]\d/.exec(s); return m && Number(m[1]) >= 1 && Number(m[1]) <= 53 ? yy(Number(m[2])) : null;
    case "goodman": // año + mes: 2105123456
      m = /^(\d{2})(\d{2})\d{4,}/.exec(s); return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? yy(Number(m[1])) : null;
    case "rheem": // letra(s) + mes o semana + año: W0421F12345 · W291801245
      m = /^[A-Z]{1,3}(\d{2})(\d{2})/.exec(s); return m && Number(m[1]) >= 1 && Number(m[1]) <= 53 ? yy(Number(m[2])) : null;
    case "lennox": // planta (2) + año (2): 5821C12345
      m = /^(\d{2})(\d{2})[A-Z]\d/.exec(s); return m ? yy(Number(m[2])) : null;
    case "jci": // letra, década, letra del mes, año: W1H6123456 = 2016
      m = /^[A-Z](\d)[A-Z](\d)\d{6}/.exec(s); return m ? yy(Number(m[1] + m[2])) : null;
    case "icp": // letra + año + semana: E171412345
      m = /^[A-Z](\d{2})(\d{2})\d{5}/.exec(s); return m && Number(m[2]) >= 1 && Number(m[2]) <= 53 ? yy(Number(m[1])) : null;
    case "nordyne": // 3 letras + año + mes: F1K061202345
      m = /^[A-Z0-9]{3}(\d{2})(\d{2})\d{5}/.exec(s); return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? yy(Number(m[1])) : null;
    default: return null;
  }
}
// Botón "Escanear" de la serie: qué es ese código, limpio, y de qué año
export function readSerialCode(raw: string, brand: string, now = new Date().getFullYear()): { kind: "serial" | "model"; value: string; year: number | null } {
  const c = plateCode(raw), fam = familyOf(brand) ?? (/^S\d{4}[A-Z]\d{5}$/.test(raw.trim().toUpperCase()) ? "carrier" : null);
  // Una "S" delante de una serie que sin ella sí tiene la forma de su marca también es clave
  const v = c.kind === "code" && fam && /^S/.test(c.value) && !SHAPE[fam].test(c.value) && SHAPE[fam].test(c.value.slice(1)) ? c.value.slice(1) : c.value;
  if (c.kind === "model") return { kind: "model", value: v, year: null };
  return { kind: "serial", value: v, year: yearFromSerial(v, fam, now) };
}

// ---------- Tipo de equipo por las letras del modelo ----------
const KINDS: [RegExp, string][] = [
  // Serpentines: Carrier/Bryant/Payne CNPHP6024 · Goodman CAPF3743 · Trane 4TXC · Lennox CX34 · Rheem RCF · York
  [/^C[A-Z]{4}\d{4}/, "coil"], [/^C(?:A[A-Z]|H|S)[A-Z]{1,2}\d{4}/, "coil"], [/^[24][TC]XC/, "coil"], [/^C(?:X|H|R|K)?3[3-8]-/, "coil"], [/^RC[FSBG][A-Z]?\d{4}/, "coil"], [/^(?:FC|MC|PC|CF|CM|UC)\d{2}[A-D]/, "coil"],
  // Furnace
  [/^5[89][A-Z]{2,3}\d/, "furnace"], [/^(?:31\d|33\d|35\d|8[0-4]\d|88\d|9[0-9]\d)[A-Z]{1,3}\d*[A-Z]?\d{2}/, "furnace"], [/^PG[89]\d/, "furnace"], [/^[GAD][MCDKH][A-Z]{1,3}\d{2}\d{3}/, "furnace"], [/^[GD][MC]\d{2}[A-Z]{2}/, "furnace"], [/^(?:S[89][VXB]\d|[TA][UD][A-Z]\d[A-Z])/, "furnace"],
  [/^(?:ML|EL|SL|SLP)\d{3}[A-Z]/, "furnace"], [/^G\d{2}[A-Z]/, "furnace"], [/^[RU]G[A-Z]{2}|^[RU](?:80|9[0-9])\d?[A-Z]/, "furnace"], [/^(?:TM|TG|YP|LX|TP|CP)[89][A-Z\d]/, "furnace"],
  // Manejadoras
  [/^F[A-Z]\d[A-Z]/, "air_handler"], [/^FF1/, "air_handler"], [/^(?:ARUF|ASPT|AVPT|AWUF|AMST|AHVE|AMVT|ASUF|ADPF|AEPF|ARPT|MBR|MBV|DV\d{2}PT|DFVE)/, "air_handler"], [/^(?:TEM|TAM|GAM|GAF|TMM|4TE|2TE|BWV)/, "air_handler"], [/^CB(?:X|A|K)?\d{2}/, "air_handler"], [/^[RU]H[A-Z0-9]{2}/, "air_handler"], [/^(?:AE|AP|AHE|AHV|AVV|JHE|JMET|MP|MA)\d{2}/, "air_handler"],
  // Bombas de calor
  [/^25[A-Z]/, "heat_pump"], [/^(?:GSZ|ASZ|VSZ|DSZ|SSZ|GLZ|GZV|DZ\d|AVZ|DH\d)/, "heat_pump"], [/^[24](?:TW|A6)/, "heat_pump"], [/^(?:XP|EL\d{2}XP|ML\d{2}XP|SL\d{2}XP)\d*|^1\dHPX/, "heat_pump"], [/^[RU]P1|^[RU]P2/, "heat_pump"], [/^(?:YZ|YH|THE|CHP|E\*?HP)[A-Z\d]/, "heat_pump"],
  // Paquete
  [/^(?:48|50)[A-Z]{2}/, "package_unit"], [/^[GADV]P[CGHDU]/, "package_unit"], [/^4(?:TC|WC|YC|DC)/, "package_unit"], [/^[RU](?:GEA|RGE|ACA|QNA|QPL)/, "package_unit"],
  // Mini split
  [/^(?:MSZ|MUZ|MXZ|MSY|MUY|MLZ|SUZ|ASU|AOU|LSN|LSU|LS\d{3}|DIY-|FTX|RXS|RXL|40MA|38MA)/, "mini_split"],
  // Condensadoras
  [/^(?:24|38)[A-Z]/, "condenser"], [/^(?:GSX|ASX|VSX|DSX|SSX|GLX|GXV|DX\d|AVX|ACX|DC\d)/, "condenser"], [/^[24](?:TT|A7)/, "condenser"], [/^(?:XC|EL\d{2}XC|ML\d{2}XC|SL\d{2}XC)\d*|^1\dACX/, "condenser"], [/^[RU]A1|^[RU]A2|^1\dAJ/, "condenser"], [/^(?:TC|YC|YX|TF|LX|CC|AC)[A-Z\d]{2}/, "condenser"],
];
export function kindOfModel(model: string | null): string | null {
  const m = String(model ?? "").toUpperCase().replace(/\s+/g, ""); if (m.length < 5 || !/\d/.test(m) || !/[A-Z]/.test(m)) return null;
  return KINDS.find(([re]) => re.test(m))?.[1] ?? null;
}
function kindOfText(text: string): string | null {
  // "Section of Heat Pump or Air Conditioner" sale en serpentines y manejadoras: no dice qué es
  const t = text.toLowerCase().replace(/\s+/g, " ").replace(/section (?:of|de)[^.]{0,20}?(?:heat pump|thermopompe|bomba de calor)[^.]{0,8}?(?:or|ou|o)?(?:[^.]{0,30}?(?:air|condition\w*))?/g, " ");
  return /forced air furnace|central furnace|gas.?fired|calefactor/.test(t) ? "furnace" : /evaporator coil|serpent[ií]n|cased coil/.test(t) ? "coil" : /package|paquete/.test(t) ? "package_unit" : /mini\s*-?\s*split|ductless/.test(t) ? "mini_split" : /air\s*handl|manejadora|fan coil/.test(t) ? "air_handler"
    : /furnace/.test(t) ? "furnace" : /water\s*heater|calentador de agua/.test(t) ? "water_heater" : /heat\s*pump|bomba\s*de\s*calor/.test(t) ? "heat_pump" : /condens|outdoor\s*(?:unit|section)|unidad\s*exterior/.test(t) ? "condenser" : /\bcoil\b/.test(t) ? "coil" : null;
}

// =====================================================================
// Tonelaje real. Orden:
//  1) lo que diga la placa ("NOMINAL TONS 5", "COOLING CAPACITY 58,000 BTU/H")
//  2) furnace: cuántas toneladas de aire mueve el soplador (400 CFM por tonelada); el BTU de calefacción no son toneladas
//  3) serpentín: primero va la capacidad y DESPUÉS el ancho del gabinete (CNPHP 60 24 = 5 toneladas, 24 pulgadas)
//  4) el código de capacidad dentro del modelo (miles de BTU ÷ 12)
// =====================================================================
const SIZE: Record<string, number> = { "09": 0.75, "12": 1, "15": 1.25, "18": 1.5, "19": 1.5, "24": 2, "25": 2, "30": 2.5, "31": 2.5, "32": 2.5, "36": 3, "37": 3, "42": 3.5, "43": 3.5, "47": 4, "48": 4, "49": 4, "59": 5, "60": 5, "61": 5, "62": 5 };
const half = (x: number) => Math.round(x * 2) / 2;
const size = (c: string, min = 1.5) => { const n = SIZE[c]; return n !== undefined && n >= min ? String(n) : null; };
const blower = (cfm: number) => String(Math.min(5, half((cfm * 100) / 400)));

export function tonnageOf(model: string | null, kind: string | null, text = ""): string | null {
  if (kind === "water_heater" || kind === "thermostat") return null;
  if (kind !== "furnace") {
    const t = /(?:^|[^\d.,/-])([1-5](?:\.5)?)\s*(?:tons?|toneladas?)\b/i.exec(text) ?? /\b(?:nominal\s*)?(?:tons|tonnage|tonelaje)\s*[:.]?\s*([1-5](?:\.5)?)\b(?![\d.,/-])/i.exec(text);
    if (t) return String(Number(t[1]));
    const b = /(?:cool(?:ing)?|enfriamiento)[^\n\d]{0,18}(\d{2}),?(\d{3})\s*(?:btu)/i.exec(text), n = b ? Number(b[1] + b[2]) : 0;
    if (n >= 9000 && n <= 62000) return String(Math.min(5, half(n / 12000)));
  }
  if (!model) return null;
  const m = model.toUpperCase().replace(/\s+/g, "");
  let r: RegExpExecArray | null;
  if (kind === "furnace") {
    if (/^(5[89]|3[135]\d|8\d\d|9\d\d|PG)/.test(m) && (r = /-+\d{0,3}?(08|1[0-9]|2[0-2])$/.exec(m))) return blower(Number(r[1])); // Carrier 58STA110-22 y 58STA110---16122 → 2200 CFM
    if ((r = /(?:X[VEC]|UH\d{3}[A-Z]*)(\d{2})[A-Z]?/.exec(m)) && size(r[1])) return size(r[1]);                      // Lennox EL296UH070XV36B → 36
    if ((r = /(\d{2})(0[4-9]0|1[0-4]0)[A-Z]/.exec(m)) && size(r[1])) return size(r[1]);                                 // Bryant 916SB36060E → 36
    if ((r = /(0[4-9]0|1[0-4]0)([A-Z]?)([2-5])(?!\d)/.exec(m))) return r[3];                                            // Goodman GMVC960804 · Trane S9V2B080U4 → 4
    return null;
  }
  if (kind === "coil") {
    if ((r = /^C[A-Z]{4}(\d{2})\d{2}/.exec(m)) || (r = /^RC[A-Z]{1,2}(\d{2})\d{2}/.exec(m))) return size(r[1]);          // Carrier CNPHP6024 · Rheem RCF3617: capacidad + ancho
    if ((r = /^[A-Z]{3,5}(\d{2})(\d{2})/.exec(m))) return Number(r[2]) > Number(r[1]) && size(r[2]) ? size(r[2]) : size(r[1]); // Goodman CAPF3743 = 3 a 3.5 → el mayor
    if ((r = /-(\d{2})[A-Z]?/.exec(m)) && size(r[1])) return size(r[1]);                                                 // Lennox CX34-60D
    if ((r = /^[A-Z]{2}(\d{2})[A-D]/.exec(m)) && size(r[1])) return size(r[1]);                                          // York FC60D
    if ((r = /^\d?[A-Z]{3,5}0(\d{2})/.exec(m))) return size(r[1]);                                                       // Trane 4TXCB036
    return null;
  }
  const min = kind === "mini_split" ? 0.7 : 1.5;
  // Rheem/Ruud: eficiencia + capacidad → RA1436AJ1NA = 36 · RH1P3617 = 36
  if ((r = /^[RU][AP](?:1[3-9]|2\d)(\d{2})[A-Z]/.exec(m)) && size(r[1])) return size(r[1]);
  if ((r = /^[RU]H[A-Z0-9]{2}(\d{2})\d{2}/.exec(m)) && size(r[1])) return size(r[1]);
  // Paquete: Goodman GPC1448 (eficiencia + capacidad) · Carrier 48VLNA60090
  if (kind === "package_unit" && ((r = /^[GADV]P[A-Z]{1,2}\d{2}(\d{2})/.exec(m)) || (r = /^(?:48|50)[A-Z]{2,4}-?[A-Z]?(\d{2})/.exec(m))) && size(r[1])) return size(r[1]);
  if ((r = /[A-Z]0(19|25|31|37|43|49|61)[A-Z]/.exec(m))) return size(r[1]); // Carrier FX4DNF049L00
  // 3 dígitos: 4TTR4036 · GSX140361 · ML14XC1-036 → 036
  const three = /(?:^|[A-Z\-]|\d)(0(?:09|12|15|18|24|30|36|42|48|60))(?!\d{2})/.exec(m) ?? /0(18|24|30|36|42|48|60)/.exec(m);
  if (three) { const n = size(three[1].replace(/^0(?=\d{2})/, ""), min); if (n) return n; }
  // Carrier/Bryant: 24ACC636A003 · 25HCB648 · FV4CNF003 no trae toneladas
  if ((r = /^\d{2,3}[A-Z]{2,4}\d(\d{2})[A-Z\d]/.exec(m)) && size(r[1])) return size(r[1]);
  // Letras + 2 dígitos + letra: Goodman ARUF37C14 · ASPT48D14 · York YCD60B
  if ((r = /^[A-Z]{2,5}(\d{2})[A-Z]/.exec(m)) && size(r[1])) return size(r[1]);
  if (kind === "mini_split" && (r = /(09|12|15|18|24|30|36)[A-Z]/.exec(m))) return size(r[1], 0.7);
  if ((r = /[A-Z](18|24|30|36|42|48|60)[A-Z]/.exec(m))) return size(r[1]);
  return null;
}

// ---------- Todo junto ----------
export function parseNameplate(rowsIn: string[], plain = "", codes: string[] = [], now = new Date().getFullYear()): NameplateScan {
  const tidy = (l: string[]) => l.map((r) => r.replace(/\s+/g, " ").trim()).filter(Boolean), rows = tidy(rowsIn), flat = tidy(plain.split("\n")), text = `${rows.join("\n")}\n${flat.join("\n")}`;
  const doubt: PlateField[] = [];
  let brand: string | null = null, fam: Family = null;
  for (const [re, name, f] of BRANDS) if (re.test(text)) { brand = name; fam = f; if (name === "Carrier" && !/\bcarrier\b/i.test(text)) doubt.push("brand"); break; }

  const bars = codes.map(plateCode);
  if (!fam && bars.some((b) => b.kind === "serial")) fam = "carrier";
  const mLab = /\b(?:model|mod[eèé]le|modelo|m\/n|mdl)\b\.?\s*(?:no\b\.?|number\b|num\b\.?|#|n°)?\s*[:#.]?/i, sLab = /\b(?:serial|s\/n|ser\.|serie|n°\s*de\s*serie|sn)(?!\w)\.?\s*(?:no\b\.?|number\b|num\b\.?|#|n°)?\s*[:#.]?/i;
  const all = (re: RegExp) => { const a = labeled(rows, re); return [...a, ...labeled(flat, re).filter((x) => !a.includes(x))]; };
  const words = Array.from(new Set(text.toUpperCase().replace(/[–—−]/g, "-").split(/[\s|]+/).map(clean).filter((x) => x.length >= 6 && /\d/.test(x) && !NOISE.test(x))));

  // SERIE: la del código de barras manda si también se leyó en la etiqueta (o si tiene la forma de su marca)
  const seen = all(sLab).map((x) => (fam === "carrier" ? fixCarrier(x) : x)), shape = fam ? SHAPE[fam] : null, fits = (x: string) => Boolean(shape?.test(bare(x)));
  const strip = (v: string) => (fam && shape && /^S/.test(v) && !shape.test(v) && shape.test(v.slice(1)) ? v.slice(1) : v);
  const serialBars = bars.filter((b) => b.kind !== "model").map((b) => ({ v: strip(b.value), sure: b.kind === "serial" }));
  let serial = serialBars.find((b) => [...seen, ...words].some((x) => near(x, b.v)))?.v ?? serialBars.find((b) => b.sure || fits(b.v))?.v ?? null, serialOk = Boolean(serial);
  if (!serial) {
    const long = seen.filter((x) => bare(x).length >= 6), loose = fam === "carrier" ? words.map(fixCarrier) : words;
    serial = long.find(fits) ?? loose.find((x) => fits(x) && fam !== "trane") ?? long.find((x) => !kindOfModel(x)) ?? null;
    // Sin código de barras: segura solo si tiene la forma de su marca y da un año posible
    serialOk = Boolean(serial && fits(serial) && yearFromSerial(serial, fam, now));
  }
  // MODELO
  const mSeen = all(mLab).filter((x) => /[A-Z]/.test(x) && x !== serial && !fits(x)), modelBars = bars.filter((b) => b.kind !== "serial" && b.value !== serial && !near(b.value, serial ?? "")).map((b) => ({ v: b.value, sure: b.kind === "model" }));
  let model = modelBars.find((b) => [...mSeen, ...words].some((x) => near(x, b.v)))?.v ?? modelBars.find((b) => b.sure)?.v ?? null, modelOk = Boolean(model);
  if (!model) {
    model = mSeen.find((x) => kindOfModel(x)) ?? words.find((x) => x.length >= 7 && x !== serial && !fits(x) && kindOfModel(x) && /^[A-Z0-9\-/.*]+$/.test(x)) ?? mSeen[0] ?? null;
    modelOk = Boolean(model && kindOfModel(model) && mSeen.includes(model));
  }
  if (model) model = model.slice(0, 40);
  if (serial && model && near(serial, model)) serial = null;
  if (model && !modelOk) doubt.push("model");
  if (serial && !serialOk) doubt.push("serial");

  const bySerial = serial ? yearFromSerial(serial, fam, now) : null, printed = printedYear(rows, now) ?? printedYear(flat, now);
  // Si no coinciden, manda la serie comprobada (una fecha suelta puede ser de una norma o de una revisión)
  const useSerial = Boolean(bySerial && (!printed || (serialOk && Math.abs(printed - bySerial) > 1))), mfgYear = useSerial ? bySerial : printed;

  let refrigerant: string | null = null; // R-410A, R-454B, R-32, R-22… (también "HFC-410A")
  const rm = /\b(?:R|HFC|HCFC)\s*-?\s*(410\s*A|454\s*B|407\s*C|134\s*A|32|22)\b/i.exec(text);
  if (rm) refrigerant = `R-${rm[1].replace(/\s+/g, "").toUpperCase()}`;

  const kind = kindOfModel(model) ?? kindOfText(text);
  return { brand, model, serial, mfgYear, yearFromSerial: useSerial, refrigerant: kind === "furnace" ? null : refrigerant, kind, tonnage: tonnageOf(model, kind, text), doubt };
}
