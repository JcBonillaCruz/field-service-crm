import { NextResponse, type NextRequest } from "next/server";
import { AUTH_SERVER, originOf, resourceUrl } from "@/lib/mcp/auth";

// Paso 8 · Datos del recurso protegido (RFC 9728): le dice a la IA dónde iniciar sesión (Supabase Auth de BrightPro).
// Responde en /.well-known/oauth-protected-resource y en /.well-known/oauth-protected-resource/api/mcp
export const dynamic = "force-dynamic";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "*" };

export function GET(req: NextRequest) {
  const origin = originOf(req);
  return NextResponse.json({
    resource: resourceUrl(origin),
    authorization_servers: [AUTH_SERVER],
    scopes_supported: ["openid", "email", "profile"],
    bearer_methods_supported: ["header"],
    resource_name: "BrightPro",
    resource_documentation: `${origin}/dashboard/settings/ai`,
  }, { headers: { ...CORS, "Cache-Control": "public, max-age=300" } });
}
export function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }); }
