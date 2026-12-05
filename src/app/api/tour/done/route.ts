import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

// Paso 10k: el tour guiado se marca como visto en el PERFIL de la persona (sale una sola vez, en cualquier aparato)
export async function POST() {
  const { supabase, user } = await getSession();
  const { error } = await supabase.from("profiles").update({ tour_done_at: new Date().toISOString() }).eq("id", user.id);
  return NextResponse.json({ ok: !error });
}
