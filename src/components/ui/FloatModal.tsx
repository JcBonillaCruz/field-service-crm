"use client";

import { useEffect } from "react";
import { useScrollLock } from "@/lib/use-scroll-lock";

// =====================================================================
// Paso 10.4b · Ventana flotante en el centro (computadora y celular).
// Fondo oscuro que tapa lo de atrás, lo de atrás no se mueve, Esc o la X cierran.
// =====================================================================
export default function FloatModal({ open, onClose, label, children, width = 460 }: {
  open: boolean; onClose: () => void; label: string; children: React.ReactNode; width?: number;
}) {
  useScrollLock(open);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] !m-0 flex items-center justify-center overscroll-contain bg-[#0b1f3a]/75 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={label} style={{ maxWidth: width }}
        className="flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-[22px] bg-white shadow-[0_30px_80px_rgba(0,0,0,0.35)] animate-[bpPop_.16s_ease-out]">
        {children}
      </div>
    </div>
  );
}

export function FloatClose({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-all hover:rotate-90 hover:bg-red-50 hover:text-red-600">
      <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden="true"><path d="M5.3 5.3a1 1 0 0 1 1.4 0L10 8.6l3.3-3.3a1 1 0 1 1 1.4 1.4L11.4 10l3.3 3.3a1 1 0 0 1-1.4 1.4L10 11.4l-3.3 3.3a1 1 0 0 1-1.4-1.4L8.6 10 5.3 6.7a1 1 0 0 1 0-1.4z" /></svg>
    </button>
  );
}
