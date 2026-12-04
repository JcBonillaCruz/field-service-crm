import { NextResponse, type NextRequest } from "next/server";
import { contextFrom, metadataUrl, originOf } from "@/lib/mcp/auth";
import { handleRpc } from "@/lib/mcp/server";

// =====================================================================
// Paso 8 · Conector MCP de BrightPro: https://app.brightproapp.com/api/mcp
// Cada cliente lo agrega en SU cuenta de IA (Claude, ChatGPT…). La IA corre en su cuenta: BrightPro no paga tokens.
// Sin token (o vencido) → 401 con la dirección de los datos de OAuth, y la IA abre la pantalla de inicio de BrightPro.
// =====================================================================
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

function unauthorized(req: NextRequest, invalid: boolean) {
  const meta = metadataUrl(originOf(req));
  return NextResponse.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: invalid ? "Your BrightPro sign-in expired. Reconnect BrightPro." : "Sign in to BrightPro to use this connector." } },
    { status: 401, headers: { ...CORS, "WWW-Authenticate": `Bearer realm="BrightPro", resource_metadata="${meta}"${invalid ? ', error="invalid_token"' : ""}` } },
  );
}

export async function POST(req: NextRequest) {
  const hasToken = /^Bearer\s+\S+/i.test(req.headers.get("authorization") || "");
  if (!hasToken) return unauthorized(req, false);
  const ctx = await contextFrom(req);
  if (!ctx) return unauthorized(req, true);
  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers: CORS });
  }
  const out = await handleRpc(ctx, body);
  if (out === null) return new NextResponse(null, { status: 202, headers: CORS });
  return NextResponse.json(out, { headers: { ...CORS, "Cache-Control": "no-store" } });
}

// Sin sesiones ni avisos del servidor: GET (canal de eventos) no se usa
export async function GET(req: NextRequest) {
  if (!/^Bearer\s+\S+/i.test(req.headers.get("authorization") || "")) return unauthorized(req, false);
  return new NextResponse("BrightPro MCP uses POST (stateless Streamable HTTP).", { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
}
export async function DELETE() {
  return new NextResponse(null, { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
}
export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
