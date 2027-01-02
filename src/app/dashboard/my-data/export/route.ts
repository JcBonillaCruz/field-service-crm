import { NextResponse } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { getSession, getJobSettings } from "@/lib/session";
import { fileBase } from "@/lib/export-file";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// =====================================================================
// Paso N.2 · "Descargar mi información": un Excel con una hoja por cada cosa. Solo dueño y manager.
// Lee con la sesión de la persona (los permisos de la base mandan). Fechas y horas en la zona de la compañía.
// =====================================================================
type Row = Record<string, unknown>;
type Col = [es: string, en: string, get: string | ((r: Row) => unknown)];
type Sheet = { es: string; en: string; table: string; select?: string; order?: string; eq?: [string, string]; cols: Col[] };
const s = (v: unknown) => (v == null ? "" : String(v));
const CODES: Record<string, string> = { residential: "Residencial", commercial: "Comercial", draft: "Borrador", sent: "Enviada", viewed: "Vista", accepted: "Aceptada", declined: "Rechazada", invoiced: "Facturada", partial: "Pago parcial", paid: "Pagada", void: "Anulada", written_off: "Incobrable",
  payment: "Pago", refund: "Reembolso", credit: "Crédito", unscheduled: "Sin programar", scheduled: "Agendado", on_my_way: "En camino", in_progress: "En proceso", on_hold: "En pausa", completed: "Terminado", cancelled: "Cancelado",
  shift: "Turno", on_site: "En el trabajo", travel: "Traslado", lunch: "Comida", break: "Descanso", employee: "Empleado", subcontractor: "Subcontratista", new: "Nuevo", contacted: "Contactado", converted: "Convertido", discarded: "Descartado", goods: "Producto", service: "Servicio" };
const list = (v: unknown) => (Array.isArray(v) ? (v as Row[]) : []);
const sub = (r: Row, k: string, f: string) => s((r[k] as Row | null)?.[f]);

export async function GET() {
  const { supabase, current } = await getSession();
  if (!current || !["owner", "manager"].includes(current.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const es = (await getLocale()) === "es";
  const tz = ((await getJobSettings(current.id)).data as { timezone?: string } | null)?.timezone || "America/Chicago";
  const when = (k: string) => (r: Row) => (r[k] ? new Date(String(r[k])).toLocaleString("sv-SE", { timeZone: tz, dateStyle: "short", timeStyle: "short" }) : "");
  // La base guarda códigos en inglés: aquí salen en el idioma de la persona
  const tf = await getTranslations("finLib");
  const word = (group: "cat" | "pay", k: string) => (r: Row) => { const v = s(r[k]), key = `${group}.${v.replace(/[^A-Za-z0-9]/g, "")}`; return v && tf.has(key as never) ? tf(key as never) : v; };
  const code = (k: string) => (r: Row) => { const v = s(r[k]); return es ? CODES[v] ?? v : v.replace(/_/g, " "); };
  const num = (k: string) => (r: Row) => (r[k] == null ? "" : Number(r[k]));

  const [{ data: team }, { data: locs }] = await Promise.all([
    supabase.rpc("job_team", { p_company: current.id }),
    supabase.from("inventory_locations").select("id, name").eq("company_id", current.id),
  ]);
  const people = new Map(list(team).map((m) => [s(m.user_id), s(m.name ?? m.full_name)]));
  const places = new Map(list(locs).map((l) => [s(l.id), s(l.name)]));
  const docCols: Col[] = [["Número", "Number", "number"], ["Cliente", "Customer", "customer_name"], ["Fecha", "Date", "doc_date"], ["Estado", "Status", code("status")], ["Asunto", "Subject", "subject"],
    ["Subtotal", "Subtotal", num("subtotal")], ["Impuesto", "Tax", num("tax_amount")], ["Total", "Total", num("total")]];
  const sheets: Sheet[] = [
    { es: "Clientes", en: "Customers", table: "customers", order: "display_name", select: "*, customer_phones(number, position), customer_emails(email, position), customer_addresses(label, street, unit, city, state, zip)", cols: [
      ["Nombre", "Name", "display_name"], ["Tipo", "Type", code("customer_type")], ["Nombre de pila", "First name", "first_name"], ["Apellido", "Last name", "last_name"], ["Compañía", "Company", "company_name"],
      ["Teléfonos", "Phones", (r) => list(r.customer_phones).map((p) => s(p.number)).join(", ")], ["Correos", "Emails", (r) => list(r.customer_emails).map((p) => s(p.email)).join(", ")],
      ["Direcciones", "Addresses", (r) => list(r.customer_addresses).map((a) => [a.street, a.unit, a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ")).join(" | ")],
      ["Apodo", "Nickname", "nickname"], ["Notas", "Notes", "notes"], ["Creado", "Created", when("created_at")]] },
    { es: "Cotizaciones", en: "Quotes", table: "sales_docs", eq: ["kind", "quote"], order: "created_at", cols: [...docCols, ["Vence", "Expires", "expiry_date"], ["Notas", "Notes", "notes"]] },
    { es: "Facturas", en: "Invoices", table: "sales_docs", eq: ["kind", "invoice"], order: "created_at", cols: [...docCols, ["Pagado", "Paid", num("amount_paid")],
      ["Por cobrar", "Balance", (r) => Math.max(0, Math.round((Number(r.total) - Number(r.amount_paid) - Number(r.written_off ?? 0)) * 100) / 100)], ["Vence", "Due", "due_date"], ["Notas", "Notes", "notes"]] },
    { es: "Renglones", en: "Line items", table: "sales_lines", select: "*, sales_docs(number, kind, customer_name)", cols: [["Documento", "Document", (r) => sub(r, "sales_docs", "number")], ["Cliente", "Customer", (r) => sub(r, "sales_docs", "customer_name")],
      ["Artículo", "Item", "name"], ["Descripción", "Description", "description"], ["Cantidad", "Quantity", num("quantity")], ["Precio", "Price", num("rate")], ["Monto", "Amount", num("amount")]] },
    { es: "Pagos recibidos", en: "Payments", table: "sales_payments", order: "paid_on", select: "*, sales_docs!sales_payments_invoice_id_fkey(number, customer_name)", cols: [["Fecha", "Date", "paid_on"], ["Factura", "Invoice", (r) => sub(r, "sales_docs", "number")],
      ["Cliente", "Customer", (r) => sub(r, "sales_docs", "customer_name")], ["Tipo", "Type", code("kind")], ["Monto", "Amount", num("amount")], ["Forma de pago", "Method", word("pay", "mode")], ["Referencia", "Reference", "reference"], ["Notas", "Notes", "notes"]] },
    { es: "Gastos", en: "Expenses", table: "expenses", order: "expense_date", cols: [["Fecha", "Date", "expense_date"], ["Categoría", "Category", word("cat", "category")], ["A quién", "Vendor", "vendor"], ["Monto", "Amount", num("amount")], ["Impuesto", "Tax", num("tax_amount")],
      ["Forma de pago", "Method", word("pay", "payment_mode")], ["Referencia", "Reference", "reference"], ["Notas", "Notes", "notes"]] },
    { es: "Otros ingresos", en: "Other income", table: "other_income", order: "income_date", cols: [["Fecha", "Date", "income_date"], ["Categoría", "Category", word("cat", "category")], ["De quién", "From", "payer"], ["Monto", "Amount", num("amount")], ["Forma de pago", "Method", word("pay", "payment_mode")], ["Notas", "Notes", "notes"]] },
    { es: "Trabajos", en: "Jobs", table: "jobs", order: "created_at", cols: [["Número", "Number", "number"], ["Cliente", "Customer", "customer_name"], ["Teléfono", "Phone", "customer_phone"], ["Dirección", "Address", (r) => { const a = r.site_address; return a && typeof a === "object" ? ["street", "unit", "city", "state", "zip"].map((k) => s((a as Row)[k])).filter(Boolean).join(", ") : s(a); }],
      ["Título", "Title", "title"], ["Descripción", "Description", "description"], ["Estado", "Status", code("status")], ["Agendado", "Scheduled", when("scheduled_at")], ["Terminado", "Completed", when("completed_at")], ["Notas de la oficina", "Office notes", "office_notes"], ["Notas del colaborador", "Team notes", "tech_notes"]] },
    { es: "Horas", en: "Hours", table: "tech_time_entries", order: "started_at", cols: [["Persona", "Person", (r) => people.get(s(r.user_id)) ?? ""], ["Tipo", "Type", code("kind")], ["Empezó", "Started", when("started_at")], ["Terminó", "Ended", when("ended_at")],
      ["Horas", "Hours", (r) => (r.started_at && r.ended_at ? Math.round((new Date(s(r.ended_at)).getTime() - new Date(s(r.started_at)).getTime()) / 36000) / 100 : "")], ["Nota", "Note", "note"]] },
    { es: "Nómina", en: "Payroll", table: "payroll_payments", order: "paid_on", cols: [["Persona", "Person", "person_name"], ["Tipo", "Type", code("worker_type")], ["Desde", "From", "period_from"], ["Hasta", "To", "period_to"], ["Pagado el", "Paid on", "paid_on"], ["Horas", "Hours", num("hours")], ["Horas extra", "Overtime", num("overtime_hours")],
      ["Bruto", "Gross", num("gross")], ["Descuentos", "Deductions", num("withheld")], ["Neto", "Net", num("amount")], ["Forma de pago", "Method", word("pay", "payment_mode")]] },
    { es: "Colaboradores", en: "Crew", table: "crew_members", order: "name", cols: [["Nombre", "Name", "name"], ["Teléfono", "Phone", "phone"], ["Activo", "Active", (r) => (r.is_active ? (es ? "Sí" : "Yes") : "No")]] },
    { es: "Productos", en: "Products", table: "items", order: "name", cols: [["Nombre", "Name", "name"], ["SKU", "SKU", "sku"], ["Tipo", "Type", code("item_type")], ["Unidad", "Unit", "unit"], ["Precio", "Price", num("selling_price")], ["Costo", "Cost", num("cost_price")], ["Descripción", "Description", "description"]] },
    { es: "Inventario", en: "Inventory", table: "inventory_stock", order: "item_id", select: "*, items(name, sku)", cols: [["Producto", "Product", (r) => sub(r, "items", "name")], ["SKU", "SKU", (r) => sub(r, "items", "sku")], ["Lugar", "Location", (r) => places.get(s(r.location_id)) ?? ""], ["Cantidad", "Quantity", num("qty")], ["Mínimo", "Minimum", num("min_qty")]] },
    { es: "Prospectos", en: "Leads", table: "leads", order: "created_at", cols: [["Nombre", "Name", "name"], ["Teléfono", "Phone", "phone"], ["Correo", "Email", "email"], ["Servicio", "Service", "service"], ["Estado", "Status", code("status")], ["Nota", "Note", "note"], ["Llegó", "Received", when("created_at")]] },
    { es: "Equipos de clientes", en: "Customer equipment", table: "customer_equipment", order: "created_at", select: "*, customers(display_name)", cols: [["Cliente", "Customer", (r) => sub(r, "customers", "display_name")], ["Tipo", "Kind", "kind"], ["Marca", "Brand", "brand"], ["Modelo", "Model", "model"], ["Serie", "Serial", "serial"], ["Instalado", "Installed", "install_date"], ["Notas", "Notes", "notes"]] },
  ];

  const read = async (x: Sheet) => {
    const rows: Row[] = [];
    for (let from = 0; from < 50000; from += 1000) {
      let q = supabase.from(x.table).select(x.select ?? "*").eq("company_id", current.id);
      if (x.eq) q = q.eq(x.eq[0], x.eq[1]);
      if (x.order) q = q.order(x.order);
      if (x.table !== "inventory_stock") q = q.order("id");
      const { data, error } = await q.range(from, from + 999);
      if (error) throw new Error(`${x.table}: ${error.message}`);
      rows.push(...((data ?? []) as unknown as Row[]));
      if (!data || data.length < 1000) break;
    }
    return rows;
  };
  let all: Row[][];
  try { all = await Promise.all(sheets.map(read)); }
  catch (e) { console.error("my-data:", e); return NextResponse.json({ error: "Export failed" }, { status: 500 }); } // mejor avisar que dar un archivo incompleto

  // Equipo: las personas con cuenta van en la misma hoja que los colaboradores sin app
  const crewAt = sheets.findIndex((x) => x.table === "crew_members");
  const seen = new Set(all[crewAt].map((r) => s(r.user_id)).filter(Boolean));
  all[crewAt].push(...list(team).filter((m) => !seen.has(s(m.user_id))).map((m) => ({ name: m.name ?? m.full_name, phone: m.phone, is_active: true })));

  const XlsxPopulate = (await import("xlsx-populate")).default;
  const wb = await XlsxPopulate.fromBlankAsync();
  sheets.forEach((x, i) => {
    const name = es ? x.es : x.en, sh = i === 0 ? wb.sheet(0).name(name) : wb.addSheet(name);
    const matrix = [x.cols.map((c) => (es ? c[0] : c[1])), ...all[i].map((r) => x.cols.map(([, , g]) => { const v = typeof g === "string" ? r[g] : g(r); return v == null ? "" : typeof v === "number" ? v : s(v).slice(0, 32000); }))];
    sh.range(1, 1, matrix.length, x.cols.length).value(matrix);
    sh.row(1).style({ bold: true });
    sh.freezePanes(0, 1);
    x.cols.forEach((_, c) => sh.column(c + 1).width(Math.min(48, Math.max(12, ...matrix.slice(0, 200).map((l) => s(l[c]).length + 2)))));
  });
  const out = (await wb.outputAsync()) as Buffer;
  return new NextResponse(new Uint8Array(out), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="${fileBase(es ? "mi-informacion" : "my-data", current.name)}.xlsx"`,
  } });
}
