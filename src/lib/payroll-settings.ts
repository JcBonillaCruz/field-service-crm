import type { SupabaseClient } from "@supabase/supabase-js";
import { FinPeriod, addDaysIso, daysBetweenIso, weekStartIso } from "@/lib/finance-period";
import type { DamageLine, PayItem } from "@/lib/payroll-net";

// =====================================================================
// Paso N.1b · Configuración de nómina, calendario de pago y lo pagado en el año.
// Tope del Seguro Social: https://www.ssa.gov/oact/cola/cbb.html (revisado el 1 ene 2027). Se usa el del año en que se paga.
// =====================================================================
export type PayFrequency = "week" | "2weeks" | "month";
export type PayrollSettings = {
  saved: boolean; frequency: PayFrequency; first_pay_date: string | null; ot_after: number; ot_mult: number;
  ss_employee: number; ss_employer: number; medicare_employee: number; medicare_employer: number; ss_caps: Record<string, number>;
};
export const SS_CAPS: Record<string, number> = { "2026": 184500, "2027": 192300 };
export const DEFAULT_SETTINGS: PayrollSettings = { saved: false, frequency: "week", first_pay_date: null, ot_after: 40, ot_mult: 1.5, ss_employee: 6.2, ss_employer: 6.2, medicare_employee: 1.45, medicare_employer: 1.45, ss_caps: SS_CAPS };

export async function loadPayrollSettings(sb: SupabaseClient, companyId: string): Promise<PayrollSettings> {
  const { data } = await sb.from("payroll_settings").select("*").eq("company_id", companyId).maybeSingle();
  if (!data) return DEFAULT_SETTINGS;
  const n = (k: string) => Number(data[k]);
  return { saved: true, frequency: data.frequency, first_pay_date: data.first_pay_date, ot_after: n("ot_after"), ot_mult: n("ot_mult"), ss_employee: n("ss_employee"), ss_employer: n("ss_employer"),
    medicare_employee: n("medicare_employee"), medicare_employer: n("medicare_employer"),
    ss_caps: { ...SS_CAPS, ...Object.fromEntries(Object.entries((data.ss_caps ?? {}) as Record<string, unknown>).map(([k, v]) => [k, Number(v) || 0])) } };
}
// Año sin tope guardado todavía: vale el último conocido (nunca baja de un año a otro)
export function capFor(s: PayrollSettings, year: number): number {
  const k = Object.keys(s.ss_caps).filter((y) => Number(y) <= year).sort().pop();
  return k ? s.ss_caps[k] : 0;
}

// ---------- Calendario ----------
const addMonthsIso = (day: string, k: number) => {
  const [y, m, d] = day.split("-").map(Number), last = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + k, Math.min(d, last))).toISOString().slice(0, 10);
};
// El día de pago número k contando desde el primero
export function payDayAt(s: Pick<PayrollSettings, "frequency">, first: string, k: number) {
  return s.frequency === "month" ? addMonthsIso(first, k) : addDaysIso(first, k * (s.frequency === "week" ? 7 : 14));
}
// El primer día de pago que no ha pasado
export function nextPayDay(s: Pick<PayrollSettings, "frequency" | "first_pay_date">, today: string): string | null {
  const first = s.first_pay_date;
  if (!first) return null;
  if (first >= today) return first;
  let k = s.frequency === "month" ? (Number(today.slice(0, 4)) - Number(first.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(first.slice(5, 7)) : Math.floor(daysBetweenIso(first, today) / (s.frequency === "week" ? 7 : 14));
  while (payDayAt(s, first, k) < today) k++;
  return payDayAt(s, first, k);
}
// Qué periodo se paga ese día: la última semana (o dos) ya terminada, o el mes
export function periodOf(frequency: PayFrequency, payDay: string, weekStartsOn: number): { from: string; to: string; period: FinPeriod } {
  if (frequency === "month") {
    const [y, m, d] = payDay.split("-").map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate(), back = d >= 25 || d === last ? 0 : 1; // a fin de mes se paga ese mismo mes
    return { from: new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 10), to: new Date(Date.UTC(y, m - back, 0)).toISOString().slice(0, 10), period: "month" };
  }
  const to = addDaysIso(weekStartIso(payDay, weekStartsOn), -1);
  return { from: addDaysIso(to, frequency === "week" ? -6 : -13), to, period: frequency };
}

// ---------- El año ----------
export type PayRun = {
  key: string; run_id: string | null; kind: "regular" | "off" | "bonus"; from: string; to: string; paid_on: string; mode: string | null; people: number;
  gross: number; withheld: number; damages: number; employer: number; net: number; subs: number; cost: number; partial: boolean; who: { u: string; net: number }[];
};
export type PayPerson = { user_id: string; name: string; worker_type: string; gross: number; wages: number | null; withheld: number; damages: number; net: number; last_on: string };
export type PayYear = { year: number; totals: { gross: number; withheld: number; damages: number; employer: number; net: number; subs: number; cost: number }; people: PayPerson[]; runs: PayRun[]; years: number[] };
export async function loadPayrollYear(sb: SupabaseClient, companyId: string, year: number): Promise<PayYear | null> {
  const { data, error } = await sb.rpc("payroll_year", { p_company: companyId, p_year: year });
  return error ? null : (data as PayYear);
}

// ---------- Los pagos guardados, tal como se pagaron (recibos, detalle y reportes) ----------
export type PayDetail = { reg?: number; ot?: number; rate?: number; otRate?: number; how?: string; lines?: { label: string; qty: number; rate: number | null; amount: number }[] };
export type SavedPay = {
  id: string; user_id: string; person_name: string; worker_type: string; period_from: string; period_to: string; paid_on: string; payment_mode: string | null; reference: string | null; notes: string | null;
  pay_type: string | null; rate: number | null; hours: number; overtime_hours: number; jobs: number; calculated: number; amount: number; gross: number | null; withheld: number; damages: number;
  deductions: PayItem[]; damage_lines: DamageLine[]; employer: number; employer_items: PayItem[]; bonus: number; kind: "regular" | "off" | "bonus"; run_id: string | null; detail: PayDetail; created_at: string; created_by_name: string | null;
  expenses?: { expense_date: string | null; amount: number | null; payment_mode: string | null } | null;
};
type PayFilter = { run?: string; ids?: string[]; user?: string; from?: string; to?: string };
// key de una nómina: el id, o "p_desde_hasta_pagado" para los pagos sueltos de antes
export async function loadSavedPays(sb: SupabaseClient, companyId: string, f: PayFilter): Promise<SavedPay[]> {
  const out: SavedPay[] = [];
  for (let i = 0; i < 20; i++) {
    let q = sb.from("payroll_payments").select("*, expenses(expense_date, amount, payment_mode)").eq("company_id", companyId);
    if (f.run?.startsWith("p_")) { const [, a, b, on] = f.run.split("_"); q = q.is("run_id", null).eq("period_from", a).eq("period_to", b).gte("paid_on", addDaysIso(on, -366)).lte("paid_on", addDaysIso(on, 366)); }
    else if (f.run) q = q.eq("run_id", f.run);
    if (f.ids) q = q.in("id", f.ids);
    if (f.user) q = q.eq("user_id", f.user);
    if (f.from) q = q.gte("paid_on", f.from);
    if (f.to) q = q.lte("paid_on", f.to);
    const r = await q.order("paid_on").order("created_at").order("id").range(i * 1000, i * 1000 + 999);
    if (r.error) throw r.error;
    out.push(...((r.data ?? []) as unknown as SavedPay[]));
    if ((r.data ?? []).length < 1000) break;
  }
  const num = (v: unknown) => Number(v) || 0;
  const list = out.map((p) => ({ ...p, paid_on: p.expenses?.expense_date ?? p.paid_on, payment_mode: p.expenses?.payment_mode ?? p.payment_mode, amount: p.gross == null ? num(p.expenses?.amount ?? p.amount) : num(p.amount), gross: p.gross == null ? null : num(p.gross),
    withheld: num(p.withheld), damages: num(p.damages), employer: num(p.employer), bonus: num(p.bonus), hours: num(p.hours), overtime_hours: num(p.overtime_hours), calculated: num(p.calculated) }));
  const on = f.run?.startsWith("p_") ? f.run.split("_")[3] : null;
  return on ? list.filter((p) => p.paid_on === on) : list;
}
export const grossPaid = (p: Pick<SavedPay, "gross" | "amount">) => p.gross ?? p.amount;
