"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { lockScroll } from "@/lib/use-scroll-lock";

// =====================================================================
// Paso M.1 · Número de trabajo editable con el engranaje (junto al número, en el detalle del trabajo).
//  · Numeración de la compañía: prefijo + siguiente número (los trabajos que ya existen no cambian).
//  · Cambiar solo este trabajo: otro número para ESTE trabajo. Nunca se repite un número.
// Ventana flotante al centro; atrás no se mueve nada.
// =====================================================================
const GEAR = "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.8H3a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.8-1.2V3a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-1.2 2.8H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z";
const fmt = (prefix: string, n: number) => `${prefix}${String(n).padStart(6, "0")}`; // igual que job_next_number()

export default function JobNumberGear({ companyId, jobId, number, prefix, next }: { companyId: string; jobId: string; number: string; prefix: string; next: number }) {
  const t = useTranslations("jobNumber");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [p, setP] = useState(prefix), [n, setN] = useState(String(next)), [mine, setMine] = useState(number);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  useEffect(() => { if (open) { setP(prefix); setN(String(next)); setMine(number); setErr(""); return lockScroll(); } }, [open, prefix, next, number]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open]);

  const nextNum = Number(n);
  const prefixOk = /^[A-Z0-9][A-Z0-9_-]{0,7}$/.test(p.trim().toUpperCase());
  const nextOk = Number.isInteger(nextNum) && nextNum >= 1 && nextNum <= 99999999;
  const mineOk = /^[A-Z0-9][A-Z0-9_-]{0,23}$/.test(mine.trim().toUpperCase());

  async function save() {
    if (!prefixOk || !nextOk || !mineOk) { setErr(t("bad")); return; }
    setBusy(true); setErr("");
    const sb = createClient();
    if (p.trim().toUpperCase() !== prefix || nextNum !== next) {
      const { error } = await sb.rpc("job_set_numbering", { p_company: companyId, p_prefix: p.trim().toUpperCase(), p_next: nextNum });
      if (error) { setBusy(false); setErr(/NO_ACCESS/.test(error.message) ? t("noAccess") : t("bad")); return; }
    }
    if (mine.trim().toUpperCase() !== number) {
      const { error } = await sb.rpc("job_set_number", { p_job: jobId, p_number: mine.trim().toUpperCase() });
      if (error) { setBusy(false); setErr(/NUMBER_TAKEN/.test(error.message) ? t("taken") : /NO_ACCESS/.test(error.message) ? t("noAccess") : t("bad")); return; }
    }
    setBusy(false); setOpen(false); router.refresh();
  }

  const inp = "w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[16px] font-semibold uppercase text-[#0b1f3a] outline-none transition-colors focus:border-[#0f766e] focus:bg-white";
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t("open")} title={t("open")}
        className="group inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-[#0b1f3a]">
        <svg viewBox="0 0 24 24" className="h-[15px] w-[15px] transition-transform duration-500 group-hover:rotate-90" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={GEAR} /></svg>
      </button>
      {open && (
        <div className="fixed inset-0 z-[96] flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label={t("title")}>
          <button type="button" aria-label={tc("close")} onClick={() => setOpen(false)} className="absolute inset-0 cursor-default" />
          <div className="relative w-full max-w-sm rounded-2xl bg-white p-5 shadow-[0_30px_80px_rgba(15,40,60,0.3)] animate-[bp-pop-in_0.18s_ease-out]">
            <h2 className="text-[16px] font-semibold text-[#0b1f3a]">{t("title")}</h2>
            <div className="mt-3 grid grid-cols-[1fr_1.4fr] gap-2">
              <label className="block"><span className="mb-1 block text-[12px] font-medium text-slate-500">{t("prefix")}</span>
                <input value={p} maxLength={8} onChange={(e) => setP(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))} className={inp} /></label>
              <label className="block"><span className="mb-1 block text-[12px] font-medium text-slate-500">{t("next")}</span>
                <input inputMode="numeric" value={n} maxLength={8} onChange={(e) => setN(e.target.value.replace(/\D/g, ""))} className={inp} /></label>
            </div>
            <p className="mt-2 text-[12.5px] text-slate-500">{t.rich("preview", { n: prefixOk && nextOk ? fmt(p.trim().toUpperCase(), nextNum) : "—", b: (c) => <b className="text-[#0b1f3a]">{c}</b> })}</p>
            <div className="mt-4 border-t border-slate-100 pt-3">
              <label className="block"><span className="mb-1 block text-[12px] font-medium text-slate-500">{t("onlyThis")}</span>
                <input value={mine} maxLength={24} onChange={(e) => setMine(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))} className={inp} /></label>
            </div>
            {err && <p role="alert" className="mt-3 rounded-lg bg-[#fff1f2] px-3 py-2 text-[13px] font-medium text-[#be123c]">{err}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-xl border border-slate-200 px-4 text-[13.5px] font-semibold text-slate-700 hover:bg-slate-50">{tc("cancel")}</button>
              <button type="button" onClick={save} disabled={busy} className="h-10 rounded-xl bg-[#0b1f3a] px-5 text-[14px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60">{busy ? tc("saving") : tc("save")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
