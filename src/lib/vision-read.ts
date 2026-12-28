import { rowsFromWords, type VisionWord } from "@/lib/receipt-parse";
import { uprightRows } from "@/lib/plate-rows";

// =====================================================================
// Paso 11.8 · Lectura de texto con Google Cloud Vision (lado del servidor).
// Devuelve las filas reconstruidas (palabras agrupadas por altura) y el texto sencillo.
// La llave vive solo en el servidor (GOOGLE_VISION_API_KEY).
// =====================================================================
export type VisionRead = { ok: true; rows: string[]; plain: string } | { ok: false; off: "error" | "unreadable" };

type Page = { blocks?: { paragraphs?: { words?: { boundingBox?: { vertices?: { x?: number; y?: number }[] }; symbols?: { text?: string }[] }[] }[] }[] };
type Resp = { fullTextAnnotation?: { text?: string; pages?: Page[] } };

// upright: la placa puede venir de lado o de cabeza; se endereza con la dirección en que están escritas las palabras
export async function visionRead(key: string, data: string, mime: string, upright = false): Promise<VisionRead> {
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
    if (!r.ok) { console.error("vision:", r.status, JSON.stringify(json).slice(0, 300)); return { ok: false, off: "error" }; }
  } catch (e) { console.error("vision:", e); return { ok: false, off: "error" }; } finally { clearTimeout(timer); }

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
      rows.push(...(upright ? uprightRows(words) : rowsFromWords(words)));
    }
  }
  if (!plain.trim()) return { ok: false, off: "unreadable" };
  return { ok: true, rows, plain };
}
