import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { extrasOf, stopBilling, syncSubscription } from "@/lib/bp-billing";

export const dynamic = "force-dynamic";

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
  let extras: string[] = [];
  try { extras = await extrasOf(db, b.id); await stopBilling(db, b.id); } catch (e) { console.error("[company/delete] stripe", (e as Error).message); return NextResponse.json({ error: "billing" }, { status: 502 }); }
  const { error } = await db.from("companies").delete().eq("id", b.id);
  if (error) { console.error("[company/delete]", error.message); return NextResponse.json({ error: "delete" }, { status: 500 }); }
  // Era la principal: las extras siguen con la misma tarjeta y ahora la manejan ellas
  for (const s of extras) await syncSubscription(db, s).catch((e) => console.error("[company/delete] extra", s, (e as Error).message));
  return NextResponse.json({ ok: true });
}
