import { NextResponse } from "next/server";
import { createClient as createPlain } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { deviceId, isTrusted } from "@/lib/device";
import { isPlatformAdmin } from "@/lib/platform";

// =====================================================================
// Paso 6.23 · Inicio de sesión con contraseña, revisado en el servidor.
// 1) Se comprueba la contraseña aquí (las llaves de la sesión NO salen todavía al navegador).
// 2) Equipo de confianza → se abre la sesión (cookies) y entra.
// 3) Equipo nuevo / incógnito → se cierra esa sesión y se manda un código al correo.
//    Quien solo tenga la contraseña no puede entrar sin el código.
// =====================================================================
export async function POST(req: Request) {
  let email = "", password = "", panel = false;
  try { const b = await req.json(); email = String(b.email || "").trim().toLowerCase(); password = String(b.password || ""); panel = b.admin === true; }
  catch { return NextResponse.json({ error: "bad" }, { status: 400 }); }
  if (!email.includes("@") || !password) return NextResponse.json({ error: "bad" }, { status: 400 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const plain = createPlain(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await plain.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    const m = (error?.message || "").toLowerCase();
    const code = m.includes("not confirmed") ? "confirm" : m.includes("rate") ? "rate" : m.includes("invalid") ? "wrong" : m ? "wrong" : "network";
    return NextResponse.json({ error: code }, { status: code === "rate" ? 429 : 401 });
  }

  // Paso 10.5c: inicio de sesión del panel /admin (sesión aparte). Solo superusuarios; siempre con código del correo.
  const isAdmin = await isPlatformAdmin(data.user.email);
  if (panel && !isAdmin) { await plain.auth.signOut({ scope: "local" }).catch(() => undefined); return NextResponse.json({ error: "notAdmin" }, { status: 403 }); }
  // Paso S.1 (seguridad): la cuenta del panel (superusuario sin empresas) entra SOLO por /admin, nunca por la app normal.
  // Así la app normal no puede quedar abierta con la cuenta del panel.
  if (!panel && isAdmin) {
    const { count } = await plain.from("company_members").select("company_id", { count: "exact", head: true }).eq("user_id", data.user.id).eq("is_active", true);
    if (!count) { await plain.auth.signOut({ scope: "local" }).catch(() => undefined); return NextResponse.json({ error: "panelOnly" }, { status: 403 }); }
  }

  const id = deviceId();
  // Paso 6.25: la cuenta del superusuario SIEMPRE pide el código del correo, aunque el aparato sea conocido
  if (!panel && !isAdmin && await isTrusted(data.user.id, id)) {
    // Abre la sesión en este navegador (cookies de @supabase/ssr)
    const { error: e2 } = await createClient().auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
    if (e2) return NextResponse.json({ error: "network" }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  // Equipo nuevo: se cierra la sesión recién abierta y se manda el código
  await plain.auth.signOut({ scope: "local" }).catch(() => undefined);
  const { error: e3 } = await plain.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (e3) {
    const rate = /rate|seconds|security purposes/i.test(e3.message);
    return NextResponse.json({ needCode: true, sent: false, error: rate ? "wait" : "send" });
  }
  return NextResponse.json({ needCode: true, sent: true });
}
