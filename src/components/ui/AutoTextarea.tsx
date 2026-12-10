"use client";

import { useLayoutEffect, useRef } from "react";

// Caja de párrafo que crece sola con lo que escribes (sin barra de scroll): para "Qué incluye", "Qué no incluye", notas…
export default function AutoTextarea({ value, onChange, className = "", placeholder, ariaLabel, minRows = 1 }: {
  value: string; onChange: (v: string) => void; className?: string; placeholder?: string; ariaLabel?: string; minRows?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea ref={ref} rows={minRows} value={value} placeholder={placeholder} aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
      className={`block min-h-10 w-full resize-none overflow-hidden rounded-lg border border-slate-200 bg-white px-3 py-[9px] text-[14px] leading-[1.45] text-[#0b1f3a] outline-none transition-colors focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15 ${className}`} />
  );
}
