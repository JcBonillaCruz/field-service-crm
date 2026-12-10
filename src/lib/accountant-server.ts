import type { SupabaseClient } from "@supabase/supabase-js";
import { vendorKey } from "@/lib/vendor-key";

// =====================================================================
// Paso 10.5 · Reporte para el contador: todo lo que entró y salió en un periodo, con sus recibos.
//  - Gastos (con proveedor, categoría, forma de pago, tarjeta, impuesto, trabajo/cliente, recibo y hora en que se anotó o escaneó)
//  - Cobros de facturas (efectivo, cheque, Zelle, tarjeta en línea…) y Entradas de dinero
// Lo arma el servidor con la sesión del usuario (respeta RLS). Hasta 10,000 renglones por tipo.
// =====================================================================
export type AccExpense = { id: string; date: string; at: string; rtime: string | null; rname: string | null; vendor: string; vkey: string; category: string; costType: string | null; mode: string | null; card: string | null;
  tax: number; amount: number; ref: string | null; notes: string | null; receipt: string | null; scanned: boolean; job: string | null; customer: string | null; by: string | null; cid: string | null };
export type AccIncome = { id: string; date: string; at: string; kind: "payment" | "other"; who: string; what: string; mode: string | null; ref: string | null; amount: number; doc: string | null; cid: string | null };
export type AccData = { expenses: AccExpense[]; income: AccIncome[]; capped: boolean };

async function pageAll<T>(q: (a: number, b: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>, max = 10000) {
  const out: T[] = [];
  for (let a = 0; a < max; a += 1000) {
    const { data, error } = await q(a, a + 999);
    if (error) break;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return { rows: out, capped: false };
  }
  return { rows: out, capped: out.length >= max };
}

export async function loadAccountant(sb: SupabaseClient, companyId: string, from: string, to: string): Promise<AccData> {
  type E = { id: string; expense_date: string; created_at: string; scanned_at: string | null; vendor: string | null; category: string; cost_type: string | null; payment_mode: string | null;
    card_last4: string | null; tax_amount: number | null; amount: number; reference: string | null; notes: string | null; receipt_path: string | null; receipt_name: string | null; receipt_time?: string | null; job_id: string | null; customer_id: string | null; created_by_name: string | null };
  type P = { id: string; paid_on: string; created_at: string; amount: number; mode: string | null; reference: string | null; invoice_id: string | null; kind: string | null };
  type O = { id: string; income_date: string; created_at: string; category: string; payer: string | null; amount: number; payment_mode: string | null; reference: string | null; customer_id: string | null };
  const [ex, pay, oth] = await Promise.all([
    (async () => {
      const cols = "id, expense_date, created_at, scanned_at, vendor, category, cost_type, payment_mode, card_last4, tax_amount, amount, reference, notes, receipt_path, receipt_name, job_id, customer_id, created_by_name";
      const run = (c: string) => pageAll<E>((a, b) => sb.from("expenses").select(c)
        .eq("company_id", companyId).gte("expense_date", from).lte("expense_date", to).order("expense_date", { ascending: false }).order("id").range(a, b));
      const r = await run(`${cols}, receipt_time`); // Paso 10.5b (si aún no se corrió su SQL, sigue sin la hora del recibo)
      return r.rows.length ? r : run(cols);
    })(),
    pageAll<P>((a, b) => sb.from("sales_payments").select("id, paid_on, created_at, amount, mode, reference, invoice_id, kind")
      .eq("company_id", companyId).gte("paid_on", from).lte("paid_on", to).order("paid_on", { ascending: false }).order("id").range(a, b)),
    pageAll<O>((a, b) => sb.from("other_income").select("id, income_date, created_at, category, payer, amount, payment_mode, reference, customer_id")
      .eq("company_id", companyId).gte("income_date", from).lte("income_date", to).order("income_date", { ascending: false }).order("id").range(a, b)),
  ]);
  // Nombres: trabajo, cliente y factura. Paso 11.9: cada cobro y gasto sabe de qué cliente es (también por su trabajo o factura)
  const jobIds = Array.from(new Set(ex.rows.map((e) => e.job_id).filter(Boolean))) as string[];
  const docIds = Array.from(new Set(pay.rows.map((p) => p.invoice_id).filter(Boolean))) as string[];
  const chunks = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / 300) }, (_, i) => xs.slice(i * 300, i * 300 + 300));
  const jobs = new Map<string, string>(), jobCust = new Map<string, string>(), custs = new Map<string, string>(), docs = new Map<string, { n: string; c: string; cid: string | null }>();
  await Promise.all([
    ...chunks(jobIds).map(async (ids) => { const { data } = await sb.from("jobs").select("id, number, title, customer_id").in("id", ids); (data ?? []).forEach((j: { id: string; number: string | null; title: string | null; customer_id: string | null }) => { jobs.set(j.id, [j.number, j.title].filter(Boolean).join(" · ")); if (j.customer_id) jobCust.set(j.id, j.customer_id); }); }),
    ...chunks(docIds).map(async (ids) => { const { data } = await sb.from("sales_docs").select("id, number, customer_name, customer_id").in("id", ids); (data ?? []).forEach((d: { id: string; number: string | null; customer_name: string | null; customer_id: string | null }) => docs.set(d.id, { n: d.number ?? "", c: d.customer_name ?? "", cid: d.customer_id })); }),
  ]);
  const expCid = (e: E) => e.customer_id ?? (e.job_id ? jobCust.get(e.job_id) ?? null : null);
  const custIds = Array.from(new Set([...ex.rows.map(expCid), ...oth.rows.map((o) => o.customer_id), ...Array.from(docs.values()).map((d) => d.cid)].filter(Boolean))) as string[];
  await Promise.all(chunks(custIds).map(async (ids) => { const { data } = await sb.from("customers").select("id, display_name").in("id", ids); (data ?? []).forEach((c: { id: string; display_name: string | null }) => custs.set(c.id, c.display_name ?? "")); }));
  const expenses: AccExpense[] = ex.rows.map((e) => ({
    id: e.id, date: e.expense_date, at: e.created_at, rtime: e.receipt_time ?? null, rname: e.receipt_name, vendor: (e.vendor ?? "").trim(), vkey: vendorKey(e.vendor), category: e.category, costType: e.cost_type,
    mode: e.payment_mode, card: e.card_last4, tax: Number(e.tax_amount ?? 0), amount: Number(e.amount ?? 0), ref: e.reference, notes: e.notes, receipt: e.receipt_path,
    scanned: Boolean(e.scanned_at), job: e.job_id ? jobs.get(e.job_id) ?? null : null, customer: expCid(e) ? custs.get(expCid(e)!) ?? null : null, by: e.created_by_name, cid: expCid(e),
  }));
  const income: AccIncome[] = [
    ...pay.rows.filter((p) => !p.kind || p.kind === "payment").map((p) => { const d = p.invoice_id ? docs.get(p.invoice_id) : undefined;
      return { id: p.id, date: p.paid_on, at: p.created_at, kind: "payment" as const, who: d?.c ?? "", what: d?.n ?? "", mode: p.mode, ref: p.reference, amount: Number(p.amount ?? 0), doc: p.invoice_id, cid: d?.cid ?? null }; }),
    ...oth.rows.map((o) => ({ id: o.id, date: o.income_date, at: o.created_at, kind: "other" as const, who: (o.customer_id ? custs.get(o.customer_id) : null) || o.payer || "", what: o.category, mode: o.payment_mode, ref: o.reference, amount: Number(o.amount ?? 0), doc: null, cid: o.customer_id })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  return { expenses, income, capped: ex.capped || pay.capped || oth.capped };
}
