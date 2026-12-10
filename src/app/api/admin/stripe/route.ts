import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { originOf, stripeReady } from "@/lib/stripe";
import { syncAccount } from "@/lib/stripe-sync";
import { INVITE_DAYS, newInviteToken } from "@/lib/stripe-connect";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso 10.6 · Ayudar a conectar Stripe (super admin)
//   invite → crea un enlace de registro nuevo (anula los anteriores de esa empresa)
//   revoke → anula los enlaces activos
//   sync   → pregunta a Stripe cómo va la cuenta y qué le falta
// Solo con la base de este mismo servidor (su llave de Stripe es la que corresponde a esa base).
// =====================================================================
export async function POST(req: NextRequest) {
  const g = await requireAdminApi();
  if ("fail" in g) return g.fail;
  const { db, email, env } = g;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(b.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Bad company" }, { status: 400 });
  if (b.action !== "handled" && !stripeReady()) return NextResponse.json({ error: "Stripe isn't set up on this server." }, { status: 501 });
  if (b.action !== "handled" && env !== "prod") return NextResponse.json({ error: "beta" }, { status: 409 });
  const now = new Date().toISOString();

  if (b.action === "invite") {
    const lang = b.lang === "en" ? "en" : "es";
    await db.from("stripe_invites").update({ revoked_at: now }).eq("company_id", id).is("revoked_at", null);
    const token = newInviteToken();
    const expires = new Date(Date.now() + INVITE_DAYS * 864e5).toISOString();
    const { error } = await db.from("stripe_invites").insert({ token, company_id: id, lang, created_by: email, expires_at: expires });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, url: `${originOf(req)}/connect/${token}` });
  }
  if (b.action === "revoke") {
    const { error } = await db.from("stripe_invites").update({ revoked_at: now }).eq("company_id", id).is("revoked_at", null);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "handled") {
    const { error } = await db.from("stripe_help_requests").update({ handled_at: now, handled_by: email }).eq("company_id", id).is("handled_at", null);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "sync") {
    const { data: row } = await db.from("stripe_accounts").select("account_id").eq("company_id", id).maybeSingle();
    if (!row) return NextResponse.json({ ok: true, state: null });
    try { return NextResponse.json({ ok: true, state: await syncAccount(db, row.account_id as string) }); }
    catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 502 }); }
  }
  return NextResponse.json({ error: "Bad action" }, { status: 400 });
}
