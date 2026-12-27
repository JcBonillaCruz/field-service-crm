import type { SupabaseClient } from "@supabase/supabase-js";
import type { DashboardData } from "@/lib/dashboard-data";
import type { Financed } from "@/lib/financing";
import type { RepDoc, RepExpense, RepIncome, RepPayment } from "@/lib/company-report";
import { type AlertRows, type HomeAlert, type RevenueData, buildAlerts, buildRevenue, loadHomeAlerts } from "@/lib/home-dashboard";
import { type MonthCard, loadMonthCard, monthCard } from "@/lib/company-report-server";
import { loadDashboard } from "@/lib/dashboard-server";
import { finRange } from "@/lib/finance-period";

// =====================================================================
// Paso V.9 (26 dic) · Inicio en UNA llamada (home_page): avisos, ingresos y el mes en curso.
// Antes eran unas 20 consultas y viajaba todo el historial de dinero. Los permisos son los de cada persona (security invoker).
// Sin el SQL, o si la llamada falla, se usa el camino de antes: la pantalla nunca se queda vacía por esto.
// =====================================================================
type Money = Pick<DashboardData, "invoices" | "payments" | "expenses"> & {
  open: DashboardData["openInvoices"]; rep_payments: RepPayment[]; rep_docs: RepDoc[]; rep_income: RepIncome[]; rep_expenses: RepExpense[];
  rep_finpays: { expense_id: string; purchase_id: string }[]; financing: Financed[] | null;
};
export type HomeData = { alerts: HomeAlert[]; revenue: RevenueData | null; month: MonthCard | null };

export async function loadHome(supabase: SupabaseClient, companyId: string, o: { finance: boolean; quotes: boolean; weekStartsOn: number; today: string }): Promise<HomeData> {
  const from = finRange("month", finRange("month", o.today, o.weekStartsOn, o.today).prev, o.weekStartsOn, o.today).from;
  const { data, error } = await supabase.rpc("home_page", { p_company: companyId, p_finance: o.finance, p_inventory: true, p_quotes: o.quotes, p_today: o.today, p_from: from });
  if (error || !data) return before(supabase, companyId, o);
  const d = data as AlertRows & { money: Money | null };
  const m = o.finance ? d.money : null;
  if (!m) return { alerts: buildAlerts(d, o.today), revenue: null, month: null };
  const purchases = m.financing ?? [];
  const nameOf = new Map(purchases.map((f) => [f.id, f.name]));
  const financing: Record<string, string> = {};
  for (const p of m.rep_finpays) financing[p.expense_id] = nameOf.get(p.purchase_id) ?? "Financed purchase";
  const [y, mo, day] = o.today.split("-").map(Number); // el "hoy" de la compañía, no el del servidor
  return {
    alerts: buildAlerts(d, o.today),
    revenue: buildRevenue({ invoices: m.invoices, payments: m.payments, expenses: m.expenses, openInvoices: m.open }, o.weekStartsOn, new Date(y, mo - 1, day)),
    month: monthCard({ payments: m.rep_payments, docs: m.rep_docs, income: m.rep_income, expenses: m.rep_expenses, financing }, purchases, o.weekStartsOn, o.today),
  };
}

async function before(supabase: SupabaseClient, companyId: string, o: { finance: boolean; quotes: boolean; weekStartsOn: number; today: string }): Promise<HomeData> {
  const [alerts, dash, month] = await Promise.all([
    loadHomeAlerts(supabase, companyId, { finances: o.finance, inventory: true, quotes: o.quotes, today: o.today }).catch(() => []),
    o.finance ? loadDashboard(supabase, companyId).catch(() => null) : null,
    o.finance ? loadMonthCard(supabase, companyId, o.weekStartsOn, o.today).catch(() => null) : null,
  ]);
  return { alerts, revenue: dash ? buildRevenue(dash.data, o.weekStartsOn) : null, month };
}
