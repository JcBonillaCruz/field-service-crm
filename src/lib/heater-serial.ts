// =====================================================================
// Paso M.1 · Año (y mes) de fabricación de un calentador de agua sacado de su número de serie.
// Formatos públicos de cada fabricante. Si la serie no tiene un formato conocido, no se inventa nada:
// el técnico escribe el año a mano. Bradford White repite sus letras cada 20 años → se toma el año
// más reciente que ya pasó (un calentador nunca dura 20+ años).
// =====================================================================

export type HeaterBrand = { value: string; label: string; family: Family };
type Family = "rheem" | "aosmith" | "bradford" | "navien" | null;

// Marcas más comunes en EE. UU. (la familia dice cómo leer la serie)
export const HEATER_BRANDS: HeaterBrand[] = [
  { value: "Rheem", label: "Rheem", family: "rheem" },
  { value: "Ruud", label: "Ruud", family: "rheem" },
  { value: "Richmond", label: "Richmond", family: "rheem" },
  { value: "GE", label: "GE", family: "rheem" },
  { value: "A.O. Smith", label: "A.O. Smith", family: "aosmith" },
  { value: "State", label: "State", family: "aosmith" },
  { value: "American", label: "American", family: "aosmith" },
  { value: "Reliance", label: "Reliance", family: "aosmith" },
  { value: "Whirlpool", label: "Whirlpool", family: "aosmith" },
  { value: "Lochinvar", label: "Lochinvar", family: "aosmith" },
  { value: "Bradford White", label: "Bradford White", family: "bradford" },
  { value: "Navien", label: "Navien", family: "navien" },
  { value: "Rinnai", label: "Rinnai", family: null },
  { value: "Other", label: "Other", family: null },
];

export type Made = { year: number; month: number | null };

// Bradford White: letra del año (sin I, O, Q, R, U, V) y letra del mes (sin I)
const BW_YEARS = "ABCDEFGHJKLMNPSTWXYZ"; // A = 2004 (o 1984, 2024)
const BW_MONTHS = "ABCDEFGHJKLM";        // A = enero … M = diciembre

export function heaterMadeFromSerial(brand: string | null | undefined, serial: string | null | undefined, today = new Date()): Made | null {
  const fam = HEATER_BRANDS.find((b) => b.value.toLowerCase() === String(brand ?? "").toLowerCase())?.family ?? null;
  const s = String(serial ?? "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
  if (!fam || s.length < 4) return null;
  const nowY = today.getFullYear(), nowM = today.getMonth() + 1;
  const ok = (y: number, m: number | null) => y >= 1985 && (y < nowY || (y === nowY && (m ?? 1) <= nowM));
  let m: RegExpExecArray | null;
  switch (fam) {
    case "rheem": { // letra(s) + MMYY: Q0415A12345 → abril 2015
      m = /^[A-Z]{1,2}(\d{2})(\d{2})/.exec(s);
      if (!m) return null;
      const mo = Number(m[1]), y = 2000 + Number(m[2]);
      return mo >= 1 && mo <= 12 && ok(y, mo) ? { year: y, month: mo } : null;
    }
    case "aosmith": { // desde 2008: YYWW…: 1508A123456 → semana 8 de 2015
      m = /^(\d{2})(\d{2})/.exec(s);
      if (!m) return null;
      const y = 2000 + Number(m[1]), wk = Number(m[2]);
      if (wk < 1 || wk > 53) return null;
      const mo = Math.min(12, Math.floor(((wk - 1) * 7) / 30.44) + 1);
      return ok(y, mo) ? { year: y, month: mo } : null;
    }
    case "bradford": { // letra de año + letra de mes: CA12345678 → enero 2006
      const yi = BW_YEARS.indexOf(s[0]), mi = BW_MONTHS.indexOf(s[1]);
      if (yi < 0 || mi < 0) return null;
      const mo = mi + 1;
      for (let y = 1984 + yi + 40; y >= 1984; y -= 20) if (ok(y, mo)) return { year: y, month: mo };
      return null;
    }
    case "navien": { // …YYMM en las posiciones 5–8 (ej. 7xxx2105xxxx)
      m = /^.{4}(\d{2})(\d{2})/.exec(s);
      if (!m) return null;
      const y = 2000 + Number(m[1]), mo = Number(m[2]);
      return mo >= 1 && mo <= 12 && ok(y, mo) ? { year: y, month: mo } : null;
    }
    default: return null;
  }
}

// Años (con decimales) desde la fabricación
export function heaterAge(made: Made | null, today = new Date()): number | null {
  if (!made) return null;
  const months = (today.getFullYear() - made.year) * 12 + (today.getMonth() + 1 - (made.month ?? 6));
  return Math.max(0, Math.floor(months / 12));
}
