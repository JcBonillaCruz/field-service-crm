"use client";

import type { NameplateScan } from "@/lib/nameplate-parse";
import { shrinkImage } from "@/lib/receipt-scan-client";
import { codesInPhoto } from "@/lib/barcode-reader";

// Paso 11.8 · Lado del navegador: achica la foto de la placa y la manda a /api/equipment/scan.
export type NameplateResult = { ok: true; scan: NameplateScan } | { ok: false; off: string };

const toB64 = (blob: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1] ?? "");
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

export async function scanNameplate(file: File): Promise<NameplateResult> {
  if (!file.type.startsWith("image/")) return { ok: false, off: "unreadable" };
  // Los códigos de barras de la misma foto comprueban la serie y el modelo. Letra chica: más resolución que el recibo.
  const [codes, big] = await Promise.all([codesInPhoto(file), shrinkImage(file, 3000)]);
  const blob = big.size > 3 * 1024 * 1024 ? await shrinkImage(file, 2200) : big; // Vercel no acepta más de 4.5 MB
  if (blob.size > 3.2 * 1024 * 1024) return { ok: false, off: "unreadable" };
  try {
    const r = await fetch("/api/equipment/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: await toB64(blob), mime: blob.type || "image/jpeg", codes }) });
    const j = (await r.json().catch(() => null)) as NameplateResult | null;
    return j ?? { ok: false, off: "error" };
  } catch { return { ok: false, off: "error" }; }
}
