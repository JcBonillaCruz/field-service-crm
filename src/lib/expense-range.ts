// Rangos de fechas de Expenses. Se usan igual en el servidor (para filtrar en Supabase con gte/lte)
// y en el navegador (para armar el enlace con la fecha local de quien usa la app).
export type RangeKey = "month" | "last" | "3m" | "6m" | "year" | "lasty" | "all" | "custom";
export const RANGES: { key: RangeKey; label: string }[] = [
  { key: "year", label: "This year" }, // Paso F.5: Gastos y Entradas abren en el año completo (enero a diciembre)
  { key: "lasty", label: "Last year" },
  { key: "month", label: "This month" },
  { key: "last", label: "Last month" },
  { key: "3m", label: "Last 3 months" },
  { key: "6m", label: "Last 6 months" },
  { key: "all", label: "All time" },
  { key: "custom", label: "Custom" },
];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => { const t = new Date(y, m, d); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
const isDate = (v?: string | null) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

// "Hoy" en la zona horaria indicada (en el servidor usamos la del visitante que manda Vercel)
export function todayIn(timeZone?: string | null) {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: timeZone || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
  catch { const d = new Date(); return iso(d.getFullYear(), d.getMonth(), d.getDate()); }
}

export function resolveRange(key: string | undefined, today: string, from?: string, to?: string): { key: RangeKey; from: string; to: string; label: string } {
  const [y, m] = today.split("-").map(Number); const mi = m - 1;
  const k = (RANGES.some((r) => r.key === key) ? key : "year") as RangeKey;
  if (k === "custom" && isDate(from) && isDate(to)) {
    const [a, b] = from! <= to! ? [from!, to!] : [to!, from!];
    return { key: k, from: a, to: b, label: a === b ? short(a) : `${short(a)} – ${short(b)}` };
  }
  const endOfMonth = iso(y, mi + 1, 0);
  if (k === "last") return { key: k, from: iso(y, mi - 1, 1), to: iso(y, mi, 0), label: "Last month" };
  if (k === "3m") return { key: k, from: iso(y, mi - 2, 1), to: endOfMonth, label: "Last 3 months" };
  if (k === "6m") return { key: k, from: iso(y, mi - 5, 1), to: endOfMonth, label: "Last 6 months" };
  if (k === "month") return { key: k, from: iso(y, mi, 1), to: endOfMonth, label: "This month" };
  if (k === "lasty") return { key: k, from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, label: "Last year" };
  if (k === "all") return { key: k, from: "2000-01-01", to: `${y + 1}-12-31`, label: "All time" };
  return { key: "year", from: `${y}-01-01`, to: `${y}-12-31`, label: "This year" };
}

export function short(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
