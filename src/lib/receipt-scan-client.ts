"use client";

import type { ReceiptScan } from "@/lib/receipt-parse";

// Paso 11.4 · Lado del navegador: achica la foto (rápido de subir y suficiente para leer) y la manda a /api/expenses/scan.
export type ScanResult = { ok: true; scan: ReceiptScan } | { ok: false; off: string };

const toB64 = (blob: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1] ?? "");
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

// Lado más largo 2000 px en JPEG: el texto pequeño del recibo se sigue leyendo y pesa ~300–600 KB
export async function shrinkImage(file: File, max = 2000): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d");
    if (!g) return file;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const out = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.85));
    return out && out.size < file.size ? out : file;
  } catch { return file; }
}

export async function scanReceipt(file: File): Promise<ScanResult> {
  const pdf = file.type === "application/pdf";
  if (pdf && file.size > 4 * 1024 * 1024) return { ok: false, off: "unreadable" };
  const blob = pdf ? file : await shrinkImage(file);
  if (blob.size > 4 * 1024 * 1024) return { ok: false, off: "unreadable" };
  const mime = pdf ? "application/pdf" : blob.type || "image/jpeg";
  try {
    const r = await fetch("/api/expenses/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: await toB64(blob), mime }) });
    const j = (await r.json().catch(() => null)) as ScanResult | null;
    return j ?? { ok: false, off: "error" };
  } catch { return { ok: false, off: "error" }; }
}
