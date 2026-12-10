import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { canManageSales } from "@/lib/sales";
import { parseReceipt, rowsFromWords, type VisionWord } from "@/lib/receipt-parse";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Paso 11.4 · Lee un recibo o factura de proveedor con Google Cloud Vision y devuelve los datos del gasto.
// La llave vive solo en el servidor (GOOGLE_VISION_API_KEY). Cada lectura cuenta en el tope mensual
// que controla el super admin. Si algo falla, la app sigue: la foto queda adjunta y se llena a mano.
type Off = "nokey" | "off" | "busy" | "unreadable" | "error" | "denied";
const fail = (off: Off, status = 200) => NextResponse.json({ ok: false, off }, { status });

export async function POST(req: NextRequest) {
  const { supabase, current } = await getSession();
  if (!current || !canManageSales(current.role)) return fail("denied", 403);
  const key = process.env.GOOGLE_VISION_API_KEY?.trim();
  if (!key) return fail("nokey");

  const b = (await req.json().catch(() => null)) as { data?: string; mime?: string } | null;
  const mime = String(b?.mime || "");
  const data = String(b?.data || "").replace(/^data:[^;]+;base64,/, "");
  if (!data || data.length > 6_000_000 || !/^(image\/(jpeg|png|webp|gif|bmp)|application\/pdf)$/.test(mime)) return fail("unreadable", 400);

  // Tope mensual (los clientes nunca ven el conteo; solo "no se pudo leer ahora")
  const { data: take, error: tErr } = await supabase.rpc("receipt_scan_take", { p_company: current.id });
  if (tErr) return fail(/does not exist|schema cache/i.test(tErr.message) ? "off" : "error");
  if (!(take as { ok?: boolean })?.ok) return fail("busy");

  const pdf = mime === "application/pdf";
  const url = `https://vision.googleapis.com/v1/${pdf ? "files" : "images"}:annotate?key=${encodeURIComponent(key)}`;
  const feature = [{ type: "DOCUMENT_TEXT_DETECTION" }];
  const body = pdf
    ? { requests: [{ inputConfig: { content: data, mimeType: "application/pdf" }, features: feature, pages: [1, 2] }] }
    : { requests: [{ image: { content: data }, features: feature, imageContext: { languageHints: ["en", "es"] } }] };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  let json: unknown;
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal, cache: "no-store" });
    json = await r.json().catch(() => null);
    if (!r.ok) { console.error("vision:", r.status, JSON.stringify(json).slice(0, 300)); return fail("error"); }
  } catch (e) { console.error("vision:", e); return fail("error"); } finally { clearTimeout(timer); }

  // images:annotate → responses[0]; files:annotate → responses[0].responses[] (una por página)
  type Page = { blocks?: { paragraphs?: { words?: { boundingBox?: { vertices?: { x?: number; y?: number }[] }; symbols?: { text?: string }[] }[] }[] }[] };
  type Resp = { fullTextAnnotation?: { text?: string; pages?: Page[] } };
  const top = (json as { responses?: (Resp & { responses?: Resp[] })[] })?.responses?.[0];
  const parts: Resp[] = pdf ? top?.responses ?? [] : top ? [top] : [];
  const rows: string[] = [];
  let plain = "";
  for (const p of parts) {
    plain += `${p.fullTextAnnotation?.text ?? ""}\n`;
    for (const page of p.fullTextAnnotation?.pages ?? []) {
      const words: VisionWord[] = [];
      for (const bl of page.blocks ?? []) for (const pa of bl.paragraphs ?? []) for (const w of pa.words ?? []) {
        const text = (w.symbols ?? []).map((s) => s.text ?? "").join("");
        const box = (w.boundingBox?.vertices ?? []).map((v) => ({ x: v.x ?? 0, y: v.y ?? 0 }));
        if (text && box.length) words.push({ text, box });
      }
      rows.push(...rowsFromWords(words));
    }
  }
  if (!plain.trim()) return fail("unreadable");
  const scan = parseReceipt(rows.length ? rows : plain.split("\n"), plain);
  if (scan.total == null && !scan.vendor) return fail("unreadable");
  return NextResponse.json({ ok: true, scan });
}
