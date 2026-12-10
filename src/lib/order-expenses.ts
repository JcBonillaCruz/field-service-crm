// Paso C.10b · Gastos ligados a una orden del taller (o a un proyecto): mismas filas de Gastos de la compañía
export type OrderExp = { id: string; expense_date: string; vendor: string; amount: number; cost_type: string; payment_mode: string; notes: string; receipt_path: string | null; scanned_at: string | null };
export const ORDER_EXP_COLS = "id, expense_date, vendor, amount, cost_type, payment_mode, notes, receipt_path, scanned_at";
export const normalizeOrderExp = (r: Record<string, unknown>): OrderExp => ({
  id: String(r.id), expense_date: String(r.expense_date ?? "").slice(0, 10), vendor: String(r.vendor ?? ""), amount: Number(r.amount) || 0,
  cost_type: String(r.cost_type ?? "material"), payment_mode: String(r.payment_mode ?? ""), notes: String(r.notes ?? ""),
  receipt_path: r.receipt_path ? String(r.receipt_path) : null, scanned_at: r.scanned_at ? String(r.scanned_at) : null,
});

// Paso C.10h · ¿Ya está anotado este mismo recibo? Mismo No. de recibo, o misma fecha + monto + tienda → no se deja crear otra vez
import type { SupabaseClient } from "@supabase/supabase-js";
const norm = (v: string | null | undefined) => (v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
export async function findDuplicateExpense(sb: SupabaseClient, companyId: string, x: { date: string; amount: number; vendor?: string | null; reference?: string | null }) {
  const ref = (x.reference ?? "").replace(/[^A-Za-z0-9-]/g, "");
  let q = sb.from("expenses").select("id, vendor, amount, expense_date, reference").eq("company_id", companyId);
  q = ref.length >= 4 ? q.or(`reference.eq.${ref},and(expense_date.eq.${x.date},amount.eq.${x.amount})`) : q.eq("expense_date", x.date).eq("amount", x.amount);
  const { data } = await q.limit(10);
  const rows = (data ?? []) as { id: string; vendor: string | null; amount: number; expense_date: string; reference: string | null }[];
  return rows.find((r) => (ref.length >= 4 && r.reference === ref) || !x.vendor || !r.vendor || norm(r.vendor) === norm(x.vendor)) ?? null;
}
