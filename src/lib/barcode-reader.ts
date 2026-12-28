"use client";

// Lector de códigos de barras y QR (mismo motor en Android, iPhone y computadora). El wasm se sirve desde la app (/zxing/):
// si se pide a internet, la política de seguridad (CSP) lo bloquea y el lector no abre.
export type Reader = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type Ctor = new (o?: object) => Reader;
export const BAR_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "code_93", "itf", "codabar", "qr_code", "data_matrix"];
export async function wasmReader(formats: string[] = BAR_FORMATS): Promise<Reader> {
  const m = await import("barcode-detector/ponyfill");
  try { m.setZXingModuleOverrides({ locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? `/zxing/${path}` : prefix + path) }); } catch { /* ya estaba puesto */ }
  return new (m.BarcodeDetector as unknown as Ctor)({ formats });
}
// Los códigos que trae una foto (la placa de un equipo trae el modelo y la serie). Nunca detiene lo demás: si falla o tarda, [].
export async function codesInPhoto(file: Blob, ms = 6000): Promise<string[]> {
  const read = (async () => {
    const [d, bmp] = await Promise.all([wasmReader(["code_128", "code_39", "code_93", "itf", "qr_code", "data_matrix"]), createImageBitmap(file)]), out = new Set<string>();
    try {
      for (const max of [Math.max(bmp.width, bmp.height), 2000]) { // en grande y un poco más chica (la borrosa se lee mejor así)
        const k = Math.min(1, max / Math.max(bmp.width, bmp.height), 4000 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
        c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
        for (const b of await d.detect(c)) { const v = b.rawValue?.trim(); if (v && v.length <= 200) out.add(v); }
        if (out.size > 1) break;
      }
    } finally { bmp.close?.(); }
    return Array.from(out).slice(0, 12);
  })().catch(() => []);
  return Promise.race([read, new Promise<string[]>((r) => setTimeout(() => r([]), ms))]);
}
