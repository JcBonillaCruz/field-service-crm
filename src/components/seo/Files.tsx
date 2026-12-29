"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/seo/icons";
import { SeoFile, isAudio, isImg } from "@/lib/seo-portal";

// Paso M.5b · Fotos (tocar = verla grande), PDF y notas de voz. Lo usan el cliente y la agencia.
export function Files({ files, closeLabel, voiceLabel, small, right }: { files: SeoFile[]; closeLabel: string; voiceLabel: string; small?: boolean; right?: boolean }) {
  const [big, setBig] = useState<SeoFile | null>(null);
  if (!files.length) return null;
  const imgs = files.filter(isImg), rest = files.filter((f) => !isImg(f));
  return (
    <div className="space-y-2">
      {imgs.length > 0 && <div className={small ? "grid grid-cols-4 gap-1.5" : imgs.length === 1 ? `flex ${right ? "justify-end" : ""}` : "grid grid-cols-2 gap-1.5 sm:grid-cols-3"}>
        {imgs.map((f) => (
          <button key={f.path} type="button" onClick={() => setBig(f)} aria-label={f.name} className={`overflow-hidden rounded-xl border border-[#e3e9ec] bg-[#eef3f5] transition-opacity hover:opacity-85 ${small || imgs.length > 1 ? "aspect-square" : "max-w-[260px]"}`}>
            {f.url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={f.url} alt={f.name} loading="lazy" className={small || imgs.length > 1 ? "h-full w-full object-cover" : "block max-h-72 w-full object-cover"} /> : <span className="flex h-full min-h-[64px] items-center justify-center text-[#7b8b9a]"><Icon n="image" size={20} /></span>}
          </button>))}</div>}
      {rest.map((f) => isAudio(f)
        ? <audio key={f.path} controls preload="none" src={f.url} aria-label={voiceLabel} className="h-11 w-full min-w-[220px] max-w-[320px]" />
        : <a key={f.path} href={f.url} target="_blank" rel="noreferrer" className="flex min-h-[44px] max-w-[320px] items-center gap-2.5 rounded-xl border border-[#cfd8dd] bg-white px-3 text-[13.5px] font-medium text-[#0b1f3a] hover:border-[#0b1f3a]"><Icon n="file" size={18} color="#55657a" /><span className="min-w-0 truncate">{f.name}</span></a>)}
      {big && <Viewer f={big} onClose={() => setBig(null)} label={closeLabel} />}
    </div>
  );
}
function Viewer({ f, onClose, label }: { f: SeoFile; onClose: () => void; label: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = o; };
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={f.name} onClick={onClose} className="fixed inset-0 z-[96] flex items-center justify-center bg-[#0b1f3a]/85 p-4">
      <button type="button" autoFocus onClick={onClose} aria-label={label} className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#0b1f3a]"><Icon n="x" size={20} width={2.2} /></button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={f.url} alt={f.name} onClick={(e) => e.stopPropagation()} className="max-h-full max-w-full rounded-xl object-contain" />
    </div>
  );
}
