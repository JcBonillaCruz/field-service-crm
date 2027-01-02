import { NextResponse, type NextRequest } from "next/server";
import { admin, pushToCompany } from "@/lib/push";
import { SalesDoc, balanceOf, daysBetween, money, today } from "@/lib/sales";
import { processInventoryAlerts } from "@/lib/inventory-alerts";
import { processCustomerReminders } from "@/lib/customer-notices";
import { appOrigin } from "@/lib/team";
import { processBillingNotices } from "@/lib/billing-notify";
import { processFinancingReminders, processRecurringReminders } from "@/lib/financing-reminders";
import { processLeadRealerts } from "@/lib/booking-server";
import { promoteExtras } from "@/lib/bp-billing";
import { stripeReady } from "@/lib/stripe";
import { processQuoteFollowups } from "@/lib/quote-followups";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Corre solo todos los días (Vercel Cron): facturas que vencen en 2 días, 1 día, hoy o ya vencidas
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const db = admin();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is missing" }, { status: 500 });
  const t = today();
  const { data } = await db.from("sales_docs").select("*").eq("kind", "invoice").not("status", "in", "(draft,void,paid,written_off)").not("due_date", "is", null).limit(5000);
  let sent = 0;
  for (const d of ((data ?? []) as SalesDoc[]).filter((x) => balanceOf(x) > 0 && !x.reminders_stopped)) {
    const days = daysBetween(t, d.due_date!);
    const when = days === 2 ? "is due in 2 days" : days === 1 ? "is due tomorrow" : days === 0 ? "is due today" : [-1, -3, -7, -14, -30].includes(days) ? `is overdue by ${-days} ${days === -1 ? "day" : "days"}` : null;
    if (!when) continue;
    const key = `due-${d.id}-${t}`;
    const { error } = await db.from("push_log").insert({ key, company_id: d.company_id });
    if (error) continue; // ya se avisó hoy
    sent += await pushToCompany(d.company_id, {
      title: days < 0 ? `⚠️ Invoice ${d.number} ${when}` : `⏰ Invoice ${d.number} ${when}`,
      body: `${d.customer_name} · ${money(balanceOf(d))} due`, url: `/dashboard/invoices/${d.id}`, tag: `due-${d.id}`,
    });
  }
  // Inventario: repite los avisos de stock bajo (diario / semanal) según los ajustes de cada compañía
  sent += await processInventoryAlerts(db).catch(() => 0);
  // Paso 5.8: recordatorio a los clientes con visita mañana (o en 2 días), solo en compañías que lo encendieron
  const reminders = await processCustomerReminders(db, appOrigin(`https://${request.headers.get("host")}`)).catch(() => 0);
  // Paso 9: leads sin atender (respaldo diario; el aviso normal corre cada 15 min desde la base de datos)
  await processLeadRealerts(db, appOrigin(`https://${request.headers.get("host")}`)).catch(() => 0);
  // Paso 5.10d: gastos que se repiten (renta, seguro…) que tocan hoy, en todas las compañías. Sin el SQL nuevo no pasa nada.
  const recurring = await db.rpc("recurring_expenses_run_all").then((r) => Number(r.data) || 0, () => 0);
  // Paso 5.11: planes de mantenimiento. Crea las visitas que entran en los próximos 60 días, en todas las compañías. Sin el SQL nuevo no pasa nada.
  const maintenance = await db.rpc("maintenance_run_all").then((r) => Number(r.data) || 0, () => 0);
  // Paso 6.25: avisos de cobro a los dueños (7/3/1/0 días) y resumen diario al superusuario
  // Financing: cuotas que vencen en 2 días, mañana y hoy → celular + correo del dueño y managers
  const financing = await processFinancingReminders(db, appOrigin(`https://${request.headers.get("host")}`)).catch(() => 0);
  // Paso F.1: gastos fijos que se pagan a mano (renta, luz…)
  const bills = await processRecurringReminders(db, appOrigin(`https://${request.headers.get("host")}`)).catch(() => 0);
  const billing = await processBillingNotices(db, appOrigin(`https://${request.headers.get("host")}`)).catch(() => 0);
  // Paso N.8: compañías extra que se quedaron sin principal → precio normal, con aviso de 7 días o más
  const promoted = stripeReady() ? await promoteExtras(db).catch(() => 0) : 0;
  // Paso 11.6: seguimiento automático de cotizaciones sin respuesta (solo compañías que lo encendieron)
  const followups = await processQuoteFollowups(db, appOrigin(`https://${request.headers.get("host")}`)).catch(() => 0);
  await db.from("push_log").delete().lt("created_at", new Date(Date.now() - 30 * 86400000).toISOString());
  return NextResponse.json({ ok: true, sent, reminders, recurring, maintenance, billing, promoted, followups, financing, bills });
}
