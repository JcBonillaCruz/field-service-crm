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
  } else if (b.action === "days") {
    const days = Number(b.days);
    if (!Number.isInteger(days) || days < 1 || days > 365) return NextResponse.json({ error: "Bad days" }, { status: 400 });
    ({ error } = await db.rpc("admin_add_days", { p_company: id, p_days: days }));
  } else if (b.action === "lifetime") {
    ({ error } = await db.rpc("admin_set_access", { p_company: id, p_last_day: "2099-12-30", p_plan: "courtesy" }));
  } else if (b.action === "industry") {
    const industry = String(b.industry || "").trim().slice(0, 80);
    if (!industry) return NextResponse.json({ error: "Bad industry" }, { status: 400 });
    ({ error } = await db.from("companies").update({ industry }).eq("id", id));
  } else if (b.action === "language") {
    const language = b.language === "es" ? "es" : "en";
    const { data: c } = await db.from("companies").select("owner_id").eq("id", id).maybeSingle();
    if (!c) return NextResponse.json({ error: "Bad company" }, { status: 400 });
    ({ error } = await db.from("profiles").update({ language }).eq("id", (c as { owner_id: string }).owner_id));
  } else if (b.action === "suspend") {
    ({ error } = await db.from("company_billing").update({ suspended: Boolean(b.suspended), suspended_reason: b.suspended ? `by ${email}` : null, updated_at: new Date().toISOString() }).eq("company_id", id));
  } else if (b.action === "notes") {
    ({ error } = await db.from("company_billing").update({ notes: String(b.notes || "").slice(0, 4000) || null, updated_at: new Date().toISOString() }).eq("company_id", id));
  } else if (b.action === "founder") {
    ({ error } = await db.from("company_billing").update({ founder: Boolean(b.founder), updated_at: new Date().toISOString() }).eq("company_id", id));
  } else if (b.action === "promo") {
    // Paso 10.4b: usuarios de regalo, precio mensual especial (vale para el próximo pago con tarjeta) y nota
    const gift = Math.max(0, Math.min(500, Math.round(Number(b.gift_users) || 0)));
    const cm = b.custom_monthly === null || b.custom_monthly === "" || b.custom_monthly === undefined ? null : Math.max(0, Number(b.custom_monthly) || 0);
    ({ error } = await db.from("company_billing").update({ gift_users: gift, custom_monthly: cm, promo_note: String(b.promo_note || "").slice(0, 200) || null, updated_at: new Date().toISOString() }).eq("company_id", id));
  } else return NextResponse.json({ error: "Bad action" }, { status: 400 });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
