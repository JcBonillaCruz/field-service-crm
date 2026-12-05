"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { AskConfirm, DeleteAsk, downloadJson, onAskConfirm, onDeleteAsk } from "@/lib/confirm";

type Pending = DeleteAsk & { resolve: (ok: boolean) => void };

// Cierra el teclado del celular (quita el foco del campo donde se estaba escribiendo)
function hideKeyboard() {
  if (typeof document === "undefined") return;
  const el = document.activeElement as HTMLElement | null;
  if (el && el !== document.body) el.blur();
}

// Ventana de advertencia para borrar (una sola para toda la app, siempre por encima de todo)
// Pregunta Sí / No con el diseño de BrightPro (en vez del cuadro del navegador con la URL)
function AskHost() {
  const t = useTranslations("common");
  const [ask, setAsk] = useState<(AskConfirm & { resolve: (ok: boolean) => void }) | null>(null);
  useEffect(() => { onAskConfirm((p) => { hideKeyboard(); setAsk(p); }); return () => onAskConfirm(null); }, []);
  useEffect(() => {
    if (!ask) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { ask.resolve(false); setAsk(null); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ask]);
  if (!ask || typeof document === "undefined") return null;
  const done = (ok: boolean) => { ask.resolve(ok); setAsk(null); };
  const tone = ask.tone === "danger" ? "bg-[#be123c] hover:bg-[#9f1239]" : ask.tone === "green" ? "bg-[#16a34a] hover:bg-[#15803d]" : "bg-[#0f766e] hover:bg-[#0c5f59]";
  return createPortal(
    <div className="fixed inset-0 z-[600] flex items-center justify-center bg-slate-900/45 p-5 animate-[bp-fade_0.15s_ease-out]" onClick={() => done(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="bp-ask-title" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[21rem] rounded-2xl bg-white p-5 shadow-[0_24px_60px_rgba(15,40,60,0.3)] animate-[bp-pop-in_0.18s_ease-out] sm:max-w-sm">
        <h2 id="bp-ask-title" className="text-[16px] font-semibold text-[#0b1f3a]">{ask.title}</h2>
        {ask.message && <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-600">{ask.message}</p>}
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => done(false)} className="whitespace-nowrap rounded-xl border border-slate-200 px-3 py-2.5 text-[14px] font-semibold text-slate-600 hover:bg-slate-50">{ask.cancelLabel ?? t("cancel")}</button>
          <button type="button" onClick={() => done(true)} className={`whitespace-nowrap rounded-xl px-3 py-2.5 text-[14px] font-semibold text-white transition-colors ${tone}`}>{ask.confirmLabel ?? t("yes")}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function DeleteHost() {
  const t = useTranslations("confirm");
  const tc = useTranslations("common");
  const [ask, setAsk] = useState<Pending | null>(null);
  const [agree, setAgree] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    onDeleteAsk((p) => { hideKeyboard(); setAsk(p); setAgree(false); setSaved(false); });
    return () => onDeleteAsk(null);
  }, []);
  useEffect(() => {
    if (!ask) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") done(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  function done(ok: boolean) { ask?.resolve(ok); setAsk(null); }
  async function backup() {
    if (!ask?.download) return;
    setDownloading(true);
    try {
      const d = ask.download.data;
      const data = typeof d === "function" ? await (d as () => Promise<unknown>)() : d;
      downloadJson(ask.download.filename, data); setSaved(true);
    } catch { /* sin conexión */ } finally { setDownloading(false); }
  }

  if (!ask || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[600] flex items-center justify-center p-5">
      <button type="button" aria-label={tc("cancel")} onClick={() => done(false)} className="absolute inset-0 bg-slate-900/45 animate-[bp-fade_0.2s_ease-out]" />
      <div role="alertdialog" aria-modal="true" className="relative w-full max-w-[21rem] rounded-2xl bg-white p-5 shadow-[0_24px_60px_rgba(15,40,60,0.35)] animate-[bp-pop-in_0.18s_ease-out] sm:max-w-sm">
        <div className="flex items-start gap-3">
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fff1f2] text-[#e11d48]">
            <span className="absolute inset-0 rounded-xl ring-2 ring-[#fda4af] animate-[bp-share-ring_1.6s_ease-out_infinite]" />
            <svg viewBox="0 0 24 24" className="relative h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path className="origin-[12px_6px] animate-[bp-lid_1.6s_ease-in-out_infinite]" d="M4 6.5h16M9.5 6.5V4.8c0-.7.6-1.3 1.3-1.3h2.4c.7 0 1.3.6 1.3 1.3v1.7" />
              <path d="M6 6.5l.9 12.4c.1 1 .9 1.6 1.8 1.6h6.6c.9 0 1.7-.7 1.8-1.6L18 6.5M10 10.5v6M14 10.5v6" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 className="break-words text-[15.5px] font-semibold leading-snug text-[#0b1f3a]">{ask.title}</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-500">{ask.message ?? t("cantRecover")}</p>
          </div>
        </div>

        {ask.download && (
          <button type="button" onClick={backup} disabled={downloading}
            className="mt-4 flex w-full items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-left transition-colors hover:border-[#14a39a] hover:bg-[#f3fbf8] disabled:opacity-60">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e9f7f4] text-[#0f766e]">
              {saved
                ? <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" /></svg>
                : <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 3v10m0 0-3.5-3.5M10 13l3.5-3.5M4 16h12" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            </span>
            <span><span className="block text-[14px] font-semibold text-[#0b1f3a]">{saved ? t("copyDownloaded") : downloading ? t("preparingCopy") : t("downloadFirst")}</span>
              <span className="block text-[12px] text-slate-500">{t("backupHint")}</span></span>
          </button>
        )}

        <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl bg-[#fff7f7] px-3 py-2.5">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#e11d48]" />
          <span className="text-[12.5px] leading-snug text-slate-700">{t("understand")}</span>
        </label>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => done(false)} className="whitespace-nowrap rounded-xl border border-slate-200 py-2.5 text-[14px] font-semibold text-slate-700 hover:bg-slate-50">{tc("cancel")}</button>
          <button type="button" disabled={!agree} onClick={() => done(true)}
            className="whitespace-nowrap rounded-xl bg-[#e11d48] py-2.5 text-[14px] font-semibold text-white shadow-[0_6px_16px_rgba(225,29,72,0.3)] transition-all hover:bg-[#be123c] active:scale-95 disabled:opacity-40 disabled:shadow-none">
            {ask.confirmLabel ?? tc("delete")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function ConfirmHost() {
  return <><DeleteHost /><AskHost /></>;
}
