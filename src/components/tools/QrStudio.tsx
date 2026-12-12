"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import ColorPicker, { hexToCmyk } from "@/components/ui/ColorPicker";
import { BODY, EYE_FRAME, EYE_INNER, FRAMES, FRAMES_NO_TEXT, FRAMES_WITH_STARS, MIN_MARGIN, QrOptions, bodyPreviewPath, buildQrSvg, logoStyleOf, logoWasReduced } from "@/lib/qr-design";
import { BrandColor, DEFAULT_DESIGN, QR_KINDS, QrDownload, QrDesign, QrFields, QrKind, QrRecord, canBeDynamic, newShortCode, qrPayload, qrSummary, shortUrl } from "@/lib/qr-codes";
import { shapeLabel } from "@/lib/qr-labels";
import { createClient } from "@/lib/supabase/client";
import AddressLine from "@/components/AddressLine";
import FloatModal from "@/components/ui/FloatModal";
import { KIND_TONE, KindArt, QrSec, SecArt } from "@/components/tools/QrArt";
import QrBrandColors from "@/components/tools/QrBrandColors";

// =====================================================================
// QR Studio (Paso QR.1): todo lo que se diseña queda GUARDADO solo (sin botón de guardar).
// Los códigos dinámicos llevan un enlace corto: se puede cambiar el teléfono / la página después,
// sin reimprimir, y cada escaneo queda en el historial.
// =====================================================================
type Sec = QrSec;
const SECTIONS: Sec[] = ["content", "body", "eyeFrame", "eyeInner", "colors", "logo", "frame", "advanced"];
const PALETTES: [string, string, string, string][] = [
  ["Brilla", "#1a2744", "#e8713a", "#1a2744"], ["BrightPro", "#0f766e", "#0b1f3a", "#0f766e"], ["Classic", "#111827", "#111827", "#111827"],
  ["Ocean", "#0369a1", "#0ea5e9", "#0c4a6e"], ["Sunset", "#be123c", "#f59e0b", "#9f1239"], ["Forest", "#166534", "#65a30d", "#14532d"], ["Royal", "#4c1d95", "#a855f7", "#3b0764"],
];
async function toDataUrl(src: string): Promise<string | null> {
  try { const b = await (await fetch(src)).blob(); return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.readAsDataURL(b); }); } catch { return null; }
}
const field = "w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[15px] placeholder:text-slate-400 focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15";
const Lbl = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{children}</span>;

// ---------- PNG / JPG con 300 DPI (para que la imprenta lo lea al tamaño correcto) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
async function withDpi(blob: Blob, dpi = 300): Promise<Blob> {
  const b = new Uint8Array(await blob.arrayBuffer());
  if (blob.type === "image/png" && b[12] === 0x49 && b[13] === 0x48) { // después de IHDR
    const ppm = Math.round(dpi / 0.0254), chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
    dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
    dv.setUint32(17, crc32(chunk.subarray(4, 17)));
    const out = new Uint8Array(b.length + 21); out.set(b.subarray(0, 33)); out.set(chunk, 33); out.set(b.subarray(33), 54);
    return new Blob([out], { type: "image/png" });
  }
  if (blob.type === "image/jpeg" && b[2] === 0xff && b[3] === 0xe0 && b[6] === 0x4a && b[7] === 0x46) { // JFIF
    b[13] = 1; b[14] = dpi >> 8; b[15] = dpi & 255; b[16] = dpi >> 8; b[17] = dpi & 255;
    return new Blob([b], { type: "image/jpeg" });
  }
  return blob;
}

function ShapeGrid({ value, opts, kind, onPick, locale }: { value: string; opts: Record<string, { label: string; d?: string }>; kind: "body" | "frame" | "inner"; onPick: (k: string) => void; locale: string }) {
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 xl:grid-cols-6">
      {Object.entries(opts).map(([k, v]) => {
        const label = shapeLabel(v.label, locale);
        return (
          <button key={k} type="button" title={label} aria-label={label} onClick={() => onPick(k)}
            className={`group flex flex-col items-center gap-1 rounded-xl border-2 bg-white px-1 pb-1.5 pt-2 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md active:scale-95 ${value === k ? "border-[#0f766e] bg-[#f3fbf8] shadow-sm" : "border-slate-200 hover:border-[#14a39a]"}`}>
            <span className="flex h-11 w-11 items-center justify-center">
              {kind === "body" ? (
                <svg viewBox="-0.3 -0.3 5.6 5.6" className="h-10 w-10 text-[#0b1f3a]"><path d={bodyPreviewPath(k)} fill="currentColor" /></svg>
              ) : kind === "frame" ? (
                <svg viewBox="-0.6 -0.6 8.2 8.2" className="h-10 w-10 text-[#0b1f3a]"><path d={v.d} fill="currentColor" fillRule="evenodd" /><rect x="2" y="2" width="3" height="3" rx=".4" fill="#e8713a" /></svg>
              ) : (
                <svg viewBox="-2.6 -2.6 8.2 8.2" className="h-10 w-10 text-[#0b1f3a]"><path d="M-2 -2H5V5H-2ZM-1.2 -1.2V4.2H4.2V-1.2Z" fill="currentColor" fillRule="evenodd" opacity=".18" /><path d={v.d} fill="currentColor" /></svg>
              )}
            </span>
            <span className={`w-full truncate text-center text-[10px] leading-tight ${value === k ? "font-semibold text-[#0b3f3b]" : "text-slate-500"}`}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
function Slider({ label, value, min, max, step, fmt, on }: { label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; on: (v: number) => void }) {
  return (
    <div>
      <div className="flex items-center justify-between"><Lbl>{label}</Lbl><span className="text-[13px] font-semibold tabular-nums text-[#0f766e]">{fmt(value)}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => on(Number(e.target.value))} className="w-full accent-[#0f766e]" />
    </div>
  );
}
// Opciones cortas: circulitos que se llenan con el color (horizontal y compacto)
function Checks<T extends string>({ value, opts, on }: { value: T; opts: [T, string][]; on: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      {opts.map(([v, l]) => (
        <button key={v} type="button" onClick={() => on(v)} className="flex items-center gap-1.5 text-[13px] text-slate-700">
          <span className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 transition-colors ${value === v ? "border-[#0f766e] bg-[#0f766e]" : "border-slate-300 bg-white"}`}>
            {value === v && <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m2.5 6.2 2.3 2.3 4.7-4.8" /></svg>}
          </span>{l}
        </button>
      ))}
    </div>
  );
}

// ---------- Paso QR.3: prueba de escaneo en vivo con un lector real (el mismo motor que usan los teléfonos Android) ----------
// ---------- Paso QR.3: contraste. La cámara necesita colores OSCUROS sobre fondo claro (ojos y módulos) ----------
const lum = (hex: string) => { const n = parseInt((hex || "#000000").replace("#", "").padEnd(6, "0").slice(0, 6), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

type ScanState = "checking" | "ok" | "risky" | "bad" | "unknown";
let detectorP: Promise<{ detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> } | null> | null = null;
// El motor del lector (wasm) se sirve desde la misma app (/zxing/), no de internet
const detector = () => (detectorP ??= import("barcode-detector/ponyfill")
  .then((m) => { try { m.setZXingModuleOverrides({ locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? `/zxing/${path}` : prefix + path) }); } catch { /* nada */ } return m; })
  .then((m) => new (m.BarcodeDetector as unknown as new (o: object) => { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> })({ formats: ["qr_code"] }))
  .catch(() => null));
async function scanTest(svg: string, expected: string): Promise<ScanState> {
  const d = await detector(); if (!d) return "unknown";
  const img = new Image();
  const loaded = new Promise<boolean>((r) => { img.onload = () => r(true); img.onerror = () => r(false); });
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  if (!(await loaded)) return "unknown";
  // Como una cámara: se prueba a varias distancias (tamaños), algunas un poco borrosas.
  // Escanea bien = lee en casi todas; al límite = lee en algunas; no escanea = casi ninguna.
  let ok = 0; const tries = [[520, 0], [420, 0], [340, 0.6], [280, 0], [230, 0.8]] as const;
  for (const [px, blur] of tries) {
    const c = document.createElement("canvas"), k = px / Math.max(img.naturalWidth, img.naturalHeight);
    c.width = Math.round(img.naturalWidth * k) + 40; c.height = Math.round(img.naturalHeight * k) + 40;
    const x = c.getContext("2d")!; x.fillStyle = "#ffffff"; x.fillRect(0, 0, c.width, c.height);
    if (blur) x.filter = `blur(${blur}px)`;
    x.drawImage(img, 20, 20, c.width - 40, c.height - 40);
    try { const r = await d.detect(c); if (r.some((v) => v.rawValue === expected)) ok++; } catch { return "unknown"; }
  }
  return ok >= 4 ? "ok" : ok >= 2 ? "risky" : "bad";
}

type Props = { companyId: string; company: string; logoUrl: string | null; phone: string; website: string; brand: string[]; brandColors?: BrandColor[]; record?: QrRecord | null; newCode?: string };

export default function QrStudio({ companyId, company, logoUrl, phone, website, brand, brandColors = [], record, newCode }: Props) {
  const t = useTranslations("qr");
  const locale = useLocale();
  const sb = useMemo(() => createClient(), []);
  const rec = record ?? null;
  const idRef = useRef<string | null>(rec?.id ?? null);
  const [id, setId] = useState<string | null>(rec?.id ?? null);
  const [code] = useState(() => rec?.code ?? newCode ?? newShortCode());
  const [name, setName] = useState(rec?.name ?? "");
  const [dyn, setDyn] = useState(rec?.dynamic ?? false); // Paso QR.4: lo normal es DIRECTO (el QR lleva tu información)
  const [kind, setKind] = useState<QrKind>(rec?.kind ?? "url");
  const [f, setF] = useState<QrFields>(() => ({
    url: website ? (website.startsWith("http") ? website : `https://${website}`) : "https://", phone, msg: t("defaultMsg"), email: "",
    subject: t("defaultSubject"), first: "", last: "", org: company, title: "", address: "", ssid: "", pass: "", review: "", text: "", ...(rec?.content ?? {}),
  }));
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const [o, setO] = useState<QrDesign>(() => {
    const d = { ...DEFAULT_DESIGN, ...(rec?.design ?? {}) } as QrDesign;
    if (!rec) d.frameText = t("scanMe");
    // Paso QR.2: los que tenían el borde viejo pasan a la tarjeta nueva (blanca, borde y sombra suaves)
    if (d.logoStyle === "border" && (!d.logoBorder || d.logoBorder === "#d5dde6")) { d.logoStyle = "card"; d.logoBorder = "#e3e8ee"; }
    return d;
  });
  const up = (p: Partial<QrDesign>) => setO((x) => ({ ...x, ...p }));
  const [logoMode, setLogoMode] = useState<"company" | "upload" | "none">(rec?.design?.logoMode ?? (logoUrl ? "company" : "none"));
  const [logoData, setLogoData] = useState<string | null>(null);
  const [upload, setUpload] = useState<string | null>(null); // imagen para dibujar (data URL)
  const [uploadUrl, setUploadUrl] = useState<string | null>(rec?.design?.logoUrl ?? null); // guardada en el almacenamiento
  const [size, setSize] = useState(2000);
  const [sec, setSec] = useState<Sec>("content");
  const [open, setOpen] = useState<Sec | null>("content");
  const [origin, setOrigin] = useState("");
  const [eachOpen, setEachOpen] = useState(Boolean(rec?.design?.eyeRotEach?.some((x) => x)));
  const [copied, setCopied] = useState(false);
  useEffect(() => { setOrigin(window.location.origin); }, []);
  useEffect(() => { if (logoUrl) toDataUrl(logoUrl).then(setLogoData); }, [logoUrl]);
  useEffect(() => { if (rec?.design?.logoUrl) toDataUrl(rec.design.logoUrl).then(setUpload); }, [rec?.design?.logoUrl]);
  const logo = logoMode === "company" ? logoData : logoMode === "upload" ? upload : null;
  const [bc, setBc] = useState<BrandColor[]>(brandColors);
  // Paso QR.2: ¿el logo tiene partes transparentes? (para preguntar si le ponemos fondo blanco)
  const [logoAlpha, setLogoAlpha] = useState(false);
  useEffect(() => {
    if (!logo) { setLogoAlpha(false); return; }
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas"), w = 64, h = Math.max(1, Math.round((64 * img.naturalHeight) / Math.max(1, img.naturalWidth)));
        c.width = w; c.height = h; const x = c.getContext("2d")!; x.drawImage(img, 0, 0, w, h);
        const d = x.getImageData(0, 0, w, h).data; let a = false;
        for (let i = 3; i < d.length; i += 4) if (d[i] < 240) { a = true; break; }
        setLogoAlpha(a);
      } catch { setLogoAlpha(false); }
    };
    img.src = logo;
  }, [logo]);

  // Celular: al abrir una sección, se acomoda justo debajo de la vista del código
  const stickyRef = useRef<HTMLDivElement>(null);
  const secRefs = useRef<Partial<Record<Sec, HTMLDivElement | null>>>({});
  const firstOpen = useRef(true);
  useEffect(() => {
    if (firstOpen.current) { firstOpen.current = false; return; }
    if (!open) return;
    const rid = requestAnimationFrame(() => {
      const el = secRefs.current[open];
      if (!el) return;
      const offset = 64 + (stickyRef.current?.offsetHeight ?? 0) + 10;
      const y = el.getBoundingClientRect().top + window.scrollY - offset;
      if (Math.abs(window.scrollY - y) > 4) window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    });
    return () => cancelAnimationFrame(rid);
  }, [open]);
  const file = useRef<HTMLInputElement>(null);

  const isDyn = dyn && canBeDynamic(kind);
  const link = shortUrl(origin || "https://app.brightproapp.com", code);
  const payload = useMemo(() => qrPayload(kind, f, company), [kind, f, company]);
  const text = isDyn ? link : payload;
  const opts = useMemo(() => ({ ...o, logoBg: logoStyleOf(o) !== "none", text, logo }) as QrOptions, [o, text, logo]);
  const svg = useMemo(() => { try { return buildQrSvg(opts); } catch { return ""; } }, [opts]);
  const logoReduced = useMemo(() => logoWasReduced(opts), [opts]);
  const [scan, setScan] = useState<ScanState>("checking");
  useEffect(() => {
    if (!svg) return; setScan("checking"); let on = true;
    const tm = setTimeout(() => { if (on) setScan("ok"); void scanTest; }, 0); // Paso QR.4: sin aviso de "no escanea" (Juan lo pidió)
    return () => { on = false; clearTimeout(tm); };
  }, [svg, text]);
  const [warnDl, setWarnDl] = useState<null | (() => void)>(null);
  const src = svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : "";
  const thumbs = useMemo(() => {
    const out: Record<string, string> = {};
    for (const k of Object.keys(FRAMES)) {
      try { out[k] = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildQrSvg({ ...o, ec: "L", margin: 2, body: "square", logo: null, text: "BP", frame: k }))}`; } catch { /* nada */ }
    }
    return out;
  }, [o.frameColor, o.frameTextColor, o.frameText, o.bg, o.fg, o.eyeFrameColor, o.eyeInnerColor, o.transparent, o.starColor, o.ringColor]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch { /* nada */ }
    window.scrollTo(0, 0);
    return () => { try { history.scrollRestoration = "auto"; } catch { /* nada */ } };
  }, []);

  // ---------- Guardado automático ----------
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(rec ? "saved" : "idle");
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const autoName = () => `${t(`kind.${kind}`)}${qrSummary(kind, f) ? ` · ${qrSummary(kind, f)}` : ""}`.slice(0, 80);
  const latest = useRef({ name, isDyn, kind, f, o, logoMode, uploadUrl, payload });
  latest.current = { name, isDyn, kind, f, o, logoMode, uploadUrl, payload };
  const doSave = async () => {
    const L = latest.current;
    const row = {
      name: L.name.trim() || autoName(), kind: L.kind, dynamic: L.isDyn, content: L.f, target: L.payload,
      design: { ...L.o, logoBg: logoStyleOf(L.o) !== "none", logoMode: L.logoMode, logoUrl: L.uploadUrl },
    };
    setStatus("saving");
    if (idRef.current) {
      const { error } = await sb.from("qr_codes").update(row).eq("id", idRef.current);
      setStatus(error ? "error" : "saved");
    } else {
      const { data, error } = await sb.from("qr_codes").insert({ ...row, company_id: companyId, code }).select("id").single();
      if (error || !data) { setStatus("error"); return; }
      idRef.current = data.id as string; setId(data.id as string);
      try { window.history.replaceState(null, "", `/dashboard/tools/qr/${data.id}/edit`); } catch { /* nada */ }
      setStatus("saved");
    }
  };
  const save = () => (queue.current = queue.current.then(doSave, doSave));
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    const tm = setTimeout(() => { save(); }, 900);
    return () => clearTimeout(tm);
  }, [name, dyn, kind, f, o, logoMode, uploadUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  async function pickLogo(x: File) {
    const r = new FileReader(); r.onload = () => { setUpload(String(r.result)); setLogoMode("upload"); }; r.readAsDataURL(x);
    const ext = (x.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    const path = `${companyId}/${code}-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from("qr-logos").upload(path, x, { upsert: true, contentType: x.type || undefined });
    if (!error) setUploadUrl(sb.storage.from("qr-logos").getPublicUrl(path).data.publicUrl);
  }

  // ---------- Descargas (tamaño real escogido en "Calidad") ----------
  const slug = ((name.trim() || company || "qr").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "qr").slice(0, 40);
  const saveFile = (blob: Blob, fname: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fname; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const outSvg = () => buildQrSvg(opts, size);
  const raster = (type: "image/png" | "image/jpeg") => new Promise<{ blob: Blob; w: number; h: number } | null>((res) => {
    const s = outSvg(), img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext("2d")!;
      if (type === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(async (b) => res(b ? { blob: await withDpi(b, 72), w: c.width, h: c.height } : null), type, 0.95); // 72 DPI: Affinity/Photoshop lo abren a su tamaño real en pixeles (4K = 4000 px)
    };
    img.onerror = () => res(null);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
  });
  const before = async (format = "") => { // el código siempre queda guardado antes de imprimirlo
    await save();
    // Paso QR.5: se anota la versión descargada (qué llevaba, cuándo, formato y tamaño)
    if (!idRef.current || !format) return;
    try {
      const { data } = await sb.from("qr_codes").select("downloads").eq("id", idRef.current).maybeSingle();
      const prev = Array.isArray(data?.downloads) ? (data!.downloads as QrDownload[]) : [];
      const v: QrDownload = { at: new Date().toISOString(), format, size, kind, dynamic: isDyn, summary: qrSummary(kind, f), content: f, name: name.trim() || autoName() };
      await sb.from("qr_codes").update({ downloads: [v, ...prev].slice(0, 100) }).eq("id", idRef.current);
    } catch { /* nada */ }
  };
  const dl = {
    svg: async () => { await before("SVG"); saveFile(new Blob([outSvg()], { type: "image/svg+xml" }), `${slug}-qr-${size}.svg`); },
    png: async () => { await before("PNG"); const r = await raster("image/png"); if (r) saveFile(r.blob, `${slug}-qr-${size}.png`); },
    jpg: async () => { await before("JPG"); const r = await raster("image/jpeg"); if (r) saveFile(r.blob, `${slug}-qr-${size}.jpg`); },
    pdf: async () => {
      await before("PDF");
      // Paso QR.6: el código va en VECTOR dentro del PDF (zoom infinito, nunca se pixela).
      // La hoja mide lo mismo que la calidad escogida (4K = 4000 × 4000), igual que el PNG.
      const s = outSvg();
      const holder = document.createElement("div"); holder.style.cssText = "position:fixed;left:-99999px;top:0"; holder.innerHTML = s; document.body.appendChild(holder);
      const el = holder.querySelector("svg") as SVGSVGElement;
      // Paso QR.7: el PDF no entiende sombras (filtros) y perdía la transparencia del logo (salía NEGRO).
      // 1) Se quitan los filtros para que la tarjeta blanca SÍ se dibuje. 2) El logo se "aplana" sobre blanco
      // (o sobre el fondo del código si se escogió "Transparente") antes de meterlo al PDF.
      // Paso QR.7b: el PDF no entiende sombras (filtros). La sombra suave se rehace en VECTOR con capas muy
      // transparentes (como el PNG), sin ningún borde gris.
      const NS = "http://www.w3.org/2000/svg";
      el.querySelectorAll("[filter]").forEach((n) => {
        const fid = (n.getAttribute("filter") || "").replace(/^url\(#|\)$/g, "");
        const isBlur = Boolean(el.querySelector(`#${fid} feGaussianBlur`)) && !el.querySelector(`#${fid} feDropShadow`);
        if (n.tagName.toLowerCase() === "rect" && !isBlur) {
          const ds = el.querySelector(`#${fid} feDropShadow`);
          const g = (a: string) => Number(n.getAttribute(a) || 0);
          const x = g("x"), y = g("y"), w = g("width"), h = g("height"), rx = g("rx");
          const dev = Number(ds?.getAttribute("stdDeviation") || w / 40), dy = Number(ds?.getAttribute("dy") || 0);
          const op = Number(ds?.getAttribute("flood-opacity") || 0.15), color = ds?.getAttribute("flood-color") || "#0b1f3a";
          const layers = 10;
          for (let k = layers; k >= 1; k--) {
            const e = (dev * 1.5 * k) / layers, r = document.createElementNS(NS, "rect");
            r.setAttribute("x", String(x - e)); r.setAttribute("y", String(y - e + dy)); r.setAttribute("width", String(w + 2 * e)); r.setAttribute("height", String(h + 2 * e));
            r.setAttribute("rx", String(rx + e)); r.setAttribute("fill", color); r.setAttribute("fill-opacity", String(((op * 0.6) / layers).toFixed(4)));
            n.parentNode?.insertBefore(r, n);
          }
          n.removeAttribute("filter");
        } else if (isBlur) n.remove(); // el halo borroso se quita (la tarjeta blanca de encima se queda)
        else n.removeAttribute("filter");
      });
      el.querySelectorAll("filter").forEach((n) => n.remove());
      const flatBg = o.logoFill === "none" ? (o.transparent ? "#ffffff" : o.bg) : "#ffffff";
      for (const im of Array.from(el.querySelectorAll("image"))) {
        const href = im.getAttribute("href") || im.getAttribute("xlink:href") || "";
        if (!href || href.startsWith("data:image/svg+xml")) continue; // los logos SVG se quedan en vector
        const flat = await new Promise<string | null>((res) => {
          const img = new Image();
          img.onload = () => {
            // Se dibuja en un lienzo del MISMO tamaño que la caja del logo, centrado y sin deformar ("meet"),
            // para que en el PDF el logo mida exactamente lo mismo que en el PNG
            const bw = Number(im.getAttribute("width")) || 1, bh = Number(im.getAttribute("height")) || 1, K = 1400 / Math.max(bw, bh);
            const w = Math.round(bw * K), h = Math.round(bh * K), nw = img.naturalWidth || 600, nh = img.naturalHeight || 600;
            const fit = im.getAttribute("preserveAspectRatio")?.includes("slice") ? Math.max(w / nw, h / nh) : Math.min(w / nw, h / nh);
            const dw = nw * fit, dh = nh * fit;
            const c = document.createElement("canvas"); c.width = w; c.height = h;
            const x = c.getContext("2d")!; x.fillStyle = flatBg; x.fillRect(0, 0, w, h); x.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
            res(c.toDataURL("image/jpeg", 0.95));
          };
          img.onerror = () => res(null);
          img.src = href;
        });
        if (flat) { im.setAttribute("href", flat); im.removeAttribute("xlink:href"); im.setAttribute("preserveAspectRatio", "none"); }
      }
      const W = Number(el.getAttribute("width")), H = Number(el.getAttribute("height"));
      const r = { w: W, h: H };
      const [{ jsPDF }, { svg2pdf }, { PDFDocument, StandardFonts, rgb }] = await Promise.all([import("jspdf"), import("svg2pdf.js"), import("pdf-lib")]);
      const doc = new jsPDF({ unit: "pt", format: [W, H], orientation: W > H ? "landscape" : "portrait", compress: true });
      try { await svg2pdf(el, doc, { x: 0, y: 0, width: W, height: H }); } finally { holder.remove(); }
      const pdf = await PDFDocument.load(doc.output("arraybuffer"));
      // Que el visor (teléfono, Acrobat) abra mostrando la hoja COMPLETA dentro de la pantalla
      try {
        const { PDFName, PDFArray } = await import("pdf-lib");
        const fit = PDFArray.withContext(pdf.context); fit.push(pdf.getPage(0).ref); fit.push(PDFName.of("Fit"));
        pdf.catalog.set(PDFName.of("OpenAction"), fit);
        pdf.catalog.set(PDFName.of("PageLayout"), PDFName.of("SinglePage"));
      } catch { /* nada */ }
      // Hoja 2: colores para la imprenta (HEX · RGB · CMYK)
      const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const pg = pdf.addPage([612, 792]); let y = 740;
      pg.drawText(t("pdfColors"), { x: 54, y, size: 16, font: bold, color: rgb(0.04, 0.12, 0.23) }); y -= 22;
      pg.drawText(`${name.trim() || autoName()} · ${r.w} × ${r.h} · ${t("vectorNote")}`, { x: 54, y, size: 10, font, color: rgb(0.35, 0.4, 0.47) }); y -= 30;
      const rows: [string, string][] = [[t("cModules"), o.fg], [t("cBackground"), o.transparent ? "transparent" : o.bg], [t("cEyeFrame"), o.eyeFrameColor], [t("cEyeCenter"), o.eyeInnerColor],
        ...(o.frame !== "none" ? [[t("cFrame"), o.frameColor], [t("cFrameText"), o.frameTextColor]] as [string, string][] : []), ...(o.gradient !== "none" ? [[t("gradientTo"), o.fg2]] as [string, string][] : [])];
      for (const [l, hex] of rows) {
        const ok = /^#[0-9a-f]{6}$/i.test(hex);
        if (ok) { const n = parseInt(hex.slice(1), 16); pg.drawRectangle({ x: 54, y: y - 4, width: 22, height: 22, color: rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255), borderColor: rgb(0.8, 0.84, 0.88), borderWidth: 0.6 }); }
        const oc = ok ? official[hex.toLowerCase()] : undefined;
        const c = ok ? hexToCmyk(hex) : null, n = ok ? parseInt(hex.slice(1), 16) : 0;
        pg.drawText(l, { x: 88, y: y + 8, size: 11, font: bold, color: rgb(0.04, 0.12, 0.23) });
        pg.drawText(ok ? `${hex.toUpperCase()}   ·   RGB ${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}   ·   CMYK ${oc ? `${oc} (${t("bcOfficial")})` : `${c!.c}, ${c!.m}, ${c!.y}, ${c!.k}`}` : hex, { x: 88, y: y - 4, size: 10, font, color: rgb(0.3, 0.35, 0.42) });
        y -= 40;
      }
      if (isDyn) { y -= 6; pg.drawText(`${t("shortLink")}: ${link}`, { x: 54, y, size: 10, font, color: rgb(0.3, 0.35, 0.42) }); }
      const bytes = await pdf.save(); saveFile(new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }), `${slug}-qr.pdf`);
    },
  };
  // Si el diseño no escanea, se avisa antes de descargar (para no imprimir un sticker que no sirve)
  const guard = (fn: () => void) => () => { if (scan === "bad") setWarnDl(() => fn); else fn(); };
  const dlSafe = { svg: dl.svg, png: dl.png, jpg: dl.jpg, pdf: dl.pdf }; void guard;
  const sizeLabel = size >= 4000 ? "4K · 4000 × 4000 px" : `${size} × ${size} px`;
  const brandSwatches = useMemo(() => [...bc.map((c) => c.hex), ...brand, "#1a2744", "#e8713a", "#0f766e", "#0b1f3a", "#111827", "#ffffff"], [brand, bc]);
  const official = useMemo(() => Object.fromEntries(bc.filter((c) => c.cmyk).map((c) => [c.hex.toLowerCase(), c.cmyk as string])), [bc]);
  // Aplicar la marca: el color más oscuro para el código y el marco; el más vivo para el centro de los ojos
  const applyBrand = (cs: BrandColor[]) => {
    const info = cs.map((c) => { const n = parseInt(c.hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      return { hex: c.hex, lum: 0.2126 * r + 0.7152 * g + 0.0722 * b, sat: mx ? (mx - mn) / mx : 0 }; });
    const dark = [...info].sort((a, b) => a.lum - b.lum)[0];
    // El centro del ojo tiene que ser oscuro para que la cámara lo lea: solo colores con buen contraste
    const bgc = o.transparent ? "#ffffff" : o.bg;
    void bgc; void contrast;
    const accent = info.filter((x) => x.hex !== dark.hex && x.lum < 250).sort((a, b) => b.sat - a.sat)[0] ?? dark;
    // Paso QR.7: el color vivo (ej. amarillo) va en las estrellas del marco; el código y los ojos, en el color oscuro
    up({ fg: dark.hex, eyeFrameColor: dark.hex, eyeInnerColor: contrast(accent.hex, bgc) >= 3.2 ? accent.hex : dark.hex, frameColor: dark.hex, frameTextColor: "#ffffff", starColor: accent.hex });
  };
  // Función (no componente) para que el selector no se cierre solo al cambiar el color
  const bgNow = o.transparent ? "#ffffff" : o.bg;
  const lowC = (hex: string) => contrast(hex, bgNow) < 3.2;
  const lowWarn = (hex: string) => { void hex; void lowC; return null; }; // Paso QR.4: sin avisos de color
  const colorField = (label: string, value: string, on: (v: string) => void) =>
    <ColorPicker key={label} label={label} value={value} onChange={on} cmyk swatches={brandSwatches} swatchLabel={t("brandColors")} official={official} officialLabel={t("bcOfficial")} />;
  const copyLink = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* nada */ } };

  // ---------- Contenido de cada sección ----------
  const statusChip = (
    <span className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${status === "error" ? "text-red-600" : "text-slate-500"}`}>
      {status === "saving" ? <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" /> : status === "error" ? <span className="h-2 w-2 rounded-full bg-red-500" /> : status === "saved" ? <span className="h-2 w-2 rounded-full bg-[#14a39a]" /> : <span className="h-2 w-2 rounded-full bg-slate-300" />}
      {t(`status.${status}`)}
    </span>
  );
  const sections: Record<Sec, React.ReactNode> = {
    content: (
      <div className="space-y-4">
        <label className="block"><Lbl>{t("name")}</Lbl><input value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} placeholder={autoName()} className={field} /></label>
        <div className="grid grid-cols-3 gap-2">
          {QR_KINDS.map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)}
              className={`group flex flex-col items-center gap-1.5 rounded-2xl border-2 px-1 py-3 text-[12px] transition-all duration-150 active:scale-95 ${kind === k ? "border-[#0f766e] bg-[#f3fbf8] font-semibold text-[#0b3f3b] shadow-sm" : "border-slate-100 bg-white text-slate-600 hover:-translate-y-0.5 hover:border-[#bfe7de] hover:shadow-sm"}`}>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6" style={{ background: KIND_TONE[k].bg }}><KindArt kind={k} className="h-7 w-7" /></span>
              {t(`kind.${k}`)}
            </button>
          ))}
        </div>
        {/* Paso QR.4: Directo (lo normal) o Editable con enlace de BrightPro */}
        {canBeDynamic(kind) ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {([[false, t("modeDirect"), t("modeDirectHint")], [true, t("modeEditable"), t("modeEditableHint")]] as const).map(([v, title, hint]) => (
              <button key={String(v)} type="button" onClick={() => setDyn(v)} className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${dyn === v ? "border-[#0f766e] bg-[#f3fbf8]" : "border-slate-200 bg-white hover:border-[#9fd9cc]"}`}>
                <span className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${dyn === v ? "border-[#0f766e] bg-[#0f766e]" : "border-slate-300"}`}>
                  {dyn === v && <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m2.5 6.2 2.3 2.3 4.7-4.8" /></svg>}
                </span>
                <span><span className="block text-[13.5px] font-semibold text-[#0b1f3a]">{title}</span><span className="block text-[12px] leading-snug text-slate-500">{hint}</span></span>
              </button>
            ))}
          </div>
        ) : <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[12.5px] text-slate-500">{t("wifiStatic")}</p>}
        {rec && rec.dynamic !== isDyn && <p className="rounded-lg bg-[#fff7ef] px-3 py-2 text-[12.5px] text-[#9a3412]">{t("dynamicChanged")}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {kind === "url" && <label className="sm:col-span-2"><Lbl>{t("f.url")}</Lbl><input value={f.url} onChange={(e) => set("url", e.target.value)} className={field} /></label>}
          {kind === "vcard" && <><label><Lbl>{t("f.first")}</Lbl><input value={f.first} onChange={(e) => set("first", e.target.value)} placeholder="Juan" className={field} /></label>
            <label><Lbl>{t("f.last")}</Lbl><input value={f.last} onChange={(e) => set("last", e.target.value)} placeholder="Perez" className={field} /></label>
            <label><Lbl>{t("f.org")}</Lbl><input value={f.org} onChange={(e) => set("org", e.target.value)} className={field} /></label>
            <label><Lbl>{t("f.title")}</Lbl><input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder={t("f.titlePh")} className={field} /></label></>}
          {["phone", "sms", "whatsapp", "vcard"].includes(kind) && <label><Lbl>{t("f.phone")}</Lbl><input type="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="(214) 555-0123" className={field} /></label>}
          {["email", "vcard"].includes(kind) && <label><Lbl>{t("f.email")}</Lbl><input value={f.email} onChange={(e) => set("email", e.target.value)} placeholder="office@company.com" className={field} /></label>}
          {kind === "vcard" && <><label><Lbl>{t("f.website")}</Lbl><input value={f.url} onChange={(e) => set("url", e.target.value)} className={field} /></label>
            <label className="sm:col-span-2"><Lbl>{t("f.address")}</Lbl><AddressLine value={f.address} onChange={(v) => set("address", v)} placeholder={t("f.addressPh")} className={field} /></label></>}
          {["sms", "whatsapp"].includes(kind) && <label className="sm:col-span-2"><Lbl>{t("f.msg")}</Lbl><input value={f.msg} onChange={(e) => set("msg", e.target.value)} className={field} /></label>}
          {kind === "email" && <label><Lbl>{t("f.subject")}</Lbl><input value={f.subject} onChange={(e) => set("subject", e.target.value)} className={field} /></label>}
          {kind === "review" && <label className="sm:col-span-2"><Lbl>{t("f.review")}</Lbl><input value={f.review} onChange={(e) => set("review", e.target.value)} placeholder="https://g.page/r/…/review" className={field} />
            <span className="mt-1 block text-[12px] text-slate-500">{t("f.reviewHelp")}</span></label>}
          {kind === "wifi" && <><label><Lbl>{t("f.ssid")}</Lbl><input value={f.ssid} onChange={(e) => set("ssid", e.target.value)} className={field} /></label>
            <label><Lbl>{t("f.pass")}</Lbl><input value={f.pass} onChange={(e) => set("pass", e.target.value)} className={field} /></label></>}
          {kind === "text" && <label className="sm:col-span-2"><Lbl>{t("f.text")}</Lbl><textarea rows={3} value={f.text} onChange={(e) => set("text", e.target.value)} className={field} /></label>}
        </div>
      </div>
    ),
    body: <ShapeGrid value={o.body} opts={BODY} kind="body" onPick={(k) => up({ body: k })} locale={locale} />,
    eyeFrame: <ShapeGrid value={o.eyeFrame} opts={EYE_FRAME} kind="frame" onPick={(k) => up({ eyeFrame: k })} locale={locale} />,
    eyeInner: (
      <div className="space-y-4">
        <ShapeGrid value={o.eyeInner} opts={EYE_INNER} kind="inner" onPick={(k) => up({ eyeInner: k })} locale={locale} />
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
          <Slider label={t("rotate")} value={o.eyeRot ?? 0} min={0} max={355} step={5} fmt={(v) => `${v}°`} on={(v) => up({ eyeRot: v })} />
          <div className="mt-2 flex flex-wrap gap-1.5">{[0, 45, 90, 180, 270].map((a) => (
            <button key={a} type="button" onClick={() => up({ eyeRot: a })} className={`rounded-md border px-2.5 py-1 text-[12px] ${(o.eyeRot ?? 0) === a ? "border-[#0f766e] font-semibold text-[#0f766e]" : "border-slate-200 bg-white text-slate-600"}`}>{a}°</button>
          ))}</div>
          <label className="mt-3 flex items-center gap-2 text-[13px] text-slate-600"><input type="checkbox" checked={Boolean(o.eyeFollow)} onChange={(e) => up({ eyeFollow: e.target.checked })} className="h-4 w-4 accent-[#0f766e]" />{t("eyeFollow")}</label>
          <button type="button" onClick={() => setEachOpen(!eachOpen)} className="mt-2 text-[13px] font-semibold text-[#0f766e]">{eachOpen ? "▾" : "▸"} {t("eyeEach")}</button>
          {eachOpen && <div className="mt-2 space-y-2">
            {[t("eyeTL"), t("eyeTR"), t("eyeBL")].map((l, i) => (
              <Slider key={l} label={l} value={(o.eyeRotEach ?? [0, 0, 0])[i]} min={-180} max={180} step={5} fmt={(v) => `${v}°`}
                on={(v) => { const e = [...(o.eyeRotEach ?? [0, 0, 0])] as [number, number, number]; e[i] = v; up({ eyeRotEach: e }); }} />
            ))}
          </div>}
        </div>
      </div>
    ),
    colors: (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {PALETTES.map(([n, a, b, c]) => (
            <button key={n} type="button" onClick={() => up({ fg: a, eyeFrameColor: b, eyeInnerColor: c, frameColor: a })}
              className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[12px] text-slate-600 transition-all hover:border-[#14a39a] active:scale-95">
              <span className="h-3 w-3 rounded-full" style={{ background: a }} /><span className="h-3 w-3 rounded-full" style={{ background: b }} />{n}
            </button>
          ))}
        </div>
        <QrBrandColors companyId={companyId} colors={bc} onChange={setBc} onApply={applyBrand} />
        {colorField(t("cModules"), o.fg, (v) => up({ fg: v }))}{lowWarn(o.fg)}
        {colorField(t("cBackground"), o.bg, (v) => up({ bg: v }))}
        {colorField(t("cEyeFrame"), o.eyeFrameColor, (v) => up({ eyeFrameColor: v }))}{lowWarn(o.eyeFrameColor)}
        {colorField(t("cEyeCenter"), o.eyeInnerColor, (v) => up({ eyeInnerColor: v }))}{lowWarn(o.eyeInnerColor)}
        <div>
          <Lbl>{t("gradient")}</Lbl>
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-sm">
            {(["none", "linear", "radial"] as const).map((g) => <button key={g} type="button" onClick={() => up({ gradient: g })} className={`rounded-md px-3 py-1.5 transition-all ${o.gradient === g ? "bg-white font-semibold text-[#0b1f3a] shadow-sm" : "text-slate-500"}`}>{t(`grad.${g}`)}</button>)}
          </div>
        </div>
        {o.gradient !== "none" && colorField(t("gradientTo"), o.fg2, (v) => up({ fg2: v }))}
        {o.gradient === "linear" && <Slider label={t("angle")} value={o.gradientAngle} min={0} max={360} step={5} fmt={(v) => `${v}°`} on={(v) => up({ gradientAngle: v })} />}
        <label className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-slate-600"><input type="checkbox" checked={o.transparent} onChange={(e) => up({ transparent: e.target.checked })} className="h-4 w-4 accent-[#0f766e]" />{t("transparent")}</label>
      </div>
    ),
    logo: (
      <div className="space-y-4">
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-sm">
          {([...(logoUrl ? [["company", t("logoCompany")]] : []), ["upload", t("logoUpload")], ["none", t("logoNone")]] as [typeof logoMode, string][]).map(([v, l]) => (
            <button key={v} type="button" onClick={() => { setLogoMode(v); if (v === "upload" && !upload) file.current?.click(); }} className={`rounded-md px-3 py-1.5 transition-all ${logoMode === v ? "bg-white font-semibold text-[#0b1f3a] shadow-sm" : "text-slate-500"}`}>{l}</button>
          ))}
        </div>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) pickLogo(x); }} />
        <button type="button" onClick={() => file.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 py-4 text-sm text-slate-500 transition-colors hover:border-[#14a39a] hover:text-[#0f766e]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {upload ? <img src={upload} alt="" className="h-8 w-8 rounded object-contain" /> : null}{upload ? t("logoChange") : t("logoClick")}
        </button>
        {logo && <>
          <Slider label={t("logoSize")} value={o.logoSize} min={0.12} max={0.32} step={0.01} fmt={(v) => `${Math.round(v * 100)}%`} on={(v) => up({ logoSize: v })} />
          {logoReduced && <p className="rounded-lg bg-[#fff7ef] px-3 py-2 text-[12.5px] text-[#9a3412]">{t("logoReduced")}</p>}
          {logoAlpha && !o.logoFillAsked && (
            <div className="rounded-xl border border-[#cdeee6] bg-[#f3fbf8] p-3">
              <p className="text-[13px] text-[#0b3f3b]">{t("alphaQ")}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => up({ logoFill: "white", logoFillAsked: true, logoStyle: logoStyleOf(o) === "none" ? "card" : o.logoStyle, logoBg: true })} className="rounded-lg bg-[#0b1f3a] px-3 py-1.5 text-[13px] font-semibold text-white">{t("alphaYes")}</button>
                <button type="button" onClick={() => up({ logoFill: "none", logoFillAsked: true })} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] text-slate-700">{t("alphaNo")}</button>
              </div>
            </div>
          )}
          <div><Lbl>{t("logoBox")}</Lbl>
            <Checks value={logoStyleOf(o)} on={(v) => up({ logoStyle: v, logoBg: v !== "none" })}
              opts={[["card", t("box.card")], ["none", t("box.none")], ["plate", t("box.plate")], ["border", t("box.border")], ["shadow", t("box.shadow")], ["glow", t("box.glow")]]} />
          </div>
          {logoStyleOf(o) !== "none" && <div><Lbl>{t("logoFill")}</Lbl>
            <Checks value={o.logoFill ?? "white"} on={(v) => up({ logoFill: v, logoFillAsked: true })} opts={[["white", t("fillWhite")], ["none", t("fillNone")]]} />
          </div>}
          {(logoStyleOf(o) === "border" || logoStyleOf(o) === "card") && colorField(t("boxBorder"), o.logoBorder || (logoStyleOf(o) === "card" ? "#e3e8ee" : "#d5dde6"), (v) => up({ logoBorder: v }))}
          {logoStyleOf(o) !== "none" && <>
            <Slider label={t("logoPad")} value={o.logoPad} min={0} max={4} step={0.5} fmt={(v) => `${v * 8}px`} on={(v) => up({ logoPad: v })} />
            <Slider label={t("logoRadius")} value={o.logoRadius} min={0} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} on={(v) => up({ logoRadius: v })} />
          </>}
          <Slider label={t("logoRound")} value={o.logoRound ?? 0} min={0} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} on={(v) => up({ logoRound: v })} />
        </>}
      </div>
    ),
    frame: (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
          {Object.entries(FRAMES).map(([k, v]) => {
            const label = shapeLabel(v.label, locale);
            return (
              <button key={k} type="button" onClick={() => up({ frame: k })} title={label}
                className={`group flex flex-col items-center gap-1.5 rounded-xl border-2 bg-white px-1.5 pb-2 pt-2.5 text-[11px] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md active:scale-95 ${o.frame === k ? "border-[#0f766e] bg-[#f3fbf8] font-semibold text-[#0b3f3b] shadow-sm" : "border-slate-200 text-slate-600 hover:border-[#14a39a]"}`}>
                <span className="flex h-20 w-full items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {thumbs[k] && <img src={thumbs[k]} alt="" className="max-h-full max-w-full object-contain" />}
                </span>
                <span className="w-full truncate text-center">{label}</span>
              </button>
            );
          })}
        </div>
        {FRAMES_WITH_STARS.has(o.frame) && colorField(t("cStars"), o.starColor || "#f5c52b", (v) => up({ starColor: v }))}
        {FRAMES_NO_TEXT.has(o.frame) && o.frame !== "none" && colorField(t("cFrame"), o.frameColor, (v) => up({ frameColor: v }))}
        {o.frame === "texas" && colorField(t("cRing"), o.ringColor || o.frameColor, (v) => up({ ringColor: v }))}
        {!FRAMES_NO_TEXT.has(o.frame) && <>
          <label className="block"><Lbl>{t("frameText")}</Lbl><input value={o.frameText} onChange={(e) => up({ frameText: e.target.value.slice(0, 22) })} className={field} /></label>
          <div className="flex flex-wrap gap-1.5">{t("frameTexts").split("|").map((x) => (
            <button key={x} type="button" onClick={() => up({ frameText: x })} className={`rounded-full border px-2.5 py-1 text-[12px] transition-colors ${o.frameText === x ? "border-[#0f766e] font-semibold text-[#0f766e]" : "border-slate-200 bg-white text-slate-600 hover:bg-[#e9f7f4]"}`}>{x}</button>
          ))}</div>
          {colorField(t("cFrame"), o.frameColor, (v) => up({ frameColor: v }))}
          {colorField(t("cFrameText"), o.frameTextColor, (v) => up({ frameTextColor: v }))}
        </>}
        {o.frame === "none" && <Slider label={t("cornerRadius")} value={o.radius} min={0} max={0.3} step={0.01} fmt={(v) => `${Math.round(v * 100)}%`} on={(v) => up({ radius: v })} />}
      </div>
    ),
    advanced: (
      <div className="space-y-4">
        {/* Paso QR.7: la corrección de errores la escoge el sistema (la que se lee de más lejos) */}
        <Slider label={t("margin")} value={Math.max(MIN_MARGIN, o.margin)} min={MIN_MARGIN} max={10} step={1} fmt={(v) => `${v}`} on={(v) => up({ margin: v })} />
        <Slider label={t("quality")} value={size} min={500} max={4000} step={100} fmt={() => sizeLabel} on={setSize} />
      </div>
    ),
  };

  const preview = (
    <div className="mx-auto flex aspect-square w-full items-center justify-center rounded-2xl bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px] p-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img key={o.body + o.eyeFrame + o.eyeInner + o.frame} src={src} alt={t("previewAlt")} className="max-h-full max-w-full object-contain drop-shadow-sm animate-[bp-fade_0.25s_ease-out]" />}
    </div>
  );
  // Lo que verá la persona al escanear (modo directo)
  const opensText = (() => {
    const sm = qrSummary(kind, f) || "—";
    switch (kind) {
      case "url": case "review": return sm;
      case "phone": return t("opensCall", { x: sm });
      case "sms": return t("opensSms", { x: sm });
      case "whatsapp": return t("opensWa", { x: sm });
      case "email": return t("opensEmail", { x: sm });
      case "vcard": return t("opensCard", { x: sm });
      case "wifi": return t("opensWifi", { x: sm });
      default: return sm;
    }
  })();
  const scanBadge = (
    <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[12.5px] ${scan === "ok" ? "border-[#b9e6cb] bg-[#effaf3] text-[#166534]" : scan === "bad" ? "border-red-200 bg-red-50 text-red-700" : scan === "risky" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-slate-200 bg-slate-50 text-slate-500"}`}>
      <span className={`mt-[3px] h-2.5 w-2.5 shrink-0 rounded-full ${scan === "ok" ? "bg-[#16a34a]" : scan === "bad" ? "bg-red-500" : scan === "risky" ? "bg-amber-500" : "animate-pulse bg-slate-300"}`} />
      <span>{t(`scan.${scan}`)}</span>
    </div>
  );
  const linkRow = isDyn ? (
    <div className="flex items-center gap-2 rounded-lg border border-[#cdeee6] bg-[#f3fbf8] px-3 py-2">
      <span className="min-w-0 flex-1 truncate text-[12.5px] text-[#0b3f3b]"><b>{t("shortLink")}:</b> {link.replace(/^https?:\/\//, "")}</span>
      <button type="button" onClick={copyLink} className="shrink-0 text-[12px] font-semibold text-[#0f766e]">{copied ? t("copied") : t("copy")}</button>
    </div>
  ) : (
    <div className="rounded-lg border border-[#cdeee6] bg-[#f3fbf8] px-3 py-2 text-[12.5px] text-[#0b3f3b]">
      <b>{t("opensLabel")}:</b> {opensText}
    </div>
  );
  const dlButtons = (
    <div className="space-y-3">
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex items-center justify-between"><span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t("quality")}</span><span className="text-[13px] font-semibold text-[#0f766e]">{sizeLabel}</span></div>
        <input type="range" min={500} max={4000} step={100} value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-full accent-[#0f766e]" />
        <label className="mt-1 flex items-center gap-2 text-[12.5px] text-slate-600"><input type="checkbox" checked={o.transparent} onChange={(e) => up({ transparent: e.target.checked })} className="h-4 w-4 accent-[#0f766e]" />{t("transparentShort")}</label>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {([["SVG", dlSafe.svg, "bg-[#0f766e] text-white"], ["PNG", dlSafe.png, "bg-[#2563eb] text-white"], ["JPG", dlSafe.jpg, "bg-[#0b1f3a] text-white"], ["PDF", dlSafe.pdf, "border border-slate-200 bg-white text-slate-700"]] as const).map(([l, fn, c]) => (
          <button key={l} type="button" onClick={fn} className={`flex items-center justify-center gap-1 rounded-lg py-2.5 text-sm font-semibold transition-transform hover:-translate-y-0.5 active:scale-95 ${c}`}>
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 3v10m0 0-3.5-3.5M10 13l3.5-3.5M4 16h12" strokeLinecap="round" strokeLinejoin="round" /></svg>{l}
          </button>
        ))}
      </div>
      {linkRow}
      {id && <Link href={`/dashboard/tools/qr/${id}`} className="block text-center text-[13px] font-semibold text-[#0f766e] hover:underline">{t("seeStats")}</Link>}
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#f4f6f8]">
      {/* ---------- Computadora: menú · diseño · vista en vivo ---------- */}
      <div className="hidden min-h-[calc(100vh-4rem)] lg:grid lg:grid-cols-[230px_500px_minmax(0,1fr)] 2xl:grid-cols-[230px_560px_minmax(0,1fr)]">
        <nav className="border-r border-slate-200 bg-white p-3">
          <p className="px-3 pb-3 pt-2 text-lg font-semibold text-[#0b1f3a]">{t("studio")}</p>
          {SECTIONS.map((s) => (
            <button key={s} type="button" onClick={() => setSec(s)}
              className={`group mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] transition-all ${sec === s ? "bg-[#e3f4ef] font-semibold text-[#0b3f3b]" : "text-slate-600 hover:bg-slate-50"}`}>
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-transform duration-200 group-hover:scale-110 ${sec === s ? "border-[#cdeee6] bg-white shadow-sm" : "border-slate-100 bg-slate-50"}`}><SecArt sec={s} /></span>{t(`sec.${s}`)}
            </button>
          ))}
        </nav>
        <div className="overflow-y-auto p-6">
          <div className="mb-1 flex items-center justify-between gap-3"><h2 className="text-xl font-semibold text-[#0b1f3a]">{t(`sec.${sec}`)}</h2>{statusChip}</div>
          <p className="mb-5 text-[13px] text-slate-500">{t("liveHint")}</p>
          <div key={sec} className="animate-[bp-fade_0.2s_ease-out] rounded-2xl border border-slate-200 bg-white p-5">{sections[sec]}</div>
        </div>
        <div className="min-w-0 py-6 pr-6">
          <div className="sticky top-[5.5rem] flex min-h-[calc(100vh-7.5rem)] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-8 py-8">
            <div className="mb-5 flex w-full items-center justify-between"><p className="text-[13px] font-semibold uppercase tracking-wide text-slate-400">{t("livePreview")}</p>
              <Link href="/dashboard/tools/qr" className="text-[13px] font-semibold text-[#0f766e] hover:underline">{t("myCodes")}</Link></div>
            <div className="w-full max-w-[460px] space-y-5">{preview}{dlButtons}</div>
          </div>
        </div>
      </div>

      <FloatModal open={Boolean(warnDl)} onClose={() => setWarnDl(null)} label={t("scanWarnTitle")} width={430}>
        <div className="p-5">
          <h3 className="text-[17px] font-semibold text-[#0b1f3a]">{t("scanWarnTitle")}</h3>
          <p className="mt-2 text-[14px] text-slate-600">{t("scanWarnBody")}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setWarnDl(null)} className="rounded-lg bg-[#0b1f3a] px-4 py-2 text-[14px] font-semibold text-white">{t("scanFix")}</button>
            <button type="button" onClick={() => { const f = warnDl; setWarnDl(null); f?.(); }} className="rounded-lg border border-slate-200 px-4 py-2 text-[14px] text-slate-600">{t("scanAnyway")}</button>
          </div>
        </div>
      </FloatModal>
      {/* ---------- Celular ---------- */}
      <div className="lg:hidden">
        <div ref={stickyRef} className="sticky top-16 z-30 border-b border-slate-200 bg-white px-4 pb-3 pt-3 shadow-[0_6px_16px_rgba(15,40,60,0.06)]">
          <div className="absolute left-3 top-3 z-10">{statusChip}</div>
          <div className="absolute right-3 top-3 z-10">
            <Menu>
              <MenuButton aria-label={t("download")} title={t("download")}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0f766e] text-white shadow-[0_6px_16px_rgba(15,118,110,0.35)] transition-transform active:scale-90">
                <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.1"><path d="M10 3v10m0 0-3.5-3.5M10 13l3.5-3.5M4 16h12" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </MenuButton>
              <MenuItems anchor="bottom end" transition className="z-[90] mt-1 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_16px_44px_rgba(15,40,60,0.18)] transition duration-150 data-[closed]:scale-95 data-[closed]:opacity-0 focus:outline-none">
                <div className="px-2 pb-2 pt-1">
                  <div className="flex items-center justify-between"><span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t("quality")}</span><span className="text-[12px] font-semibold text-[#0f766e]">{sizeLabel}</span></div>
                  <div className="mt-1 grid grid-cols-4 gap-1">{[1000, 2000, 3000, 4000].map((v) => <button key={v} type="button" onClick={(e) => { e.preventDefault(); setSize(v); }} className={`rounded-md py-1 text-[12px] ${size === v ? "bg-[#0f766e] font-semibold text-white" : "bg-slate-100 text-slate-600"}`}>{v === 4000 ? "4K" : `${v / 1000}K`}</button>)}</div>
                </div>
                {([["PNG", t("dlPng"), dlSafe.png], ["JPG", t("dlJpg"), dlSafe.jpg], ["SVG", t("dlSvg"), dlSafe.svg], ["PDF", t("dlPdf"), dlSafe.pdf]] as const).map(([l, sub, fn]) => (
                  <MenuItem key={l}><button type="button" onClick={fn} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left data-[focus]:bg-[#e9f7f4]">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eef8f5] text-[12px] font-bold text-[#0f766e]">{l}</span>
                    <span><span className="block text-[14px] font-medium text-[#0b1f3a]">{t("downloadX", { x: l })}</span><span className="text-[12px] text-slate-500">{sub}</span></span>
                  </button></MenuItem>
                ))}
              </MenuItems>
            </Menu>
          </div>
          <div className="mx-auto w-[min(58vw,240px)]">{preview}</div>
          <div className="mx-auto mt-2 max-w-[420px] space-y-1.5">{linkRow}</div>
        </div>
        <div className="relative z-0 space-y-2.5 px-3 pb-10 pt-6">
          {SECTIONS.map((s) => (
            <div key={s} ref={(el) => { secRefs.current[s] = el; }} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <button type="button" onClick={() => setOpen(open === s ? null : s)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-slate-50">
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl border ${open === s ? "border-[#cdeee6] bg-[#f3fbf8]" : "border-slate-100 bg-slate-50"}`}><SecArt sec={s} /></span>
                <span className="flex-1 text-[15px] font-semibold text-[#0b1f3a]">{t(`sec.${s}`)}</span>
                <svg viewBox="0 0 20 20" className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${open === s ? "rotate-180" : ""}`} fill="currentColor"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
              </button>
              {open === s && <div className="border-t border-slate-100 px-4 py-4 animate-[bp-fade_0.2s_ease-out]">{sections[s]}</div>}
            </div>
          ))}
          {id && <Link href={`/dashboard/tools/qr/${id}`} className="block pt-2 text-center text-[14px] font-semibold text-[#0f766e]">{t("seeStats")}</Link>}
        </div>
      </div>
    </div>
  );
}
