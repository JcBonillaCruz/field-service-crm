import type { Deduction } from "@/lib/deductions";

// =====================================================================
// Paso N.1a · La cuenta del pago: bruto − descuentos − daños = neto (lo que recibe).
// Un solo lugar hace la cuenta: la pantalla, "Marcar todos", el PDF, la exportación y las pruebas usan esto.
// La base de datos revisa que la suma cuadre al centavo antes de guardar (payroll_pay).
// =====================================================================
export type PayItem = { code: string; name: string; kind: "percent" | "fixed"; rate: number; amount: number };
export type DamageLine = { name: string; amount: number };
// Lo que toca pagar ahora a una persona
export type Due = { gross: number; items: PayItem[]; withheld: number; damageLines: DamageLine[]; damages: number; net: number };
type Paid = { gross?: number | null; amount: number; damages?: number | null; deductions?: PayItem[] | null; damage_lines?: DamageLine[] | null };

const cents = (v: number) => Math.round((Number(v) || 0) * 100 + (v >= 0 ? 1e-6 : -1e-6));
export const money2 = (v: number) => cents(v) / 100;
const sum = (l: number[]) => money2(l.reduce((a, v) => a + v, 0));
export const EMPTY_DUE: Due = { gross: 0, items: [], withheld: 0, damageLines: [], damages: 0, net: 0 };

// Qué es cada descuento. Los guardados antes de N.1a no tienen código: se reconocen por su nombre.
export function dedCode(d: { code?: string | null; name: string }): string {
  if (d.code) return d.code;
  const n = d.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /segur\w* social|social security|\bss\b/.test(n) ? "ss" : /medicare/.test(n) ? "medicare" : /federal/.test(n) ? "federal" : /estatal|state/.test(n) ? "state" : "other";
}
const keyOf = (d: { code?: string | null; name: string }) => `${dedCode(d)}|${d.name.trim().toLowerCase()}`;
export const grossOf = (p: Paid) => Number(p.gross ?? p.amount) || 0; // pagos viejos: el monto era el bruto

// calculated = bruto de todo el periodo · paid = pagos ya hechos de ese periodo
export function dueFor(o: { calculated: number; deductions: Deduction[]; charges: DamageLine[]; paid: Paid[] }): Due {
  const covered = sum(o.paid.map(grossOf));
  const gross = money2(Math.max(0, o.calculated - covered));
  if (gross <= 0) return EMPTY_DUE;
  const before = new Map<string, number>();
  for (const p of o.paid) for (const d of p.deductions ?? []) before.set(keyOf(d), (before.get(keyOf(d)) ?? 0) + Number(d.amount));
  let left = gross;
  const items: PayItem[] = [];
  for (const d of o.deductions) {
    const rate = Number(d.amount) || 0, was = before.get(keyOf(d)) ?? 0;
    let v: number;
    if (d.kind === "fixed") v = money2(Math.max(0, rate - was));         // cantidad fija: una vez por periodo
    else {
      v = money2((gross * rate) / 100);
      const rest = money2((o.calculated * rate) / 100 - was);            // pago parcial: lo que falta, sin perder un centavo
      if (Math.abs(rest - v) <= 0.03) v = Math.max(0, rest);
    }
    v = Math.min(v, left);                                               // nunca se descuenta más de lo que ganó
    if (v <= 0) continue;
    left = money2(left - v);
    items.push({ code: dedCode(d), name: d.name, kind: d.kind, rate, amount: v });
  }
  let skip = sum(o.paid.map((p) => Number(p.damages) || 0));
  const damageLines: DamageLine[] = [];
  for (const c of o.charges) {
    const used = Math.min(skip, c.amount); skip = money2(skip - used);
    const v = Math.min(money2(c.amount - used), left);
    if (v <= 0) continue;
    left = money2(left - v); damageLines.push({ name: c.name, amount: v });
  }
  return { gross, items, withheld: sum(items.map((i) => i.amount)), damageLines, damages: sum(damageLines.map((i) => i.amount)), net: left };
}

// Pago parcial: se entrega menos del neto. Bruto, descuentos y daños van en la misma proporción.
export function partOf(due: Due, net: number): Due {
  const pay = money2(net);
  if (pay >= due.net || due.net <= 0) return due;
  const r = pay / due.net;
  const items = due.items.map((i) => ({ ...i, amount: money2(i.amount * r) })).filter((i) => i.amount > 0);
  const damageLines = due.damageLines.map((i) => ({ ...i, amount: money2(i.amount * r) })).filter((i) => i.amount > 0);
  const withheld = sum(items.map((i) => i.amount)), damages = sum(damageLines.map((i) => i.amount));
  return { gross: money2(pay + withheld + damages), items, withheld, damageLines, damages, net: pay };
}
