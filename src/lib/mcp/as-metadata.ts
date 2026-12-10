import { NextResponse } from "next/server";
import { AUTH_SERVER } from "@/lib/mcp/auth";

// Paso 8 · Algunas IAs buscan los datos de OAuth en la dirección de BrightPro (no en la de Supabase).
// Se copian tal cual de Supabase Auth (el servidor de OAuth de verdad).
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "*" };
export async function authServerMetadata(kind: "oauth-authorization-server" | "openid-configuration") {
  const u = new URL(AUTH_SERVER);
  const url = `${u.origin}/.well-known/${kind}${u.pathname}`;
  try {
    const r = await fetch(url, { next: { revalidate: 300 } });
    if (!r.ok) return NextResponse.json({ error: "oauth_not_enabled", detail: `Supabase answered ${r.status}. Turn on Authentication → OAuth Server.` }, { status: 404, headers: CORS });
    return NextResponse.json(await r.json(), { headers: { ...CORS, "Cache-Control": "public, max-age=300" } });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 502, headers: CORS });
  }
}
export const corsOptions = () => new NextResponse(null, { status: 204, headers: CORS });
