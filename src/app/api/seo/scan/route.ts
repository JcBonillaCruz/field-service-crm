import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { subsOn } from "@/lib/admin-data";
import { canManageSales } from "@/lib/sales";
import { isUuid } from "@/lib/seo";
import { passFor, passOk, workAudit } from "@/lib/seo-audit-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso M.5d4 · «Escanear ahora». {client} con sesión = empezar, o seguir uno que se quedó parado. {id} con su firma = la siguiente parte, que se llama sola.
// Cada parte trabaja menos de un minuto; si falta, llama a la siguiente y termina. La persona puede salir de la pantalla.
const START = ["NOT_ACTIVE", "NO_WEB", "TOO_SOON", "BUSY", "DAY_LIMIT", "NO_ACCESS"];
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { client?: unknown; id?: unknown } | null, db = admin(), bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
  if (!b || !db) return bad("SERVER", 503);
  let id: string;
  if (isUuid(b.id)) { if (!passOk(b.id, req.headers.get("x-bp-scan"))) return bad("NO_ACCESS", 403); id = b.id; }
  else {
    const { supabase, current } = await getSession();
    if (!current || !subsOn(current.industry) || !canManageSales(current.role) || !isUuid(b.client)) return bad("NO_ACCESS", 403);
    const { data, error } = await supabase.rpc("seo_audit_start", { p_client: b.client });
    if (error || !data) return bad(START.find((x) => error?.message.includes(x)) ?? "FAILED", 422);
    id = data as string;
  }
  let more = false;
  try { more = await workAudit(db, id); } catch (e) { console.error("seo scan:", e instanceof Error ? e.message : e); more = false; }
  if (more) {
    // Solo se espera a que la siguiente parte reciba el aviso. Si no llega, la pantalla abierta la vuelve a llamar.
    const host = req.headers.get("host") ?? "", proto = /^localhost(:|$)/.test(host) ? "http" : "https";
    await fetch(`${proto}://${host}/api/seo/scan`, { method: "POST", headers: { "Content-Type": "application/json", "x-bp-scan": passFor(id) }, body: JSON.stringify({ id }), signal: AbortSignal.timeout(2500) }).catch(() => null);
  }
  return NextResponse.json({ ok: true, id, more });
}
