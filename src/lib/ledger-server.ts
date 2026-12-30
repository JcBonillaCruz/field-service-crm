import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getSession } from "@/lib/session";
import { canManageSales } from "@/lib/sales";
import { resolveRange, todayIn } from "@/lib/expense-range";
import type { Entry, LedgerKind, PayerOption } from "@/components/expenses/ExpensesWorkspace";
import { Profit, loadProfit } from "@/lib/job-costing";
import { FinBrief, loadFinancingBrief } from "@/lib/financing-server";
import { loadReceived } from "@/lib/payments-report-server";
import { moveTargets, type Bill, type Recurring } from "@/lib/financing";

const SRC = {
  expense: { table: "expenses", date: "expense_date", party: "vendor" },
  income: { table: "other_income", date: "income_date", party: "payer" },
} as const;

// Gastos y Entradas de dinero: SIEMPRE en vivo (sin caché) y solo el periodo elegido (gte/lte en la base de datos)
export async function loadLedger(kind: LedgerKind, sp?: { range?: string; from?: string; to?: string; customer?: string }) {
  const { supabase, current, user, companies } = await getSession();
  if (!current) redirect("/dashboard");
  if (!canManageSales(current.role)) return { denied: true as const };
  const s = SRC[kind];
  const range = resolveRange(sp?.range, todayIn(headers().get("x-vercel-ip-timezone")), sp?.from, sp?.to);
  // Paso 5.10d: antes de listar, crea los gastos que se repiten y ya tocan (renta, seguro…). Sin el SQL nuevo no pasa nada.
  // Paso 5.12: las cuotas de las compras a pagos que ya tocan entran solas, y Expenses muestra las que vienen
  // Velocidad (10 dic): los clientes y (en Entradas) los cobros de facturas salen al mismo tiempo; solo la lista de gastos espera a que se creen los automáticos
  const todayIso = todayIn(headers().get("x-vercel-ip-timezone"));
  const ready = kind === "expense"
    ? supabase.rpc("recurring_expenses_run", { p_company: current.id, p_today: todayIso }).then(() => null, () => null)
        .then(() => Promise.all([
          loadFinancingBrief(supabase, current.id, todayIso).catch(() => [] as FinBrief[]),
          supabase.from("recurring_expenses").select("id, vendor, category, amount, next_date, auto_pay, payment_mode").eq("company_id", current.id).eq("is_active", true).order("next_date").limit(200)
            .then((r) => (r.data ?? []) as Pick<Recurring, "id" | "vendor" | "category" | "amount" | "next_date" | "auto_pay" | "payment_mode">[], () => []),
        ]))
    : Promise.resolve([[], []] as [FinBrief[], []]);
  const custP = supabase.from("customers").select("id, display_name, nickname, company_name, email, phone").eq("company_id", current.id).order("display_name").limit(5000);
  const recP = kind === "income" ? loadReceived(supabase, current.id, range.from, range.to).catch(() => ({ rows: [], ok: false })) : null;
  // Paso F.1 · Próximos pagos: las cuotas de Financiamiento y los gastos fijos, juntos y por fecha
  const [fin, rec] = await ready;
  const bills: Bill[] = [
    ...fin.filter((f) => f.next_due).map((f) => ({ id: f.id, kind: "fin" as const, name: f.name, category: f.category, amount: f.monthly, due: f.next_due!, auto: false, owed: f.owed, mode: null, vendor: f.vendor })),
    ...rec.map((r) => ({ id: r.id, kind: "rec" as const, name: r.vendor || "", category: r.category, amount: Number(r.amount), due: r.next_date, auto: r.auto_pay !== false, owed: null, mode: r.payment_mode })),
  ].sort((a, b) => a.due.localeCompare(b.due));
  const base = `id, company_id, ${s.date}, category, ${s.party}, amount, payment_mode, reference, notes, receipt_path, receipt_name, created_by_name, created_at`;
  // Columnas de "a qué cliente / trabajo pertenece" (SQL nuevo). Si aún no se corrió, todo sigue funcionando como antes.
  const linkCols = kind === "income" ? "customer_id" : "customer_id, doc_id, cost_type";
  const customerId = sp?.customer && /^[0-9a-f-]{36}$/i.test(sp.customer) ? sp.customer : null;
  // Paso F.5: ahora se abre el año completo. Supabase entrega máximo 1,000 filas por llamada: se pide por páginas para que el total salga completo.
  const query = async (cols: string, byCustomer: boolean) => {
    const all: unknown[] = [];
    for (let p = 0; p < 20; p++) {
      const r = await page(cols, byCustomer, p * 1000);
      if (r.error) return { data: null, error: r.error };
      all.push(...(r.data ?? []));
      if ((r.data ?? []).length < 1000) break;
    }
    return { data: all, error: null };
  };
  const page = (cols: string, byCustomer: boolean, start: number) => {
    let q = supabase.from(s.table).select(cols).eq("company_id", current.id).gte(s.date, range.from).lte(s.date, range.to);
    if (byCustomer && customerId) q = q.eq("customer_id", customerId);
    return q.order(s.date, { ascending: false }).order("created_at", { ascending: false }).order("id").range(start, start + 999);
  };
  // Paso 6.16-M: y la fuente de clientes de los gastos de Marketing (si ya se corrió su SQL)
  // Paso 11.4: + trabajo, impuesto, tarjeta y renglones del recibo escaneado
  let res = kind === "expense" ? await query(`${base}, ${linkCols}, lead_source_id, job_id, tax_amount, card_last4, line_items, scanned_at, receipt_time`, true) : await query(`${base}, ${linkCols}`, true);
  // Paso 10.5b: sin la hora del recibo si aún no se corrió su SQL
  if (res.error && kind === "expense") res = await query(`${base}, ${linkCols}, lead_source_id, job_id, tax_amount, card_last4, line_items, scanned_at`, true);
  if (res.error && kind === "expense") res = await query(`${base}, ${linkCols}, lead_source_id`, true);
  if (res.error && kind === "expense") res = await query(`${base}, ${linkCols}`, true);
  let linkReady = !res.error;
  if (res.error) { res = await query(base, false); linkReady = false; }
  const { data, error } = res;
  let rows: Entry[] = ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
    ...(r as unknown as Entry), date: r[s.date] as string, party: (r[s.party] as string | null) ?? null,
    customer_id: (r.customer_id as string | null | undefined) ?? null, doc_id: (r.doc_id as string | null | undefined) ?? null, cost_type: (r.cost_type as string | null | undefined) ?? null,
    lead_source_id: (r.lead_source_id as string | null | undefined) ?? null,
    job_id: (r.job_id as string | null | undefined) ?? null, tax_amount: r.tax_amount == null ? null : Number(r.tax_amount),
    card_last4: (r.card_last4 as string | null | undefined) ?? null, line_items: (r.line_items as Entry["line_items"]) ?? null, scanned_at: (r.scanned_at as string | null | undefined) ?? null, receipt_time: (r.receipt_time as string | null | undefined) ?? null,
  }));
  // Paso 10l · Entradas de dinero = lo anotado a mano + los cobros de facturas (solo lectura; abren la factura).
  // La diferencia del precio con tarjeta ("Card price") no sale como renglón aparte: va dentro del cobro con tarjeta.
  if (kind === "income") {
    rows = rows.filter((r) => r.category !== "Card price");
    const rec = (await recP) ?? { rows: [], ok: false };
    const pays: Entry[] = rec.rows.filter((p) => !customerId || p.customer_id === customerId).map((p) => ({
      id: `pay-${p.id}`, company_id: current.id, date: p.paid_on, category: p.online ? "Invoice payment (card)" : "Invoice payment",
      party: p.customer || null, amount: p.amount, payment_mode: p.online ? null : p.method, reference: p.number,
      notes: p.online && p.extra > 0 ? `${p.number} · ${p.detail ?? ""}` : p.number, receipt_path: null, receipt_name: null, created_by_name: null, created_at: p.created_at,
      customer_id: p.customer_id, doc_id: p.invoice_id, readonly: true, href: `/dashboard/invoices/${p.invoice_id}`,
    }));
    rows = [...rows, ...pays].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  }
  // Clientes (la MISMA base de datos de Customers): buscador del formulario y filtro de la lista
  const { data: cs } = await custP;
  const customers = (cs ?? []) as PayerOption[];
  // Filtrado por un cliente: resumen de rentabilidad de ese cliente en el mismo periodo
  const filterCustomer = customerId && linkReady ? customers.find((c) => c.id === customerId) ?? null : null;
  const profit: Profit | null = filterCustomer ? await loadProfit(supabase, current.id, filterCustomer.id, range) : null;
  return { denied: false as const, companyId: current.id, actor: user.fullName || user.email, rows, needsSql: Boolean(error), range, customers, linkReady, filterCustomer, profit, bills, moveTo: moveTargets(companies, current), today: todayIso };
}
