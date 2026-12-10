"use client";

import { useEffect, useMemo, useState } from "react";
import { QrOptions, buildQrSvg, logoStyleOf } from "@/lib/qr-design";
import { DEFAULT_DESIGN, QrRecord, qrPayload, shortUrl } from "@/lib/qr-codes";

// Paso QR.1 · Miniatura de un código guardado (con su logo y su diseño)
const cache = new Map<string, Promise<string | null>>();
function dataUrl(src: string) {
  if (!cache.has(src)) cache.set(src, fetch(src).then((r) => r.blob()).then((b) => new Promise<string | null>((res) => { const f = new FileReader(); f.onload = () => res(String(f.result)); f.readAsDataURL(b); })).catch(() => null));
  return cache.get(src)!;
}
export default function QrThumb({ rec, companyLogo, className = "" }: { rec: QrRecord; companyLogo: string | null; className?: string }) {
  const d = { ...DEFAULT_DESIGN, ...(rec.design ?? {}) };
  const logoSrc = d.logoMode === "upload" ? d.logoUrl ?? null : d.logoMode === "company" ? companyLogo : null;
  const [logo, setLogo] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => { setOrigin(window.location.origin); }, []);
  useEffect(() => { let on = true; if (logoSrc) dataUrl(logoSrc).then((x) => { if (on) setLogo(x); }); else setLogo(null); return () => { on = false; }; }, [logoSrc]);
  const src = useMemo(() => {
    if (!origin) return "";
    try {
      const text = rec.dynamic ? shortUrl(origin, rec.code) : qrPayload(rec.kind, rec.content ?? {});
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildQrSvg({ ...d, logoBg: logoStyleOf(d) !== "none", text, logo } as QrOptions))}`;
    } catch { return ""; }
  }, [rec, origin, logo]); // eslint-disable-line react-hooks/exhaustive-deps
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={rec.name} className={`object-contain ${className}`} /> : <span className={`block animate-pulse rounded-lg bg-slate-100 ${className}`} />;
}
