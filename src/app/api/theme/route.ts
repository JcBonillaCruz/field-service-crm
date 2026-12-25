import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { THEME_COOKIE, isTheme } from "@/lib/theme";

export const dynamic = "force-dynamic";

// Paso M.1b: la persona elige su tema → se guarda en su perfil (para todos sus aparatos) y en la cookie de este.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const theme = body?.theme;
  if (!isTheme(theme)) return NextResponse.json({ error: "Invalid theme" }, { status: 400 });
  const { supabase, user } = await getSession();
  const { error } = await supabase.from("profiles").update({ theme }).eq("id", user.id);
  const res = NextResponse.json({ ok: true, saved: !error });
  res.cookies.set(THEME_COOKIE, theme, { path: "/", maxAge: 31536000, sameSite: "lax" });
  return res;
}
