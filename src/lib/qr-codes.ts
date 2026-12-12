// =====================================================================
// Paso QR.1 · Códigos QR guardados y dinámicos
//   · Cada código se guarda en qr_codes (contenido + diseño).
//   · DINÁMICO: el QR lleva un enlace corto (<app>/q/<code>). Lo que se escanea se decide en ese
//     momento con la información guardada → se puede cambiar el teléfono o la página sin reimprimir.
//   · Wi‑Fi siempre es fijo (el teléfono necesita los datos dentro del código).
// =====================================================================
import type { QrOptions } from "@/lib/qr-design";

export type QrKind = "url" | "phone" | "sms" | "whatsapp" | "review" | "email" | "vcard" | "wifi" | "text";
export const QR_KINDS: QrKind[] = ["url", "phone", "sms", "whatsapp", "review", "email", "vcard", "wifi", "text"];
export const canBeDynamic = (k: QrKind) => k !== "wifi";

export type QrFields = Record<string, string>;
export type QrDesign = Omit<QrOptions, "text" | "logo"> & { logoMode?: "company" | "upload" | "none"; logoUrl?: string | null; logoFillAsked?: boolean };
export type QrRecord = {
  id: string; company_id: string; code: string; name: string; kind: QrKind; dynamic: boolean;
  content: QrFields; target: string; design: QrDesign;
  scan_count: number; last_scan_at: string | null; created_at: string; updated_at: string; deleted_at: string | null;
  downloads?: QrDownload[];
};
// Paso QR.5: cada descarga deja una versión (qué llevaba el código cuando se imprimió)
export type QrDownload = { at: string; format: string; size: number; kind: QrKind; dynamic: boolean; summary: string; content: QrFields; name: string };
// Paso QR.2: colores oficiales de la marca (como los manda el diseñador)
export type BrandColor = { id: string; name: string; hex: string; cmyk: string | null };
export const QR_SELECT = "id, company_id, code, name, kind, dynamic, content, target, design, scan_count, last_scan_at, created_at, updated_at, deleted_at, downloads";

export const DEFAULT_DESIGN: QrDesign = {
  ec: "M", margin: 4, body: "rounded", eyeFrame: "rounded", eyeInner: "rounded", fg: "#1a2744", bg: "#ffffff", eyeFrameColor: "#e8713a", eyeInnerColor: "#1a2744",
  transparent: false, gradient: "none", fg2: "#0f766e", gradientAngle: 45, logoSize: 0.22, logoPad: 1, logoRadius: 0.32, logoBg: true,
  frame: "bottom", frameText: "Scan me", frameColor: "#1a2744", frameTextColor: "#ffffff", radius: 0.06,
  eyeRot: 0, eyeRotEach: [0, 0, 0], eyeFollow: false, logoStyle: "card", logoBorder: "#e3e8ee", logoRound: 0, logoFill: "white", starColor: "#f5c52b",
};

const digits = (s: string) => (s || "").replace(/\D/g, "");
export const intlPhone = (s: string) => { const d = digits(s); return d.length === 10 ? `1${d}` : d; };
const esc = (s: string) => (s || "").replace(/[\\;,:"]/g, (m) => `\\${m}`);
export const withScheme = (u: string) => { const v = (u || "").trim(); return !v ? "" : /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`; };

// Lo que va dentro del código (fijo) o a donde manda el enlace corto (dinámico)
export function qrPayload(kind: QrKind, f: QrFields, company = ""): string {
  switch (kind) {
    case "url": return withScheme(f.url) || "https://";
    case "phone": return `tel:+${intlPhone(f.phone)}`;
    case "sms": return `SMSTO:+${intlPhone(f.phone)}:${f.msg ?? ""}`;
    case "whatsapp": return `https://wa.me/${intlPhone(f.phone)}?text=${encodeURIComponent(f.msg ?? "")}`;
    case "review": return withScheme(f.review) || "https://g.page/r/";
    case "email": return `mailto:${f.email ?? ""}?subject=${encodeURIComponent(f.subject ?? "")}`;
    case "wifi": return `WIFI:T:WPA;S:${esc(f.ssid)};P:${esc(f.pass)};;`;
    case "vcard": return vcard(f, company);
    default: return f.text || " ";
  }
}
export function vcard(f: QrFields, company = "") {
  return ["BEGIN:VCARD", "VERSION:3.0", `N:${f.last ?? ""};${f.first ?? ""}`, `FN:${`${f.first ?? ""} ${f.last ?? ""}`.trim() || f.org || company}`, f.org && `ORG:${f.org}`, f.title && `TITLE:${f.title}`,
    f.phone && `TEL;TYPE=WORK,VOICE:+${intlPhone(f.phone)}`, f.email && `EMAIL:${f.email}`, f.url && f.url !== "https://" && `URL:${withScheme(f.url)}`, f.address && `ADR;TYPE=WORK:;;${f.address}`, "END:VCARD"].filter(Boolean).join("\n");
}
// Para la lista: lo que hace el código, en corto
export function qrSummary(kind: QrKind, f: QrFields) {
  const ph = (f.phone || "").trim();
  switch (kind) {
    case "url": return (f.url || "").replace(/^https?:\/\//, "");
    case "review": return (f.review || "").replace(/^https?:\/\//, "");
    case "phone": case "sms": case "whatsapp": return ph;
    case "email": return f.email || "";
    case "vcard": return `${f.first ?? ""} ${f.last ?? ""}`.trim() || f.org || "";
    case "wifi": return f.ssid || "";
    default: return (f.text || "").slice(0, 60);
  }
}

// Código corto: sin letras que se confunden (0/O, 1/l/I)
const ABC = "23456789abcdefghjkmnpqrstuvwxyz";
export function newShortCode(len = 7) {
  const a = new Uint32Array(len);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (x) => ABC[x % ABC.length]).join("");
}
export const shortUrl = (origin: string, code: string) => `${origin.replace(/\/+$/, "")}/q/${code}`;
