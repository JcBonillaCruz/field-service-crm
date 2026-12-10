import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Paso 6.26: el usuario cierra un aviso de BrightPro (ya no le vuelve a salir)
export async function POST(req: NextRequest) {
  const { id } = await req.json().catch(() => ({})) as { id?: string };
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Bad notice" }, { status: 400 });
  const supabase = createClient();
  // Paso 10.4b: si ya lo había cerrado (anuncio que sale cada día), se actualiza la hora
  const { error } = await supabase.from("platform_notice_dismissals").insert({ notice_id: id });
  if (error && /duplicate/i.test(error.message)) {
    const { data } = await supabase.auth.getUser();
    if (data.user) await supabase.from("platform_notice_dismissals").update({ created_at: new Date().toISOString() }).eq("notice_id", id).eq("user_id", data.user.id);
  } else if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
