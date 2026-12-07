"use client";

import type { NameplateScan } from "@/lib/nameplate-parse";
import { shrinkImage } from "@/lib/receipt-scan-client";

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
  const blob = await shrinkImage(file, 2400); // placas con letra chica: un poco más de resolución que el recibo
  if (blob.size > 4 * 1024 * 1024) return { ok: false, off: "unreadable" };
  try {
    const r = await fetch("/api/equipment/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: await toB64(blob), mime: blob.type || "image/jpeg" }) });
    const j = (await r.json().catch(() => null)) as NameplateResult | null;
    return j ?? { ok: false, off: "error" };
  } catch { return { ok: false, off: "error" }; }
}
