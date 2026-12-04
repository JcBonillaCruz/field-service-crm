"use client";

// Paso 7.5b · Ojito para ver u ocultar la contraseña (Crear cuenta e Iniciar sesión)
export default function EyeToggle({ shown, onToggle, label }: { shown: boolean; onToggle: () => void; label: string }) {
  return (
    <button type="button" onClick={onToggle} aria-label={label} title={label} aria-pressed={shown}
      className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-[#0f766e]">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {shown
          ? <path d="M3 3l18 18M10.6 5.1A9.8 9.8 0 0 1 12 5c5.5 0 9 5.4 9.6 6.5a1 1 0 0 1 0 1c-.4.7-1.6 2.6-3.6 4.1M6.6 6.6C4.4 8.1 3 10.4 2.4 11.5a1 1 0 0 0 0 1C3 13.6 6.5 19 12 19c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2" />
          : <><path d="M2.4 12.5a1 1 0 0 1 0-1C3 10.4 6.5 5 12 5s9 5.4 9.6 6.5a1 1 0 0 1 0 1C21 13.6 17.5 19 12 19S3 13.6 2.4 12.5z" /><circle cx="12" cy="12" r="3" /></>}
      </svg>
    </button>
  );
}
