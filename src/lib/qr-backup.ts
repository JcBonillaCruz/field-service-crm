
import type { SupabaseClient } from "@supabase/supabase-js";
import type { QrRecord } from "@/lib/qr-codes";

// =====================================================================
// Paso QR.2 · Respaldo de códigos QR en un archivo propio de BrightPro (.bpqr)
//   Lleva TODO: el mismo enlace corto (código), contenido, diseño, el logo subido (adentro del archivo)
//   y el historial de escaneos. Al importarlo en otra cuenta/ambiente (ej. de beta a producción)
//   queda exactamente igual y el sticker impreso sigue funcionando.
// =====================================================================
const MAGIC = "BRIGHTPRO-QR/1";
type Packed = { code: string; name: string; kind: string; dynamic: boolean; content: unknown; target: string; design: Record<string, unknown>; created_at: string; logoData?: string | null; scans: unknown[] };

async function toDataUrl(src: string): Promise<string | null> {
  try { const b = await (await fetch(src)).blob(); return await new Promise((r) => { const f = new FileReader(); f.onload = () => r(String(f.result)); f.readAsDataURL(b); }); } catch { return null; }
}
const b64 = (s: string) => { const bytes = new TextEncoder().encode(s); let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000))); return btoa(bin); };
const unb64 = (s: string) => { const bin = atob(s); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new TextDecoder().decode(bytes); };

export async function exportQrCodes(sb: SupabaseClient, codes: QrRecord[], company: string) {
  const ids = codes.map((c) => c.id);
  const scans: Record<string, unknown[]> = {};
  for (let i = 0; i < ids.length; i += 50) {
    const { data } = await sb.from("qr_scans").select("qr_id, scanned_at, city, region, country, lat, lng, device, os, browser, ip_hash").in("qr_id", ids.slice(i, i + 50)).limit(20000);
    (data ?? []).forEach((s) => { const k = (s as { qr_id: string }).qr_id; (scans[k] ??= []).push({ ...s, qr_id: undefined }); });
  }
  const packed: Packed[] = [];
  for (const c of codes) {
    const d = (c.design ?? {}) as Record<string, unknown>;
    packed.push({ code: c.code, name: c.name, kind: c.kind, dynamic: c.dynamic, content: c.content, target: c.target, design: d, created_at: c.created_at,
      logoData: d.logoMode === "upload" && typeof d.logoUrl === "string" ? await toDataUrl(d.logoUrl) : null, scans: scans[c.id] ?? [] });
  }
  const body = JSON.stringify({ format: "brightpro-qr", version: 1, exported_at: new Date().toISOString(), from: window.location.origin, company, codes: packed });
  const text = `${MAGIC}\n${b64(body)}`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/octet-stream" }));
  const day = new Date().toISOString().slice(0, 10);
  a.download = `${(codes.length === 1 ? codes[0].name : `qr-${company}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "qr"}-${day}.bpqr`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export type ImportResult = { ok: number; failed: { name: string; reason: string }[] };
export async function importQrFile(sb: SupabaseClient, companyId: string, file: File): Promise<ImportResult> {
  const raw = await file.text();
  if (!raw.startsWith(MAGIC)) throw new Error("bad_file");
  let data: { format?: string; codes?: Packed[] };
  try { data = JSON.parse(unb64(raw.slice(MAGIC.length).trim())); } catch { throw new Error("bad_file"); }
  if (data.format !== "brightpro-qr" || !Array.isArray(data.codes)) throw new Error("bad_file");
  const res: ImportResult = { ok: 0, failed: [] };
  for (const c of data.codes) {
    const design = { ...(c.design ?? {}) };
    if (c.logoData && design.logoMode === "upload") {
      try {
        const blob = await (await fetch(c.logoData)).blob();
        const ext = (blob.type.split("/")[1] || "png").replace("svg+xml", "svg").replace(/[^a-z0-9]/g, "");
        const path = `${companyId}/${c.code}-${Date.now()}.${ext}`;
        const up = await sb.storage.from("qr-logos").upload(path, blob, { upsert: true, contentType: blob.type || undefined });
        if (!up.error) design.logoUrl = sb.storage.from("qr-logos").getPublicUrl(path).data.publicUrl;
      } catch { /* se queda el enlace del logo original */ }
    }
    const { error } = await sb.rpc("qr_import", { p_company: companyId, p_rec: { ...c, design, logoData: undefined, scans: undefined }, p_scans: c.scans ?? [] });
    if (error) res.failed.push({ name: c.name || c.code, reason: /code_taken/.test(error.message) ? "code_taken" : "error" }); else res.ok++;
  }
  return res;
}
