import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { visionRead } from "@/lib/vision-read";
import { parseNameplate } from "@/lib/nameplate-parse";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Paso 11.8 · Lee la placa de un equipo (condensadora, furnace, coil…) con Google Cloud Vision
// y devuelve marca, modelo, serie, año, refrigerante, tipo y tonelaje. Cualquier miembro de la compañía
// (también el técnico) puede usarlo. Cuenta en el mismo tope mensual de escaneos del super admin.
type Off = "nokey" | "off" | "busy" | "unreadable" | "error" | "denied";
const fail = (off: Off, status = 200) => NextResponse.json({ ok: false, off }, { status });

export async function POST(req: NextRequest) {
  const { supabase, current } = await getSession();
  if (!current) return fail("denied", 403);
  const key = process.env.GOOGLE_VISION_API_KEY?.trim();
  if (!key) return fail("nokey");

  const b = (await req.json().catch(() => null)) as { data?: string; mime?: string; codes?: unknown } | null;
  const mime = String(b?.mime || "");
  const data = String(b?.data || "").replace(/^data:[^;]+;base64,/, "");
  if (!data || data.length > 6_000_000 || !/^image\/(jpeg|png|webp|gif|bmp)$/.test(mime)) return fail("unreadable", 400);

  const { data: take, error: tErr } = await supabase.rpc("nameplate_scan_take", { p_company: current.id });
  if (tErr) return fail(/does not exist|schema cache/i.test(tErr.message) ? "off" : "error");
  if (!(take as { ok?: boolean })?.ok) return fail("busy");

  const codes = (Array.isArray(b?.codes) ? b.codes : []).filter((c): c is string => typeof c === "string" && c.length <= 200).slice(0, 12);
  const read = await visionRead(key, data, mime, true);
  if (!read.ok) return fail(read.off);
  const scan = parseNameplate(read.rows, read.plain, codes);
  if (!scan.brand && !scan.model && !scan.serial) return fail("unreadable");
  return NextResponse.json({ ok: true, scan });
}
