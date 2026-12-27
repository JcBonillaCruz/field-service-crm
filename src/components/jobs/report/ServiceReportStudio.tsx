"use client";

import { hasTrade } from "@/lib/report-trade";
import { lockScroll } from "@/lib/use-scroll-lock";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { DocLang } from "@/lib/doc-lang";
import { SRTemplate, SR_TEMPLATES, tplColors } from "@/lib/service-report-pdf";
import { ART_FOOT, ART_W, artColor, artOf } from "@/lib/pdf-art";
import ColorPicker from "@/components/ui/ColorPicker";
import {
  MAX_REPORT_PHOTOS, ReportSource, SROptions, SRShow, ServiceReport, defaultPhotoOrder, defaultSROptions, lastSROptions,
  loadReportSource, logServiceReport, makeServiceReport, normalizeSROptions,
} from "@/lib/service-report";
import PdfPages from "@/components/ui/PdfPages";
import ReportSendPanel from "@/components/jobs/report/ReportSendPanel";
import { reportUrl } from "@/lib/service-report";
import { useSwipe } from "@/components/ui/useSwipe";

// =====================================================================
// Paso 7.5b · Estudio del reporte de servicio
// La oficina elige la plantilla y qué va en el reporte (secciones, fotos una por una, notas del colaborador,
// mensaje propio) y lo ve al momento como hojas de papel. Lo guardado queda en el historial del trabajo y es
// lo que se usa la próxima vez (también al mandarlo con la factura). Nunca lleva precios ni notas de oficina.
// =====================================================================
type Hist = { id: string; action: "saved" | "sent" | "downloaded" | "printed" | "shared"; template: SRTemplate; lang: DocLang; options: Partial<SROptions>; sent_to: string | null; created_by_name: string | null; created_at: string;
  share_token?: string | null; channel?: string | null; viewed_at?: string | null; view_count?: number }; // Paso 7.7

const Icon = ({ d, className = "h-4 w-4" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const I = {
  down: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14", print: "M7 8V4h10v4M7 17H5.5A1.5 1.5 0 0 1 4 15.5v-5A1.5 1.5 0 0 1 5.5 9h13a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17M7 14h10v6H7z",
  x: "M6 6l12 12M18 6 6 18", send: "M4 12 20 4l-4 16-4-6.5zM12 13.5 20 4", check: "m5 12.5 4.5 4.5L19 7", save: "M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6",
};

// Mini dibujo de cada plantilla (con el color de marca si se eligió)
function TemplateArt({ t, brand }: { t: SRTemplate; brand: string | null }) {
  const c = tplColors(t, brand);
  const soft = `${c.primary}18`, art = c.art ? artOf(c.art) : null;
  const bar = c.heading === "caps" ? "#334155" : c.accent;
  return (
    <svg viewBox="0 0 64 82" className="h-full w-full" aria-hidden="true">
      <rect width="64" height="82" rx="4" fill="#fff" />
      {c.header === "sidebar" && <rect width="3" height="82" fill={c.primary} />}
      {c.header === "topbar" && <rect width="64" height="2.6" fill={c.primary} />}
      {art ? <>
        <g transform={`scale(${64 / ART_W})`}>{art.top.map((q, i) => <path key={i} d={q.d} fill={q.w ? "none" : artColor(q, c.primary)} stroke={q.w ? artColor(q, c.primary) : "none"} strokeWidth={q.w ?? 0} opacity={q.o ?? 1} />)}</g>
        {art.bottom && <g transform={`translate(0 ${82 - (ART_FOOT * 64) / ART_W}) scale(${64 / ART_W})`}>{art.bottom.map((q, i) => <path key={i} d={q.d} fill={artColor(q, c.primary)} />)}</g>}
        {art.mode === "band" ? <><rect x="6" y="3" width="16" height="2.6" rx="1" fill="#fff" /><rect x="42" y="3" width="16" height="2.6" rx="1" fill="#fff" /><rect x="6" y="16" width="14" height="5" rx="1.5" fill={c.primary} /></>
          : <><rect x="7" y="7" width="14" height="6" rx="1.5" fill={c.primary} /><rect x="7" y="17" width="26" height="3.6" rx="1" fill={c.primary} /></>}</>
        : c.header === "band" ? <><rect width="64" height="20" rx="4" fill={c.head} /><rect y="16" width="64" height="4" fill={c.head} /><rect y="20" width="64" height="1.6" fill={c.accent} />
        <rect x="6" y="6" width="12" height="8" rx="2" fill="#fff" /><rect x="40" y="7" width="18" height="3" rx="1" fill="#fff" /></>
        : c.header === "boxed" ? <><rect x="3" y="3" width="58" height="19" rx="4" fill={soft} /><rect x="7" y="6.5" width="12" height="5" rx="1.5" fill={c.primary} /><rect x="7" y="15" width="22" height="3" rx="1" fill={c.primary} /><rect x="44" y="7" width="13" height="2" rx="1" fill="#94a3b8" /></>
        : c.header === "centered" ? <><rect x="26" y="5" width="12" height="5" rx="1.5" fill={c.primary} /><rect x="6" y="13" width="52" height="0.6" fill={c.accent} /><rect x="18" y="16" width="28" height="3" rx="1" fill="#0b1f3a" /><rect x="6" y="22" width="52" height="0.6" fill={c.accent} /></>
        : <><rect x="7" y="6" width="14" height="7" rx="1.5" fill={c.primary} /><rect x="42" y="6" width="16" height="2.4" rx="1" fill="#94a3b8" /><rect x="46" y="10" width="12" height="2" rx="1" fill="#cbd5e1" />
          <rect x="7" y="17" width="26" height="3.6" rx="1" fill={c.header === "topbar" ? c.primary : "#0b1f3a"} /><rect x="7" y="22.5" width="9" height="1.4" fill={c.accent} /></>}
      <rect x="6" y="28" width="52" height="9" rx={c.facts === "lines" ? 0 : 2.5} fill={c.facts === "solid" ? c.primary : c.facts === "outline" ? "#fff" : c.facts === "lines" ? "#f1f5f9" : soft}
        stroke={c.facts === "outline" ? "#e2e8f0" : "none"} strokeWidth="0.6" />
      {[42, 54, 66].map((yy) => <g key={yy}>
        {c.heading === "pill" ? <rect x="6" y={yy - 0.5} width="18" height="4" rx="2" fill={c.primary} />
          : c.heading === "dot" ? <><circle cx="7.5" cy={yy + 1.5} r="1.5" fill={c.accent} /><rect x="11" y={yy} width="18" height="3" rx="1" fill="#334155" /></>
          : c.heading === "underline" ? <><rect x="6" y={yy} width="20" height="3" rx="1" fill={c.primary} /><rect x="6" y={yy + 3.8} width="52" height="0.5" fill={c.accent} /></>
          : <><rect x="6" y={yy} width="1.6" height="4" fill={bar} /><rect x="9.5" y={yy} width="20" height="3" rx="1" fill="#334155" /></>}
        <rect x="9.5" y={yy + 6} width="44" height="1.8" rx="0.9" fill="#e2e8f0" /></g>)}
    </svg>
  );
}

const SWATCHES = ["#0f766e", "#15803d", "#0369a1", "#1d4ed8", "#1e3a8a", "#6d28d9", "#be185d", "#c2410c", "#b45309", "#1f2937"];

function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-40 ${on ? "bg-[#0f766e]" : "bg-slate-300"}`}>
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
    </button>
  );
}

export default function ServiceReportStudio({ jobId, onClose, mode = "view", initialLang, invoiceId, onUse, onSaved }: {
  jobId: string; onClose: () => void; mode?: "view" | "send"; initialLang?: DocLang; invoiceId?: string;
  onSaved?: (msg: string) => void; // Paso 7.6c: al guardar se cierra y avisa afuera
  onUse?: (r: ServiceReport) => void; // modo "send": regresa el reporte listo para adjuntarlo al correo
}) {
  const t = useTranslations("srStudio");
  const [src, setSrc] = useState<ReportSource | null>(null);
  const [err, setErr] = useState("");
  const [opts, setOpts] = useState<SROptions>(defaultSROptions());
  const [lang, setLang] = useState<DocLang>(initialLang ?? "en");
  const [report, setReport] = useState<ServiceReport | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [building, setBuilding] = useState(false);
  const [hist, setHist] = useState<Hist[]>([]);
  const [tab, setTab] = useState<"options" | "preview">("options");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState("");
  const [sending, setSending] = useState(false); // Paso 7.7: mandar el reporte solo
  const printFrame = useRef<HTMLIFrameElement | null>(null);
  const swipe = useSwipe(() => setTab("options"), () => setTab("preview"));
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast((x) => (x === m ? "" : x)), 2600); };

  const loadHist = useCallback(async () => {
    const { data } = await createClient().from("job_service_reports").select("id, action, template, lang, options, sent_to, created_by_name, created_at, share_token, channel, viewed_at, view_count")
      .eq("job_id", jobId).order("created_at", { ascending: false }).limit(30);
    setHist((data ?? []) as Hist[]);
  }, [jobId]);

  // Datos del trabajo + lo que se eligió la última vez
  useEffect(() => {
    let alive = true;
    (async () => {
      const [s, last] = await Promise.all([loadReportSource(jobId), lastSROptions(jobId)]);
      if (!alive) return;
      if ("error" in s) { setErr(s.error); return; }
      setSrc(s); setOpts(last);
      if (!initialLang) setLang(s.custLang);
      loadHist();
    })();
    return () => { alive = false; };
  }, [jobId, initialLang, loadHist]);

  // Se vuelve a armar al cambiar algo (con una pausa corta para no rehacerlo en cada letra)
  useEffect(() => {
    if (!src) return;
    let alive = true;
    setBuilding(true);
    const id = setTimeout(async () => {
      try {
        const r = await makeServiceReport(src, opts, lang);
        const b = await r.build();
        if (alive) { setReport(r); setBytes(b); }
      } catch { if (alive) setErr(t("eBuild")); }
      if (alive) setBuilding(false);
    }, 350);
    return () => { alive = false; clearTimeout(id); };
  }, [src, opts, lang, t]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const unlock = lockScroll();
    return () => { document.removeEventListener("keydown", onKey); unlock(); printFrame.current?.remove(); };
  }, [onClose]);

  const set = (k: keyof SRShow, v: boolean) => setOpts((o) => ({ ...o, show: { ...o.show, [k]: v } }));
  const photoList = useMemo(() => (src ? defaultPhotoOrder(src) : []), [src]);
  const chosenPhotos = useMemo(() => opts.photoPaths ?? photoList.slice(0, 12).map((p) => p.path), [opts.photoPaths, photoList]);
  const togglePhoto = (path: string) => setOpts((o) => {
    const cur = o.photoPaths ?? photoList.slice(0, 12).map((p) => p.path);
    if (cur.includes(path)) return { ...o, photoPaths: cur.filter((x) => x !== path) };
    if (cur.length >= MAX_REPORT_PHOTOS) { flash(t("maxPhotos", { n: MAX_REPORT_PHOTOS })); return o; }
    return { ...o, photoPaths: [...cur, path] };
  });
  const chosenNotes = opts.noteIds ?? (src?.notes.map((n) => n.id) ?? []);
  const toggleNote = (id: string) => setOpts((o) => {
    const cur = o.noteIds ?? (src?.notes.map((n) => n.id) ?? []);
    return { ...o, noteIds: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
  });

  const fileUrl = () => (bytes ? URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" })) : "");
  async function download() {
    if (!bytes || !report) return;
    const url = fileUrl(), a = document.createElement("a");
    a.href = url; a.download = report.fileName; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    await logServiceReport(report, "downloaded"); loadHist();
  }
  async function print() {
    if (!bytes || !report) return;
    const url = fileUrl();
    const mobile = window.matchMedia("(pointer: coarse) and (max-width: 1023px)").matches;
    if (mobile) { if (!window.open(url, "_blank")) download(); }
    else {
      printFrame.current?.remove();
      const f = document.createElement("iframe");
      f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
      f.src = url; document.body.appendChild(f); printFrame.current = f;
      f.onload = () => { try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { window.open(url, "_blank"); } };
    }
    await logServiceReport(report, "printed"); loadHist();
  }
  async function save() {
    if (!report) return;
    setBusy("save");
    await logServiceReport(report, "saved");
    setBusy("");
    onSaved?.(t("saved"));
    onClose();
  }
  function use() {
    if (!report) return;
    onUse?.(report);
  }
  void invoiceId;
  // Paso 7.7: lo elegido aquí (plantilla, color, qué incluir y el mensaje) queda como lo de fábrica de la empresa
  async function makeDefault() {
    if (!src) return;
    setBusy("default");
    const { template, brand, show, message } = opts;
    const { error } = await createClient().from("job_settings").update({ report_defaults: { template, brand, show, message }, updated_at: new Date().toISOString() }).eq("company_id", src.raw.job.company_id).select("company_id").single();
    setBusy("");
    flash(error ? t("eDefault") : t("defaultSaved"));
  }

  const rv = src?.clean.review;
  const avail = src ? {
    reason: Boolean(src.raw.job.description?.trim()),
    trade: hasTrade(src.trade),
    arrival: Boolean(src.clean.enabled && rv?.arrival_status),
    checklist: (src.raw.checklist ?? []).length > 0,
    forms: (src.raw.forms ?? []).length > 0,
    items: (src.raw.lines ?? []).length + (src.raw.parts ?? []).length > 0,
    equipment: (src.raw.equipment ?? []).some((e) => e.is_active !== false),
    notes: src.notes.length > 0,
    final: Boolean(src.clean.enabled && rv?.final_at),
    signature: Boolean(src.clean.enabled && rv?.sign_path),
    photos: src.photos.length > 0,
  } : null;
  const checklistDone = src ? (src.raw.checklist ?? []).filter((c) => c.done).length : 0;
  type Row = { k: keyof SRShow & keyof NonNullable<typeof avail>; label: string; sub?: string };
  const rows: Row[] = src && avail ? ([
    { k: "reason", label: t("s.reason") },
    { k: "trade", label: t(src.trade?.pools.length ? "s.pool" : "s.trees") },
    { k: "arrival", label: t("s.arrival"), sub: (src.clean.issues ?? []).length ? t("issues", { n: (src.clean.issues ?? []).length }) : t("allGood") },
    { k: "checklist", label: t("s.checklist"), sub: `${checklistDone}/${(src.raw.checklist ?? []).length}` },
    { k: "forms", label: t("s.forms") },
    { k: "items", label: t("s.items"), sub: t("noPrices") },
    { k: "equipment", label: t("s.equipment") },
    { k: "final", label: t("s.final"), sub: rv?.final_by_name ?? undefined },
    { k: "signature", label: t("s.signature"), sub: rv?.sign_name ?? undefined },
  ] as Row[]).filter((r) => avail[r.k]) : [];

  const card = "rounded-2xl border border-slate-200 bg-white p-4";
  const job = src?.raw.job;

  const options = (
    <div className="space-y-3">
      {/* Plantilla */}
      <section className={card}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[14px] font-semibold text-[#0b1f3a]">{t("template")}</h3>
          <span className="text-[12px] text-slate-400">{SR_TEMPLATES.length}</span>
        </div>
        <div className="mt-3 grid max-h-[330px] grid-cols-3 gap-2 overflow-y-auto pr-1">
          {SR_TEMPLATES.map((tp) => (
            <button key={tp} type="button" onClick={() => setOpts((o) => ({ ...o, template: tp }))} aria-pressed={opts.template === tp}
              className={`group rounded-xl border p-1.5 text-center transition-all hover:-translate-y-0.5 ${opts.template === tp ? "border-[#0f766e] bg-[#f3fbf8] ring-2 ring-[#0f766e]/15" : "border-slate-200 bg-slate-50 hover:border-slate-300"}`}>
              <span className="mx-auto block h-[70px] w-[54px] overflow-hidden rounded-md shadow-sm ring-1 ring-slate-200"><TemplateArt t={tp} brand={opts.brand} /></span>
              <span className={`mt-1 block truncate text-[12px] font-semibold ${opts.template === tp ? "text-[#0f766e]" : "text-slate-600"}`}>{t(`tpl.${tp}`)}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Color de la marca */}
      <section className={card}>
        <h3 className="text-[14px] font-semibold text-[#0b1f3a]">{t("color")}</h3>
        <p className="text-[12px] text-slate-500">{t("colorHint")}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setOpts((o) => ({ ...o, brand: null }))} aria-pressed={!opts.brand}
            className={`h-8 whitespace-nowrap rounded-full border px-3 text-[12.5px] font-semibold ${!opts.brand ? "border-[#0f766e] bg-[#e9f7f4] text-[#0f766e]" : "border-slate-200 text-slate-600"}`}>{t("colorAuto")}</button>
          {src?.brandColor && (
            <button type="button" onClick={() => setOpts((o) => ({ ...o, brand: src.brandColor }))} aria-pressed={opts.brand === src.brandColor}
              className={`flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[12.5px] font-semibold ${opts.brand === src.brandColor ? "border-[#0f766e] bg-[#e9f7f4] text-[#0f766e]" : "border-slate-200 text-slate-600"}`}>
              <span className="h-3.5 w-3.5 rounded-full" style={{ background: src.brandColor }} />{t("colorMine")}</button>
          )}
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {SWATCHES.map((c) => (
            <button key={c} type="button" onClick={() => setOpts((o) => ({ ...o, brand: c }))} aria-label={c} aria-pressed={opts.brand === c}
              className={`h-7 w-7 rounded-full transition-transform hover:scale-110 ${opts.brand === c ? "ring-2 ring-offset-2 ring-[#0b1f3a]" : ""}`} style={{ background: c }} />
          ))}
        </div>
        <div className="mt-3 border-t border-slate-100 pt-3">
          <ColorPicker label={t("colorCustom")} value={opts.brand ?? tplColors(opts.template, null).primary} onChange={(c) => setOpts((o) => ({ ...o, brand: c }))} />
        </div>
      </section>

      {/* Qué incluir */}
      <section className={card}>
        <h3 className="text-[14px] font-semibold text-[#0b1f3a]">{t("include")}</h3>
        <p className="text-[12px] text-slate-500">{t("includeHint")}</p>
        <ul className="mt-2 divide-y divide-slate-100">
          {/* Mensaje propio */}
          <li className="py-2.5">
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1 text-[13.5px] font-medium text-[#0b1f3a]">{t("s.message")}</span>
              <Switch on={opts.show.message} onChange={(v) => set("message", v)} label={t("s.message")} />
            </div>
            {opts.show.message && <textarea value={opts.message} onChange={(e) => setOpts((o) => ({ ...o, message: e.target.value }))} rows={3} placeholder={t("messagePh")}
              className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[13.5px] text-[#0b1f3a] outline-none focus:border-[#0f766e] focus:bg-white" />}
          </li>
          {rows.map((r) => (
            <li key={r.k} className="py-2.5">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-medium text-[#0b1f3a]">{r.label}</span>
                  {r.sub && <span className="block truncate text-[11.5px] text-slate-400">{r.sub}</span>}</span>
                <Switch on={opts.show[r.k]} onChange={(v) => set(r.k, v)} label={r.label} />
              </div>
              {r.k === "checklist" && opts.show.checklist && (
                <label className="mt-2 flex cursor-pointer items-center gap-2 pl-1 text-[12.5px] text-slate-600">
                  <input type="checkbox" checked={opts.show.checklistWho} onChange={(e) => set("checklistWho", e.target.checked)} className="h-3.5 w-3.5 accent-[#0f766e]" />{t("checklistWho")}
                </label>
              )}
            </li>
          ))}
          {/* Notas del colaborador */}
          {avail?.notes && (
            <li className="py-2.5">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-medium text-[#0b1f3a]">{t("s.notes")}</span>
                  <span className="block text-[11.5px] text-slate-400">{t("notesHint")}</span></span>
                <Switch on={opts.show.notes} onChange={(v) => set("notes", v)} label={t("s.notes")} />
              </div>
              {opts.show.notes && (
                <ul className="mt-2 space-y-1.5">
                  {src!.notes.map((n) => (
                    <li key={n.id}>
                      <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-slate-50 px-2.5 py-2">
                        <input type="checkbox" checked={chosenNotes.includes(n.id)} onChange={() => toggleNote(n.id)} className="mt-0.5 h-3.5 w-3.5 accent-[#0f766e]" />
                        <span className="min-w-0"><span className="block text-[13px] text-[#0b1f3a]">{n.text}</span><span className="block text-[11px] text-slate-400">{n.by}</span></span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )}
        </ul>
      </section>

      {/* Fotos */}
      {avail?.photos && (
        <section className={card}>
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold text-[#0b1f3a]">{t("s.photos")}</span>
              <span className="block text-[12px] text-slate-500">{t("photosChosen", { a: opts.show.photos ? chosenPhotos.length : 0, b: photoList.length })}</span></span>
            <Switch on={opts.show.photos} onChange={(v) => set("photos", v)} label={t("s.photos")} />
          </div>
          {opts.show.photos && <>
            <div className="mt-2 flex gap-3 text-[12.5px] font-semibold">
              <button type="button" onClick={() => setOpts((o) => ({ ...o, photoPaths: photoList.slice(0, MAX_REPORT_PHOTOS).map((p) => p.path) }))} className="text-[#0f766e] hover:underline">{t("all")}</button>
              <button type="button" onClick={() => setOpts((o) => ({ ...o, photoPaths: [] }))} className="text-slate-500 hover:underline">{t("none")}</button>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {photoList.map((p) => {
                const on = chosenPhotos.includes(p.path), url = src?.urls[p.path];
                return (
                  <button key={p.path} type="button" onClick={() => togglePhoto(p.path)} aria-pressed={on}
                    className={`relative aspect-square overflow-hidden rounded-lg bg-slate-100 transition-all ${on ? "ring-2 ring-[#0f766e]" : "opacity-60 hover:opacity-100"}`}>
                    {url && <img src={url} alt="" className="h-full w-full object-cover" />}
                    {p.marked && <span className="absolute bottom-1 left-1 rounded-full bg-white/95 px-1.5 py-px text-[10px] font-semibold text-[#ef4444] shadow-sm">{t("markedTag")}</span>}
                    <span className={`absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white shadow ${on ? "bg-[#0f766e] text-white" : "bg-white/80"}`}>
                      {on && <Icon d={I.check} className="h-3 w-3" />}</span>
                  </button>
                );
              })}
            </div>
          </>}
        </section>
      )}

      {/* Historial */}
      <section className={card}>
        <h3 className="text-[14px] font-semibold text-[#0b1f3a]">{t("history")}</h3>
        {hist.length === 0 ? <p className="mt-1 text-[12.5px] text-slate-500">{t("noHistory")}</p> : (
          <ul className="mt-2 divide-y divide-slate-100">
            {hist.map((h) => (
              <li key={h.id} className="flex items-center gap-2 py-2">
                <span className={`h-2 w-2 shrink-0 rounded-full ${h.action === "sent" ? "bg-[#0f766e]" : h.action === "saved" ? "bg-[#e8713a]" : "bg-slate-300"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-[#0b1f3a]">{t(`act.${h.action}`)} · {t(`tpl.${h.template}`)} · {h.lang.toUpperCase()}</span>
                  <span className="block truncate text-[11.5px] text-slate-400">{[h.created_by_name, new Date(h.created_at).toLocaleString(lang === "es" ? "es-US" : "en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }), h.channel && h.channel !== "invoice" ? t(`ch.${h.channel}` as never) : null, h.sent_to].filter(Boolean).join(" · ")}</span>
                  {h.share_token && (h.viewed_at
                    ? <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-[#e9f7f4] px-2 py-0.5 text-[11px] font-semibold text-[#0f766e]"><Icon d={I.check} className="h-3 w-3" />{t("viewed", { when: new Date(h.viewed_at).toLocaleString(lang === "es" ? "es-US" : "en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }), n: h.view_count ?? 1 })}</span>
                    : <span className="mt-0.5 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">{t("notViewed")}</span>)}
                </span>
                {h.share_token && (
                  <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(reportUrl(h.share_token!)); flash(t("linkCopied")); } catch { /* sin permiso */ } }}
                    className="shrink-0 rounded-lg px-2 py-1 text-[12.5px] font-semibold text-slate-500 hover:bg-slate-100">{t("link")}</button>
                )}
                <button type="button" onClick={() => { setOpts(normalizeSROptions({ ...h.options, template: h.template })); setLang(h.lang); flash(t("loaded")); }}
                  className="shrink-0 rounded-lg px-2 py-1 text-[12.5px] font-semibold text-[#0f766e] hover:bg-[#e9f7f4]">{t("useThis")}</button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {mode === "view" && (
        <button type="button" onClick={makeDefault} disabled={busy === "default"} className="w-full rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2.5 text-[13px] font-semibold text-[#0f766e] hover:border-[#0f766e] disabled:opacity-50">
          {t("makeDefault")}</button>
      )}
      <p className="px-1 pb-2 text-[11.5px] text-slate-400">{t("never")}</p>
    </div>
  );

  const preview = (
    <div className="relative">
      {building && bytes && <span className="absolute right-2 top-2 z-10 flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[11.5px] font-semibold text-slate-500 shadow"><span className="h-3 w-3 animate-spin rounded-full border-2 border-[#0f766e] border-t-transparent" />{t("updating")}</span>}
      <PdfPages bytes={bytes} />
    </div>
  );

  const btn = "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition-colors disabled:opacity-50";
  return (
    <div className="fixed inset-0 z-[96] flex flex-col bg-[#0b1f3a]/40 backdrop-blur-[2px] lg:p-5" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={t("title")} className="mx-auto flex min-h-0 w-full max-w-[1240px] flex-1 flex-col overflow-hidden bg-[#f4f6f9] shadow-2xl lg:rounded-2xl">
        {/* Encabezado */}
        <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5 lg:px-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e9f7f4] text-[#0f766e]">
            <Icon d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4" className="h-5 w-5" /></span>
          <div className="mr-auto min-w-0">
            <p className="truncate text-[15px] font-semibold text-[#0b1f3a]">{t("title")}</p>
            <p className="truncate text-[12px] text-slate-500">{job ? `#${job.number} · ${job.customer_name}` : " "}</p>
          </div>
          <div className="hidden rounded-lg bg-slate-100 p-0.5 sm:flex">
            {(["en", "es"] as DocLang[]).map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)} className={`h-8 rounded-md px-2.5 text-[12.5px] font-semibold ${lang === l ? "bg-white text-[#0f766e] shadow-sm" : "text-slate-500"}`}>{l === "en" ? "English" : "Español"}</button>
            ))}
          </div>
          <button type="button" onClick={download} disabled={!bytes} aria-label={t("download")} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}><Icon d={I.down} /><span className="hidden md:inline">{t("download")}</span></button>
          <button type="button" onClick={print} disabled={!bytes} aria-label={t("print")} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}><Icon d={I.print} /><span className="hidden md:inline">{t("print")}</span></button>
          {mode === "send"
            ? <button type="button" onClick={use} disabled={!report || building} className={`${btn} bg-[#0b1f3a] text-white hover:bg-[#152b4d]`}><Icon d={I.check} />{t("use")}</button>
            : <>
              <button type="button" onClick={save} disabled={!report || busy === "save"} aria-label={t("save")} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}><Icon d={I.save} /><span className="hidden md:inline">{t("save")}</span></button>
              <button type="button" onClick={() => setSending(true)} disabled={!report || building} className={`${btn} bg-[#0b1f3a] text-white hover:bg-[#152b4d]`}><Icon d={I.send} />{t("send")}</button>
            </>}
          <button type="button" onClick={onClose} aria-label={t("close")} className="group flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-[#fff1f2] hover:text-[#e11d48]">
            <Icon d={I.x} className="h-5 w-5 transition-transform duration-200 group-hover:rotate-90" /></button>
        </div>

        {err ? <p className="m-6 rounded-xl bg-red-50 px-4 py-3 text-[14px] text-red-700">{err}</p> : !src ? (
          <div className="flex flex-1 items-center justify-center"><span className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#d7f1eb] border-t-[#0f766e]" /></div>
        ) : <>
          {/* Celular: pestañas que se deslizan */}
          <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-3 lg:hidden">
            {(["options", "preview"] as const).map((k) => (
              <button key={k} type="button" onClick={() => setTab(k)} className={`relative h-11 flex-1 text-[14px] font-semibold ${tab === k ? "text-[#0f766e]" : "text-slate-500"}`}>
                {t(k)}{tab === k && <span className="absolute inset-x-6 bottom-0 h-0.5 rounded-full bg-[#0f766e]" />}</button>
            ))}
            <div className="flex rounded-lg bg-slate-100 p-0.5 sm:hidden">
              {(["en", "es"] as DocLang[]).map((l) => <button key={l} type="button" onClick={() => setLang(l)} className={`h-7 rounded-md px-2 text-[12px] font-semibold ${lang === l ? "bg-white text-[#0f766e] shadow-sm" : "text-slate-500"}`}>{l.toUpperCase()}</button>)}
            </div>
          </div>
          <div className="flex min-h-0 flex-1" {...swipe}>
            <aside className={`min-h-0 w-full overflow-y-auto p-3 lg:block lg:w-[380px] lg:shrink-0 lg:border-r lg:border-slate-200 lg:p-4 ${tab === "options" ? "block" : "hidden"}`}>{options}</aside>
            <main className={`min-h-0 flex-1 overflow-y-auto bg-[#e9edf2] p-3 lg:block lg:p-8 ${tab === "preview" ? "block" : "hidden"}`}>{preview}</main>
          </div>
        </>}
        {sending && report && job && (
          <ReportSendPanel report={report} jobId={jobId} customer={job.customer_name} company={src?.companyName ?? ""} number={job.number} lang={lang}
            onClose={() => setSending(false)} onDone={(m) => { setSending(false); flash(m); loadHist(); }} />
        )}
        {toast && <div className="pointer-events-none fixed bottom-6 left-1/2 z-[99] -translate-x-1/2 rounded-full bg-[#0b1f3a] px-4 py-2 text-[13px] font-medium text-white shadow-lg">{toast}</div>}
      </div>
    </div>
  );
}
