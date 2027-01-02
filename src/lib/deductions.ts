// =====================================================================
// Paso 7.6b · Descuentos de nómina de cada empleado (Seguro Social, Medicare, retención…).
// Los subcontratistas no llevan descuentos: ellos declaran sus impuestos (W-9 / 1099).
// Los porcentajes los pone el dueño; BrightPro no calcula impuestos por su cuenta.
// =====================================================================
export type Deduction = { code?: string | null; name: string; kind: "percent" | "fixed"; amount: number };
export type DeductionMap = Record<string, Deduction[]>;
const r2 = (v: number) => Math.round(v * 100) / 100;
export const dedAmount = (d: Deduction, gross: number) => r2(d.kind === "percent" ? (gross * (Number(d.amount) || 0)) / 100 : Number(d.amount) || 0);
export function dedTotal(list: Deduction[] | undefined, gross: number) {
  const total = r2((list ?? []).reduce((a, d) => a + dedAmount(d, gross), 0));
  return { total, net: r2(Math.max(0, gross - total)) };
}
// Atajos comunes en EE. UU. (el dueño los cambia o los quita)
export const DED_PRESETS: { key: string; kind: "percent" | "fixed"; amount: number }[] = [
  { key: "ss", kind: "percent", amount: 6.2 },
  { key: "medicare", kind: "percent", amount: 1.45 },
  { key: "federal", kind: "percent", amount: 0 },
  { key: "other", kind: "fixed", amount: 0 },
];
