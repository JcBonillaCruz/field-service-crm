import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

// Paso 6.25: acciones del superusuario sobre una empresa
export async function POST(req: NextRequest) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const { db, email } = g;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const id = String(b.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Bad company" }, { status: 400 });
  let error: { message: string } | null = null;

  if (b.action === "pay") {
    const months = Number(b.months);
    if (![1, 3, 6, 12].includes(months)) return NextResponse.json({ error: "Bad months" }, { status: 400 });
    ({ error } = await db.rpc("billing_extend", { p_company: id, p_months: months, p_amount: Number(b.amount) || 0, p_method: String(b.method || ""), p_note: String(b.note || "") || null, p_plan: String(b.plan || "monthly"), p_by: email }));
  } else if (b.action === "date") {
    const day = String(b.day || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NextResponse.json({ error: "Bad date" }, { status: 400 });
    const plan = ["trial", "beta", "courtesy"].includes(String(b.plan)) ? String(b.plan) : "trial";
    ({ error } = await db.rpc("admin_set_access", { p_company: id, p_last_day: day, p_plan: plan }));
  } else if (b.action === "suspend") {
    ({ error } = await db.from("company_billing").update({ suspended: Boolean(b.suspended), suspended_reason: b.suspended ? `by ${email}` : null, updated_at: new Date().toISOString() }).eq("company_id", id));
  } else if (b.action === "notes") {
    ({ error } = await db.from("company_billing").update({ notes: String(b.notes || "").slice(0, 4000) || null, updated_at: new Date().toISOString() }).eq("company_id", id));
  } else if (b.action === "founder") {
    ({ error } = await db.from("company_billing").update({ founder: Boolean(b.founder), updated_at: new Date().toISOString() }).eq("company_id", id));
  } else return NextResponse.json({ error: "Bad action" }, { status: 400 });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
