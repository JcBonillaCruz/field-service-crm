"use client";

import { useEffect, useRef, useState } from "react";

// =====================================================================
// Paso 7.5b · Vista previa de un PDF como hojas de papel (con pdf.js), igual en computadora y en celular.
// El visor del navegador se ve gris/negro y en el celular ni siquiera se muestra; aquí cada hoja es una
// imagen blanca con sombra sobre un fondo claro. El "worker" de pdf.js vive en /public/pdf.worker.min.js.
// =====================================================================
type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf");
let lib: Promise<PdfJs> | null = null;
function pdfjs(): Promise<PdfJs> {
  lib ??= import("pdfjs-dist/legacy/build/pdf").then((m: unknown) => {
    const x = ((m as { default?: PdfJs }).default ?? m) as PdfJs;
    x.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.js";
    return x;
  });
  return lib;
}

export default function PdfPages({ bytes, className = "", only }: { bytes: Uint8Array | null; className?: string; only?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<string[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!bytes) return;
    let alive = true;
    (async () => {
      try {
        const x = await pdfjs();
        const doc = await x.getDocument({ data: bytes.slice() }).promise;
        const width = Math.min(1400, Math.max(600, (box.current?.clientWidth ?? 800) * Math.min(2, window.devicePixelRatio || 1)));
        const out: string[] = [];
        for (let i = 1; i <= Math.min(doc.numPages, only ?? doc.numPages); i++) {
          const p = await doc.getPage(i);
          const v0 = p.getViewport({ scale: 1 });
          const vp = p.getViewport({ scale: width / v0.width });
          const c = document.createElement("canvas");
          c.width = Math.round(vp.width); c.height = Math.round(vp.height);
          const ctx = c.getContext("2d"); if (!ctx) continue;
          await p.render({ canvasContext: ctx, viewport: vp }).promise;
          out.push(c.toDataURL("image/jpeg", 0.9));
          if (!alive) return;
        }
        doc.destroy();
        if (alive) { setPages(out); setError(false); }
      } catch { if (alive) setError(true); }
    })();
    return () => { alive = false; };
  }, [bytes, only]);

  return (
    <div ref={box} className={`space-y-4 ${className}`}>
      {error && <p className="rounded-xl bg-white px-4 py-10 text-center text-[13.5px] text-slate-500">PDF</p>}
      {!error && !pages.length && (
        <div className="mx-auto aspect-[8.5/11] w-full max-w-[720px] animate-pulse rounded-md bg-white shadow-[0_8px_30px_rgba(15,23,42,0.08)]" />
      )}
      {pages.map((src, i) => (
        <img key={i} src={src} alt={`${i + 1}`} className="mx-auto block w-full max-w-[720px] rounded-md bg-white shadow-[0_8px_30px_rgba(15,23,42,0.10)] ring-1 ring-slate-200/70" />
      ))}
    </div>
  );
}
