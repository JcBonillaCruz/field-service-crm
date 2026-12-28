import { brandRow } from "@/lib/white-label";
import { PROJECT_COLS, moneySummary, normalizeProject, projectProgress } from "@/lib/construction-projects";
import { docEmailBody, docEmailSubject, docLangOf, docDate } from "@/lib/doc-lang";
import { subsOn } from "@/lib/admin-data";
import type { ConnectClient } from "@/lib/seo-data";
import { Begin, SAVE_SCHEMA, briefOf, cleanExam, savedOf } from "@/lib/mcp/seo-audit";
import type { ExamFull, ExamHomeData } from "@/lib/seo-exam";
import { isUuid } from "@/lib/seo";
import { DEFAULT_PREFS, dueFromTerms, lineAmount, money, round2 } from "@/lib/sales";
import { sendSalesDoc, okEmail } from "@/lib/sales-send";
import {
  McpCtx, McpCompany, ToolError, addDaysISO, daysBetweenISO, isISODate, isOffice, like, localTime, qlike, needOffice, periodRange, pickCompany, r2,
  startOfDayUTC, todayISO, usd,
} from "@/lib/mcp/context";

// =====================================================================
// Paso 8 · Herramientas del conector MCP de BrightPro.
// Cada una lee o escribe con el token del usuario (RLS de la app). Lo de dinero pide owner/manager/office.
// Escribir: solo borradores. Enviar: solo con confirm=true después de mostrarle al usuario lo que sale.
// =====================================================================
type Args = Record<string, unknown>;
const SEND_LIMIT = 20; // correos por hora por empresa desde la IA
export type Tool = {
  name: string; title: string; description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean; title?: string };
  run: (ctx: McpCtx, a: Args) => Promise<unknown>;
};

const companyArg = { company: { type: "string", description: "Company name (or part of it). Leave empty to use the user's main company. Use list_my_companies to see them." } };
const periodArg = {
  period: { type: "string", enum: ["today", "yesterday", "this_week", "last_week", "this_month", "last_month", "this_quarter", "this_year", "last_year", "last_30_days"], description: "Named period (business time zone). Default: this_month." },
  from: { type: "string", description: "Start date YYYY-MM-DD (overrides period)." },
  to: { type: "string", description: "End date YYYY-MM-DD, inclusive (overrides period)." },
};
const obj = (props: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties: props, ...(required.length ? { required } : {}), additionalProperties: false });
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const lim = (v: unknown, def: number, max: number) => Math.max(1, Math.min(max, Math.floor(Number(v) || def)));
const must = <T,>(r: { data: T | null; error: { message: string } | null }, what: string): T => {
  if (r.error) throw new ToolError(`Couldn't read ${what}: ${r.error.message}`);
  return (r.data ?? ([] as unknown as T));
};
const link = (ctx: McpCtx, path: string) => `${ctx.origin}${path}`;
const addr = (a: unknown) => {
  const x = (a ?? {}) as Record<string, string | null>;
  return [x.street, x.unit, x.city, x.state, x.zip].filter(Boolean).join(", ") || null;
};

type InvRow = { id: string; number: string; customer_name: string; doc_date: string; due_date: string | null; total: number; amount_paid: number; written_off: number; status: string; sent_at: string | null; viewed_at: string | null; email_opened_at: string | null };
const INV_COLS = "id, number, customer_name, doc_date, due_date, total, amount_paid, written_off, status, sent_at, viewed_at, email_opened_at";
const balance = (d: Pick<InvRow, "total" | "amount_paid" | "written_off">) => r2(Number(d.total) - Number(d.amount_paid) - Number(d.written_off));
function invState(d: InvRow, today: string) {
  const bal = balance(d);
  if (d.status === "void") return "void";
  if (d.status === "draft") return "draft";
  if (d.status === "written_off") return "written_off";
  if (bal <= 0 && Number(d.total) > 0) return "paid";
  if (d.due_date && d.due_date < today) return `overdue ${daysBetweenISO(d.due_date, today)} days`;
  if (d.due_date === today) return "due today";
  if (Number(d.amount_paid) > 0) return "partially paid";
  return d.viewed_at || d.email_opened_at ? "sent (customer opened it)" : "sent";
}
const invOut = (ctx: McpCtx, d: InvRow, today: string) => ({
  number: d.number, customer: d.customer_name, date: d.doc_date, due: d.due_date, total: usd(d.total), paid: usd(d.amount_paid), balance: usd(balance(d)),
  status: invState(d, today), link: link(ctx, `/dashboard/invoices/${d.id}`),
});

// Nombres del equipo (oficina): id → nombre. El técnico no puede leer al equipo: se usa solo su nombre.
async function teamNames(ctx: McpCtx, c: McpCompany): Promise<Map<string, string>> {
  const m = new Map<string, string>([[ctx.user.id, ctx.user.name]]);
  if (!isOffice(c.role)) return m;
  const { data } = await ctx.supabase.rpc("team_members", { p_company: c.id });
  for (const r of (data ?? []) as { user_id: string; full_name: string }[]) m.set(r.user_id, r.full_name);
  return m;
}

// Visitas de trabajo entre dos instantes (UTC). RLS ya deja al técnico ver solo las suyas.
type VisitRow = {
  id: string; job_id: string; starts_at: string | null; ends_at: string | null; status: string; crew_id: string | null; customer_reply: string | null; reminder_sent_at: string | null;
  jobs: { id: string; number: string; title: string | null; customer_name: string | null; customer_phone: string | null; site_address: unknown; status: string; priority: string; estimated_total: number | null; cancelled_at: string | null; job_types: { name: string } | null } | null;
  job_visit_techs: { user_id: string; is_lead: boolean }[];
};
async function visitsBetween(ctx: McpCtx, c: McpCompany, fromUTC: string, toUTC: string, max = 200) {
  const r = await ctx.supabase.from("job_visits")
    .select("id, job_id, starts_at, ends_at, status, crew_id, customer_reply, reminder_sent_at, jobs ( id, number, title, customer_name, customer_phone, site_address, status, priority, estimated_total, cancelled_at, job_types ( name ) ), job_visit_techs ( user_id, is_lead )")
    .eq("company_id", c.id).gte("starts_at", fromUTC).lt("starts_at", toUTC).order("starts_at").limit(max);
  return (must(r, "jobs") as unknown as VisitRow[]).filter((v) => v.jobs && !v.jobs.cancelled_at && v.status !== "cancelled");
}
async function crewNames(ctx: McpCtx, c: McpCompany) {
  const { data } = await ctx.supabase.from("crews").select("id, name").eq("company_id", c.id).limit(500);
  return new Map(((data ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name]));
}
function visitOut(ctx: McpCtx, c: McpCompany, v: VisitRow, names: Map<string, string>, crews: Map<string, string>) {
  const j = v.jobs!;
  return {
    job: j.number, title: j.title || j.job_types?.name || null, type: j.job_types?.name ?? null, customer: j.customer_name, phone: j.customer_phone,
    address: addr(j.site_address), starts: localTime(v.starts_at), ends: localTime(v.ends_at), status: v.status, priority: j.priority,
    assigned: v.job_visit_techs.map((t) => `${names.get(t.user_id) ?? "team member"}${t.is_lead ? " (lead)" : ""}`),
    crew: v.crew_id ? crews.get(v.crew_id) ?? "crew" : null,
    ...(isOffice(c.role) && j.estimated_total ? { estimated_total: usd(j.estimated_total) } : {}),
    customer_confirmed: v.customer_reply ?? (v.reminder_sent_at ? "no answer yet" : null),
    link: link(ctx, `/dashboard/jobs/${j.id}`),
  };
}

async function lowStock(ctx: McpCtx, c: McpCompany, max = 100) {
  const r = await ctx.supabase.from("inventory_stock").select("qty, min_qty, items ( name, sku, unit, is_active ), inventory_locations ( name, kind, is_active )")
    .eq("company_id", c.id).gt("min_qty", 0).limit(5000);
  type S = { qty: number; min_qty: number; items: { name: string; sku: string | null; unit: string | null; is_active: boolean } | null; inventory_locations: { name: string; kind: string; is_active: boolean } | null };
  return (must(r, "inventory") as unknown as S[])
    .filter((s) => s.items?.is_active !== false && s.inventory_locations?.is_active !== false && Number(s.qty) <= Number(s.min_qty))
    .sort((a, b) => Number(a.qty) - Number(b.qty))
    .slice(0, max)
    .map((s) => ({ item: s.items?.name ?? "item", sku: s.items?.sku ?? null, where: s.inventory_locations?.name ?? null, left: Number(s.qty), alert_at: Number(s.min_qty), unit: s.items?.unit ?? null, out_of_stock: Number(s.qty) <= 0 }));
}

// Busca un documento por número (QT-000012, INV-000034, "34") o id
async function findDoc(ctx: McpCtx, c: McpCompany, ref: string, kind?: string) {
  const q = ref.trim();
  if (!q) throw new ToolError("Say which quote or invoice (its number).");
  let sel = ctx.supabase.from("sales_docs").select("*").eq("company_id", c.id);
  if (kind === "quote" || kind === "invoice") sel = sel.eq("kind", kind);
  const uuid = /^[0-9a-f-]{36}$/i.test(q);
  const r = uuid ? await sel.eq("id", q).limit(2) : await sel.ilike("number", `%${q.replace(/[%_]/g, "")}`).order("created_at", { ascending: false }).limit(5);
  const rows = must(r, "documents") as Record<string, unknown>[];
  const exact = rows.filter((d) => String(d.number).toLowerCase() === q.toLowerCase());
  const pick = exact.length === 1 ? exact : rows;
  if (!pick.length) throw new ToolError(`No quote or invoice "${ref}" in ${c.name}.`);
  if (pick.length > 1) throw new ToolError(`"${ref}" matches several documents: ${pick.map((d) => `${d.number} (${d.kind}, ${d.customer_name})`).join("; ")}. Use the full number.`);
  return pick[0] as Record<string, unknown> & { id: string; kind: "quote" | "invoice"; number: string; customer_id: string | null; customer_name: string; status: string; emails: string[] | null; total: number };
}

async function findCustomer(ctx: McpCtx, c: McpCompany, ref: string) {
  const q = ref.trim();
  if (!q) throw new ToolError("Say which customer.");
  const base = () => ctx.supabase.from("customers").select("id, display_name, company_name, email, payment_terms, language").eq("company_id", c.id).eq("is_archived", false);
  if (/^[0-9a-f-]{36}$/i.test(q)) {
    const one = must(await base().eq("id", q).limit(1), "customers") as { id: string; display_name: string; company_name: string | null; email: string | null; payment_terms: string | null; language: string | null }[];
    if (one.length) return one[0];
  }
  const rows = must(await base().or(`display_name.ilike.${qlike(q)},company_name.ilike.${qlike(q)},contact_search.ilike.${qlike(q)}`).limit(8), "customers") as { id: string; display_name: string; company_name: string | null; email: string | null; payment_terms: string | null; language: string | null }[];
  const exact = rows.filter((x) => x.display_name.toLowerCase() === q.toLowerCase());
  if (exact.length === 1) return exact[0];
  if (rows.length === 1) return rows[0];
  if (!rows.length) throw new ToolError(`No customer matches "${ref}" in ${c.name}. New customers are added in the BrightPro app (Customers → New).`);
  throw new ToolError(`Several customers match "${ref}": ${rows.map((x) => x.display_name).join("; ")}. Say which one.`);
}

// Los correos del cliente: si alguno dice "Invoices"/"Billing" (o "Quotes"), ese; si no, el principal
async function customerEmails(ctx: McpCtx, customerId: string | null, kind: "quote" | "invoice") {
  if (!customerId) return { all: [] as string[], pick: [] as string[] };
  const { data } = await ctx.supabase.from("customer_emails").select("email, label, is_primary").eq("customer_id", customerId).order("position");
  const list = ((data ?? []) as { email: string; label: string | null; is_primary: boolean }[]).filter((x) => x.email);
  const want = kind === "invoice" ? /invoice|billing|factura|cobro|pago/i : /quote|estimate|cotiza|presupuesto/i;
  const tagged = list.filter((x) => x.label && want.test(x.label)).map((x) => x.email.toLowerCase());
  const primary = list.filter((x) => x.is_primary).map((x) => x.email.toLowerCase());
  return { all: Array.from(new Set(list.map((x) => x.email.toLowerCase()))), pick: tagged.length ? tagged : primary.length ? primary : list.slice(0, 1).map((x) => x.email.toLowerCase()) };
}

// Paso M.5c · Empresas de marketing: la que diga el usuario o, si no dice, la primera que sea de marketing
function seoCompany(ctx: McpCtx, wanted: unknown) {
  const c = str(wanted) ? pickCompany(ctx, wanted) : pickCompany(ctx, ctx.companies.find((x) => subsOn(x.industry) && isOffice(x.role) && !x.blocked && !x.aiOff)?.id);
  needOffice(c);
  if (!subsOn(c.industry)) throw new ToolError(`${c.name} isn't a marketing company: it has no SEO clients.`);
  return c;
}
async function seoClients(ctx: McpCtx, c: McpCompany) {
  const { data, error } = await ctx.supabase.rpc("seo_connect_get", { p_company: c.id });
  if (error) throw new ToolError("Couldn't read the SEO clients.");
  return (data as { clients: ConnectClient[] }).clients;
}

// =====================================================================
export const TOOLS: Tool[] = [
  {
    name: "list_my_companies", title: "My companies",
    description: "Lists the BrightPro companies this user belongs to and their role in each (owner, manager, office, technician). Technicians can't see money.",
    inputSchema: obj({}), annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx) => ({
      user: { name: ctx.user.name, email: ctx.user.email },
      companies: ctx.companies.map((c) => ({ name: c.name, role: c.role, industry: c.industry, main: c.id === ctx.companies.find((x) => !x.blocked && !x.aiOff)?.id, ...(c.blocked ? { access: "paused (plan expired)" } : {}), ...(c.aiOff ? { ai_connector: "turned off by the owner" } : {}) })),
      time_zone_today: todayISO(),
    }),
  },

  {
    name: "today_summary", title: "What's urgent today",
    description: "BrightPro's 'For today' list: overdue and due-today invoices, invoices due in the next 2 days, accepted quotes not converted, finished jobs without an invoice, today's jobs (unassigned or running late), unscheduled jobs, tomorrow's visits the customer hasn't confirmed, and low stock. Start here when the user asks what needs attention. Technicians only get their own jobs.",
    inputSchema: obj(companyArg), annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company);
      const today = todayISO();
      const now = Date.now();
      const [names, crews, visits, tomorrow] = await Promise.all([
        teamNames(ctx, c), crewNames(ctx, c),
        visitsBetween(ctx, c, startOfDayUTC(today), startOfDayUTC(addDaysISO(today, 1))),
        visitsBetween(ctx, c, startOfDayUTC(addDaysISO(today, 1)), startOfDayUTC(addDaysISO(today, 2))),
      ]);
      const jobsToday = visits.map((v) => visitOut(ctx, c, v, names, crews));
      const late = visits.filter((v) => v.starts_at && Date.parse(v.starts_at) < now && ["scheduled", "unscheduled"].includes(v.status)).map((v) => visitOut(ctx, c, v, names, crews));
      const unassigned = visits.filter((v) => !v.job_visit_techs.length && !v.crew_id).map((v) => visitOut(ctx, c, v, names, crews));
      const out: Record<string, unknown> = {
        company: c.name, role: c.role, date: today,
        jobs_today: { count: jobsToday.length, done: visits.filter((v) => v.status === "completed").length, list: jobsToday.slice(0, 30) },
        running_late: late, unassigned_today: unassigned,
      };
      if (!isOffice(c.role)) return out;

      const [invR, quotesR, doneJobsR, unschedR, stock] = await Promise.all([
        ctx.supabase.from("sales_docs").select(INV_COLS).eq("company_id", c.id).eq("kind", "invoice").not("status", "in", "(draft,void,written_off,paid)").limit(2000),
        ctx.supabase.from("sales_docs").select("id, number, customer_name, total, accepted_at").eq("company_id", c.id).eq("kind", "quote").eq("status", "accepted").order("accepted_at", { ascending: false }).limit(50),
        ctx.supabase.from("jobs").select("id, number, customer_name, title, completed_at, finished_at").eq("company_id", c.id).eq("status", "completed").is("invoice_id", null).is("no_invoice_at", null).is("cancelled_at", null).order("completed_at", { ascending: false }).limit(50),
        ctx.supabase.from("jobs").select("id", { count: "exact", head: true }).eq("company_id", c.id).eq("status", "unscheduled").is("cancelled_at", null),
        lowStock(ctx, c, 30),
      ]);
      const open = (must(invR, "invoices") as InvRow[]).filter((d) => balance(d) > 0);
      const overdue = open.filter((d) => d.due_date && d.due_date < today).sort((x, y) => String(x.due_date).localeCompare(String(y.due_date)));
      const dueToday = open.filter((d) => d.due_date === today);
      const dueSoon = open.filter((d) => d.due_date && d.due_date > today && d.due_date <= addDaysISO(today, 2));
      return {
        ...out,
        overdue_invoices: { count: overdue.length, total: usd(overdue.reduce((s, d) => s + balance(d), 0)), list: overdue.slice(0, 20).map((d) => invOut(ctx, d, today)) },
        due_today: dueToday.map((d) => invOut(ctx, d, today)),
        due_in_next_2_days: dueSoon.map((d) => invOut(ctx, d, today)),
        accepted_quotes_to_convert: (must(quotesR, "quotes") as { id: string; number: string; customer_name: string; total: number; accepted_at: string | null }[])
          .map((q) => ({ number: q.number, customer: q.customer_name, total: usd(q.total), accepted: localTime(q.accepted_at), link: link(ctx, `/dashboard/quotes/${q.id}`) })),
        finished_jobs_without_invoice: (must(doneJobsR, "jobs") as { id: string; number: string; customer_name: string | null; title: string | null; completed_at: string | null; finished_at: string | null }[])
          .map((j) => ({ job: j.number, customer: j.customer_name, title: j.title, finished: localTime(j.completed_at ?? j.finished_at), link: link(ctx, `/dashboard/jobs/${j.id}`), tip: "create_invoice_from_job can make the draft" })),
        unscheduled_jobs: unschedR.count ?? 0,
        tomorrow_not_confirmed: tomorrow.filter((v) => v.reminder_sent_at && !v.customer_reply).map((v) => visitOut(ctx, c, v, names, crews)),
        low_stock: stock,
      };
    },
  },

  {
    name: "list_invoices", title: "Invoices",
    description: "Lists invoices with balance and status. Filter by status (unpaid = anything still owed, overdue, paid, draft, all), customer, and invoice date range. Totals are included.",
    inputSchema: obj({
      ...companyArg,
      status: { type: "string", enum: ["unpaid", "overdue", "paid", "draft", "all"], description: "Default: unpaid." },
      customer: { type: "string", description: "Customer name (or part)." },
      ...periodArg, limit: { type: "number", description: "Max rows (default 25, max 100)." },
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company); needOffice(c);
      const status = str(a.status) || "unpaid";
      const today = todayISO();
      let q = ctx.supabase.from("sales_docs").select(INV_COLS).eq("company_id", c.id).eq("kind", "invoice");
      if (str(a.customer)) q = q.ilike("customer_name", like(str(a.customer)));
      if (a.period || isISODate(a.from) || isISODate(a.to)) { const p = periodRange(a.period, a.from, a.to); q = q.gte("doc_date", p.from).lte("doc_date", p.to); }
      if (status === "draft") q = q.eq("status", "draft");
      else if (status !== "all") q = q.not("status", "in", "(draft,void)");
      const rows = (must(await q.order("doc_date", { ascending: false }).limit(2000), "invoices") as InvRow[]).filter((d) => {
        const st = invState(d, today);
        if (status === "unpaid") return balance(d) > 0 && !["void", "written_off", "draft"].includes(st);
        if (status === "overdue") return st.startsWith("overdue");
        if (status === "paid") return st === "paid";
        return true;
      });
      const n = lim(a.limit, 25, 100);
      return {
        company: c.name, filter: status, count: rows.length,
        total_billed: usd(rows.reduce((s, d) => s + Number(d.total), 0)), total_balance: usd(rows.reduce((s, d) => s + Math.max(0, balance(d)), 0)),
        invoices: rows.slice(0, n).map((d) => invOut(ctx, d, today)), ...(rows.length > n ? { note: `Showing ${n} of ${rows.length}.` } : {}),
      };
    },
  },

  {
    name: "list_quotes", title: "Quotes",
    description: "Lists quotes (estimates) with status: draft, sent, accepted, declined, expired, invoiced, or all. Filter by customer and date range.",
    inputSchema: obj({
      ...companyArg,
      status: { type: "string", enum: ["open", "draft", "sent", "accepted", "declined", "expired", "invoiced", "all"], description: "open = draft, sent or accepted (default)." },
      customer: { type: "string" }, ...periodArg, limit: { type: "number" },
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company); needOffice(c);
      const status = str(a.status) || "open";
      const today = todayISO();
      let q = ctx.supabase.from("sales_docs").select("id, number, customer_name, doc_date, expiry_date, total, status, sent_at, viewed_at, accepted_at, signed_name").eq("company_id", c.id).eq("kind", "quote");
      if (str(a.customer)) q = q.ilike("customer_name", like(str(a.customer)));
      if (a.period || isISODate(a.from) || isISODate(a.to)) { const p = periodRange(a.period, a.from, a.to); q = q.gte("doc_date", p.from).lte("doc_date", p.to); }
      type Q = { id: string; number: string; customer_name: string; doc_date: string; expiry_date: string | null; total: number; status: string; sent_at: string | null; viewed_at: string | null; accepted_at: string | null; signed_name: string | null };
      const st = (x: Q) => (["draft", "sent", "viewed"].includes(x.status) && x.expiry_date && x.expiry_date < today ? "expired" : x.status === "viewed" ? "sent" : x.status);
      const rows = (must(await q.order("doc_date", { ascending: false }).limit(2000), "quotes") as Q[]).filter((x) =>
        status === "all" ? true : status === "open" ? ["draft", "sent", "accepted"].includes(st(x)) : st(x) === status);
      const n = lim(a.limit, 25, 100);
      return {
        company: c.name, filter: status, count: rows.length, total: usd(rows.reduce((s, x) => s + Number(x.total), 0)),
        quotes: rows.slice(0, n).map((x) => ({ number: x.number, customer: x.customer_name, date: x.doc_date, expires: x.expiry_date, total: usd(x.total), status: st(x),
          customer_opened: Boolean(x.viewed_at), signed_by: x.signed_name, link: link(ctx, `/dashboard/quotes/${x.id}`) })),
      };
    },
  },

  {
    name: "get_document", title: "Quote or invoice detail",
    description: "Full detail of one quote or invoice by its number: lines, taxes, totals, payments, balance, recipients and recent activity (sent, opened, signed, paid).",
    inputSchema: obj({ ...companyArg, number: { type: "string", description: "Document number, e.g. INV-000034 or QT-000012." }, kind: { type: "string", enum: ["quote", "invoice"] } }, ["number"]),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company); needOffice(c);
      const d = await findDoc(ctx, c, str(a.number), str(a.kind));
      const today = todayISO();
      const [lines, pays, act] = await Promise.all([
        ctx.supabase.from("sales_lines").select("name, description, quantity, unit, rate, discount, discount_type, amount, tax_rate").eq("doc_id", d.id).order("position"),
        d.kind === "invoice" ? ctx.supabase.from("sales_payments").select("kind, amount, paid_on, mode, reference").eq("invoice_id", d.id).order("paid_on") : Promise.resolve({ data: [], error: null }),
        ctx.supabase.from("sales_activity").select("message, actor_name, created_at").eq("entity_id", d.id).order("created_at", { ascending: false }).limit(12),
      ]);
      const x = d as unknown as InvRow & Record<string, unknown>;
      return {
        company: c.name, kind: d.kind, number: d.number, customer: d.customer_name, status: d.kind === "invoice" ? invState(x, today) : d.status,
        date: x.doc_date, due: x.due_date ?? null, expires: (d.expiry_date as string | null) ?? null, subject: d.subject ?? null,
        site_address: addr(d.site_address),
        lines: ((lines.data ?? []) as { name: string; description: string | null; quantity: number; unit: string | null; rate: number; amount: number; tax_rate: number | null }[])
          .map((l) => ({ item: l.name, description: l.description, qty: Number(l.quantity), unit: l.unit, rate: usd(l.rate), amount: usd(l.amount), taxed: Number(l.tax_rate) > 0 })),
        subtotal: usd(d.subtotal), discount: d.discount_value ? `${d.discount_type === "flat" ? usd(d.discount_value) : `${d.discount_value}%`}${d.coupon_code ? ` (code ${d.coupon_code})` : ""}` : null,
        tax: d.tax_amount ? `${usd(d.tax_amount)}${d.tax_name ? ` ${d.tax_name}` : ""}` : null, total: usd(d.total),
        ...(d.kind === "invoice" ? { paid: usd(x.amount_paid), balance: usd(balance(x)),
          payments: ((pays.data ?? []) as { kind: string; amount: number; paid_on: string; mode: string | null; reference: string | null }[]).map((p) => ({ type: p.kind, amount: usd(p.amount), date: p.paid_on, method: p.mode, reference: p.reference })) } : {}),
        emailed_to: d.emails ?? [], sent: localTime(d.sent_at as string | null), customer_opened: localTime((d.viewed_at ?? d.email_opened_at) as string | null),
        signed: d.signed_at ? `${d.signed_name ?? ""} · ${localTime(d.signed_at as string)}` : null,
        activity: ((act.data ?? []) as { message: string; actor_name: string | null; created_at: string }[]).map((e) => `${localTime(e.created_at)} · ${e.message}${e.actor_name ? ` (${e.actor_name})` : ""}`),
        link: link(ctx, `/dashboard/${d.kind === "quote" ? "quotes" : "invoices"}/${d.id}`),
      };
    },
  },

  {
    name: "finance_summary", title: "Money summary",
    description: "Income vs. spending for a period: amount invoiced, money collected (payments), other income, expenses (with the top categories) and profit (collected + other income − expenses). Also what customers owe right now (receivables and overdue).",
    inputSchema: obj({ ...companyArg, ...periodArg }), annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company); needOffice(c);
      const p = periodRange(a.period, a.from, a.to);
      const today = todayISO();
      const [inv, pays, exp, inc, open] = await Promise.all([
        ctx.supabase.from("sales_docs").select("total").eq("company_id", c.id).eq("kind", "invoice").not("status", "in", "(draft,void)").gte("doc_date", p.from).lte("doc_date", p.to).limit(10000),
        ctx.supabase.from("sales_payments").select("amount").eq("company_id", c.id).eq("kind", "payment").gte("paid_on", p.from).lte("paid_on", p.to).limit(10000),
        ctx.supabase.from("expenses").select("amount, category").eq("company_id", c.id).gte("expense_date", p.from).lte("expense_date", p.to).limit(10000),
        ctx.supabase.from("other_income").select("amount").eq("company_id", c.id).gte("income_date", p.from).lte("income_date", p.to).limit(10000),
        ctx.supabase.from("sales_docs").select(INV_COLS).eq("company_id", c.id).eq("kind", "invoice").not("status", "in", "(draft,void,written_off,paid)").limit(5000),
      ]);
      const sum = (rows: { amount?: number; total?: number }[], k: "amount" | "total") => r2(rows.reduce((s, x) => s + Number(x[k] ?? 0), 0));
      const invoiced = sum(must(inv, "invoices") as { total: number }[], "total");
      const collected = sum(must(pays, "payments") as { amount: number }[], "amount");
      const expRows = must(exp, "expenses") as { amount: number; category: string | null }[];
      const spent = sum(expRows, "amount");
      const other = sum(must(inc, "other income") as { amount: number }[], "amount");
      const byCat = new Map<string, number>();
      expRows.forEach((e) => byCat.set(e.category || "Uncategorized", (byCat.get(e.category || "Uncategorized") ?? 0) + Number(e.amount)));
      const openRows = (must(open, "invoices") as InvRow[]).filter((d) => balance(d) > 0);
      const profit = r2(collected + other - spent);
      return {
        company: c.name, period: `${p.label}: ${p.from} → ${p.to}`,
        invoiced: usd(invoiced), collected: usd(collected), other_income: usd(other), expenses: usd(spent), profit: usd(profit),
        margin: collected + other > 0 ? `${Math.round((profit / (collected + other)) * 100)}%` : null,
        top_expense_categories: Array.from(byCat.entries()).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => ({ category: k, amount: usd(v) })),
        receivables_now: { open_invoices: openRows.length, owed: usd(openRows.reduce((s, d) => s + balance(d), 0)),
          overdue: usd(openRows.filter((d) => d.due_date && d.due_date < today).reduce((s, d) => s + balance(d), 0)) },
        note: "Profit here is cash based (payments received + other income − expenses). Payroll, purchases, gas and phone count when they are recorded as expenses.",
      };
    },
  },

  {
    name: "list_expenses", title: "Expenses",
    description: "Lists expenses for a period with totals, optionally filtered by category or vendor.",
    inputSchema: obj({ ...companyArg, ...periodArg, category: { type: "string" }, vendor: { type: "string" }, limit: { type: "number" } }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company); needOffice(c);
      const p = periodRange(a.period, a.from, a.to);
      let q = ctx.supabase.from("expenses").select("expense_date, category, vendor, amount, payment_mode, notes, cost_type").eq("company_id", c.id).gte("expense_date", p.from).lte("expense_date", p.to);
      if (str(a.category)) q = q.ilike("category", like(str(a.category)));
      if (str(a.vendor)) q = q.ilike("vendor", like(str(a.vendor)));
      const rows = must(await q.order("expense_date", { ascending: false }).limit(5000), "expenses") as { expense_date: string; category: string | null; vendor: string | null; amount: number; payment_mode: string | null; notes: string | null; cost_type: string | null }[];
      const n = lim(a.limit, 30, 150);
      return {
        company: c.name, period: `${p.label}: ${p.from} → ${p.to}`, count: rows.length, total: usd(rows.reduce((s, x) => s + Number(x.amount), 0)),
        expenses: rows.slice(0, n).map((x) => ({ date: x.expense_date, category: x.category, vendor: x.vendor, amount: usd(x.amount), paid_with: x.payment_mode, type: x.cost_type, notes: x.notes })),
        link: link(ctx, "/dashboard/expenses"),
      };
    },
  },

  {
    name: "list_jobs", title: "Jobs / schedule",
    description: "Jobs on the schedule for a day or range (default today), with customer, address, time, status and who is assigned (technician or crew). Technicians only see their own jobs.",
    inputSchema: obj({
      ...companyArg,
      day: { type: "string", description: "'today', 'tomorrow', 'yesterday' or a date YYYY-MM-DD. Default today." },
      from: { type: "string", description: "Range start YYYY-MM-DD (use with to)." }, to: { type: "string", description: "Range end YYYY-MM-DD, inclusive (max 31 days)." },
      status: { type: "string", enum: ["scheduled", "on_my_way", "in_progress", "paused", "on_hold", "completed"], description: "Only visits in this status." },
      assigned_to: { type: "string", description: "Technician or crew name (office only)." },
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company);
      const t = todayISO();
      const day = str(a.day).toLowerCase();
      let from = day === "tomorrow" ? addDaysISO(t, 1) : day === "yesterday" ? addDaysISO(t, -1) : isISODate(day) ? day : t;
      let to = from;
      if (isISODate(a.from)) { from = a.from; to = isISODate(a.to) ? a.to : a.from; }
      if (daysBetweenISO(from, to) > 31) to = addDaysISO(from, 31);
      if (to < from) throw new ToolError("The end date is before the start date.");
      const [names, crews, visits] = await Promise.all([teamNames(ctx, c), crewNames(ctx, c), visitsBetween(ctx, c, startOfDayUTC(from), startOfDayUTC(addDaysISO(to, 1)), 400)]);
      let list = visits.map((v) => visitOut(ctx, c, v, names, crews));
      if (str(a.status)) list = list.filter((v) => v.status === str(a.status));
      const who = str(a.assigned_to).toLowerCase();
      if (who) list = list.filter((v) => v.assigned.some((n) => n.toLowerCase().includes(who)) || (v.crew ?? "").toLowerCase().includes(who));
      return { company: c.name, from, to, count: list.length, jobs: list.slice(0, 120), ...(list.length > 120 ? { note: `Showing 120 of ${list.length}.` } : {}) };
    },
  },

  {
    name: "low_stock", title: "Low stock",
    description: "Inventory items at or below their alert level, in the warehouse and in each van/car, with what's left. Use it to know what to buy or restock.",
    inputSchema: obj(companyArg), annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company);
      const list = await lowStock(ctx, c);
      return { company: c.name, count: list.length, out_of_stock: list.filter((x) => x.out_of_stock).length, items: list, link: link(ctx, "/dashboard/inventory/reports") };
    },
  },

  {
    name: "search_customers", title: "Find customers",
    description: "Finds customers by name, company, phone or email. Returns contact info, addresses and, for the office, what they owe.",
    inputSchema: obj({ ...companyArg, query: { type: "string", description: "Name, company, phone or email." }, limit: { type: "number" } }, ["query"]),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company);
      const q = str(a.query);
      if (!q) throw new ToolError("Say what to search for.");
      const digits = q.replace(/\D/g, "");
      const ors = [`display_name.ilike.${qlike(q)}`, `company_name.ilike.${qlike(q)}`, `contact_search.ilike.${qlike(q)}`, `email.ilike.${qlike(q)}`];
      if (digits.length >= 4) ors.push(`phone_digits.ilike.%${digits}%`);
      const rows = must(await ctx.supabase.from("customers").select("id, display_name, company_name, email, phone, language, notes, created_at").eq("company_id", c.id).eq("is_archived", false)
        .or(ors.join(",")).order("display_name").limit(lim(a.limit, 10, 25)), "customers") as { id: string; display_name: string; company_name: string | null; email: string | null; phone: string | null; language: string | null; notes: string | null }[];
      const ids = rows.map((r) => r.id);
      if (!ids.length) return { company: c.name, count: 0, customers: [], tip: "New customers are added in the BrightPro app (Customers → New)." };
      const [emails, phones, addrs, inv] = await Promise.all([
        ctx.supabase.from("customer_emails").select("customer_id, email, label").in("customer_id", ids),
        ctx.supabase.from("customer_phones").select("customer_id, dial_code, number, label").in("customer_id", ids),
        ctx.supabase.from("customer_addresses").select("customer_id, label, street, unit, city, state, zip, is_primary").in("customer_id", ids),
        isOffice(c.role) ? ctx.supabase.from("sales_docs").select("customer_id, total, amount_paid, written_off, status").eq("kind", "invoice").in("customer_id", ids).not("status", "in", "(draft,void,written_off,paid)")
          : Promise.resolve({ data: [], error: null }),
      ]);
      const by = <T extends { customer_id: string }>(list: T[] | null, id: string) => (list ?? []).filter((x) => x.customer_id === id);
      return {
        company: c.name, count: rows.length,
        customers: rows.map((r) => ({
          name: r.display_name, company: r.company_name, language: r.language,
          emails: by((emails.data ?? []) as { customer_id: string; email: string; label: string | null }[], r.id).map((e) => `${e.email}${e.label ? ` (${e.label})` : ""}`),
          phones: by((phones.data ?? []) as { customer_id: string; dial_code: string | null; number: string; label: string | null }[], r.id).map((p) => `${p.dial_code ?? ""} ${p.number}${p.label ? ` (${p.label})` : ""}`.trim()),
          addresses: by((addrs.data ?? []) as ({ customer_id: string; label: string | null } & Record<string, unknown>)[], r.id).slice(0, 5).map((x) => `${x.label ? `${x.label}: ` : ""}${addr(x)}`),
          ...(isOffice(c.role) ? { owes: usd(by((inv.data ?? []) as { customer_id: string; total: number; amount_paid: number; written_off: number }[], r.id).reduce((s, d) => s + Math.max(0, balance(d)), 0)) } : {}),
          notes: r.notes, link: link(ctx, `/dashboard/customers/${r.id}`),
        })),
      };
    },
  },

  {
    name: "search_catalog", title: "Find services and products",
    description: "Searches the company's product catalog (services and parts) with selling prices. Use it before creating a quote or invoice draft.",
    inputSchema: obj({ ...companyArg, query: { type: "string", description: "Name, SKU or words in the description. Empty = first items." }, limit: { type: "number" } }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company); needOffice(c);
      let q = ctx.supabase.from("items").select("name, sku, item_type, unit, selling_price, description, taxable").eq("company_id", c.id).eq("is_active", true);
      const s = str(a.query);
      if (s) q = q.or(`name.ilike.${qlike(s)},sku.ilike.${qlike(s)},description.ilike.${qlike(s)}`);
      const rows = must(await q.order("name").limit(lim(a.limit, 20, 50)), "catalog") as { name: string; sku: string | null; item_type: string; unit: string | null; selling_price: number; description: string | null; taxable: boolean | null }[];
      return { company: c.name, count: rows.length, items: rows.map((r) => ({ name: r.name, sku: r.sku, type: r.item_type, unit: r.unit, price: usd(r.selling_price), taxable: r.taxable !== false, description: r.description })) };
    },
  },

  {
    name: "create_draft", title: "Create a quote or invoice draft",
    description: "Creates a DRAFT quote or invoice for an existing customer. Lines can name catalog items (their price is used unless a rate is given) or be custom lines with a rate. Sales tax follows the customer's tax settings. Nothing is sent: the draft stays in BrightPro to review, and send_document sends it only after the user confirms.",
    inputSchema: obj({
      ...companyArg,
      kind: { type: "string", enum: ["quote", "invoice"] },
      customer: { type: "string", description: "Customer name (must already exist in BrightPro)." },
      lines: { type: "array", minItems: 1, maxItems: 50, items: { type: "object", additionalProperties: false, required: ["name"], properties: {
        name: { type: "string", description: "Catalog item name or SKU, or a custom line name." },
        description: { type: "string" }, quantity: { type: "number", description: "Default 1." }, rate: { type: "number", description: "Unit price. Required for custom lines." },
      } } },
      subject: { type: "string", description: "Optional subject / project line." },
      notes: { type: "string", description: "Notes for the customer (shown on the document)." },
      payment_terms: { type: "string", enum: ["Due on Receipt", "Net 15", "Net 30", "Net 45", "Net 60", "Due end of the month", "Due end of next month"], description: "Invoices only. Default: the customer's terms or Due on Receipt." },
    }, ["kind", "customer", "lines"]),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company); needOffice(c);
      const kind = str(a.kind) as "quote" | "invoice";
      if (kind !== "quote" && kind !== "invoice") throw new ToolError("kind must be quote or invoice.");
      const cust = await findCustomer(ctx, c, str(a.customer));
      const raw = Array.isArray(a.lines) ? (a.lines as Args[]) : [];
      if (!raw.length) throw new ToolError("Add at least one line.");
      // Cada línea: artículo del catálogo (nombre exacto, SKU o un solo parecido) o línea a mano con precio
      const lines = [] as { item_id: string | null; name: string; description: string | null; quantity: number; unit: string | null; rate: number; discount: number; discount_type: "percent"; amount: number; image_url: string | null; account: string | null }[];
      for (const l of raw) {
        const name = str(l.name);
        if (!name) throw new ToolError("Every line needs a name.");
        const qty = Number(l.quantity) > 0 ? Number(l.quantity) : 1;
        const found = must(await ctx.supabase.from("items").select("id, name, sku, unit, selling_price, description, image_url, account").eq("company_id", c.id).eq("is_active", true)
          .or(`name.ilike.${qlike(name)},sku.eq."${name.replace(/[,()"]/g, "")}"`).limit(6), "catalog") as { id: string; name: string; sku: string | null; unit: string | null; selling_price: number; description: string | null; image_url: string | null; account: string | null }[];
        const exact = found.filter((f) => f.name.toLowerCase() === name.toLowerCase() || (f.sku ?? "").toLowerCase() === name.toLowerCase());
        const item = exact.length === 1 ? exact[0] : found.length === 1 ? found[0] : null;
        if (!item && found.length > 1 && !(Number(l.rate) > 0)) throw new ToolError(`"${name}" matches several catalog items: ${found.map((f) => f.name).join("; ")}. Use the exact name, or give a rate to make it a custom line.`);
        const rate = l.rate != null && Number.isFinite(Number(l.rate)) ? round2(Number(l.rate)) : item ? round2(Number(item.selling_price)) : NaN;
        if (!Number.isFinite(rate)) throw new ToolError(`"${name}" isn't in the catalog. Give it a rate to add it as a custom line.`);
        const base = { quantity: qty, rate, discount: 0, discount_type: "percent" as const };
        lines.push({ item_id: item?.id ?? null, name: item?.name ?? name, description: str(l.description) || item?.description || null, unit: item?.unit ?? null,
          image_url: item?.image_url ?? null, account: item?.account ?? null, ...base, amount: lineAmount(base) });
      }
      const [{ data: prefsRow }, { data: addrs }, emails] = await Promise.all([
        ctx.supabase.from("sales_prefs").select("quote_settings, invoice_settings").eq("company_id", c.id).maybeSingle(),
        ctx.supabase.from("customer_addresses").select("id, label, street, unit, city, state, zip, country, is_primary").eq("customer_id", cust.id),
        customerEmails(ctx, cust.id, kind),
      ]);
      const qs = { ...DEFAULT_PREFS.quote_settings, ...((prefsRow?.quote_settings as object | null) ?? {}) };
      const is = { ...DEFAULT_PREFS.invoice_settings, ...((prefsRow?.invoice_settings as object | null) ?? {}) };
      const list = (addrs ?? []) as { id: string; label: string | null; street: string | null; unit: string | null; city: string | null; state: string | null; zip: string | null; country: string | null; is_primary: boolean }[];
      const bill = list.find((x) => x.is_primary) ?? list[0] ?? null;
      const snap = bill ? { label: bill.label, street: bill.street, unit: bill.unit, city: bill.city, state: bill.state, zip: bill.zip, country: bill.country } : null;
      const date = todayISO();
      const terms = kind === "invoice" ? (str(a.payment_terms) || cust.payment_terms || "Due on Receipt") : null;
      const subtotal = round2(lines.reduce((s, l) => s + l.amount, 0));
      const settings = kind === "quote" ? qs : is;
      // Paso 8b: el token de la IA es de solo lectura; el borrador se crea con una función de la base que revisa puesto y empresa
      const { data: made, error: mErr } = await ctx.supabase.rpc("mcp_create_draft", {
        p_company: c.id, p_kind: kind, p_customer: cust.id, p_emails: emails.pick, p_billing: snap, p_doc_date: date,
        p_terms: terms, p_due: terms ? dueFromTerms(date, terms) : null, p_subject: str(a.subject) || null,
        p_notes: str(a.notes) || settings.default_notes || null, p_doc_terms: settings.default_terms || null,
        p_lines: lines.map((l) => ({ item_id: l.item_id, name: l.name, description: l.description, quantity: l.quantity, unit: l.unit, rate: l.rate, image_url: l.image_url, account: l.account })),
      });
      if (mErr || !made) throw new ToolError(`The draft couldn't be saved: ${mErr?.hint || mErr?.message || "unknown"}`);
      const { id, number } = made as { id: string; number: string };
      const { data: doc } = await ctx.supabase.from("sales_docs").select("subtotal, tax_amount, tax_name, total").eq("id", id).maybeSingle();
      return {
        created: true, kind, number, status: "draft", customer: cust.display_name,
        lines: lines.map((l) => ({ item: l.name, qty: l.quantity, rate: usd(l.rate), amount: usd(l.amount), from_catalog: Boolean(l.item_id) })),
        subtotal: usd(doc?.subtotal ?? subtotal), tax: doc?.tax_amount ? `${usd(doc.tax_amount)} ${doc.tax_name ?? ""}`.trim() : "none", total: usd(doc?.total ?? subtotal),
        would_email_to: emails.pick, customer_emails_on_file: emails.all,
        link: link(ctx, `/dashboard/${kind === "quote" ? "quotes" : "invoices"}/${id}`),
        next: "Show the user this draft. To email it, call send_document (first without confirm to preview).",
      };
    },
  },

  {
    name: "create_invoice_from_job", title: "Invoice a finished job",
    description: "Creates (or updates) the DRAFT invoice of a job from its services and parts, the same as the 'Invoice' button in BrightPro. Nothing is sent.",
    inputSchema: obj({ ...companyArg, job: { type: "string", description: "Job number, e.g. JOB-000123." } }, ["job"]),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company); needOffice(c);
      const ref = str(a.job);
      if (!ref) throw new ToolError("Say which job (its number).");
      const rows = must(await ctx.supabase.from("jobs").select("id, number, customer_name").eq("company_id", c.id).ilike("number", `%${ref.replace(/[%_]/g, "")}`).limit(5), "jobs") as { id: string; number: string; customer_name: string | null }[];
      const exact = rows.filter((r) => r.number.toLowerCase() === ref.toLowerCase());
      const job = exact.length === 1 ? exact[0] : rows.length === 1 ? rows[0] : null;
      if (!job) throw new ToolError(rows.length ? `"${ref}" matches several jobs: ${rows.map((r) => `${r.number} (${r.customer_name})`).join("; ")}.` : `No job "${ref}" in ${c.name}.`);
      const { data, error } = await ctx.supabase.rpc("job_invoice_make", { p_job: job.id });
      if (error) throw new ToolError(error.hint || error.message);
      const inv = (data as { invoice?: { id: string; number?: string; total?: number; status?: string } | null } | null)?.invoice;
      if (!inv) throw new ToolError("The invoice couldn't be created.");
      const { data: d } = await ctx.supabase.from("sales_docs").select("number, total, status").eq("id", inv.id).maybeSingle();
      return { job: job.number, customer: job.customer_name, invoice: d?.number ?? inv.number, status: d?.status ?? "draft", total: usd(d?.total ?? inv.total ?? 0),
        link: link(ctx, `/dashboard/invoices/${inv.id}`), next: "Review it with the user; send_document emails it after they confirm." };
    },
  },

  {
    name: "send_document", title: "Email a quote or invoice",
    description: "Emails a quote or invoice to the customer with the PDF and the online link (same as Send in BrightPro), in the customer's language. ALWAYS call it first with confirm=false: it returns the recipients, subject and amount without sending. Show that to the user and only call again with confirm=true after the user explicitly says yes.",
    inputSchema: obj({
      ...companyArg,
      number: { type: "string", description: "Document number, e.g. INV-000034." },
      to: { type: "array", items: { type: "string" }, maxItems: 5, description: "Recipient emails. Default: the customer's billing/quote email or primary email." },
      message: { type: "string", description: "Optional custom message. Leave empty to use BrightPro's standard text (it includes the link)." },
      reminder: { type: "boolean", description: "Invoices: send as a payment reminder." },
      confirm: { type: "boolean", description: "false = preview only (default). true = send now; only after the user confirmed the preview." },
    }, ["number"]),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company); needOffice(c);
      const d = await findDoc(ctx, c, str(a.number));
      if (d.status === "void") throw new ToolError(`${d.number} is void and can't be sent.`);
      const emails = await customerEmails(ctx, d.customer_id, d.kind);
      const asked = Array.isArray(a.to) ? (a.to as unknown[]).map((x) => str(x).toLowerCase()).filter(Boolean) : [];
      const to = asked.length ? asked : (d.emails?.length ? d.emails : emails.pick);
      if (!to.length) throw new ToolError(`${d.customer_name} has no email on file. Give the address in "to".`);
      const bad = to.filter((e) => !okEmail(e));
      if (bad.length) throw new ToolError(`Not valid email(s): ${bad.join(", ")}`);
      const { data: cust } = d.customer_id ? await ctx.supabase.from("customers").select("language").eq("id", d.customer_id).maybeSingle() : { data: null };
      const lang = docLangOf((cust as { language?: string | null } | null)?.language);
      const { data: plan } = await brandRow(ctx.supabase, c.id);
      const reminder = Boolean(a.reminder) && d.kind === "invoice";
      const x = d as unknown as InvRow;
      const v = { kind: d.kind, number: d.number, customer: d.customer_name, amount: money(d.kind === "invoice" ? balance(x) : d.total), due: docDate(x.due_date, lang),
        actor: ctx.user.name, company: c.name, whiteLabel: Boolean((plan as { white_label?: boolean } | null)?.white_label), reminder };
      const subject = docEmailSubject(lang, v);
      let body = str(a.message) || docEmailBody(lang, v);
      if (!body.includes("{link}")) body = `${body}\n\n{link}`;
      const outside = to.filter((e) => !emails.all.includes(e));
      if (!c.allowSend) throw new ToolError(`Sending from the AI assistant is turned off for ${c.name}. Send it from the BrightPro app.`);
      if (a.confirm !== true) {
        return {
          preview: true, sent: false, document: `${d.kind} ${d.number}`, customer: d.customer_name, amount: v.amount, status_now: d.status,
          to, ...(outside.length ? { warning: `Not saved on the customer's record: ${outside.join(", ")}` } : {}),
          language: lang === "es" ? "Spanish" : "English", subject, message: body.replace("{link}", "[link to view the document]"), attachments: ["PDF"],
          next: "Ask the user to confirm. If they say yes, call send_document again with confirm=true and the same values.",
        };
      }
      const { data: recent } = await ctx.supabase.rpc("mcp_sends_last_hour", { p_company: c.id });
      if (Number(recent) >= SEND_LIMIT) throw new ToolError(`For safety, the AI assistant can send up to ${SEND_LIMIT} emails per hour per company. Try again later or send it from the BrightPro app.`);
      const r = await sendSalesDoc({ rpc: true, supabase: ctx.supabase, companyId: c.id, actor: { name: ctx.user.name, email: ctx.user.email }, origin: ctx.origin,
        id: d.id, to, subject, body, attachPdf: true, reminder, lang, via: "AI assistant" });
      if (!r.ok) throw new ToolError(r.error);
      return { sent: true, document: `${d.kind} ${d.number}`, to: r.to, at: localTime(new Date().toISOString()), link: link(ctx, `/dashboard/${d.kind === "quote" ? "quotes" : "invoices"}/${d.id}`) };
    },
  },
  // ===================================================================
  // Paso 8d · Notificaciones, pagos recibidos y reporte completo (solo lectura)
  // ===================================================================
  {
    name: "notifications", title: "Notifications",
    description: "Everything that reached the BrightPro notification bell in a period (default: today): technician activity (on my way, started, paused, finished), jobs assigned or rescheduled, after-hours jobs, new leads/online bookings, quote and invoice activity (sent, opened, accepted, declined, signed, paid, customer says they paid by Zelle/check/cash), job alerts (needs follow-up, Tune-Up out of range), low stock, and invoices overdue / due today / due in 2 days. Each item says if it is already read in the app. Reading them here does NOT mark them as read. Technicians only get their own job notices.",
    inputSchema: obj({ ...companyArg, ...periodArg, only_unread: { type: "boolean", description: "Only notices not yet read in the app. Default false." } }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company);
      const p = periodRange(a.period ?? "today", a.from, a.to);
      const fromUTC = startOfDayUTC(p.from), toUTC = startOfDayUTC(addDaysISO(p.to, 1));
      const onlyUnread = a.only_unread === true;
      const today = todayISO();
      const office = isOffice(c.role);

      const mineQ = ctx.supabase.from("job_notices").select("id, job_id, kind, title, body, created_at, read_at, href")
        .eq("company_id", c.id).eq("user_id", ctx.user.id).gte("created_at", fromUTC).lt("created_at", toUTC).order("created_at", { ascending: false }).limit(200);
      const readsQ = ctx.supabase.from("notification_reads").select("key").eq("user_id", ctx.user.id).order("key").limit(5000);
      const [mineR, readsR] = await Promise.all([mineQ, readsQ]);
      const reads = new Set(((readsR.data ?? []) as { key: string }[]).map((r) => r.key));
      type JN = { id: string; job_id: string | null; kind: string; title: string; body: string | null; created_at: string; read_at: string | null; href: string | null };
      const KIND: Record<string, string> = { on_my_way: "on the way", started: "started", paused: "paused", resumed: "resumed", on_hold: "on hold", finished: "finished",
        part_used: "part used", assigned: "assigned", rescheduled: "rescheduled", after_hours: "after-hours job", lead: "new lead", message: "job chat message",
        customer_reply: "customer reply", invoiced: "invoiced", phase_blocked: "phase blocked", cabinet_design: "cabinet design" };
      const jobActivity = (must(mineR, "notices") as JN[])
        .map((n) => ({ type: KIND[n.kind] ?? n.kind, title: n.title, detail: n.body, when: localTime(n.created_at), read: !!n.read_at || reads.has(`jn-${n.id}`),
          link: link(ctx, n.href || (n.kind === "lead" ? "/dashboard/jobs/leads" : n.job_id ? `/dashboard/jobs/${n.job_id}` : "/dashboard/jobs")) }))
        .filter((n) => !onlyUnread || !n.read);

      const out: Record<string, unknown> = { company: c.name, period: `${p.label}: ${p.from} → ${p.to}`, job_activity: { count: jobActivity.length, list: jobActivity.slice(0, 80) } };
      if (!office) return { ...out, note: "As a technician you only get your own job notices." };

      const [actR, alertR, stockR, leadR, invR] = await Promise.all([
        ctx.supabase.from("sales_activity").select("id, entity, entity_id, message, detail, actor_name, created_at").eq("company_id", c.id)
          .gte("created_at", fromUTC).lt("created_at", toUTC).order("created_at", { ascending: false }).limit(300),
        ctx.supabase.from("job_alerts").select("id, job_id, kind, title, body, created_at").eq("company_id", c.id).is("resolved_at", null).order("created_at", { ascending: false }).limit(50),
        ctx.supabase.from("inventory_alerts").select("id, qty, min_qty, created_at, item_id, items ( name ), inventory_locations ( name )").eq("company_id", c.id).is("resolved_at", null).order("created_at", { ascending: false }).limit(50),
        ctx.supabase.from("leads").select("id, name, phone, email, service, source, form_name, status, preferred_start, note, created_at").eq("company_id", c.id)
          .gte("created_at", fromUTC).lt("created_at", toUTC).order("created_at", { ascending: false }).limit(100),
        ctx.supabase.from("sales_docs").select(INV_COLS).eq("company_id", c.id).eq("kind", "invoice").not("status", "in", "(draft,void,written_off,paid)").limit(2000),
      ]);
      type Act = { id: string; entity: string; entity_id: string; message: string; detail: string | null; actor_name: string | null; created_at: string };
      const acts = (must(actR, "activity") as Act[]).map((x) => {
        const m = x.message.toLowerCase();
        const type = /will pay/.test(m) ? "customer says they paid (record it when received)" : /payment|paid/.test(m) ? "payment" : /accept/.test(m) ? "accepted"
          : /declin|reject/.test(m) ? "declined" : /sign/.test(m) ? "signed" : /open|view/.test(m) ? "opened by customer" : /sent|email/.test(m) ? "sent" : "activity";
        return { type, document: x.entity, title: x.message, detail: x.detail, by: x.actor_name, when: localTime(x.created_at), read: reads.has(`a-${x.id}`),
          link: link(ctx, `/dashboard/${x.entity === "quote" ? "quotes" : "invoices"}/${x.entity_id}`) };
      }).filter((n) => !onlyUnread || !n.read);
      type JA = { id: string; job_id: string; kind: string; title: string; body: string | null; created_at: string };
      const jobAlerts = (must(alertR, "job alerts") as JA[]).map((x) => ({ type: x.kind === "needs_followup" ? "needs follow-up visit" : x.kind, title: x.title, detail: x.body,
        since: localTime(x.created_at), read: reads.has(`ja-${x.id}`), link: link(ctx, `/dashboard/jobs/${x.job_id}`) })).filter((n) => !onlyUnread || !n.read);
      type SA = { id: string; qty: number; min_qty: number; created_at: string; item_id: string; items: { name: string } | null; inventory_locations: { name: string } | null };
      const stock = (must(stockR, "stock alerts") as unknown as SA[]).map((x) => ({ item: x.items?.name ?? "item", where: x.inventory_locations?.name ?? null,
        left: Number(x.qty), alert_at: Number(x.min_qty), out_of_stock: Number(x.qty) <= 0, since: localTime(x.created_at), read: reads.has(`ls-${x.id}`),
        link: link(ctx, `/dashboard/inventory/${x.item_id}`) })).filter((n) => !onlyUnread || !n.read);
      type LD = { id: string; name: string; phone: string | null; email: string | null; service: string | null; source: string; form_name: string | null; status: string; preferred_start: string | null; note: string | null; created_at: string };
      const leads = (must(leadR, "leads") as LD[]).map((l) => ({ name: l.name, phone: l.phone, email: l.email, service: l.service, source: l.source, form: l.form_name,
        status: l.status, wants: localTime(l.preferred_start), note: l.note, arrived: localTime(l.created_at), link: link(ctx, "/dashboard/jobs/leads") }));
      const open = (must(invR, "invoices") as InvRow[]).filter((d) => balance(d) > 0 && d.due_date);
      const due = open.map((d) => ({ d, days: daysBetweenISO(today, d.due_date!) })).filter((x) => x.days <= 2)
        .sort((x, y) => x.days - y.days)
        .map(({ d, days }) => ({ alert: days < 0 ? `overdue ${-days} days` : days === 0 ? "due today" : `due in ${days} days`, ...invOut(ctx, d, today) }));
      return {
        ...out,
        quotes_and_invoices_activity: { count: acts.length, list: acts.slice(0, 100) },
        new_leads: { count: leads.length, list: leads },
        invoices_to_follow_up: { count: due.length, list: due.slice(0, 40) },
        job_alerts_open: jobAlerts,
        low_stock_alerts_open: stock,
      };
    },
  },

  {
    name: "payments_received", title: "Payments received",
    description: "Money that came in during a period (default: today): every payment recorded on invoices — card payments through Stripe (with card brand/last 4 and Stripe fee), Zelle, check, cash, etc. — with invoice, customer, method and totals by method. Also lists customers who said they paid by Zelle/check/cash but the payment isn't recorded yet. Office roles only.",
    inputSchema: obj({ ...companyArg, ...periodArg }), annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company); needOffice(c);
      const p = periodRange(a.period ?? "today", a.from, a.to);
      const [payR, stripeR, saysR] = await Promise.all([
        ctx.supabase.from("sales_payments").select("id, invoice_id, kind, amount, paid_on, mode, reference, notes, created_by_name, created_at, stripe_payment_id")
          .eq("company_id", c.id).eq("kind", "payment").gte("paid_on", p.from).lte("paid_on", p.to).order("paid_on", { ascending: false }).limit(1000),
        ctx.supabase.from("stripe_payments").select("id, invoice_id, amount, fee, refunded, method, last4, status, sales_payment_id, created_at")
          .eq("company_id", c.id).gte("created_at", startOfDayUTC(p.from)).lt("created_at", startOfDayUTC(addDaysISO(p.to, 1))).limit(1000),
        ctx.supabase.from("sales_activity").select("entity_id, message, created_at").eq("company_id", c.id).eq("entity", "invoice").ilike("message", "Customer will pay%")
          .gte("created_at", startOfDayUTC(addDaysISO(todayISO(), -30))).order("created_at", { ascending: false }).limit(100),
      ]);
      type P = { id: string; invoice_id: string; amount: number; paid_on: string; mode: string | null; reference: string | null; notes: string | null; created_by_name: string | null; created_at: string; stripe_payment_id: string | null };
      type SP = { id: string; invoice_id: string | null; amount: number; fee: number | null; refunded: number | null; method: string | null; last4: string | null; status: string; sales_payment_id: string | null; created_at: string };
      const pays = must(payR, "payments") as P[];
      const stripe = must(stripeR, "card payments") as SP[];
      const says = must(saysR, "payment notices") as { entity_id: string; message: string; created_at: string }[];
      const ids = Array.from(new Set([...pays.map((x) => x.invoice_id), ...stripe.map((x) => x.invoice_id ?? ""), ...says.map((x) => x.entity_id)].filter(Boolean)));
      const docs = new Map<string, InvRow>();
      for (let i = 0; i < ids.length; i += 200) {
        const r = await ctx.supabase.from("sales_docs").select(INV_COLS).in("id", ids.slice(i, i + 200));
        (must(r, "invoices") as InvRow[]).forEach((d) => docs.set(d.id, d));
      }
      const today = todayISO();
      const sByPay = new Map(stripe.filter((s) => s.sales_payment_id).map((s) => [s.sales_payment_id!, s]));
      const sById = new Map(stripe.map((s) => [s.id, s]));
      const byMethod = new Map<string, number>();
      const list = pays.map((x) => {
        const s = sByPay.get(x.id) ?? (x.stripe_payment_id ? sById.get(x.stripe_payment_id) : undefined);
        const method = s ? `Card online (Stripe)${s.method ? ` · ${s.method}` : ""}${s.last4 ? ` •••• ${s.last4}` : ""}` : x.mode || "Other";
        const key = s ? "Card online (Stripe)" : x.mode || "Other";
        byMethod.set(key, r2((byMethod.get(key) ?? 0) + Number(x.amount)));
        const d = docs.get(x.invoice_id);
        return { amount: usd(x.amount), date: x.paid_on, method, reference: x.reference, recorded_by: x.created_by_name, recorded: localTime(x.created_at),
          ...(s?.fee ? { stripe_fee: usd(s.fee) } : {}), ...(s?.refunded ? { refunded: usd(s.refunded) } : {}),
          invoice: d?.number ?? null, customer: d?.customer_name ?? null, invoice_status: d ? invState(d, today) : null,
          link: link(ctx, `/dashboard/invoices/${x.invoice_id}`) };
      });
      const notApplied = stripe.filter((s) => s.status !== "succeeded" || !s.sales_payment_id).map((s) => ({ amount: usd(s.amount), status: s.status, when: localTime(s.created_at),
        invoice: s.invoice_id ? docs.get(s.invoice_id)?.number ?? null : null }));
      const seen = new Set<string>();
      const waiting = says.filter((x) => { const d = docs.get(x.entity_id); if (!d || seen.has(d.id) || balance(d) <= 0) return false; seen.add(d.id); return true; })
        .map((x) => { const d = docs.get(x.entity_id)!; return { invoice: d.number, customer: d.customer_name, said: x.message, when: localTime(x.created_at), balance: usd(balance(d)), link: link(ctx, `/dashboard/invoices/${d.id}`) }; });
      const total = r2(pays.reduce((s, x) => s + Number(x.amount), 0));
      return {
        company: c.name, period: `${p.label}: ${p.from} → ${p.to}`,
        payments: { count: list.length, total: usd(total), by_method: Array.from(byMethod.entries()).map(([m, v]) => ({ method: m, total: usd(v) })), list },
        stripe_fees: usd(stripe.reduce((s, x) => s + Number(x.fee ?? 0), 0)),
        ...(notApplied.length ? { card_payments_not_applied_yet: notApplied } : {}),
        customer_says_paid_not_recorded: waiting,
      };
    },
  },

  {
    name: "full_report", title: "Full report",
    description: "The complete BrightPro report in one call — use it when the user asks for 'everything', 'the full report', 'dame todo el reporte' or a daily briefing. Includes: today's notifications, payments received today and this week, what's urgent today (overdue/due invoices, late, unassigned and unscheduled jobs, finished jobs without invoice, accepted quotes to convert, tomorrow's unconfirmed visits, low stock), new leads waiting for contact, money this month (collected, expenses, profit, receivables) and, for construction companies, projects running late and stages ready to bill. Technicians get only their own jobs and notices.",
    inputSchema: obj(companyArg), annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = pickCompany(ctx, a.company);
      const run = (name: string, args: Args) => {
        const t = TOOLS.find((x) => x.name === name)!;
        return t.run(ctx, { company: c.id, ...args }).catch((e: unknown) => ({ error: e instanceof ToolError ? e.message : "Couldn't load this part." }));
      };
      const [today, notices] = await Promise.all([run("today_summary", {}), run("notifications", { period: "today" })]);
      if (!isOffice(c.role)) return { company: c.name, role: c.role, date: todayISO(), today, notifications: notices };

      const [payToday, payWeek, money, leadsR, projR] = await Promise.all([
        run("payments_received", { period: "today" }), run("payments_received", { period: "this_week" }), run("finance_summary", { period: "this_month" }),
        ctx.supabase.from("leads").select("id, name, phone, service, source, preferred_start, created_at").eq("company_id", c.id).eq("status", "new").order("created_at", { ascending: false }).limit(50),
        ctx.supabase.from("construction_projects").select(PROJECT_COLS).eq("company_id", c.id).in("status", ["active", "paused"]).limit(300),
      ]);
      const waitingLeads = ((leadsR.data ?? []) as { id: string; name: string; phone: string | null; service: string | null; source: string; preferred_start: string | null; created_at: string }[])
        .map((l) => ({ name: l.name, phone: l.phone, service: l.service, source: l.source, wants: localTime(l.preferred_start), arrived: localTime(l.created_at), link: link(ctx, "/dashboard/jobs/leads") }));
      let construction: unknown = undefined;
      const projRows = (projR.error ? [] : projR.data ?? []) as Record<string, unknown>[];
      if (projRows.length) {
        const day = todayISO();
        const ps = projRows.map((r) => normalizeProject(r));
        const late = ps.map((p) => ({ p, g: projectProgress(p, day) })).filter((x) => x.g.late >= 1 || x.p.status === "paused" || x.p.stages.some((s) => s.status === "stop"))
          .map(({ p, g }) => ({ project: p.name, status: p.status === "paused" ? "paused" : p.stages.some((s) => s.status === "stop") ? "stopped" : `${g.late} days late`,
            progress: `${g.actual}% (planned ${g.planned}%)`, link: link(ctx, `/dashboard/construction/projects/${p.id}`) }));
        const ready = ps.flatMap((p) => moneySummary(p).ready.filter((r) => !r.invoice_id).map((r) => ({ project: p.name, payment: `Payment ${r.n}`,
          stage: r.stageIdx != null ? p.stages[r.stageIdx]?.name ?? null : "on signing", amount: usd(r.amount), link: link(ctx, `/dashboard/construction/projects/${p.id}`) })));
        construction = { active_projects: ps.length, late_or_stopped: late, stages_ready_to_bill: { count: ready.length, total: usd(ready.reduce((s, r) => s + Number(r.amount.replace(/[$,]/g, "")), 0)), list: ready } };
      }
      return {
        company: c.name, role: c.role, date: todayISO(),
        payments_today: payToday, payments_this_week: payWeek,
        today, notifications: notices,
        new_leads_waiting: { count: waitingLeads.length, list: waitingLeads },
        money_this_month: money,
        ...(construction ? { construction } : {}),
        how_to_answer: "Lead with what needs action now (overdue money, late jobs, new leads, customers who said they paid), then good news (payments received), then the rest. Keep it short and give the links.",
      };
    },
  },

  // Paso M.5c · Marketing: para que Claude pase a BrightPro lo que lee en otras herramientas (Ubersuggest y otras sin API)
  {
    name: "seo_clients", title: "SEO clients",
    description: "For marketing/SEO agencies: lists the agency's SEO clients with their website and which tools are already connected (Search Console, Analytics, Local Falcon). Use it before save_seo_keywords, to match each client with its project in another tool by website.",
    inputSchema: obj(companyArg), annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = seoCompany(ctx, a.company), l = await seoClients(ctx, c), on = (x: string | null) => Boolean(x && x !== "none");
      return { company: c.name, count: l.length, clients: l.map((x) => ({ id: x.id, name: x.name, website: x.web, search_console: on(x.gsc), analytics: on(x.ga4), local_falcon: on(x.lf), link: link(ctx, `/dashboard/marketing/clients/${x.id}?tab=data`) })) };
    },
  },
  {
    name: "save_seo_keywords", title: "Save SEO keywords",
    description: "For marketing/SEO agencies: saves keywords read from another tool (for example Ubersuggest) in ONE SEO client: monthly searches and/or Google position. Only save numbers that really came from the tool; leave out what's missing. The same keyword in the same month is replaced. It changes nothing else and sends nothing to the client.",
    inputSchema: obj({ ...companyArg, client_id: { type: "string", description: "The client's id from seo_clients." }, source: { type: "string", description: "Tool the data came from, e.g. Ubersuggest." },
      keywords: { type: "array", minItems: 1, maxItems: 500, items: obj({ keyword: { type: "string" }, monthly_searches: { type: "number" }, google_position: { type: "number", description: "1 = first result. Leave out if it isn't ranking." }, date: { type: "string", description: "Day of the data, YYYY-MM-DD. Default: today." } }, ["keyword"]) } }, ["client_id", "source", "keywords"]),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = seoCompany(ctx, a.company), x = (await seoClients(ctx, c)).find((y) => y.id === str(a.client_id));
      if (!x) throw new ToolError(`That client isn't in ${c.name}. Get the id with seo_clients.`);
      const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
      const rows = (Array.isArray(a.keywords) ? a.keywords : []).slice(0, 500).map((k: Record<string, unknown>) => ({ k: str(k?.keyword).slice(0, 200), vol: n(k?.monthly_searches), pos: n(k?.google_position) || undefined, d: isISODate(k?.date) ? String(k.date) : undefined })).filter((k) => k.k && (k.vol !== undefined || k.pos !== undefined));
      if (!rows.length) throw new ToolError("No keyword has monthly searches or a position. Nothing was saved.");
      const { data, error } = await ctx.supabase.rpc("seo_file_save", { p_client: x.id, p: { name: str(a.source).slice(0, 60) || "Claude", rows } });
      if (error) throw new ToolError("Couldn't save the keywords.");
      return { company: c.name, client: x.name, saved: data, link: link(ctx, `/dashboard/marketing/clients/${x.id}?tab=data`) };
    },
  },
  // Paso M.5f · Auditoría en vivo: Claude revisa en el Chrome del usuario y el resultado queda en BrightPro
  {
    name: "seo_audit_start", title: "Start a live SEO audit",
    description: "For marketing/SEO agencies: starts the live local SEO audit of ONE SEO client. Returns everything BrightPro already knows (keywords, map ranks, website scan, previous audit, what was marked as done) plus the exact steps, scoring and rules. Call it first when the user asks to audit a client, then review Google Maps and the website in the user's Chrome, and finish with seo_audit_save. Changes nothing on the profile or the website.",
    inputSchema: obj({ ...companyArg, client_id: { type: "string", description: "The client's id from seo_clients. If you only have the name, use client." }, client: { type: "string", description: "The client's name, if there is no id." } }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = seoCompany(ctx, a.company), l = await seoClients(ctx, c), id = str(a.client_id), q = str(a.client).toLowerCase();
      const hit = isUuid(id) ? l.filter((x) => x.id === id) : q ? (l.filter((x) => x.name.toLowerCase() === q).length ? l.filter((x) => x.name.toLowerCase() === q) : l.filter((x) => x.name.toLowerCase().includes(q))) : [];
      if (hit.length !== 1) throw new ToolError(hit.length ? `Several clients match: ${hit.map((x) => x.name).join("; ")}. Say which one.` : `That client isn't in ${c.name}. Its SEO clients: ${l.map((x) => x.name).join("; ") || "none yet"}. If it belongs to another company, pass company.`);
      const { data, error } = await ctx.supabase.rpc("seo_exam_begin", { p_client: hit[0].id });
      if (error || !data) throw new ToolError(error?.message.includes("NOT_ACTIVE") ? "That client is no longer active." : "Couldn't start the audit.");
      return briefOf(data as Begin, link(ctx, `/dashboard/marketing/audits?client=${hit[0].id}`));
    },
  },
  {
    name: "seo_audit_get", title: "Read a saved SEO audit",
    description: "For marketing/SEO agencies: reads the latest saved audit of ONE SEO client: target keywords, each finding with where it is, how it was and exactly what to put, what can be changed today on the profile, and which ones are already in the plan or done. Use it when the user wants to fix what an audit found, or asks about it. Changes nothing.",
    inputSchema: obj({ ...companyArg, client: { type: "string", description: "The client's name or id." }, audit_id: { type: "string", description: "Only for an older audit." } }, ["client"]),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (ctx, a) => {
      const c = seoCompany(ctx, a.company), q = str(a.client).toLowerCase(), { data: h, error: e1 } = await ctx.supabase.rpc("seo_exam_home", { p_company: c.id }, { get: true });
      if (e1 || !h) throw new ToolError("Couldn't read the audits.");
      const home = h as ExamHomeData, same = home.clients.filter((x) => x.id === q || x.name.toLowerCase() === q), hit = same.length ? same : home.clients.filter((x) => q && x.name.toLowerCase().includes(q));
      if (hit.length !== 1) throw new ToolError(hit.length ? `Several clients match: ${hit.map((x) => x.name).join("; ")}. Say which one.` : `That client isn't in ${c.name}. Its SEO clients: ${home.clients.map((x) => x.name).join("; ") || "none yet"}.`);
      const mine = home.exams.filter((x) => x.client_id === hit[0].id), id = isUuid(a.audit_id) ? str(a.audit_id) : mine[0]?.id;
      if (!id) throw new ToolError(`${hit[0].name} has no saved audit yet. Make one with seo_audit_start.`);
      const { data, error } = await ctx.supabase.rpc("seo_exam_get", { p_id: id }, { get: true });
      if (error || !data || (data as ExamFull).exam.client_id !== hit[0].id) throw new ToolError("Couldn't read that audit.");
      return savedOf(data as ExamFull, true, link(ctx, `/dashboard/marketing/audits/${id}`));
    },
  },
  {
    name: "seo_audit_save", title: "Save the live SEO audit",
    description: "For marketing/SEO agencies: saves in BrightPro the audit started with seo_audit_start: the 6 scores, each finding with where it is, how it is today and exactly what to put, everything that was checked and what was verified again. Only save what you really saw. BrightPro computes the total. Nothing is sent to the client and no task is created: the user decides that in the app.",
    inputSchema: obj(SAVE_SCHEMA, ["audit_id", "headline", "summary", "scores", "findings", "checks"]),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (ctx, a) => {
      if (!isUuid(a.audit_id)) throw new ToolError("audit_id is missing. Get it with seo_audit_start.");
      const p = cleanExam(a); if (typeof p === "string") throw new ToolError(`Nothing was saved. ${p}`);
      const { data, error } = await ctx.supabase.rpc("seo_exam_save", { p_id: a.audit_id, p });
      if (error || !data) throw new ToolError(error?.message.includes("ALREADY_SAVED") ? "That audit was already saved. To make another one, call seo_audit_start again." : error?.message.includes("NO_ACCESS") ? "That audit no longer exists (it may have been canceled in BrightPro). Call seo_audit_start again and save with the new audit_id." : `Couldn't save the audit (${error?.message.slice(0, 80) ?? "no answer"}).`);
      const r = data as { score: number; goal: number; back: string[]; href: string };
      return { saved: true, score: r.score, goal_if_the_plan_is_done: r.goal, findings: p.finds.length, tasks_reopened_because_still_wrong: r.back, link: link(ctx, r.href), tell_the_user: "Give the score, the 3 most important things and the link. Say it must be checked by hand before showing it to the client, and that the plan starts with the button in BrightPro." };
    },
  },
];
