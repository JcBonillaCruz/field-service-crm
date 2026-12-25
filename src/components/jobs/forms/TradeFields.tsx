"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import SelectMenu from "@/components/ui/SelectMenu";
import { compressPhoto } from "@/lib/photo-compress";
import { removeJobFiles, signJobFiles, uploadJobFile } from "@/lib/job-storage";
import { DRAIN_PROBLEMS, DrainFinding, FormMedia, FormPhoto, readFindings, readMedia } from "@/lib/job-forms";
import { Made, heaterAge } from "@/lib/heater-serial";

// =====================================================================
// Paso M.1 · Piezas de los formularios de plomería (técnico y oficina):
//  · Fotos antes/después ligeras (WebP ~100 KB) y video corto (máx. 30 s, calidad ligera) o un link.
//  · Línea de la cámara de drenaje: casa (0 ft) → calle, con cada problema a sus pies.
//  · Año del calentador calculado de la serie (se puede corregir a mano).
//  · Alertas: círculo rojo que parpadea con el número; al tocarlo lleva a cada campo en rojo.
// =====================================================================

const VIDEO_MAX_S = 30;
const VIDEO_MAX_BYTES = 15 * 1024 * 1024; // un video de la galería más pesado se pide como link
const isUrl = (s: string) => /^https?:\/\/\S+\.\S+/i.test(s.trim());

// ---------- Alertas: círculo rojo que parpadea ----------
export function AlertBeacon({ count, onClick, label }: { count: number; onClick: () => void; label: string }) {
  if (!count) return null;
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="relative flex h-9 w-9 shrink-0 items-center justify-center">
      <span className="absolute inset-0 rounded-full bg-[#e11d48] opacity-50 animate-[bp-alert-ping_1.4s_cubic-bezier(0,0,.2,1)_infinite]" aria-hidden="true" />
      <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[#e11d48] text-[14px] font-bold tabular-nums text-white shadow-[0_4px_12px_rgba(225,29,72,0.35)]">{count}</span>
    </button>
  );
}

// Barra de abajo: "1 de 2 · Presión de agua" con flechas para ir de una alerta a otra
export function AlertNav({ items, at, onGo }: { items: { key: string; label: string }[]; at: number; onGo: (i: number) => void }) {
  const t = useTranslations("tradeForms");
  if (!items.length) return null;
  const i = Math.min(at, items.length - 1);
  return (
    <div className="mb-2 flex items-center gap-1.5">
      <button type="button" onClick={() => onGo(i)} className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-3 py-2 text-left">
        <span className="h-2 w-2 shrink-0 rounded-full bg-[#e11d48] animate-[bpBlink_1.2s_ease-in-out_infinite]" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[#9f1239]">{t("alertOf", { n: i + 1, total: items.length })} · {items[i].label}</span>
      </button>
      {items.length > 1 && (
        <button type="button" onClick={() => onGo((i + 1) % items.length)} aria-label={t("nextAlert")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#fecdd3] text-[#be123c] hover:bg-[#fff1f2]">
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 8 4 4 4-4" /></svg>
        </button>
      )}
    </div>
  );
}

// ---------- Año del calentador ----------
export function MadeField({ made, fromSerial, year, month, onChange, maxAge, bad, readOnly }: {
  made: Made | null; fromSerial: boolean; year: string; month: string; onChange: (y: string, m: string) => void; maxAge: number | null | undefined; bad?: string; readOnly: boolean;
}) {
  const t = useTranslations("tradeForms");
  const [edit, setEdit] = useState(false);
  const age = heaterAge(made);
  const monthName = (m: number | null) => (m ? new Date(2000, m - 1, 1).toLocaleDateString(t("locale"), { month: "long" }) : "");
  const text = made ? `${monthName(made.month)} ${made.year}`.trim() : t("unknownYear");
  return (
    <div className={`rounded-xl border px-3 py-2.5 transition-colors ${bad ? "border-[#fecdd3] bg-[#fff1f2]" : "border-slate-200 bg-slate-50"}`}>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block text-[11.5px] font-medium text-slate-500">{fromSerial ? t("madeFromSerial") : t("madeYear")}</span>
          <span className={`block text-[15px] font-bold ${bad ? "text-[#be123c]" : "text-[#0b1f3a]"}`}>{text}{age !== null && ` · ${t("years", { n: age })}`}</span>
        </span>
        {!readOnly && <button type="button" onClick={() => setEdit((x) => !x)} className="shrink-0 rounded-lg px-2 py-1 text-[12.5px] font-semibold text-[#0f766e] hover:bg-white">{edit ? t("done") : t("change")}</button>}
      </div>
      {bad && <p role="alert" className="mt-1 text-[11.5px] font-semibold text-[#be123c]">{bad}</p>}
      {!bad && maxAge && age !== null && <p className="mt-0.5 text-[11px] text-slate-400">{t("oldAfter", { n: maxAge })}</p>}
      {edit && !readOnly && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <input inputMode="numeric" value={year} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 4), month)} placeholder={t("yearPh")}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[16px] font-semibold text-[#0b1f3a] outline-none focus:border-[#0f766e]" />
          <SelectMenu value={month} ariaLabel={t("month")} placeholder={t("month")}
            options={[{ value: "", label: "—" }, ...Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: monthName(i + 1) }))]} onChange={(m) => onChange(year, m)} />
        </div>
      )}
    </div>
  );
}

// ---------- Línea de la cámara de drenaje ----------
export function DrainLine({ length, findings, compact = false }: { length: number | null; findings: DrainFinding[]; compact?: boolean }) {
  const t = useTranslations("tradeForms");
  const tp = useTranslations("tradeForms.problem");
  const max = Math.max(length ?? 0, ...findings.map((f) => f.ft), 10);
  const pct = (ft: number) => Math.min(100, Math.max(0, (ft / max) * 100));
  return (
    <div className={compact ? "" : "rounded-xl border border-slate-200 bg-white px-3 pb-3 pt-4"}>
      <div className="relative mx-2 h-10">
        <div className="absolute left-0 right-0 top-1/2 h-3 -translate-y-1/2 rounded-full bg-[#dbe4ec]" />
        <div className="absolute left-0 right-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#93a8bd]" />
        {findings.map((f, i) => (
          <span key={i} className="absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ left: `${pct(f.ft)}%` }}>
            <span className="relative flex h-5 w-5 items-center justify-center">
              <span className="absolute inset-0 rounded-full bg-[#e11d48] opacity-40 animate-[bp-alert-ping_1.6s_cubic-bezier(0,0,.2,1)_infinite]" aria-hidden="true" />
              <span className="relative h-3.5 w-3.5 rounded-full border-2 border-white bg-[#e11d48]" />
            </span>
          </span>
        ))}
      </div>
      <div className="mx-2 flex justify-between text-[11px] text-slate-400"><span>{t("house")} · 0 ft</span><span>{t("street")} · {max} ft</span></div>
      {findings.length > 0 && (
        <ul className="mt-2 space-y-1">
          {[...findings].sort((a, b) => a.ft - b.ft).map((f, i) => (
            <li key={i} className="flex items-baseline gap-2 text-[13px]">
              <span className="w-12 shrink-0 font-bold tabular-nums text-[#be123c]">{f.ft} ft</span>
              <span className="min-w-0 text-[#0b1f3a]">{tp.has(f.problem) ? tp(f.problem) : f.problem}{f.note ? <span className="text-slate-500"> · {f.note}</span> : null}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DrainField({ value, length, onChange, readOnly }: { value: unknown; length: number | null; onChange: (v: string) => void; readOnly: boolean }) {
  const t = useTranslations("tradeForms");
  const tp = useTranslations("tradeForms.problem");
  const list = useMemo(() => readFindings(value), [value]);
  const [ft, setFt] = useState(""), [problem, setProblem] = useState(""), [note, setNote] = useState("");
  const save = (l: DrainFinding[]) => onChange(l.length ? JSON.stringify(l) : "");
  function add() {
    const n = Number(ft.replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || !problem) return;
    save([...list, { ft: Math.round(n * 10) / 10, problem, ...(note.trim() ? { note: note.trim().slice(0, 80) } : {}) }]);
    setFt(""); setProblem(""); setNote("");
  }
  return (
    <div className="space-y-2">
      <DrainLine length={length} findings={list} />
      {list.length > 0 && !readOnly && (
        <div className="flex flex-wrap gap-1.5">
          {list.map((f, i) => (
            <span key={i} className="flex items-center gap-1 rounded-[10px] border border-[#fecdd3] py-0.5 pl-2 pr-0.5 text-[12px] font-semibold text-[#be123c]">
              {f.ft} ft · {tp.has(f.problem) ? tp(f.problem) : f.problem}
              <button type="button" onClick={() => save(list.filter((_, j) => j !== i))} aria-label={t("remove")} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-[#fff1f2]">
                <svg viewBox="0 0 20 20" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
              </button>
            </span>
          ))}
        </div>
      )}
      {!readOnly && (
        <div className="grid grid-cols-[6.5rem_1fr] gap-2">
          <span className="flex items-center rounded-lg border border-slate-200 bg-slate-50 focus-within:border-[#0f766e] focus-within:bg-white">
            <input inputMode="decimal" value={ft} onChange={(e) => setFt(e.target.value.replace(/[^\d.,]/g, "").slice(0, 6))} placeholder={t("distance")} aria-label={t("distance")}
              className="min-w-0 flex-1 bg-transparent py-2 pl-3 text-[16px] font-semibold text-[#0b1f3a] outline-none" />
            <span className="pr-2.5 text-[12px] text-slate-400">ft</span>
          </span>
          <SelectMenu value={problem} ariaLabel={t("problemLabel")} placeholder={t("pickProblem")}
            options={DRAIN_PROBLEMS.map((o) => ({ value: o.value, label: tp.has(o.value) ? tp(o.value) : o.label }))} onChange={setProblem} />
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder={t("findingNote")}
            className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[16px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white" />
          <button type="button" onClick={add} disabled={!ft || !problem}
            className="col-span-2 h-10 rounded-xl border border-dashed border-slate-300 text-[13.5px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a] disabled:opacity-50">{t("addProblem")}</button>
        </div>
      )}
    </div>
  );
}

// ---------- Fotos y video ----------
type Shot = "before" | "after" | "camera";
export function MediaField({ value, onChange, jobId, companyId, readOnly, camera = false, shots, photos = true, video = true }: {
  value: unknown; onChange: (v: string) => void; jobId: string; companyId: string; readOnly: boolean; camera?: boolean;
  shots?: ("before" | "after")[]; photos?: boolean; video?: boolean; // Paso M.1b: solo antes, solo después, solo fotos o solo video
}) {
  const t = useTranslations("tradeForms");
  const m = useMemo(() => readMedia(value), [value]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"" | "photo" | "video">("");
  const [err, setErr] = useState("");
  const [rec, setRec] = useState(false);
  const [link, setLink] = useState(m.link ?? "");
  const pick = useRef<HTMLInputElement>(null), pickVideo = useRef<HTMLInputElement>(null);
  const shotFor = useRef<Shot>(camera ? "camera" : "before");
  const save = (x: FormMedia) => onChange(x.photos.length || x.video || x.link ? JSON.stringify(x) : "");

  const paths = [...m.photos.map((p) => p.p), ...(m.video ? [m.video] : [])];
  const key = paths.join("|");
  useEffect(() => {
    const need = paths.filter((p) => !urls[p]);
    if (need.length) signJobFiles(jobId, need).then((u) => setUrls((o) => ({ ...o, ...u })));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setBusy("photo"); setErr("");
    const out: FormPhoto[] = [];
    for (const f of Array.from(files).slice(0, 8)) {
      try {
        const c = await compressPhoto(f, { label: true });
        const r = await uploadJobFile({ companyId, jobId, body: c.blob, ext: c.ext, mime: c.mime });
        if ("error" in r) { setErr(t("uploadFailed", { why: r.error })); continue; }
        out.push({ p: r.path, t: shotFor.current });
      } catch { setErr(t("uploadFailed", { why: "" })); }
    }
    setBusy("");
    if (out.length) save({ ...m, photos: [...m.photos, ...out] });
  }
  async function removePhoto(p: string) {
    save({ ...m, photos: m.photos.filter((x) => x.p !== p) });
    removeJobFiles(jobId, [p]).catch(() => undefined);
  }
  async function storeVideo(blob: Blob, mime: string) {
    const ext = /mp4|quicktime/.test(mime) ? "mp4" : "webm";
    setBusy("video"); setErr("");
    const r = await uploadJobFile({ companyId, jobId, body: blob, ext, mime: ext === "mp4" ? "video/mp4" : "video/webm" });
    setBusy("");
    if ("error" in r) { setErr(t("uploadFailed", { why: r.error })); return; }
    if (m.video) removeJobFiles(jobId, [m.video]).catch(() => undefined);
    save({ ...m, video: r.path });
  }
  async function fromGallery(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    // Videos largos o pesados de la cámara de drenaje: se dejan en YouTube/Drive y aquí va el link
    const secs = await new Promise<number>((res) => {
      const v = document.createElement("video"); v.preload = "metadata";
      v.onloadedmetadata = () => { res(v.duration); URL.revokeObjectURL(v.src); };
      v.onerror = () => res(Infinity);
      v.src = URL.createObjectURL(f);
    });
    if (!(secs <= VIDEO_MAX_S + 1) || f.size > VIDEO_MAX_BYTES) { setErr(t("videoTooLong", { s: VIDEO_MAX_S })); return; }
    await storeVideo(f, f.type || "video/mp4");
  }
  function saveLink() {
    const v = link.trim();
    if (v && !isUrl(v)) { setErr(t("badLink")); return; }
    setErr(""); save({ ...m, link: v || null });
  }

  const asked: Shot[] = !photos ? [] : camera ? ["camera"] : shots?.length ? shots : ["before", "after"];
  // Fotos de otro momento que ya estaban guardadas también se ven (nada se esconde)
  const groups = (["camera", "before", "after"] as Shot[]).filter((k) => asked.includes(k) || m.photos.some((p) => p.t === k)).map((k) => ({ k, label: k === "camera" ? t("cameraShots") : t(k) }));
  const thumb = (p: FormPhoto) => (
    <span key={p.p} className="group/ph relative block h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      {urls[p.p] ? <img src={urls[p.p]} alt="" className="h-full w-full object-cover" /> : <span className="block h-full w-full animate-pulse bg-slate-200" />}
      {!readOnly && (
        <button type="button" onClick={() => removePhoto(p.p)} aria-label={t("remove")} className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-slate-600 shadow hover:text-red-600">
          <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
        </button>
      )}
    </span>
  );
  return (
    <div className="space-y-3">
      {photos && <p className="text-[11.5px] text-slate-500">{t("lightPhotos")}</p>}
      {groups.map((g) => {
        const list = m.photos.filter((p) => p.t === g.k);
        return (
          <div key={g.k}>
            <p className="mb-1.5 text-[12px] font-semibold text-slate-600">{g.label}</p>
            <div className="flex flex-wrap gap-2">
              {list.map(thumb)}
              {!readOnly && (
                <button type="button" onClick={() => { shotFor.current = g.k; pick.current?.click(); }} disabled={busy === "photo"}
                  className="flex h-[72px] w-[72px] flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-slate-300 text-[12px] font-semibold text-slate-500 transition-colors hover:border-[#0b1f3a] hover:text-[#0b1f3a] disabled:opacity-60">
                  {busy === "photo" && shotFor.current === g.k ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0b1f3a] border-t-transparent" /> : <span className="text-[18px] leading-none">+</span>}
                  {t("photo")}
                </button>
              )}
            </div>
          </div>
        );
      })}
      <input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />

      {/* Video corto (máx. 30 s) o link */}
      {(video || m.video || m.link) && <div>
        <p className="mb-1.5 text-[12px] font-semibold text-slate-600">{t("video", { s: VIDEO_MAX_S })}</p>
        {m.video && (
          <div className="mb-2 flex items-center gap-2">
            {urls[m.video] ? <video src={urls[m.video]} controls playsInline className="h-28 max-w-full rounded-xl bg-black" /> : <span className="h-28 w-48 animate-pulse rounded-xl bg-slate-200" />}
            {!readOnly && <button type="button" onClick={() => { removeJobFiles(jobId, [m.video!]).catch(() => undefined); save({ ...m, video: null }); }} className="rounded-lg px-2 py-1 text-[12.5px] font-semibold text-red-600 hover:bg-red-50">{t("remove")}</button>}
          </div>
        )}
        {!readOnly && !m.video && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setRec(true)} disabled={busy === "video"} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-[13px] font-semibold text-[#0b1f3a] hover:border-[#0b1f3a]/40 disabled:opacity-60">
              <span className="h-2.5 w-2.5 rounded-full bg-[#e11d48]" aria-hidden="true" />{busy === "video" ? t("uploading") : t("record", { s: VIDEO_MAX_S })}
            </button>
            <button type="button" onClick={() => pickVideo.current?.click()} disabled={busy === "video"} className="inline-flex h-10 items-center rounded-xl border border-slate-200 px-3 text-[13px] font-semibold text-[#0b1f3a] hover:border-[#0b1f3a]/40 disabled:opacity-60">{t("fromGallery")}</button>
          </div>
        )}
        <input ref={pickVideo} type="file" accept="video/*" hidden onChange={(e) => { fromGallery(e.target.files); e.target.value = ""; }} />
        {readOnly ? (m.link && <a href={m.link} target="_blank" rel="noreferrer" className="mt-1 block truncate text-[13px] font-semibold text-[#0f766e] underline">{t("openLink")}</a>) : (
          <div className="mt-2 flex gap-2">
            <input value={link} onChange={(e) => setLink(e.target.value)} onBlur={saveLink} inputMode="url" placeholder={t("linkPh")}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[16px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white" />
          </div>
        )}
        <p className="mt-1 text-[11px] leading-snug text-slate-400">{t("videoHint", { s: VIDEO_MAX_S })}</p>
      </div>}
      {err && <p role="alert" className="rounded-lg bg-[#fff1f2] px-3 py-2 text-[12.5px] font-medium text-[#be123c]">{err}</p>}
      {rec && <VideoRecorder onClose={() => setRec(false)} onDone={(b, mime) => { setRec(false); storeVideo(b, mime); }} />}
    </div>
  );
}

// Grabar con la cámara de atrás: 640×480, ~0.8 Mbps → 30 s ≈ 3–4 MB. Se detiene solo a los 30 s.
function VideoRecorder({ onClose, onDone }: { onClose: () => void; onDone: (b: Blob, mime: string) => void }) {
  const t = useTranslations("tradeForms");
  const view = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let off = false;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: "environment", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
      .then((s) => { if (off) { s.getTracks().forEach((x) => x.stop()); return; } stream.current = s; if (view.current) { view.current.srcObject = s; view.current.play().catch(() => undefined); } })
      .catch(() => setErr(t("noCamera")));
    return () => { off = true; stream.current?.getTracks().forEach((x) => x.stop()); };
  }, [t]);
  function start() {
    if (!stream.current || typeof MediaRecorder === "undefined") { setErr(t("noCamera")); return; }
    const mime = ["video/mp4", "video/webm;codecs=vp8", "video/webm"].find((x) => MediaRecorder.isTypeSupported?.(x)) ?? "";
    const r = new MediaRecorder(stream.current, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 800_000 });
    const parts: Blob[] = [];
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    r.onstop = () => onDone(new Blob(parts, { type: r.mimeType || mime || "video/webm" }), r.mimeType || mime || "video/webm");
    rec.current = r; r.start(1000); setLeft(VIDEO_MAX_S);
  }
  useEffect(() => {
    if (left === null) return;
    if (left <= 0) { rec.current?.state === "recording" && rec.current.stop(); return; }
    const id = setTimeout(() => setLeft((x) => (x === null ? null : x - 1)), 1000);
    return () => clearTimeout(id);
  }, [left]);
  const recording = left !== null;
  return (
    <div className="fixed inset-0 z-[110] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={t("record", { s: VIDEO_MAX_S })}>
      <video ref={view} muted playsInline className="min-h-0 flex-1 object-cover" />
      <div className="flex items-center justify-between gap-3 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
        <button type="button" onClick={() => { rec.current?.state === "recording" ? (rec.current.onstop = null, rec.current.stop()) : null; onClose(); }} className="rounded-xl px-3 py-2 text-[14px] font-semibold text-white/90">{t("cancel")}</button>
        {err ? <p className="text-[13px] text-red-300">{err}</p> : (
          <button type="button" onClick={() => (recording ? rec.current?.stop() : start())} aria-label={recording ? t("stop") : t("start")}
            className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white">
            <span className={`bg-[#e11d48] transition-all ${recording ? "h-6 w-6 rounded-md" : "h-12 w-12 rounded-full"}`} />
          </button>
        )}
        <span className="w-16 text-right text-[15px] font-bold tabular-nums text-white">{recording ? `0:${String(left).padStart(2, "0")}` : `0:${VIDEO_MAX_S}`}</span>
      </div>
    </div>
  );
}

// ---------- Para ver (ficha de oficina): fotos, video y link ----------
export function MediaView({ value, jobId }: { value: unknown; jobId: string }) {
  const t = useTranslations("tradeForms");
  const m = useMemo(() => readMedia(value), [value]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const paths = [...m.photos.map((p) => p.p), ...(m.video ? [m.video] : [])];
  const key = paths.join("|");
  useEffect(() => { if (paths.length) signJobFiles(jobId, paths).then(setUrls); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!paths.length && !m.link) return null;
  const tag = (k: Shot) => (k === "before" ? t("before") : k === "after" ? t("after") : "");
  return (
    <div className="mt-2 flex flex-wrap items-end gap-2">
      {m.photos.map((p) => (
        <a key={p.p} href={urls[p.p]} target="_blank" rel="noreferrer" className="relative block h-16 w-16 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
          {urls[p.p] && <img src={urls[p.p]} alt="" className="h-full w-full object-cover" />}
          {tag(p.t) && <span className="absolute bottom-0.5 left-0.5 rounded bg-white/90 px-1 text-[9.5px] font-semibold text-slate-600">{tag(p.t)}</span>}
        </a>
      ))}
      {m.video && urls[m.video] && <video src={urls[m.video]} controls playsInline className="h-16 rounded-lg bg-black" />}
      {m.link && <a href={m.link} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12.5px] font-semibold text-[#0f766e] hover:bg-slate-50">{t("openLink")}</a>}
    </div>
  );
}
