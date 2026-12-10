"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useScrollLock } from "@/lib/use-scroll-lock";

// =====================================================================
// Paso 10.4b · Cámara para escanear recibos (como Adobe Scan, pero ligero):
//  - Busca el papel claro en la imagen (cuadro chico de 96 px, cada 200 ms) y pone un puntito en cada esquina.
//  - Cuando el papel se ve completo y el teléfono está quieto ~1 s, las esquinas se ponen verdes y la foto se toma sola,
//    recortada al recibo. Una línea "láser" sube y baja mientras busca.
//  - Botón para tomar la foto a mano y otro para elegir de la galería. Sin cámara → abre la cámara normal del teléfono.
// =====================================================================
type Box = { x: number; y: number; w: number; h: number }; // en fracciones (0–1) del video
const W = 96;

export default function ReceiptCamera({ open, onClose, onFile }: { open: boolean; onClose: () => void; onFile: (f: File) => void }) {
  const t = useTranslations("ledger");
  const video = useRef<HTMLVideoElement>(null);
  const small = useRef<HTMLCanvasElement | null>(null);
  const prev = useRef<Uint8ClampedArray | null>(null);
  const steady = useRef(0);
  const stream = useRef<MediaStream | null>(null);
  const done = useRef(false);
  const gallery = useRef<HTMLInputElement>(null);
  const fallback = useRef<HTMLInputElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useScrollLock(open);

  const stop = useCallback(() => { stream.current?.getTracks().forEach((tr) => tr.stop()); stream.current = null; }, []);

  const capture = useCallback((b: Box | null) => {
    const v = video.current;
    if (!v || !v.videoWidth || done.current) return;
    done.current = true;
    const pad = 0.03;
    const bx = b ? { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), w: Math.min(1, b.w + pad * 2), h: Math.min(1, b.h + pad * 2) } : { x: 0, y: 0, w: 1, h: 1 };
    const c = document.createElement("canvas");
    const sx = Math.round(bx.x * v.videoWidth), sy = Math.round(bx.y * v.videoHeight);
    const sw = Math.round(Math.min(bx.w, 1 - bx.x) * v.videoWidth), sh = Math.round(Math.min(bx.h, 1 - bx.y) * v.videoHeight);
    c.width = sw; c.height = sh;
    c.getContext("2d")!.drawImage(v, sx, sy, sw, sh, 0, 0, sw, sh);
    c.toBlob((blob) => {
      stop();
      if (blob) onFile(new File([blob], `receipt-${Date.now()}.jpg`, { type: "image/jpeg" }));
      onClose();
    }, "image/jpeg", 0.9);
  }, [onClose, onFile, stop]);

  useEffect(() => {
    if (!open) return;
    done.current = false; steady.current = 0; prev.current = null; setBox(null); setReady(false); setFailed(false);
    let timer: ReturnType<typeof setInterval> | null = null;
    let alive = true;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
        if (!alive) { s.getTracks().forEach((tr) => tr.stop()); return; }
        stream.current = s;
        const v = video.current!;
        v.srcObject = s; await v.play();
        small.current = small.current ?? document.createElement("canvas");
        timer = setInterval(() => {
          const vv = video.current; if (!vv || !vv.videoWidth || done.current) return;
          const H = Math.round((W * vv.videoHeight) / vv.videoWidth);
          const cv = small.current!; cv.width = W; cv.height = H;
          const ctx = cv.getContext("2d", { willReadFrequently: true })!;
          ctx.drawImage(vv, 0, 0, W, H);
          const px = ctx.getImageData(0, 0, W, H).data;
          // luminancia y movimiento contra el cuadro anterior
          const lum = new Uint8ClampedArray(W * H);
          let sum = 0, diff = 0;
          for (let i = 0; i < W * H; i++) { const l = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000; lum[i] = l; sum += l; }
          if (prev.current) for (let i = 0; i < lum.length; i++) diff += Math.abs(lum[i] - prev.current[i]);
          prev.current = lum;
          const mean = sum / lum.length;
          // el papel: los puntos bastante más claros que el promedio; su caja = las esquinas
          const thr = Math.min(235, mean + 28);
          let x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (lum[y * W + x] > thr) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          const frac = n / lum.length;
          const b = x1 > x0 && y1 > y0 ? { x: x0 / W, y: y0 / H, w: (x1 - x0 + 1) / W, h: (y1 - y0 + 1) / H } : null;
          // vale si el papel ocupa una parte buena, no toca los 4 bordes y está bastante lleno dentro de su caja
          const fill = b ? n / ((x1 - x0 + 1) * (y1 - y0 + 1)) : 0;
          const good = Boolean(b && frac > 0.12 && b.w > 0.25 && b.h > 0.3 && fill > 0.55 && !(b.x <= 0.01 && b.y <= 0.01 && b.w >= 0.98 && b.h >= 0.98));
          const still = prev.current && diff / lum.length < 6;
          setBox(good ? b : null);
          steady.current = good && still ? steady.current + 1 : 0;
          setReady(steady.current >= 3);
          if (steady.current >= 5) capture(b);
        }, 200);
      } catch { if (alive) setFailed(true); }
    })();
    return () => { alive = false; if (timer) clearInterval(timer); stop(); };
  }, [open, capture, stop]);

  useEffect(() => { if (failed && open) fallback.current?.click(); }, [failed, open]);

  if (!open) return null;
  const pickFile = (f?: File | null) => { if (f) { stop(); onFile(f); onClose(); } };
  const dots = box ? [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]] : [[0.1, 0.12], [0.9, 0.12], [0.1, 0.88], [0.9, 0.88]];
  const color = ready ? "#22c55e" : box ? "#2dd4bf" : "rgba(255,255,255,0.75)";

  return (
    <div className="fixed inset-0 z-[96] flex flex-col bg-[#0d1216] text-white">
      <input ref={gallery} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={fallback} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { if (e.target.files?.[0]) pickFile(e.target.files[0]); else onClose(); e.target.value = ""; }} />
      <div className="flex h-[60px] shrink-0 items-center justify-between px-4">
        <button type="button" onClick={() => { stop(); onClose(); }} aria-label={t("close")} className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-[20px]">×</button>
        <b className="text-[15px]">{t("scanTitle")}</b>
        <span className="h-10 w-10" />
      </div>
      <div className="mx-auto flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-bold" style={{ borderColor: color, background: ready ? "rgba(34,197,94,0.2)" : "rgba(45,212,191,0.15)" }}>
        <span className="h-2 w-2 rounded-full" style={{ background: color }} />
        {ready ? t("scanHold") : box ? t("scanFound") : t("scanLooking")}
      </div>
      <div className="relative mx-4 my-3 min-h-0 flex-1 overflow-hidden rounded-2xl bg-black">
        <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
        {/* el video se ve con object-cover: las fracciones coinciden lo suficiente para guiar */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {box && <rect x={box.x * 100} y={box.y * 100} width={box.w * 100} height={box.h * 100} fill="none" stroke={color} strokeWidth="0.6" vectorEffect="non-scaling-stroke" />}
        </svg>
        {dots.map(([x, y], i) => (
          <span key={i} className={`absolute h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white transition-all duration-200 ${ready ? "" : "animate-pulse"}`} style={{ left: `${x * 100}%`, top: `${y * 100}%`, background: color }} />
        ))}
        {!ready && <span className="absolute inset-x-[6%] h-[3px] rounded-full bg-[#2dd4bf] shadow-[0_0_14px_4px_rgba(45,212,191,0.7)] animate-[bp-laser_2.4s_ease-in-out_infinite]" />}
      </div>
      <p className="mx-6 text-center text-[13px] text-slate-300">{t("scanTip")}</p>
      <div className="flex h-[120px] shrink-0 items-center justify-around px-6">
        <button type="button" onClick={() => gallery.current?.click()} aria-label={t("scanGallery")} className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 17l-5-5-9 8" /></svg>
        </button>
        <button type="button" onClick={() => capture(box)} aria-label={t("scanShoot")} className="flex h-[76px] w-[76px] items-center justify-center rounded-full border-4 border-white">
          <span className="h-[58px] w-[58px] rounded-full" style={{ background: ready ? "#22c55e" : "#fff" }} />
        </button>
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#14a39a]/30 text-[11px] font-extrabold">AUTO</span>
      </div>
    </div>
  );
}
