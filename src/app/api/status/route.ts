import { NextResponse } from "next/server";
import { APP_VERSION } from "@/lib/version";

// Paso 6.23: estado del sistema para la pantalla de inicio de sesión.
// ok = la base de datos y el inicio de sesión responden; slow = responden pero lento; down = no responden.
export const dynamic = "force-dynamic";
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const t0 = Date.now();
  let state: "ok" | "slow" | "down" = "down";
  try {
    const ctl = new AbortController(); const id = setTimeout(() => ctl.abort(), 5000);
    const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: key || "" }, signal: ctl.signal, cache: "no-store" });
    clearTimeout(id);
    const ms = Date.now() - t0;
    state = res.ok ? (ms > 2500 ? "slow" : "ok") : "down";
  } catch { state = "down"; }
  return NextResponse.json({ state, version: APP_VERSION, ms: Date.now() - t0 }, { headers: { "Cache-Control": "no-store" } });
}
