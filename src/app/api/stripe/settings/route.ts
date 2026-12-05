import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { stripeReady } from "@/lib/stripe";
import { cardPct } from "@/lib/card-price";
import { syncAccount } from "@/lib/stripe-sync";

export const dynamic = "force-dynamic";

// =====================================================================
// Paso 10.1 · Opciones de pagos en línea
//   POST { accept_ach?, allow_partial? }  → dueño o gerente
//   POST { refresh: true }                → vuelve a leer el estado en Stripe (cualquiera que vea la pantalla)
//   DELETE                                → desconectar (solo el dueño). La cuenta de Stripe sigue siendo suya.
// =====================================================================
export async function POST(req: Request) {
  if (!stripeReady()) return NextResponse.json({ error: "Online payments aren't set up yet." }, { status: 501 });
  const { current } = await getSession();
  const db = admin();
  if (!current || !db) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { accept_ach?: unknown; allow_partial?: unknown; refresh?: unknown; card_pct?: unknown; offline_note?: unknown };
  const { data: row } = await db.from("stripe_accounts").select("account_id").eq("company_id", current.id).maybeSingle();
  if (!row) return NextResponse.json({ error: "Stripe isn't connected." }, { status: 404 });
  if (body.refresh) {
    const state = await syncAccount(db, row.account_id).catch(() => null);
    return NextResponse.json({ ok: Boolean(state), state });
  }
  if (current.role !== "owner" && current.role !== "manager") return NextResponse.json({ error: "Only the owner or a manager can change this." }, { status: 403 });
  const patch: Record<string, boolean | string | number | null> = { updated_at: new Date().toISOString() };
  // Paso 10b: precio con tarjeta (0 = apagado, máximo 3%) e instrucciones para Zelle, cheque o efectivo
  if (body.card_pct !== undefined) patch.card_pct = cardPct(body.card_pct);
  if (typeof body.offline_note === "string") patch.offline_note = body.offline_note.trim().slice(0, 500) || null;
  if (typeof body.accept_ach === "boolean") patch.accept_ach = body.accept_ach;
  if (typeof body.allow_partial === "boolean") patch.allow_partial = body.allow_partial;
  const { error } = await db.from("stripe_accounts").update(patch).eq("company_id", current.id);
  return NextResponse.json({ ok: !error, error: error?.message });
}

export async function DELETE() {
  const { current } = await getSession();
  const db = admin();
  if (!current || !db) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  if (current.role !== "owner") return NextResponse.json({ error: "Only the owner can disconnect Stripe." }, { status: 403 });
  const { error } = await db.from("stripe_accounts").delete().eq("company_id", current.id);
  return NextResponse.json({ ok: !error, error: error?.message });
}
