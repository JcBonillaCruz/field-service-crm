import type { Deduction } from "@/lib/deductions";

// =====================================================================
// Paso N.1a · La cuenta del pago: bruto − descuentos − daños = neto (lo que recibe).
// Un solo lugar hace la cuenta: la pantalla, "Marcar todos", el PDF, la exportación y las pruebas usan esto.
// La base de datos revisa que la suma cuadre al centavo antes de guardar (payroll_pay).
// =====================================================================
export type PayItem = { code: string; name: string; kind: "percent" | "fixed"; rate: number; amount: number };
export type DamageLine = { name: string; amount: number };
// Lo que toca pagar ahora a una persona
// employerItems = parte de la empresa (impuestos y beneficios): se suma al costo, nunca se le quita a la persona (Paso N.1b)
export type Due = { gross: number; items: PayItem[]; withheld: number; damageLines: DamageLine[]; damages: number; net: number; employerItems: PayItem[]; employer: number; capped?: boolean };
type Paid = { gross?: number | null; amount: number; damages?: number | null; deductions?: PayItem[] | null; damage_lines?: DamageLine[] | null; employer_items?: PayItem[] | null; bonus?: number | null; kind?: string | null };
// Tope anual del Seguro Social: cap = tope del año en que se paga · ytd = bruto ya pagado en ese año
export type SsCap = { cap: number; ytd: number };

const cents = (v: number) => Math.round((Number(v) || 0) * 100 + (v >= 0 ? 1e-6 : -1e-6));
export const money2 = (v: number) => cents(v) / 100;
const sum = (l: number[]) => money2(l.reduce((a, v) => a + v, 0));
export const EMPTY_DUE: Due = { gross: 0, items: [], withheld: 0, damageLines: [], damages: 0, net: 0, employerItems: [], employer: 0 };

// Qué es cada descuento. Los guardados antes de N.1a no tienen código: se reconocen por su nombre.
export function dedCode(d: { code?: string | null; name: string }): string {
  if (d.code) return d.code;
  const n = d.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /segur\w* social|social security|\bss\b/.test(n) ? "ss" : /medicare/.test(n) ? "medicare" : /federal/.test(n) ? "federal" : /estatal|state/.test(n) ? "state" : "other";
}
const keyOf = (d: { code?: string | null; name: string }) => `${dedCode(d)}|${d.name.trim().toLowerCase()}`;
export const grossOf = (p: Paid) => Number(p.gross ?? p.amount) || 0; // pagos viejos: el monto era el bruto

// Lo que le toca a un descuento (o a la parte de la empresa) sobre este bruto
function share(x: { code: string; kind: "percent" | "fixed"; rate: number; was: number; gross: number; whole: number; ss?: SsCap | null }) {
  if (x.kind === "fixed") return money2(Math.max(0, x.rate - x.was));             // cantidad fija: una vez por periodo
  const room = x.code === "ss" && x.ss ? Math.max(0, x.ss.cap - x.ss.ytd) : Infinity;
  const v = money2((Math.min(x.gross, room) * x.rate) / 100);
  if (x.gross <= room) {
    const rest = money2((x.whole * x.rate) / 100 - x.was);                        // pago parcial: lo que falta, sin perder un centavo
    if (Math.abs(rest - v) <= 0.03) return Math.max(0, rest);
  }
  return v;
}

// calculated = bruto de todo el periodo · paid = pagos ya hechos de ese periodo · bonus = bono nuevo
// percentOnly: fuera de calendario y solo bono — las cantidades fijas ($) se quitan en la nómina regular
export function dueFor(o: { calculated: number; deductions: Deduction[]; charges: DamageLine[]; paid: Paid[]; bonus?: number; percentOnly?: boolean; ss?: SsCap | null }): Due {
  const paid = o.paid.filter((p) => p.kind !== "bonus"); // los "solo bono" son aparte del periodo
  const covered = sum(paid.map(grossOf));
  const whole = money2(o.calculated + sum(paid.map((p) => Number(p.bonus) || 0)) + (Number(o.bonus) || 0));
  const gross = money2(Math.max(0, whole - covered));
  if (gross <= 0) return EMPTY_DUE;
  const before = new Map<string, number>(), beforeEr = new Map<string, number>();
  const add = (m: Map<string, number>, d: PayItem) => m.set(keyOf(d), (m.get(keyOf(d)) ?? 0) + Number(d.amount));
  for (const p of paid) { (p.deductions ?? []).forEach((d) => add(before, d)); (p.employer_items ?? []).forEach((d) => add(beforeEr, d)); }
  let left = gross;
  const items: PayItem[] = [], employerItems: PayItem[] = [];
  const capped = Boolean(o.ss && o.ss.ytd + gross > o.ss.cap && o.deductions.some((d) => dedCode(d) === "ss"));
  for (const d of o.deductions) {
    const code = dedCode(d), rate = Number(d.amount) || 0, er = Number(d.employer_amount) || 0, erKind = d.employer_kind === "fixed" ? "fixed" as const : "percent" as const;
    if (er > 0 && !(o.percentOnly && erKind === "fixed")) {
      const v = share({ code, kind: erKind, rate: er, was: beforeEr.get(keyOf(d)) ?? 0, gross, whole, ss: o.ss });
      if (v > 0) employerItems.push({ code, name: d.name, kind: erKind, rate: er, amount: v });
    }
    if (o.percentOnly && d.kind === "fixed") continue;
    const v = Math.min(share({ code, kind: d.kind, rate, was: before.get(keyOf(d)) ?? 0, gross, whole, ss: o.ss }), left); // nunca se descuenta más de lo que ganó
    if (v <= 0) continue;
    left = money2(left - v);
    items.push({ code, name: d.name, kind: d.kind, rate, amount: v });
  }
  let skip = sum(paid.map((p) => Number(p.damages) || 0));
  const damageLines: DamageLine[] = [];
  for (const c of o.charges) {
    const used = Math.min(skip, c.amount); skip = money2(skip - used);
    const v = Math.min(money2(c.amount - used), left);
    if (v <= 0) continue;
    left = money2(left - v); damageLines.push({ name: c.name, amount: v });
  }
  return { gross, items, withheld: sum(items.map((i) => i.amount)), damageLines, damages: sum(damageLines.map((i) => i.amount)), net: left, employerItems, employer: sum(employerItems.map((i) => i.amount)), capped };
}

// Pago parcial: se entrega menos del neto. Bruto, descuentos y daños van en la misma proporción.
export function partOf(due: Due, net: number): Due {
  const pay = money2(net);
  if (pay >= due.net || due.net <= 0) return due;
  const r = pay / due.net;
  const items = due.items.map((i) => ({ ...i, amount: money2(i.amount * r) })).filter((i) => i.amount > 0);
  const damageLines = due.damageLines.map((i) => ({ ...i, amount: money2(i.amount * r) })).filter((i) => i.amount > 0);
  const employerItems = due.employerItems.map((i) => ({ ...i, amount: money2(i.amount * r) })).filter((i) => i.amount > 0);
  const withheld = sum(items.map((i) => i.amount)), damages = sum(damageLines.map((i) => i.amount));
  return { gross: money2(pay + withheld + damages), items, withheld, damageLines, damages, net: pay, employerItems, employer: sum(employerItems.map((i) => i.amount)), capped: due.capped };
}
// Lo que le cuesta a la compañía: bruto − daños cobrados + parte de la empresa
export const costOf = (d: Pick<Due, "gross" | "damages" | "employer">) => money2(d.gross - d.damages + d.employer);
