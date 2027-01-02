// =====================================================================
// Paso 7.6b · Descuentos de nómina de cada empleado (Seguro Social, Medicare, retención…).
// Los subcontratistas no llevan descuentos: ellos declaran sus impuestos (W-9 / 1099).
// Los porcentajes los pone el dueño; BrightPro no calcula impuestos por su cuenta.
// =====================================================================
export type Deduction = { code?: string | null; name: string; kind: "percent" | "fixed"; amount: number; employer_kind?: "percent" | "fixed"; employer_amount?: number };
export type DeductionMap = Record<string, Deduction[]>;
