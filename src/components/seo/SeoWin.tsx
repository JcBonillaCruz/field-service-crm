"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import { sPri, sSec, sSub } from "@/components/seo/SeoBits";

// Paso M.5a · Ventana flotante con formulario que comparten la ficha y los mensajes
export type Save = (p: Record<string, unknown>, force?: boolean) => Promise<string | null>;
export function Win({ title, sub, onClose, onSubmit, busy, err, save, children, left, width = 560 }: { title: string; sub?: string; onClose: () => void; onSubmit: () => void; busy: boolean; err: string; save: string; children: React.ReactNode; left?: React.ReactNode; width?: number }) {
  const tc = useTranslations("common");
  return (
    <FloatModal open onClose={onClose} label={title} width={width}>
      <div className="flex shrink-0 items-center gap-3 border-b border-[#e3e9ec] px-5 py-3.5"><div className="min-w-0 flex-1"><h2 className="text-[18px] font-bold text-[#0b1f3a]">{title}</h2>{sub && <p className={sSub}>{sub}</p>}</div><FloatClose onClick={onClose} label={tc("close")} /></div>
      <form id="seo-win" onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="bp-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[#0b1f3a]">{children}</form>
      <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-[#e3e9ec] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">{err && <p role="alert" className="w-full text-[13.5px] font-medium text-[#b91c30]">{err}</p>}{left}<span className="flex-1 max-sm:hidden" /><button type="button" onClick={onClose} disabled={busy} className={`${sSec} max-sm:flex-1`}>{tc("cancel")}</button><button type="submit" form="seo-win" disabled={busy} className={`${sPri} max-sm:flex-[1.5]`}>{busy ? tc("saving") : save}</button></div>
    </FloatModal>
  );
}
// Guardar desde una ventana: si sale bien se cierra; si no, dice por qué
export function useWin(onSave: Save, onClose: () => void) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const run = async (p: Record<string, unknown>, force = false) => { setBusy(true); setErr(""); const e = await onSave(p, force); setBusy(false); if (e) setErr(e); else onClose(); return e; };
  return { busy, err, setErr, run };
}
