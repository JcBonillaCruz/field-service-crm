import { NextResponse } from "next/server";
import { admin } from "@/lib/push";
import { money, round2 } from "@/lib/sales";
import { originOf } from "@/lib/stripe";
import { tellOffice } from "@/lib/stripe-sync";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso 10f · El cliente avisa desde el enlace de la factura que pagó (o va a pagar) por Zelle, cheque o efectivo.
// Le llega a la oficina (campana + push + correo) con la cantidad con descuento, para registrar el pago al recibirlo.
//   POST { token, how: "zelle" | "check" | "cash" }
// =====================================================================
const HOW = { zelle: "Zelle", check: "check", cash: "cash" } as const;

export async function POST(req: Request) {
  const db = admin();
  if (!db) return NextResponse.json({ error: "Server key missing." }, { status: 500 });
  const body = (await req.json().catch(() => ({}))) as { token?: unknown; how?: unknown };
  const token = typeof body.token === "string" ? body.token.slice(0, 200) : "";
  const how = (typeof body.how === "string" && body.how in HOW ? body.how : "zelle") as keyof typeof HOW;
  const { data: doc } = await db.from("sales_docs").select("id, company_id, kind, number, status, total, amount_paid, written_off, customer_name")
    .eq("share_token", token).maybeSingle();
  if (!doc || doc.kind !== "invoice" || doc.status === "void") return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  const amount = round2(Number(doc.total) - Number(doc.amount_paid) - Number(doc.written_off)); // precio de siempre (con el descuento)
  if (amount <= 0) return NextResponse.json({ ok: true, paid: true });

  // Un aviso cada 15 minutos por factura (por si tocan el botón varias veces)
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data: recent } = await db.from("sales_activity").select("id").eq("entity_id", doc.id).ilike("message", "%will pay%").gte("created_at", since).limit(1);
  if (recent?.length) return NextResponse.json({ ok: true, repeated: true });

  const label = HOW[how];
  await db.from("sales_activity").insert({ company_id: doc.company_id, entity: "invoice", entity_id: doc.id, actor_name: "Customer",
    message: `Customer will pay ${money(amount)} by ${label}`, detail: `${doc.number} · ${doc.customer_name} · Record the payment when you receive it` });
  await tellOffice(db, doc.company_id, {
    title: `💵 ${doc.customer_name} will pay ${money(amount)} by ${label}`, body: `Invoice ${doc.number} · record the payment when you receive it`,
    url: `/dashboard/invoices/${doc.id}`, tag: `offline-${doc.id}`, heading: `Payment by ${label}`,
    intro: `${doc.customer_name} chose to pay invoice ${doc.number} by ${label} (${money(amount)}, with the non-card discount). When the money arrives, open the invoice and tap "Record payment".`,
    rows: [["Invoice", doc.number], ["Customer", doc.customer_name], ["Amount", money(amount)], ["Method", label]], origin: originOf(req),
  });
  return NextResponse.json({ ok: true });
}
