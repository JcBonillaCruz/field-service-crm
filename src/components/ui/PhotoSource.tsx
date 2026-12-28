"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";

export const CameraIcon = ({ size = 20 }: { size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.4-2h5.2L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" /><circle cx="12" cy="13" r="3.4" /></svg>;
export const GalleryIcon = ({ size = 20 }: { size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2.5" /><circle cx="9" cy="9.5" r="1.6" /><path d="m5 17.5 4.6-4.4 3.2 3 2.7-2.4L20 17.6" /></svg>;

// Paso 11.8e · Tomar la foto o subir una que ya está en el teléfono. Con "capture" el teléfono abre la cámara; sin él, la galería.
export function PhotoInputs({ onFile, children }: { onFile: (f: File) => void; children: (camera: () => void, gallery: () => void) => React.ReactNode }) {
  const cam = useRef<HTMLInputElement>(null), gal = useRef<HTMLInputElement>(null);
  const got = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); };
  return <><input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={got} /><input ref={gal} type="file" accept="image/*" hidden onChange={got} />{children(() => cam.current?.click(), () => gal.current?.click())}</>;
}
export default function PhotoSource({ open, onClose, onFile }: { open: boolean; onClose: () => void; onFile: (f: File) => void }) {
  const t = useTranslations("equipment"), tc = useTranslations("common");
  const btn = "flex min-h-[52px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-left text-[15px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0f766e] hover:bg-[#f3faf8]";
  return (
    <PhotoInputs onFile={(f) => { onClose(); onFile(f); }}>{(camera, gallery) => (
      <FloatModal open={open} onClose={onClose} label={t("scanPlate")} width={380}>
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3.5"><h2 className="min-w-0 flex-1 text-[16px] font-semibold text-[#0b1f3a]">{t("scanPlate")}</h2><FloatClose onClick={onClose} label={tc("close")} /></div>
        <div className="space-y-2.5 px-5 py-4"><button type="button" onClick={camera} className={btn}><span className="text-[#0f766e]"><CameraIcon /></span>{t("takePhoto")}</button><button type="button" onClick={gallery} className={btn}><span className="text-[#0f766e]"><GalleryIcon /></span>{t("uploadPhoto")}</button></div>
      </FloatModal>)}</PhotoInputs>
  );
}
