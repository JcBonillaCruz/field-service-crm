import type { SupabaseClient } from "@supabase/supabase-js";
import { round2 } from "@/lib/sales";
import { addDaysIso, weekStartIso } from "@/lib/finance-period";

// =====================================================================
// Paso 10h · Cobros: quién pagó, cuándo, cuánto y cómo (tarjeta en línea, Zelle, cheque, efectivo…).
// Sale de los pagos de facturas (sales_payments). Si fue con tarjeta en línea se muestra lo que de verdad
// entró (con el precio con tarjeta) y la tarifa de Stripe.
// =====================================================================
export type Received = {
  id: string; paid_on: string; created_at: string; amount: number; applied: number; extra: number; fee: number; refunded: number;
  method: string; online: boolean; detail: string | null; invoice_id: string; number: string; customer: string; customer_id: string | null; kind: string;
};

type Row = {
  id: string; amount: number; paid_on: string; mode: string | null; reference: string | null; created_at: string; kind: string; stripe_payment_id: string | null; invoice_id: string;
  invoice: { id: string; number: string; customer_name: string; customer_id: string | null } | { id: string; number: string; customer_name: string; customer_id: string | null }[] | null;
};

export async function loadReceived(sb: SupabaseClient, companyId: string, from: string, to: string): Promise<{ rows: Received[]; ok: boolean }> {
  const all: Row[] = [];
  for (let page = 0; page < 10; page++) {
    const { data, error } = await sb.from("sales_payments")
      .select("id, amount, paid_on, mode, reference, created_at, kind, stripe_payment_id, invoice_id, invoice:sales_docs!sales_payments_invoice_id_fkey(id, number, customer_name, customer_id)")
      .eq("company_id", companyId).in("kind", ["payment", "deposit"]).gte("paid_on", from).lte("paid_on", to)
      .order("paid_on", { ascending: false }).order("created_at", { ascending: false }).range(page * 1000, page * 1000 + 999);
    if (error) return { rows: [], ok: false };
    all.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < 1000) break;
  }
  const ids = all.map((r) => r.stripe_payment_id).filter(Boolean) as string[];
  const sp = new Map<string, { amount: number; card_extra: number; fee: number; refunded: number; last4: string | null }>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await sb.from("stripe_payments").select("id, amount, card_extra, fee, refunded, last4").in("id", ids.slice(i, i + 200));
    for (const x of data ?? []) sp.set(x.id as string, { amount: Number(x.amount), card_extra: Number(x.card_extra), fee: Number(x.fee), refunded: Number(x.refunded), last4: (x.last4 as string) ?? null });
  }
  const rows = all.map((r) => {
    const inv = Array.isArray(r.invoice) ? r.invoice[0] : r.invoice;
    const s = r.stripe_payment_id ? sp.get(r.stripe_payment_id) : undefined;
    const applied = round2(Number(r.amount));
    // Con tarjeta en línea: lo que entró = lo abonado + la diferencia del precio con tarjeta (proporcional si hubo reembolso)
    const keep = s && s.amount > 0 ? Math.max(0, 1 - s.refunded / s.amount) : 1;
    const extra = s ? round2(s.card_extra * keep) : 0;
    return {
      id: r.id, paid_on: r.paid_on, created_at: r.created_at, applied, extra, amount: round2(applied + extra), fee: s ? round2(s.fee) : 0, refunded: s ? round2(s.refunded) : 0,
      method: s ? "Online card" : r.mode || "Other", online: Boolean(s), detail: s?.last4 ? `•••• ${s.last4}` : r.reference,
      invoice_id: r.invoice_id, number: inv?.number ?? "", customer: inv?.customer_name ?? "", customer_id: inv?.customer_id ?? null, kind: r.kind,
    } satisfies Received;
  });
  return { rows, ok: true };
}

export type CollectPeriod = "today" | "week" | "month" | "quarter" | "year";
export type Overview = {
  today: string; weekFrom: string; monthFrom: string;
  totals: { today: number; week: number; month: number; monthCount: number; monthFees: number; monthOnline: number };
  recent: Received[];
  byMethod: { method: string; amount: number; count: number }[];
  pending: { id: string; invoice_id: string; number: string; customer: string; amount: number; how: string; at: string }[];
  overdue: { count: number; amount: number }; open: { count: number; amount: number };
  // Quién no ha pagado: vencidas primero, luego las que vencen antes. "paid" > 0 = pago parcial (pagó una parte, debe el resto)
  // Paso 10i: lo cobrado por periodo (el filtro de la tarjeta "Cobrado") y las últimas 8 semanas (minigráfica)
  periods: Record<CollectPeriod, { total: number; count: number; byMethod: { method: string; amount: number; count: number }[] }>;
  weeks: { from: string; total: number }[];
  owing: { id: string; number: string; customer: string; total: number; paid: number; balance: number; due: string | null; overdue: boolean }[];
  partialCount: number;
  ok: boolean;
};

export async function loadOverview(sb: SupabaseClient, companyId: string, today: string, weekStartsOn: number): Promise<Overview> {
  const monthFrom = `${today.slice(0, 8)}01`;
  const weekFrom = weekStartIso(today, weekStartsOn);
  const yearFrom = `${today.slice(0, 4)}-01-01`, qFrom = addDaysIso(today, -89), w8 = addDaysIso(weekFrom, -49);
  const from = [weekFrom, monthFrom, yearFrom, qFrom, w8].sort()[0];
  // Velocidad 4 (25 dic): cobros, facturas abiertas y avisos de pago van a la vez (antes uno detrás de otro)
  const [{ rows, ok }, { data: inv }, { data: acts }] = await Promise.all([
    loadReceived(sb, companyId, from, today),
    // Facturas abiertas y vencidas
    sb.from("sales_docs").select("id, number, customer_name, total, amount_paid, written_off, due_date, status")
      .eq("company_id", companyId).eq("kind", "invoice").not("status", "in", "(draft,void,paid,written_off)").limit(2000),
    // Avisos "voy a pagar por Zelle / cheque / efectivo" que todavía no se registran
    sb.from("sales_activity").select("id, entity_id, message, created_at").eq("company_id", companyId)
      .ilike("message", "Customer will pay%").gte("created_at", new Date(Date.now() - 45 * 864e5).toISOString()).order("created_at", { ascending: false }).limit(50),
  ]);
  const group = (l: Received[]) => {
    const m = new Map<string, { amount: number; count: number }>();
    for (const r of l) { const v = m.get(r.method) ?? { amount: 0, count: 0 }; v.amount = round2(v.amount + r.amount); v.count++; m.set(r.method, v); }
    return { total: round2(l.reduce((t, r) => t + r.amount, 0)), count: l.length, byMethod: Array.from(m.entries()).map(([method, v]) => ({ method, ...v })).sort((a, b) => b.amount - a.amount) };
  };
  const periods = {
    today: group(rows.filter((r) => r.paid_on === today)), week: group(rows.filter((r) => r.paid_on >= weekFrom)),
    month: group(rows.filter((r) => r.paid_on >= monthFrom)), quarter: group(rows.filter((r) => r.paid_on >= qFrom)), year: group(rows.filter((r) => r.paid_on >= yearFrom)),
  };
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const a = addDaysIso(weekFrom, -7 * (7 - i)), b = addDaysIso(a, 6);
    return { from: a, total: round2(rows.filter((r) => r.paid_on >= a && r.paid_on <= b).reduce((t, r) => t + r.amount, 0)) };
  });
  const sum = (l: Received[]) => round2(l.reduce((t, r) => t + r.amount, 0));
  const month = rows.filter((r) => r.paid_on >= monthFrom);
  const by = new Map<string, { amount: number; count: number }>();
  for (const r of month) { const k = r.method; const v = by.get(k) ?? { amount: 0, count: 0 }; v.amount = round2(v.amount + r.amount); v.count++; by.set(k, v); }

  const openInv = (inv ?? []).map((d) => ({ ...d, bal: round2(Number(d.total) - Number(d.amount_paid) - Number(d.written_off)) })).filter((d) => d.bal > 0.004);
  const overdueInv = openInv.filter((d) => d.due_date && (d.due_date as string) < today);

  const openById = new Map(openInv.map((d) => [d.id as string, d]));
  const seen = new Set<string>();
  const pending = (acts ?? []).filter((a) => { const id = a.entity_id as string; if (seen.has(id) || !openById.has(id)) return false; seen.add(id); return true; }).map((a) => {
    const d = openById.get(a.entity_id as string)!;
    const how = /by (\w+)/.exec(a.message as string)?.[1] ?? "";
    return { id: a.id as string, invoice_id: d.id as string, number: d.number as string, customer: d.customer_name as string, amount: d.bal, how, at: a.created_at as string };
  });

  return {
    today, weekFrom, monthFrom, ok, periods, weeks,
    totals: {
      today: sum(rows.filter((r) => r.paid_on === today)), week: sum(rows.filter((r) => r.paid_on >= weekFrom)), month: sum(month), monthCount: month.length,
      monthFees: round2(month.reduce((t, r) => t + r.fee, 0)), monthOnline: sum(month.filter((r) => r.online)),
    },
    recent: rows.slice(0, 6),
    byMethod: Array.from(by.entries()).map(([method, v]) => ({ method, ...v })).sort((a, b) => b.amount - a.amount),
    pending,
    owing: openInv.map((d) => ({ id: d.id as string, number: d.number as string, customer: d.customer_name as string, total: round2(Number(d.total)), paid: round2(Number(d.amount_paid)),
      balance: d.bal, due: (d.due_date as string) ?? null, overdue: Boolean(d.due_date && (d.due_date as string) < today) }))
      .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.due ?? "9999").localeCompare(b.due ?? "9999")).slice(0, 12),
    partialCount: openInv.filter((d) => Number(d.amount_paid) > 0).length,
    overdue: { count: overdueInv.length, amount: round2(overdueInv.reduce((t, d) => t + d.bal, 0)) },
    open: { count: openInv.length, amount: round2(openInv.reduce((t, d) => t + d.bal, 0)) },
  };
}

export const yesterdayOf = (day: string) => addDaysIso(day, -1);
