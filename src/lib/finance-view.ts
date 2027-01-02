// =====================================================================
// 2 ene 2027 · Inicio › Finanzas: un solo periodo para toda la pantalla (tarjetas, curvas, anillos y barras).
// Con lo que ya se bajó de la base se calcula cualquier mes, trimestre, año o los últimos 12 meses.
// =====================================================================
import { bucketsOf, sumBy, type DashboardData, type Range } from "@/lib/dashboard-data";
import type { MobileStats } from "@/lib/dashboard-server";

export type FinSel = { period: "last12" | "month" | "quarter" | "year"; from: string; to: string };
// Lo mismo que MobileStats, pero del periodo escogido. Lo que te deben y lo que debes siempre es al día de hoy.
export type PeriodStats = MobileStats & { label: string; gran: "day" | "month"; starts: Date[]; upto: number };

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Doce meses completos, contando el actual (antes salía dos veces el mismo mes, en los extremos)
export function last12(today: string): FinSel {
  const [y, m] = today.split("-").map(Number);
  return { period: "last12", from: iso(new Date(y, m - 12, 1)), to: iso(new Date(y, m, 0)) };
}
export const selRange = (s: FinSel): Range => ({ start: new Date(`${s.from}T00:00:00`), end: new Date(`${s.to}T23:59:59.999`), gran: s.period === "month" ? "day" : "month" });

export function statsIn(data: DashboardData, base: MobileStats, s: FinSel, label: string, now = new Date()): PeriodStats {
  const r = selRange(s), bs = bucketsOf(r);
  const inside = <T extends { date: string }>(a: T[]) => a.filter((x) => x.date >= s.from && x.date <= s.to);
  const add = (a: { amount: number }[]) => a.reduce((t, x) => t + x.amount, 0);
  const pays = inside(data.payments), exps = inside(data.expenses), invs = inside(data.invoices), quotes = inside(data.quotes ?? []);
  const cats = new Map<string, number>();
  exps.forEach((x) => cats.set(x.category, (cats.get(x.category) ?? 0) + x.amount));
  const received = add(pays), invoiced = add(invs);
  return {
    ...base, label, gran: r.gran, starts: bs.map((b) => b.start), upto: Math.max(0, bs.reduce((k, b, i) => (b.start <= now ? i : k), 0)),
    months: bs.map((b) => b.label), income: sumBy(data.invoices, bs, r), receipts: sumBy(data.payments, bs, r), expenses: sumBy(data.expenses, bs, r),
    ytdReceived: received, ytdExpenses: add(exps), ytdInvoiced: invoiced, revenue12: received, receipts12: received, income12: invoiced,
    invoiceReceipts12: add(pays.filter((p) => !p.manual)),
    expenseByCat: Array.from(cats.entries()).sort((a, b) => b[1] - a[1]),
    recentPayments: pays.slice(0, 25).map((p) => ({ date: p.date, amount: p.amount, number: p.number ?? "", customer: p.customer ?? "", mode: p.mode ?? null })),
    recentExpenses: exps.slice(0, 25).map((e) => ({ date: e.date, amount: e.amount, category: e.category, vendor: e.vendor ?? null })),
    quoteStats: { ...base.quoteStats, sent: quotes.filter((q) => q.status !== "draft").length, accepted: quotes.filter((q) => ["accepted", "invoiced", "paid"].includes(q.status)).length, declined: quotes.filter((q) => q.status === "declined").length },
  };
}
