"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { intlTag } from "@/i18n/config";
import { noticeCopy } from "@/lib/customer-notice-text";
import { removeJobFiles, uploadJobFile } from "@/lib/job-storage";
import { compressPhoto } from "@/lib/photo-compress";
import { MISS_REASONS, MissBack, MissReason } from "@/lib/pool-routes";
import { createClient } from "@/lib/supabase/client";
import PopLayer from "@/components/jobs/forms/PopLayer";
import { Pick, pBtn, pPri } from "@/components/pools/PoolBits";

// Paso M.3c · "No se pudo hacer": por qué, foto de prueba y cuándo regresa. Guarda todo junto y le avisa al cliente y a la oficina.
export default function PoolMiss({ jobId, companyId, visitId, nextDay, onClose, onDone }: { jobId: string; companyId: string; visitId: string; nextDay: string; onClose: () => void; onDone: (msg: string) => void }) {
  const t = useTranslations("pools");
  const tc = useTranslations("common");
  const locale = useLocale(), tag = intlTag(locale);
  const [reason, setReason] = useState<MissReason | null>(null);
  const [note, setNote] = useState("");
  const [back, setBack] = useState<MissBack>("tomorrow");
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const cam = useRef<HTMLInputElement>(null);
  const nice = (() => { const s = new Date(`${nextDay}T12:00:00Z`).toLocaleDateString(tag, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }); return s.charAt(0).toUpperCase() + s.slice(1); })();
  const text = reason ? noticeCopy("missed", locale === "es" ? "es" : "en", { company: "", customer: "", number: "", day: back === "tomorrow" ? nice : undefined, missed: { why: reason, back, at: new Date().toLocaleTimeString(tag, { hour: "numeric", minute: "2-digit" }) } }).intro : "";

  async function save() {
    if (!reason) return setErr(t("msWhyFirst"));
    if (reason === "other" && !note.trim()) return setErr(t("msNoteFirst"));
    if (!photo) return setErr(t("msPhotoFirst"));
    setBusy(true); setErr("");
    let up: string | null = null;
    const fail = async (m: string) => { if (up) await removeJobFiles(jobId, [up]); setBusy(false); setErr(m); };
    try {
      const c = await compressPhoto(photo.file), r = await uploadJobFile({ companyId, jobId, body: c.blob, ext: c.ext, mime: c.mime });
      if ("error" in r) return fail(t("ePhoto", { why: r.error }));
      up = r.path;
    } catch (e) { return fail(t("ePhoto", { why: (e as Error).message })); }
    const pos = await new Promise<GeolocationPosition | null>((ok) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, () => ok(null), { timeout: 5000 }) : ok(null));
    const sb = createClient();
    const { error } = await sb.rpc("pool_miss", { p_visit: visitId, p_reason: reason, p_note: note.trim() || null, p_photo: up, p_back: back, p_lat: pos?.coords.latitude ?? null, p_lng: pos?.coords.longitude ?? null });
    if (error) return fail(/VISIT_CLOSED|POOL_SAVED/.test(error.message) ? t("msClosed") : tc("cantSave"));
    // Ya quedó guardado. La foto entre los archivos del trabajo y el aviso van aparte: si fallan, no se repite nada.
    await sb.rpc("job_file_add", { p_job: jobId, p_path: up, p_kind: "before", p_caption: `${t("msTitle")}: ${t(`miss.${reason}`)}`, p_phase: null, p_file_type: "image", p_file_name: null, p_bytes: null, p_width: null, p_height: null });
    const r = await fetch("/api/jobs/pool-routes", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "missed", visitId }) }).then((x) => x.json()).catch(() => null) as { customer?: { ok: boolean; reason: string | null } | null } | null;
    onDone(t(r?.customer?.ok ? "msDoneSent" : r?.customer?.reason === "no_email" ? "msDoneNoEmail" : "msDone"));
  }
  const sec = "rounded-2xl border border-slate-200 bg-white px-4 py-3.5";
  return (
    <PopLayer onClose={() => !busy && onClose()} label={t("msTitle")} z={93} className="justify-center bg-[#edf0f4] lg:bg-slate-900/45 lg:p-6">
      <div className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-[#edf0f4] lg:rounded-3xl">
        <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-2 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
          <button type="button" onClick={onClose} disabled={busy} aria-label={tc("close")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#0b1f3a] hover:bg-slate-100"><svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12.5 4.5L7 10l5.5 5.5" /></svg></button>
          <h2 className="text-[17px] font-bold text-[#0b1f3a]">{t("msTitle")}</h2></header>
        <div className="grid min-h-0 flex-1 auto-rows-max content-start gap-3 overflow-y-auto overscroll-contain px-4 py-3.5">
          <section className={sec}><p className="mb-1 text-[15px] font-bold text-[#0b1f3a]">{t("msWhat")}</p><Pick column label={t("msWhat")} value={reason} onChange={(v) => { setReason(v); setErr(""); }} options={MISS_REASONS.map((v) => ({ value: v, label: t(`miss.${v}`) }))} />
            <input value={note} maxLength={500} onChange={(e) => { setNote(e.target.value); setErr(""); }} aria-label={t("msNote")} placeholder={t(reason === "other" ? "msNoteNeed" : "msNote")} className="mt-2 h-11 w-full rounded-lg border border-slate-300 px-3 text-[16px] text-[#0b1f3a] outline-none focus:border-[#0f766e]" /></section>
          <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setPhoto({ file: f, url: URL.createObjectURL(f) }); setErr(""); e.target.value = ""; }} />
          <button type="button" onClick={() => cam.current?.click()} className={`flex min-h-[92px] w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl border bg-white text-[14.5px] font-semibold ${photo ? "border-[#15803d] text-[#15803d]" : "border-dashed border-slate-400 text-[#0b1f3a]"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {photo ? <img src={photo.url} alt="" className="h-40 w-full object-cover" /> : <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" /></svg>}
            <span className="py-1">{t(photo ? "photoReady" : "msPhoto")}</span></button>
          <section className={sec}><p className="mb-1 text-[15px] font-bold text-[#0b1f3a]">{t("msWhen")}</p><Pick column label={t("msWhen")} value={back} onChange={setBack} options={[{ value: "tomorrow", label: nice }, { value: "end", label: t("msEnd") }, { value: "office", label: t("msOffice") }]} /></section>
          {text && <section className={sec}><p className="text-[14.5px] font-bold text-[#0b1f3a]">{t("msClient")}</p><p className="mt-0.5 text-[14px] text-slate-700">“{text}”</p></section>}
        </div>
        <footer className="border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">{err && <p role="alert" className="mb-2 text-[14px] font-semibold text-[#be123c]">{err}</p>}
          <div className="flex gap-2"><button type="button" onClick={onClose} disabled={busy} className={`${pBtn} !h-[52px]`}>{tc("cancel")}</button><button type="button" onClick={save} disabled={busy} className={`${pPri} !h-[52px] flex-1`}>{busy ? tc("saving") : t("msSave")}</button></div></footer>
      </div>
    </PopLayer>
  );
}
