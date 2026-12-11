"use client";

import { useEffect, useRef } from "react";
import localFont from "next/font/local";

// Poppins guardada en el proyecto (antes se bajaba de Google en cada deploy y podía tumbar el build)
const poppins = localFont({ src: "../../app/fonts/Poppins-700.woff2", weight: "700", display: "swap", fallback: ["system-ui", "Segoe UI", "Arial", "sans-serif"] });

// =====================================================================
// Paso 6.24 · Código del correo en cuadritos (uno por número). 6.26b: cuadritos redondeados grises, estilo suave.
// Se escribe número por número (salta solo al siguiente), o se pega todo de una vez en cualquier cuadro.
// Al llenar el último cuadro, entra solo (onComplete).
// =====================================================================
export default function OtpBoxes({ length, value, onChange, onComplete, autoFocus, label }: {
  length: number; value: string; onChange: (v: string) => void; onComplete: (v: string) => void; autoFocus?: boolean; label: string;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => { if (autoFocus) setTimeout(() => refs.current[0]?.focus(), 60); }, [autoFocus]);

  const digits = Array.from({ length }, (_, i) => value[i] ?? "");
  const set = (next: string, focus: number) => {
    const clean = next.replace(/\D/g, "").slice(0, length);
    onChange(clean);
    refs.current[Math.min(focus, length - 1)]?.focus();
    if (clean.length === length) onComplete(clean);
  };

  return (
    <div className="grid w-full gap-2 sm:gap-2.5" style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }} role="group" aria-label={label}>
      {digits.map((d, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el; }} value={d} inputMode="numeric" size={1}
          autoComplete={i === 0 ? "one-time-code" : "off"} aria-label={`${label} ${i + 1}`}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, "");
            if (!typed) return;
            // Si pegan o el celular autocompleta varios números en un cuadro, se reparten desde aquí
            set(value.slice(0, i) + typed + value.slice(i + typed.length), i + typed.length);
          }}
          onPaste={(e) => {
            e.preventDefault();
            const txt = e.clipboardData.getData("text").replace(/\D/g, "");
            if (txt) set(txt.length >= length ? txt : value.slice(0, i) + txt, txt.length >= length ? length - 1 : i + txt.length);
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace") {
              e.preventDefault();
              if (value[i]) onChange(value.slice(0, i) + value.slice(i + 1));
              else if (i > 0) { onChange(value.slice(0, i - 1) + value.slice(i)); refs.current[i - 1]?.focus(); }
            } else if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
            else if (e.key === "ArrowRight" && i < length - 1) refs.current[i + 1]?.focus();
          }}
          className={`${poppins.className} aspect-square w-full min-w-0 rounded-[18px] border px-0 text-center text-[24px] font-bold text-[#0b1f3a] caret-[#0f766e] shadow-[inset_0_1px_2px_rgba(15,40,60,0.06)] transition-all duration-150 focus:border-[#0f766e] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#14a39a]/15 sm:text-[28px] ${d ? "border-[#b9e6dc] bg-white" : "border-[#d9dde2] bg-[#eceef1]"}`} />
      ))}
    </div>
  );
}
