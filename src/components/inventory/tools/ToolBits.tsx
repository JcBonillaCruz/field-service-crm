"use client";

import { useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { compressPhoto, fileId, uploadReason } from "@/lib/photo-compress";
import { COND_META, ToolCondition, ToolPhoto, WorkTool, spotText } from "@/lib/work-tools";

// =====================================================================
// Paso 7.6g · Piezas compartidas de Herramientas
// =====================================================================
export const fld = "h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-[15px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white focus:ring-4 focus:ring-[#14a39a]/15";
export const lbl = "mb-1 block text-[13px] font-semibold text-slate-600";

// Ícono ilustrado: caja de herramientas con taladro y llave
export function ToolsArt({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <rect x="2" y="2" width="44" height="44" rx="13" fill="#fff4ec" />
      <path d="M18 18v-3a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3" fill="none" stroke="#0b1f3a" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="9" y="18" width="30" height="19" rx="3.5" fill="#fff" stroke="#e8713a" strokeWidth="1.9" />
      <path d="M9 25h30" stroke="#e8713a" strokeWidth="1.9" />
      <rect x="21" y="22.5" width="6" height="5" rx="1.4" fill="#e8713a" />
      <path d="M14 30.5h5.5l1.2 3.5" fill="none" stroke="#0f766e" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M29.5 30.5h3.4a1.6 1.6 0 1 1 0 3.2h-3.4" fill="none" stroke="#0f766e" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="38.5" cy="11" r="1.3" fill="#14a39a" /><circle cx="41.5" cy="14.5" r="1" fill="#e8713a" />
    </svg>
  );
}

export function ConditionChip({ c, small = false }: { c: ToolCondition | string; small?: boolean }) {
  const t = useTranslations("tools");
  const m = COND_META[c as ToolCondition] ?? COND_META.good;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full ${small ? "px-2 py-0.5 text-[11.5px]" : "px-2.5 py-0.5 text-[12px]"} font-semibold`} style={{ color: m.color, background: m.bg }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.color }} />{t(`cond.${c}`)}
    </span>
  );
}

// Foto pequeña (o el ícono de herramienta si no tiene)
export function ToolThumb({ tool, size = 44 }: { tool: Pick<WorkTool, "photos" | "name">; size?: number }) {
  const url = tool.photos[0]?.url;
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={tool.name} width={size} height={size} className="shrink-0 rounded-xl object-cover ring-1 ring-slate-200" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-xl bg-[#f7f4f1] ring-1 ring-slate-200" style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" className="h-1/2 w-1/2" fill="none" stroke="#c2a48c" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 6.5a4 4 0 0 0 5 5l-8.8 8.8a2.1 2.1 0 0 1-3-3zM14.5 6.5 17 4l3 3-2.5 2.5" /></svg>
    </span>
  );
}

// Dónde está / quién la tiene, en una línea
export function useWhere() {
  const t = useTranslations("tools");
  const locale = useLocale();
  return (tool: WorkTool, locName: (id: string | null) => string) => {
    if (tool.holder_kind === "location") {
      const spot = spotText(tool);
      return { icon: "store" as const, main: locName(tool.location_id), sub: spot || "" };
    }
    const since = new Date(tool.since).toLocaleDateString(locale, { month: "short", day: "numeric" });
    return { icon: tool.holder_kind === "member" ? ("member" as const) : ("person" as const), main: tool.holder_name ?? "—",
      sub: tool.holder_kind === "person" ? [t("noApp"), tool.holder_phone, t("sinceX", { d: since })].filter(Boolean).join(" · ") : t("sinceX", { d: since }) };
  };
}

export function WhereIcon({ kind }: { kind: "store" | "member" | "person" }) {
  const d = kind === "store" ? "M3 10.5 12 4l9 6.5V20H3zM8 20v-6h8v6" : "M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20a7 7 0 0 1 14 0";
  const color = kind === "store" ? "#0f766e" : kind === "member" ? "#2563eb" : "#b45309";
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" style={{ background: `${color}14`, color }}>
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
    </span>
  );
}

// Sube una foto (achicada a WebP ~100 KB) a {empresa}/tools/…
export async function uploadToolPhoto(companyId: string, file: File): Promise<ToolPhoto> {
  const c = await compressPhoto(file, { label: true });
  const path = `${companyId}/tools/${fileId()}.${c.ext}`;
  const sb = createClient();
  const { error } = await sb.storage.from("item-images").upload(path, c.blob, { contentType: c.mime, upsert: false });
  if (error) throw new Error(uploadReason(error));
  return { path, url: sb.storage.from("item-images").getPublicUrl(path).data.publicUrl };
}

// Ventana emergente (en celular sube desde abajo; en computadora se abre hacia abajo desde arriba)
export function Modal({ title, onClose, children, footer, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; wide?: boolean }) {
  const t = useTranslations("tools");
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
        className={`flex max-h-[94dvh] w-full ${wide ? "max-w-[860px]" : "max-w-[600px]"} flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_30px_80px_rgba(11,31,58,0.3)] animate-[bp-pop-in_0.2s_ease-out] sm:max-h-[88dvh] sm:rounded-2xl`}>
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <ToolsArt size={34} />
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

// Cámara para una foto opcional (entrega / condición)
export function PhotoPick({ photo, onPick, onClear, busy }: { photo: ToolPhoto | null; onPick: (f: File) => void; onClear: () => void; busy: boolean }) {
  const t = useTranslations("tools");
  return photo ? (
    <div className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.url} alt="" className="h-16 w-16 rounded-lg object-cover ring-1 ring-slate-200" />
      <button type="button" onClick={onClear} className="text-[13px] font-semibold text-red-600 hover:underline">{t("removePhoto")}</button>
    </div>
  ) : (
    <label className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3.5 text-[14px] font-semibold text-[#0f766e] hover:border-[#0f766e] ${busy ? "pointer-events-none opacity-50" : ""}`}>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-2.5h6L17 8h3v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z" /></svg>
      {busy ? t("uploading") : t("addPhoto")}
      <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(f); }} />
    </label>
  );
}
