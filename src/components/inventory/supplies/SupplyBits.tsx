"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import type { SupplyKind } from "@/lib/crew-supplies";

// =====================================================================
// Paso 7.6 · Piezas pequeñas compartidas de Suministros del equipo de trabajo
// =====================================================================
export const fld = "h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white focus:ring-4 focus:ring-[#14a39a]/15";

export const KIND_META: Record<SupplyKind, { color: string; bg: string }> = {
  cloth: { color: "#0e7490", bg: "#ecfeff" },
  tool: { color: "#4f46e5", bg: "#eef2ff" },
  consumable: { color: "#b45309", bg: "#fff7ed" },
};

// Ícono ilustrado: cubeta con franela y atomizador
export function SuppliesArt({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <rect x="2" y="2" width="44" height="44" rx="13" fill="#e9f7f4" />
      <path d="M11 20h20l-2.2 16.5a2 2 0 0 1-2 1.7H15.2a2 2 0 0 1-2-1.7z" fill="#fff" stroke="#0f766e" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M13 20c1.5-5 14.5-5 16 0" fill="none" stroke="#0f766e" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M15 26h12M15.6 31h10.8" stroke="#9fdccf" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M16 20.5c2-2.6 4-1 5.5-2.6 1.4 1.5 3.2.2 5 2.6" fill="#e8713a" />
      <rect x="33" y="17" width="6.5" height="13" rx="2" fill="#e8713a" />
      <path d="M34 17v-3h4.5l2.5 2" fill="none" stroke="#0f766e" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="42" cy="13" r="1" fill="#14a39a" /><circle cx="43.5" cy="16.5" r="0.9" fill="#14a39a" />
    </svg>
  );
}

export function KindChip({ kind }: { kind: SupplyKind }) {
  const t = useTranslations("supplies");
  const m = KIND_META[kind];
  return <span className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11.5px] font-semibold" style={{ color: m.color, background: m.bg }}>{t(`kind.${kind}`)}</span>;
}

// Cantidad: se escribe a mano (puede ser 300) y también tiene − / +
export function QtyInput({ value, onChange, max, label, small = false }: { value: string; onChange: (v: string) => void; max?: number; label: string; small?: boolean }) {
  const num = Number(value) || 0;
  const set = (v: number) => onChange(String(Math.max(0, max != null ? Math.min(max, v) : v)));
  const btn = `flex ${small ? "h-8 w-7" : "h-10 w-9"} shrink-0 items-center justify-center text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0f766e] disabled:opacity-30`;
  return (
    <div className={`flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white focus-within:border-[#0f766e] focus-within:ring-4 focus-within:ring-[#14a39a]/15`}>
      <button type="button" onClick={() => set(num - 1)} disabled={num <= 0} className={btn} aria-label={`− ${label}`}>
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M3.5 8h9" /></svg>
      </button>
      <input value={value} inputMode="decimal" aria-label={label} onFocus={(e) => e.target.select()}
        onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ""); onChange(max != null && Number(v) > max ? String(max) : v); }}
        className={`w-full min-w-0 bg-transparent text-center ${small ? "h-8 text-[14px]" : "h-10 text-[15px]"} font-semibold text-[#0b1f3a] outline-none`} />
      <button type="button" onClick={() => set(num + 1)} disabled={max != null && num >= max} className={btn} aria-label={`+ ${label}`}>
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M8 3.5v9M3.5 8h9" /></svg>
      </button>
    </div>
  );
}

// Círculos que se llenan con el color de la opción (elegir uno de pocos)
export function CheckCircles<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: string; color: string; disabled?: boolean; hint?: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" disabled={o.disabled} onClick={() => onChange(o.value)} aria-pressed={on} title={o.hint}
            className="group inline-flex items-center gap-2 text-[14px] font-medium text-[#0b1f3a] disabled:cursor-not-allowed disabled:opacity-40">
            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 transition-colors" style={{ borderColor: on ? o.color : "#cbd5e1", background: on ? o.color : "#fff" }}>
              {on && <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-6.5" /></svg>}
            </span>
            <span style={on ? { color: o.color, fontWeight: 700 } : undefined}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// Ventana emergente (en celular sube desde abajo; en computadora se abre hacia abajo desde arriba)
export function Modal({ title, onClose, children, footer, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; wide?: boolean }) {
  const t = useTranslations("supplies");
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#0b1f3a]/35 sm:items-start sm:p-6 sm:pt-12 animate-[bp-fade_0.15s_ease-out]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className={`flex max-h-[94dvh] w-full ${wide ? "max-w-[980px]" : "max-w-[640px]"} flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_30px_80px_rgba(11,31,58,0.3)] animate-[bp-pop-in_0.2s_ease-out] sm:max-h-[88dvh] sm:rounded-2xl`}>
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <SuppliesArt size={34} />
          <h2 className="min-w-0 flex-1 truncate text-[17px] font-bold text-[#0b1f3a]">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("close")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-transform hover:rotate-90 hover:bg-red-50 hover:text-red-600">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4"
          onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault(); }}>{children}</div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-white px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">{footer}</div>
      </div>
    </div>
  );
}

export function Btn({ children, onClick, disabled, tone = "primary" }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; tone?: "primary" | "ghost" | "danger" }) {
  const cls = tone === "primary"
    ? "bg-[#0f766e] text-white shadow-sm hover:-translate-y-px hover:bg-[#0d6560]"
    : tone === "danger" ? "border border-red-200 bg-white text-red-600 hover:bg-red-50" : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300";
  return <button type="button" onClick={onClick} disabled={disabled}
    className={`h-9 whitespace-nowrap rounded-lg px-3.5 text-[13.5px] font-semibold transition-all disabled:translate-y-0 disabled:opacity-50 ${cls}`}>{children}</button>;
}
