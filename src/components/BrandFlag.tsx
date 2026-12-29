"use client";

// Paso P.2: deja saber a los PDF que se arman en el navegador si esta compañía quitó "BrightPro" de sus documentos
export default function BrandFlag({ hide }: { hide: boolean }) {
  if (typeof window !== "undefined") (window as unknown as { __bpNoBrand?: boolean }).__bpNoBrand = hide;
  return null;
}
