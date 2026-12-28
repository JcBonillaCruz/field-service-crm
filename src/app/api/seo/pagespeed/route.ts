import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { subsOn } from "@/lib/admin-data";
import { canManageSales } from "@/lib/sales";
import { isUuid } from "@/lib/seo";
import { askPsi } from "@/lib/seo-psi";
import { CATS, SpeedSide, sideOf } from "@/lib/seo-speed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso M.5d5 · Mide UNA página en UN aparato. La pantalla pide el celular y la computadora por separado; el resultado se guarda aunque la persona se salga.
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { id?: unknown; dev?: unknown; es?: unknown } | null, db = admin(), bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
  if (!b || !db || !process.env.PAGESPEED_API_KEY) return bad("SERVER", 503);
  const { supabase, current } = await getSession(), dev = b.dev === "d" ? "d" : "m", es = b.es !== false;
  if (!current || !subsOn(current.industry) || !canManageSales(current.role) || !isUuid(b.id)) return bad("NO_ACCESS", 403);
  // Google solo acepta idiomas sin números: «es», no «es-419»
  const { data: url, error } = await supabase.rpc("seo_speed_take", { p_id: b.id, p_dev: dev });
  if (error) return bad(error.message.includes("NO_ACCESS") ? "NO_ACCESS" : "SERVER", 422);
  if (!url) return NextResponse.json({ ok: true, busy: true });
  let side: SpeedSide;
  try {
    const r = await askPsi(url as string, dev, CATS, 54000, es ? "es" : "en");
    side = r.ok ? sideOf(r.l, es) ?? { err: "FAILED" } : { err: /FAILED_DOCUMENT_REQUEST|ERRORED_DOCUMENT_REQUEST|DNS_FAILURE|NOT_HTML|INVALID_URL/i.test(r.text) ? "DOWN" : "FAILED" };
  } catch (e) { const slow = e instanceof Error && /timeout|abort/i.test(`${e.name} ${e.message}`); if (!slow) console.error("pagespeed:", e instanceof Error ? e.message : e); side = { err: slow ? "SLOW" : "FAILED" }; }
  const { error: saveErr } = await db.rpc("seo_speed_save", { p_id: b.id, p_dev: dev, p: side });
  if (saveErr) { console.error("pagespeed save:", saveErr.message); return bad("SERVER", 500); }
  return NextResponse.json({ ok: true });
}
