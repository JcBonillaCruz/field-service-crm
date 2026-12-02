import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Paso 6.26: el usuario cierra un aviso de BrightPro (ya no le vuelve a salir)
export async function POST(req: NextRequest) {
  const { id } = await req.json().catch(() => ({})) as { id?: string };
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Bad notice" }, { status: 400 });
  const supabase = createClient();
  const { error } = await supabase.from("platform_notice_dismissals").insert({ notice_id: id });
  if (error && !error.message.includes("duplicate")) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
