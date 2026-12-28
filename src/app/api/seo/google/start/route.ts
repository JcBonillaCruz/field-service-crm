import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "crypto";
import { getSession } from "@/lib/session";
import { subsOn } from "@/lib/admin-data";
import { GOOGLE_ID, SCOPES, googleReady, googleRedirect } from "@/lib/seo-connect-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Paso M.5c · Conectar con Google: manda a la pantalla de permiso de Google (solo lectura). Solo dueño y gerente.
export async function GET(req: NextRequest) {
  const { user, current } = await getSession(), host = req.headers.get("host") ?? "";
  const back = (e: string) => NextResponse.redirect(new URL(`/dashboard/marketing/connections?e=${e}`, googleRedirect(host)));
  if (!current || !subsOn(current.industry) || !(current.role === "owner" || current.role === "manager")) return back("boss");
  if (!googleReady()) return back("off");
  const state = randomBytes(24).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: GOOGLE_ID, redirect_uri: googleRedirect(host), response_type: "code", scope: `openid email ${SCOPES.gsc} ${SCOPES.ga4}`, access_type: "offline", prompt: "consent select_account", state }).toString();
  const res = NextResponse.redirect(url);
  // Amarrado a esta persona, esta empresa y este navegador
  res.cookies.set("bp_seo_google", `${state}.${user.id}.${current.id}`, { httpOnly: true, secure: !host.startsWith("localhost"), sameSite: "lax", path: "/api/seo/google", maxAge: 900 });
  return res;
}
