import { NextResponse, type NextRequest } from "next/server";
import { FinPeriod, daysBetweenIso, isIsoDay } from "@/lib/finance-period";
import { canSeeCompanyMoney, financeContext, loadPayroll } from "@/lib/payroll-server";
import { capFor } from "@/lib/payroll-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso N.1b · Pagar nómina, paso 2: la cuenta de cada persona para esas fechas, ese tipo y ese día de pago
export async function GET(request: NextRequest) {
  const { supabase, current, tz, weekStartsOn } = await financeContext();
  if (!current || !canSeeCompanyMoney(current.role)) return NextResponse.json({ error: "NO_ACCESS" }, { status: 403 });
  const q = request.nextUrl.searchParams, from = q.get("from"), to = q.get("to"), paidOn = q.get("paid_on");
  const kind = q.get("kind") === "off" ? "off" as const : q.get("kind") === "bonus" ? "bonus" as const : "regular" as const;
  const freq = (["week", "2weeks", "month"].includes(q.get("freq") ?? "") ? q.get("freq") : "week") as FinPeriod;
  if (!isIsoDay(from) || !isIsoDay(to) || !isIsoDay(paidOn) || from > to || daysBetweenIso(from, to) > 62) return NextResponse.json({ error: "BAD_RANGE" }, { status: 400 });
  const r = await loadPayroll(supabase, current.id, { from, to, period: freq }, tz, weekStartsOn, { paidOn, kind });
  if (!r.payroll) return NextResponse.json({ error: r.error }, { status: 500 });
  return NextResponse.json({ payroll: r.payroll, deductions: r.deductions, charges: Object.fromEntries(Object.entries(r.charges).map(([k, l]) => [k, l.map((c) => ({ name: c.supply_name, amount: c.amount }))])),
    cap: capFor(r.settings, Number(paidOn.slice(0, 4))), wages: Object.fromEntries((r.year?.people ?? []).map((p) => [p.user_id, p.wages ?? 0])) });
}
