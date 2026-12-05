import { NextResponse } from "next/server";
import { canSeeCompanyMoney, financeContext } from "@/lib/payroll-server";
import { loadOverview } from "@/lib/payments-report-server";

export const dynamic = "force-dynamic";

// Paso 10h: resumen de cobros para los paneles (Trabajos y Finanzas). Solo dueño y gerente.
export async function GET() {
  const ctx = await financeContext();
  if (!ctx.current || !canSeeCompanyMoney(ctx.current.role)) return NextResponse.json({ error: "NO_ACCESS" }, { status: 403 });
  const ov = await loadOverview(ctx.supabase, ctx.current.id, ctx.today, ctx.weekStartsOn).catch(() => null);
  return NextResponse.json(ov ?? { error: "LOAD" }, { status: ov ? 200 : 500 });
}
