import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { deviceId, deviceLabel, trust } from "@/lib/device";

// Paso 6.23: guarda este navegador como equipo de confianza (solo con la sesión ya abierta:
// después del código del correo, del enlace del correo o de Google)
export async function POST(req: Request) {
  const { data: { user } } = await createClient().auth.getUser();
  if (!user) return NextResponse.json({ error: "auth" }, { status: 401 });
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  await trust(user.id, deviceId(), deviceLabel(req.headers.get("user-agent") || ""), ip);
  return NextResponse.json({ ok: true });
}
