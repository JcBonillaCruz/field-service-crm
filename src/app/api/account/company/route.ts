import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { StripeError, stripeLive, stripeReady } from "@/lib/stripe";
import { requestLocale } from "@/i18n/locale";
import { extrasOf, mainPayerOf, promoteExtras, startWithMain, stopBilling, syncSubscription } from "@/lib/bp-billing";

export const dynamic = "force-dynamic";

// Paso N.8 · Con qué condiciones nace otra compañía de esta persona y con qué tarjeta se pagaría
export async function GET() {
  const { supabase, user } = await getSession();
  const { data } = await supabase.rpc("new_company_terms");
  const db = admin();
  const main = data && (data as { kind: string }).kind === "extra" && db && stripeReady() ? await mainPayerOf(db, user.id).catch(() => null) : null;
  return NextResponse.json({ terms: data ?? null, main: main ? { id: main.id, name: main.name, brand: main.brand, last4: main.last4 } : null });
}

// Crear la compañía extra y cobrarla en el momento con la tarjeta de la principal. Si la tarjeta no pasa, la compañía no se crea.
export async function PUT(req: Request) {
  const { supabase, user } = await getSession();
  const b = (await req.json().catch(() => ({}))) as { name?: unknown; industry?: unknown; phone?: unknown; mainId?: unknown };
  const es = requestLocale() === "es", str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const name = str(b.name, 120), db = admin();
  if (!name || typeof b.mainId !== "string") return NextResponse.json({ error: "bad" }, { status: 400 });
  if (!db || !stripeReady()) return NextResponse.json({ error: "server" }, { status: 501 });
  const { data: terms } = await supabase.rpc("new_company_terms");
  if ((terms as { kind: string } | null)?.kind !== "extra") return NextResponse.json({ error: "bad" }, { status: 400 });
  const { data: id, error } = await supabase.rpc("create_company", { p_name: name, p_industry: str(b.industry, 80) || null, p_phone: str(b.phone, 30) || null });
  if (error || !id) return NextResponse.json({ error: "create" }, { status: 500 });
  try {
    await startWithMain(db, { companyId: id as string, companyName: name, plan: "monthly", lang: es ? "es" : "en", mainId: b.mainId });
  } catch (e) {
    const m = (e as Error).message;
    console.error("[company/create] pago", user.id, m);
    // Si el cobro sí salió y lo que falló fue anotarlo, la compañía se queda (el aviso de Stripe lo termina de anotar). Si no, se quita.
    const { data: bill } = await db.from("company_billing").select("stripe_subscription_id").eq("company_id", id as string).maybeSingle();
    if ((bill as { stripe_subscription_id: string | null } | null)?.stripe_subscription_id) return NextResponse.json({ id });
    await db.from("companies").delete().eq("id", id as string);
    const tech = e instanceof StripeError;
    return NextResponse.json({ error: "card", message: tech ? (es ? "No se pudo cobrar y la compañía no se creó. Intenta otra vez o usa otra tarjeta." : "We couldn't charge the card, so the company wasn't created. Try again or use another card.") + (stripeLive() ? "" : ` [beta: ${m}]`) : m }, { status: 402 });
  }
  return NextResponse.json({ id });
}

// Paso N.6 · Borrar una compañía: primero se cancela su cobro automático y luego se borra (también si su prueba ya venció).
// Si Stripe no contesta no se borra nada: borrarla así la dejaría cobrando sin que nadie pueda cancelarla.
export async function POST(req: Request) {
  const { supabase, user } = await getSession();
  const b = (await req.json().catch(() => ({}))) as { id?: unknown };
  if (!user || typeof b.id !== "string" || !/^[0-9a-f-]{36}$/i.test(b.id)) return NextResponse.json({ error: "bad" }, { status: 400 });
  const { data: me } = await supabase.from("company_members").select("role").eq("company_id", b.id).eq("user_id", user.id).eq("is_active", true).maybeSingle();
  if ((me as { role: string } | null)?.role !== "owner") return NextResponse.json({ error: "owner" }, { status: 403 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "server" }, { status: 500 });
  const owner = ((await db.from("companies").select("owner_id").eq("id", b.id).maybeSingle()).data as { owner_id: string } | null)?.owner_id;
  let extras: string[] = [];
  try { extras = await extrasOf(db, b.id); await stopBilling(db, b.id); } catch (e) { console.error("[company/delete] stripe", (e as Error).message); return NextResponse.json({ error: "billing" }, { status: 502 }); }
  const { error } = await db.from("companies").delete().eq("id", b.id);
  if (error) { console.error("[company/delete]", error.message); return NextResponse.json({ error: "delete" }, { status: 500 }); }
  // Era la principal: las extras siguen con la misma tarjeta y ahora la manejan ellas
  for (const s of extras) await syncSubscription(db, s).catch((e) => console.error("[company/delete] extra", s, (e as Error).message));
  await promoteExtras(db, owner ?? user.id); // si era la única a precio normal, su extra más antigua pasa a serlo (con aviso)
  return NextResponse.json({ ok: true });
}
