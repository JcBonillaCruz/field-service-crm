// Paso C.10b · Gastos ligados a una orden del taller (o a un proyecto): mismas filas de Gastos de la compañía
export type OrderExp = { id: string; expense_date: string; vendor: string; amount: number; cost_type: string; payment_mode: string; notes: string; receipt_path: string | null; scanned_at: string | null };
export const ORDER_EXP_COLS = "id, expense_date, vendor, amount, cost_type, payment_mode, notes, receipt_path, scanned_at";
export const normalizeOrderExp = (r: Record<string, unknown>): OrderExp => ({
  id: String(r.id), expense_date: String(r.expense_date ?? "").slice(0, 10), vendor: String(r.vendor ?? ""), amount: Number(r.amount) || 0,
  cost_type: String(r.cost_type ?? "material"), payment_mode: String(r.payment_mode ?? ""), notes: String(r.notes ?? ""),
  receipt_path: r.receipt_path ? String(r.receipt_path) : null, scanned_at: r.scanned_at ? String(r.scanned_at) : null,
});
