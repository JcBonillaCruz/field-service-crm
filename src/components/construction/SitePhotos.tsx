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

type Ctx = { companyId: string; projectId: string; actor: string; me: string; canManage: boolean; stages: { id: string; name: string }[] };
type Defaults = { stageId?: string | null; logId?: string | null; punchId?: string | null; coDocId?: string | null; takenOn?: string };

// Lista controlada (la usa el proyecto para contar fotos por etapa)
export function SitePhotoGrid({ ctx, items, onItems, defaults = {}, size = 84, max, onToast, readOnly = false, emptyText }: {
  ctx: Ctx; items: SitePhoto[]; onItems: (x: SitePhoto[]) => void; defaults?: Defaults; size?: number; max?: number;
  onToast?: (m: string) => void; readOnly?: boolean; emptyText?: string;
}) {
  const t = useTranslations("csite");
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(0);
  const [view, setView] = useState<number | null>(null);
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

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, 20);
    setBusy(list.length);
    let next = items; let fails = 0; let reason = "";
    for (const f of list) {
      const r = await uploadSitePhoto({ companyId: ctx.companyId, projectId: ctx.projectId, file: f, actor: ctx.actor, ...defaults });
      if ("photo" in r) next = [r.photo, ...next]; else { fails++; reason = r.error; }
      setBusy((b) => Math.max(0, b - 1));
      onItems(next);
    }
    setBusy(0);
    if (fails) onToast?.(t("upErr", { n: fails, why: reason }));
    else onToast?.(t("upOk", { n: list.length }));
  }

  const cur = view != null ? items[view] : null;
  const stageName = (id: string | null) => ctx.stages.find((s) => s.id === id)?.name ?? "";
  async function del(p: SitePhoto) {
    if (!(await confirmDelete({ title: t("delQ") }))) return;
    if (await removeSitePhoto(p)) { const rest = items.filter((x) => x.id !== p.id); onItems(rest); setView(rest.length ? Math.min(view ?? 0, rest.length - 1) : null); }
    else onToast?.(t("delErr"));
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {!readOnly && (
          <>
            <button type="button" onClick={() => camRef.current?.click()} disabled={busy > 0}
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
          <button key={p.id} type="button" onClick={() => setView(i)} title={p.caption || stageName(p.stage_id)}
            className="group relative overflow-hidden rounded-xl border border-[#e3e9ec] bg-[#f1f5f9] transition hover:-translate-y-0.5 hover:shadow-[0_10px_22px_rgba(15,40,60,0.12)]"
            style={{ width: size, height: size }}>
            {urls[p.path] ? <img src={urls[p.path]} alt={p.caption || stageName(p.stage_id) || t("photo")} className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105" loading="lazy" />
              : <span className="block h-full w-full animate-pulse bg-[#e9eef1]" />}
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent px-1.5 pb-1 pt-3 text-left text-[10px] font-semibold text-white">{tinyDay(p.taken_on)}</span>
          </button>
        ))}
        {max && items.length > max && (
          <span className="flex items-center justify-center rounded-xl border border-[#e3e9ec] bg-[#f8fafb] text-[12px] font-bold text-[#5b6b80]" style={{ width: size, height: size }}>+{items.length - max}</span>
        )}
      </div>
      {items.length === 0 && readOnly && emptyText && <p className="text-[12.5px] text-[#94a3b8]">{emptyText}</p>}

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
            <div className="relative flex min-h-0 flex-1 items-center justify-center bg-[#0b1f3a]/[0.04] p-2">
              {urls[cur.path] && <img src={urls[cur.path]} alt={cur.caption || t("photo")} className="max-h-[68vh] w-auto max-w-full rounded-lg object-contain" />}
              {view! > 0 && <button type="button" aria-label={t("prev")} onClick={() => setView(view! - 1)} className="absolute left-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#0b1f3a] shadow hover:bg-white"><Icon d="m15 6-6 6 6 6" className="h-5 w-5" /></button>}
              {view! < items.length - 1 && <button type="button" aria-label={t("next")} onClick={() => setView(view! + 1)} className="absolute right-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#0b1f3a] shadow hover:bg-white"><Icon d="m9 6 6 6-6 6" className="h-5 w-5" /></button>}
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3 text-[12px] text-[#5b6b80]">
              <span>{t("nOfM", { n: view! + 1, m: items.length })}</span>
              <span className="flex items-center gap-2">
                {urls[cur.path] && <a href={urls[cur.path]} target="_blank" rel="noreferrer" className={btn}>{t("openFull")}</a>}
                {!readOnly && (ctx.canManage || cur.uploaded_by === ctx.me) && <button type="button" onClick={() => del(cur)} className="text-[12.5px] font-semibold text-slate-400 transition-colors hover:text-[#be123c]">{t("delete")}</button>}
              </span>
            </div>
          </>
        )}
      </FloatModal>
    </div>
  );
}

// Fotos de una cosa (orden de cambio, punch, diario): se cargan solas
export function SitePhotoStrip({ ctx, filter, defaults, size = 72, onToast, readOnly = false, onCount }: {
  ctx: Ctx; filter: { col: "co_doc_id" | "punch_id" | "log_id"; id: string }; defaults: Defaults; size?: number;
  onToast?: (m: string) => void; readOnly?: boolean; onCount?: (n: number) => void;
}) {
  const [items, setItems] = useState<SitePhoto[] | null>(null);
  useEffect(() => {
    let live = true;
    createClient().from("construction_photos").select(PHOTO_COLS).eq(filter.col, filter.id).order("created_at", { ascending: false }).limit(200)
      .then(({ data }) => { if (live) setItems((data ?? []).map((r) => normalizePhoto(r as Record<string, unknown>))); });
    return () => { live = false; };
  }, [filter.col, filter.id]);
  const set = useMemo(() => (x: SitePhoto[]) => { setItems(x); onCount?.(x.length); }, [onCount]);
  if (!items) return <div className="h-[72px] w-[72px] animate-pulse rounded-xl bg-[#eef2f4]" />;
  return <SitePhotoGrid ctx={ctx} items={items} onItems={set} defaults={defaults} size={size} onToast={onToast} readOnly={readOnly} />;
}
