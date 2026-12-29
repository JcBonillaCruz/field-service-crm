import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { admin } from "@/lib/push";
import { subsOn } from "@/lib/admin-data";
import { canManageSales } from "@/lib/sales";
import { isUuid } from "@/lib/seo";
import { syncSeo } from "@/lib/seo-connect-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Paso M.5c · Traer datos: de un cliente, o de todos los de la empresa que toquen. {force:true} = el botón "Traer datos ahora".
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { client?: unknown; force?: boolean } | null;
  const { current } = await getSession(), db = admin();
  if (!b || !current || !subsOn(current.industry) || !canManageSales(current.role)) return NextResponse.json({ error: "NO_ACCESS" }, { status: 403 });
  if (!db || (b.client !== undefined && !isUuid(b.client))) return NextResponse.json({ error: "BAD_DATA" }, { status: 400 });
  try { return NextResponse.json(await syncSeo(db, { company: current.id, client: b.client as string | undefined, force: Boolean(b.force) })); }
  catch (e) { console.error("seo data:", e instanceof Error ? e.message : e); return NextResponse.json({ error: "FAILED" }, { status: 500 }); }
}
