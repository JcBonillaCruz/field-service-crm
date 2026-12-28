import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { subsOn } from "@/lib/admin-data";
import { canManageSales } from "@/lib/sales";
import { isUuid } from "@/lib/seo";
import type { ScanRow } from "@/lib/seo-data";
import { ToolError, lfDetail, pool, unseal } from "@/lib/seo-connect-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso M.5d · Los puntos de escaneos viejos que todavía no se han leído. Se leen del reporte ya hecho (no gasta créditos) y se guardan: es una sola vez.
const MAX = 12;
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { client?: unknown; keys?: unknown } | null, bad = (error: string, status: number) => NextResponse.json({ error }, { status });
  const { current } = await getSession(), db = admin();
  if (!b || !current || !subsOn(current.industry) || !canManageSales(current.role)) return bad("NO_ACCESS", 403);
  const keys = Array.isArray(b.keys) ? b.keys.filter((k): k is string => typeof k === "string" && k.length <= 40).slice(0, MAX) : [];
  if (!db || !isUuid(b.client) || !keys.length) return bad("BAD_DATA", 400);
  const client = b.client as string, id = current.id;
  // Solo escaneos que ya son de este cliente, y el cliente de esta empresa
  const [s, r, c] = await Promise.all([
    db.from("seo_scans").select("key, points").eq("company_id", id).eq("client_id", client).in("key", keys),
    db.from("seo_sources").select("lf").eq("company_id", id).eq("client_id", client).maybeSingle(),
    db.from("seo_connections").select("secret, status").eq("company_id", id).eq("tool", "localfalcon").maybeSingle(),
  ]);
  if (s.error) return bad("FAILED", 500);
  const points: Record<string, ScanRow["points"]> = {}, todo: string[] = [];
  for (const x of s.data ?? []) if (x.points) points[x.key] = x.points; else todo.push(x.key);
  if (!todo.length) return NextResponse.json({ points });
  const place = r.data?.lf;
  if (!c.data || c.data.status !== "ok" || !place || place === "none") return NextResponse.json({ points, error: "RECONNECT" });
  let error: string | undefined;
  try {
    const key = unseal(c.data.secret, `${id}:localfalcon`);
    await pool(todo, 4, async (k) => {
      try {
        const x = await lfDetail(key, k, place);
        if (!x.points) return;
        points[k] = x.points;
        const u = await db.from("seo_scans").update({ points: x.points, rivals: x.rivals ?? null }).eq("company_id", id).eq("client_id", client).eq("key", k);
        if (u.error) console.error("seo scans:", u.error.message);
      } catch (e) { error = e instanceof ToolError ? e.code : "FAILED"; }
    });
  } catch { error = "RECONNECT"; }
  return NextResponse.json({ points, error });
}
