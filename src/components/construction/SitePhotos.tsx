"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { tinyDay } from "@/lib/construction-projects";
import { PHOTO_COLS, SitePhoto, normalizePhoto, removeSitePhoto, signSitePhotos, uploadSitePhoto } from "@/lib/construction-site";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";
import { Icon, btn } from "@/components/construction/TemplatesWorkspace";

// =====================================================================
// Paso C.8 · Fotos de la obra (por etapa, del diario, de la orden de cambio o del punch list)
//   Subir: cámara del teléfono o galería; se comprimen (~100 KB) antes de subir.
//   Tocar una miniatura la abre en grande (anterior / siguiente, borrar si es tuya o eres de la oficina).
// =====================================================================

const CAM = "M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z";
export const PHOTO_ICON = CAM;

// En computadora el navegador ignora "capture" y abre la galería: ahí se usa la cámara web con su propia ventana.
// Celular y tablet (pantalla táctil) abren su cámara normal.
const touch = () => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 1);

function WebcamShot({ open, onClose, onShot }: { open: boolean; onClose: () => void; onShot: (f: File) => void }) {
  const t = useTranslations("csite");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(false);
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setErr(""); setReady(false); setCount(0);
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((st) => {
        if (!live) { st.getTracks().forEach((x) => x.stop()); return; }
        stream.current = st;
        if (video.current) { video.current.srcObject = st; video.current.play().catch(() => {}); }
      })
      .catch((e: Error) => setErr(/denied|permission|notallowed/i.test(`${e.name} ${e.message}`) ? t("camDenied") : t("camNone")));
    return () => { live = false; stream.current?.getTracks().forEach((x) => x.stop()); stream.current = null; };
  }, [open, t]);
  function shoot() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d")?.drawImage(v, 0, 0);
    c.toBlob((b) => { if (b) { onShot(new File([b], `foto-${Date.now()}.jpg`, { type: "image/jpeg" })); setCount((n) => n + 1); } }, "image/jpeg", 0.92);
  }
  return (
    <FloatModal open={open} onClose={onClose} label={t("camera")} width={760}>
      <div className="flex items-center justify-between gap-3 border-b border-[#eef2f4] px-4 py-3">
        <b className="text-[14.5px] text-[#0b1f3a]">{t("camTitle")}</b>
        <FloatClose onClick={onClose} label={t("close")} />
      </div>
      <div className="flex min-h-[260px] items-center justify-center bg-[#0b1f3a] p-2">
        {err ? <p className="px-6 py-10 text-center text-[13px] text-white/85">{err}</p>
          : <video ref={video} playsInline muted onLoadedData={() => setReady(true)} className="max-h-[62vh] w-full rounded-lg object-contain" />}
      </div>
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-[12.5px] text-[#5b6b80]">
        <span>{count ? t("camTaken", { n: count }) : t("camHint")}</span>
        <span className="flex gap-2">
          <button type="button" className={btn} onClick={onClose}>{count ? t("done") : t("close")}</button>
          {!err && <button type="button" disabled={!ready} onClick={shoot}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#0f766e] bg-[#0f766e] px-3.5 py-2 text-[13px] font-bold text-white transition-colors hover:bg-[#e9f7f4] hover:text-[#0f766e] disabled:opacity-50"><Icon d={CAM} />{t("camShoot")}</button>}
        </span>
      </div>
    </FloatModal>
  );
}

type Ctx = { companyId: string; projectId: string; actor: string; me: string; canManage: boolean; stages: { id: string; name: string }[] };
type Defaults = { stageId?: string | null; logId?: string | null; punchId?: string | null; coDocId?: string | null; takenOn?: string; orderId?: string | null; shopKind?: string | null };

// Lista controlada (la usa el proyecto para contar fotos por etapa)
export function SitePhotoGrid({ ctx, items, onItems, defaults = {}, size = 84, max, onToast, readOnly = false, emptyText }: {
  ctx: Ctx; items: SitePhoto[]; onItems: (x: SitePhoto[]) => void; defaults?: Defaults; size?: number; max?: number;
  onToast?: (m: string) => void; readOnly?: boolean; emptyText?: string;
}) {
  const t = useTranslations("csite");
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(0);
  const [view, setView] = useState<number | null>(null);
  const [cam, setCam] = useState(false);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const shown = max ? items.slice(0, max) : items;

  useEffect(() => {
    const need = items.map((p) => p.path).filter((p) => !urls[p]);
    if (!need.length) return;
    let live = true;
    signSitePhotos(need).then((m) => { if (live) setUrls((u) => ({ ...u, ...m })); });
    return () => { live = false; };
  }, [items, urls]);

  // Las fotos de la cámara web se suben una por una (cada toma), sin perder las que ya están
  const itemsRef = useRef(items);
  itemsRef.current = items;
  async function add(files: FileList | File[] | null) {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, 20);
    setBusy(list.length);
    let fails = 0; let reason = "";
    for (const f of list) {
      const r = await uploadSitePhoto({ companyId: ctx.companyId, projectId: ctx.projectId, file: f, actor: ctx.actor, ...defaults });
      if ("photo" in r) { const next = [r.photo, ...itemsRef.current.filter((x) => x.id !== r.photo.id)]; itemsRef.current = next; onItems(next); }
      else { fails++; reason = r.error; }
      setBusy((b) => Math.max(0, b - 1));
    }
    setBusy(0);
    if (fails) onToast?.(t("upErr", { n: fails, why: reason }));
    else onToast?.(t("upOk", { n: list.length }));
  }

  const cur = view != null ? items[view] : null;
  const [full, setFull] = useState(false);
  const go = (d: number) => setView((v) => (v == null ? v : Math.min(items.length - 1, Math.max(0, v + d))));
  // Flechas del teclado ← → para pasar de foto (y Esc para salir de pantalla completa)
  useEffect(() => {
    if (view == null) { setFull(false); return; }
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
      else if (e.key === "Escape" && full) { e.preventDefault(); e.stopPropagation(); setFull(false); }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  });
  // Deslizar con el dedo en el celular
  const touchX = useRef<number | null>(null);
  const swipe = {
    onTouchStart: (e: React.TouchEvent) => { touchX.current = e.touches[0].clientX; },
    onTouchEnd: (e: React.TouchEvent) => { if (touchX.current == null) return; const dx = e.changedTouches[0].clientX - touchX.current; touchX.current = null; if (Math.abs(dx) > 45) go(dx < 0 ? 1 : -1); },
  };
  const stageName = (id: string | null) => ctx.stages.find((s) => s.id === id)?.name ?? "";
  async function del(p: SitePhoto, fromGrid = false) {
    if (!(await confirmDelete({ title: t("delQ") }))) return;
    if (await removeSitePhoto(p)) {
      const rest = items.filter((x) => x.id !== p.id); onItems(rest);
      if (!fromGrid || view != null) setView(rest.length ? Math.min(view ?? 0, rest.length - 1) : null);
      onToast?.(t("deleted"));
    }
    else onToast?.(t("delErr"));
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {!readOnly && (
          <>
            <button type="button" onClick={() => (touch() || !navigator.mediaDevices?.getUserMedia ? camRef.current?.click() : setCam(true))} disabled={busy > 0}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-[#14a39a] bg-[#f6fbfa] text-[11px] font-bold text-[#0f766e] transition-colors hover:bg-[#e9f7f4] disabled:opacity-60"
              style={{ width: size, height: size }}>
              {busy > 0 ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#14a39a] border-t-transparent" /> : <Icon d={CAM} className="h-6 w-6" />}
              {busy > 0 ? t("uploading", { n: busy }) : t("camera")}
            </button>
            <button type="button" onClick={() => galRef.current?.click()} disabled={busy > 0}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#d5dee3] bg-white text-[11px] font-bold text-[#5b6b80] transition-colors hover:border-[#14a39a] hover:text-[#0f766e] disabled:opacity-60"
              style={{ width: size, height: size }}>
              <Icon d="M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9h.01" className="h-6 w-6" />{t("gallery")}
            </button>
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
            <input ref={galRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          </>
        )}
        {shown.map((p, i) => (
          <div key={p.id} className="relative" style={{ width: size, height: size }}>
            <button type="button" onClick={() => setView(i)} title={p.caption || stageName(p.stage_id)}
              className="group relative h-full w-full overflow-hidden rounded-xl border border-[#e3e9ec] bg-[#f1f5f9] transition hover:-translate-y-0.5 hover:shadow-[0_10px_22px_rgba(15,40,60,0.12)]">
              {urls[p.path] ? <img src={urls[p.path]} alt={p.caption || stageName(p.stage_id) || t("photo")} className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105" loading="lazy" />
                : <span className="block h-full w-full animate-pulse bg-[#e9eef1]" />}
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent px-1.5 pb-1 pt-3 text-left text-[10px] font-semibold text-white">{t("nOfM", { n: items.length - i, m: items.length })}</span>
            </button>
            {/* Paso C.11a: X roja para borrar la foto (dueño/manager cualquiera; el trabajador solo las suyas) */}
            {!readOnly && (ctx.canManage || p.uploaded_by === ctx.me) && (
              <button type="button" aria-label={t("delete")} title={t("delete")} onClick={() => del(p, true)}
                className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[#e11d48] text-white shadow-[0_2px_6px_rgba(0,0,0,0.25)] transition-transform hover:scale-110">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            )}
          </div>
        ))}
        {max && items.length > max && (
          <span className="flex items-center justify-center rounded-xl border border-[#e3e9ec] bg-[#f8fafb] text-[12px] font-bold text-[#5b6b80]" style={{ width: size, height: size }}>+{items.length - max}</span>
        )}
      </div>
      {items.length === 0 && readOnly && emptyText && <p className="text-[12.5px] text-[#94a3b8]">{emptyText}</p>}

      <WebcamShot open={cam} onClose={() => setCam(false)} onShot={(f) => add([f])} />
      <FloatModal open={cur != null} onClose={() => setView(null)} label={t("photo")} width={860}>
        {cur && (
          <>
            <div className="flex items-center justify-between gap-3 border-b border-[#eef2f4] px-4 py-3">
              <div className="min-w-0 text-[12.5px]">
                <b className="block truncate text-[14px] text-[#0b1f3a]">{cur.caption || stageName(cur.stage_id) || t("photo")}</b>
                <span className="text-[#5b6b80]">{[stageName(cur.stage_id), tinyDay(cur.taken_on), cur.uploaded_by_name].filter(Boolean).join(" · ")}</span>
              </div>
              <FloatClose onClick={() => setView(null)} label={t("close")} />
            </div>
            <div {...swipe} className="relative flex min-h-0 flex-1 items-center justify-center bg-[#0b1f3a]/[0.04] p-2">
              {urls[cur.path] && <img src={urls[cur.path]} alt={cur.caption || t("photo")} onClick={() => setFull(true)} className="max-h-[68vh] w-auto max-w-full cursor-zoom-in rounded-lg object-contain" />}
              {view! > 0 && <button type="button" aria-label={t("prev")} onClick={() => setView(view! - 1)} className="absolute left-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#0b1f3a] shadow hover:bg-white"><Icon d="m15 6-6 6 6 6" className="h-5 w-5" /></button>}
              {view! < items.length - 1 && <button type="button" aria-label={t("next")} onClick={() => setView(view! + 1)} className="absolute right-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#0b1f3a] shadow hover:bg-white"><Icon d="m9 6 6 6-6 6" className="h-5 w-5" /></button>}
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3 text-[12px] text-[#5b6b80]">
              <span>{t("nOfM", { n: items.length - view!, m: items.length })} · {tinyDay(cur.taken_on)}</span>
              <span className="flex items-center gap-2">
                {urls[cur.path] && <button type="button" onClick={() => setFull(true)} className={btn}><Icon d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />{t("openFull")}</button>}
                {!readOnly && (ctx.canManage || cur.uploaded_by === ctx.me) && <button type="button" onClick={() => del(cur)} className="text-[12.5px] font-semibold text-slate-400 transition-colors hover:text-[#be123c]">{t("delete")}</button>}
              </span>
            </div>
          </>
        )}
      </FloatModal>

      {/* Pantalla completa dentro de la app (sin abrir otra ventana) */}
      {cur && full && (
        <div role="dialog" aria-modal="true" aria-label={t("photo")} {...swipe} className="fixed inset-0 z-[200] flex flex-col bg-black/95">
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-white">
            <span className="min-w-0 truncate text-[13px]"><b>{t("nOfM", { n: items.length - view!, m: items.length })}</b>
              <span className="text-white/70"> · {[cur.caption || stageName(cur.stage_id), tinyDay(cur.taken_on), cur.uploaded_by_name].filter(Boolean).join(" · ")}</span></span>
            <button type="button" aria-label={t("close")} onClick={() => setFull(false)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition hover:rotate-90 hover:bg-white/20"><Icon d="M6 6l12 12M18 6 6 18" className="h-5 w-5" /></button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4">
            {urls[cur.path] && <img key={cur.id} src={urls[cur.path]} alt={cur.caption || t("photo")} className="max-h-full max-w-full select-none object-contain" draggable={false} />}
            {view! > 0 && <button type="button" aria-label={t("prev")} onClick={() => go(-1)} className="absolute left-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/30"><Icon d="m15 6-6 6 6 6" className="h-6 w-6" /></button>}
            {view! < items.length - 1 && <button type="button" aria-label={t("next")} onClick={() => go(1)} className="absolute right-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/30"><Icon d="m9 6 6 6-6 6" className="h-6 w-6" /></button>}
          </div>
          {items.length > 1 && (
            <div className="flex justify-center gap-1.5 overflow-x-auto px-4 pb-4">
              {items.map((p, i) => (
                <button key={p.id} type="button" onClick={() => setView(i)} aria-label={t("nOfM", { n: items.length - i, m: items.length })}
                  className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition ${i === view ? "border-white" : "border-transparent opacity-60 hover:opacity-100"}`}>
                  {urls[p.path] && <img src={urls[p.path]} alt="" className="h-full w-full object-cover" />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Fotos de una cosa (orden de cambio, punch, diario): se cargan solas
export function SitePhotoStrip({ ctx, filter, defaults, size = 72, onToast, readOnly = false, onCount }: {
  ctx: Ctx; filter: { col: "co_doc_id" | "punch_id" | "log_id" | "cabinet_order_id"; id: string; shopKind?: string }; defaults: Defaults; size?: number;
  onToast?: (m: string) => void; readOnly?: boolean; onCount?: (n: number) => void;
}) {
  const [items, setItems] = useState<SitePhoto[] | null>(null);
  useEffect(() => {
    let live = true;
    let q = createClient().from("construction_photos").select(PHOTO_COLS).eq(filter.col, filter.id);
    if (filter.shopKind) q = q.eq("shop_kind", filter.shopKind);
    q.order("created_at", { ascending: false }).limit(200)
      .then(({ data }) => { if (live) setItems((data ?? []).map((r) => normalizePhoto(r as Record<string, unknown>))); });
    return () => { live = false; };
  }, [filter.col, filter.id, filter.shopKind]);
  const set = useMemo(() => (x: SitePhoto[]) => { setItems(x); onCount?.(x.length); }, [onCount]);
  if (!items) return <div className="h-[72px] w-[72px] animate-pulse rounded-xl bg-[#eef2f4]" />;
  return <SitePhotoGrid ctx={ctx} items={items} onItems={set} defaults={defaults} size={size} onToast={onToast} readOnly={readOnly} />;
}
