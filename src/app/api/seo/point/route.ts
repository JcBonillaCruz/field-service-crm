import { unstable_cache } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { geocodeLine } from "@/lib/geocode-server";
import { seoSession } from "@/lib/seo-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

// Paso M.5e3 · Dónde queda una dirección, para el mapa chico de "Editar cliente". Se recuerda 30 días: no se vuelve a buscar.
// (El punto que da Google solo se puede enseñar en un mapa de Google; por eso se busca aparte, gratis.)
const point = unstable_cache(async (line: string) => { const h = await geocodeLine(line); if (h === "fail") throw new Error("geo"); return h; }, ["seo-point"], { revalidate: 2592000 });

export async function POST(request: NextRequest) {
  const { ok } = await seoSession();
  if (!ok) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as { line?: unknown } | null, line = typeof b?.line === "string" ? b.line.replace(/\s+/g, " ").trim().slice(0, 300) : "";
  if (line.length < 8) return NextResponse.json({ point: null });
  try { return NextResponse.json({ point: await point(line) }); } catch { return NextResponse.json({ point: null, off: true }); }
}
