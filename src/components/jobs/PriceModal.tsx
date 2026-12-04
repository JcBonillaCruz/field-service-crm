"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import type { JobPriceLine } from "@/components/jobs/JobCleaningPrice";

// =====================================================================
// Paso 7.3b · Ventana emergente del precio (Nuevo trabajo y Limpiezas recurrentes).
// Se abre sola al elegir el tipo de trabajo; al guardar, el formulario muestra solo
// una tarjeta corta (PriceSummary) con el total y el botón para editarlo.
// =====================================================================
const money = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function PriceModal({ open, title, subtitle, onClose, onSave, canSave = true, saveHint, children }: {
  open: boolean; title: string; subtitle?: string; onClose: () => void; onSave: () => void; canSave?: boolean; saveHint?: string; children: React.ReactNode;
}) {
  const t = useTranslations("priceModal");
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#0b1f3a]/35 sm:items-start sm:p-6 sm:pt-12 animate-[bp-fade_0.15s_ease-out]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className="flex max-h-[94dvh] w-full max-w-[720px] flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_30px_80px_rgba(11,31,58,0.3)] animate-[bp-pop-in_0.2s_ease-out] sm:max-h-[88dvh] sm:rounded-2xl">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f3fbf8] text-[#0f766e] ring-1 ring-[#cfeae2]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="16" height="19" rx="2.5" /><path d="M8 6.5h8M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 18h.01M12 18h4" /></svg>
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[17px] font-bold text-[#0b1f3a]">{title}</h2>
            {subtitle && <p className="truncate text-[12.5px] text-slate-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label={t("close")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-transform hover:rotate-90 hover:bg-red-50 hover:text-red-600">✕</button>
        </div>
        {/* Aviso de lo que falta para guardar: arriba, a la vista */}
        {saveHint && !canSave && (
          <p role="status" className="flex items-center gap-2 border-b border-[#fde7c7] bg-[#fffaf1] px-5 py-2 text-[12.5px] font-medium text-[#b45309]">
            <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7.5" /><path d="M10 6.5v4M10 13.5h.01" /></svg>
            {saveHint}
          </p>
        )}
        {/* Enter dentro de la ventana no debe mandar el formulario de atrás */}
        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5"
          onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault(); }}>{children}</div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-white px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={onClose} className="h-9 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-[13.5px] font-semibold text-slate-600 hover:border-slate-300">{t("cancel")}</button>
          <button type="button" onClick={onSave} disabled={!canSave}
            className="h-9 whitespace-nowrap rounded-lg bg-[#0f766e] px-4 text-[13.5px] font-semibold text-white shadow-sm transition-all hover:-translate-y-px hover:bg-[#0d6560] disabled:translate-y-0 disabled:opacity-50">{t("save")}</button>
        </div>
      </div>
    </div>
  );
}

// Tarjeta corta en el formulario: total, renglones y lo demás que se eligió en la ventana
export function PriceSummary({ total, lines, extra, onEdit, emptyText }: {
  total: number | null; lines: JobPriceLine[]; extra?: string[]; onEdit: () => void; emptyText?: string;
}) {
  const t = useTranslations("priceModal");
  const has = total != null;
  return (
    <div className="max-w-[640px] rounded-2xl border border-[#cfeae2] bg-[#f6fbf9] p-4 lg:ml-[12rem] animate-[bp-fade_0.2s_ease-out]">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#0f766e] shadow-sm ring-1 ring-[#cfeae2]">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="16" height="19" rx="2.5" /><path d="M8 6.5h8M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 18h.01M12 18h4" /></svg>
        </span>
        <div className="min-w-0 flex-1">
          {has ? (
            <>
              <p className="flex items-baseline justify-between gap-3"><span className="truncate text-[14.5px] font-bold text-[#0b1f3a]">{lines[0]?.name ?? t("price")}</span><span className="shrink-0 text-[17px] font-bold tabular-nums text-[#0f766e]">{money(total)}</span></p>
              {lines[0]?.description && <p className="truncate text-[12.5px] text-slate-500">{lines[0].description}</p>}
              {lines.length > 1 && <p className="truncate text-[12.5px] text-slate-500">+ {lines.slice(1).map((l) => l.name).join(", ")}</p>}
            </>
          ) : <p className="pt-1.5 text-[14px] font-semibold text-slate-600">{emptyText ?? t("noPrice")}</p>}
          {(extra ?? []).filter(Boolean).map((x) => <p key={x} className="truncate text-[12.5px] text-slate-600">{x}</p>)}
        </div>
        <button type="button" onClick={onEdit}
          className="shrink-0 whitespace-nowrap rounded-lg border border-[#0f766e]/30 bg-white px-3 py-1.5 text-[13px] font-semibold text-[#0f766e] transition-all hover:-translate-y-px hover:border-[#0f766e]">{has ? t("edit") : t("calc")}</button>
      </div>
    </div>
  );
}
