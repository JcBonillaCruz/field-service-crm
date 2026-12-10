"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { confirmDelete } from "@/lib/confirm";
import { lockScroll } from "@/lib/use-scroll-lock";
import { InvPhoto, MAX_PHOTOS, compressImage } from "@/lib/inventory";

// =====================================================================
// Paso 11.10 · Fotos del producto en Inventario:
//  - tocar la foto la abre completa (pantalla entera, con flechas si hay varias)
//  - el circulito rojo con la X borra la foto (con confirmación) — se puede dejar sin fotos
//  - "Agregar foto" para poner una nueva (cámara o galería)
// La primera foto también es la imagen del item en cotizaciones y facturas.
// =====================================================================
export default function ItemPhotos({ companyId, itemId, itemName, photos, editable }: { companyId: string; itemId: string; itemName: string; photos: InvPhoto[]; editable: boolean }) {
  const t = useTranslations("invPhotos");
  const router = useRouter();
  const [pics, setPics] = useState<InvPhoto[]>(photos);
  const [main, setMain] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { setPics(photos); setMain(0); }, [photos]);
  useEffect(() => { if (main >= pics.length) setMain(Math.max(0, pics.length - 1)); }, [pics, main]);

  const syncCover = (list: InvPhoto[]) => createClient().from("items").update({ image_url: list[0]?.url ?? null }).eq("id", itemId);

  async function remove(p: InvPhoto) {
    if (busy) return;
    if (!(await confirmDelete({ title: t("delQ"), message: t("delBody") }))) return;
    setBusy(p.id); setErr("");
    const sb = createClient();
    const { error } = await sb.from("item_photos").delete().eq("id", p.id);
    if (error) { setBusy(null); return setErr(t("delErr")); }
    await sb.storage.from("item-images").remove([p.path]);
    const next = pics.filter((x) => x.id !== p.id);
    setPics(next); await syncCover(next);
    setBusy(null); setOpen(null); router.refresh();
  }

  async function add(files: FileList | null) {
    if (!files?.length || busy) return;
    const room = MAX_PHOTOS - pics.length;
    if (room <= 0) return setErr(t("max", { n: MAX_PHOTOS }));
    setBusy("add"); setErr("");
    const sb = createClient();
    const next = [...pics];
    try {
      for (const f of Array.from(files).filter((x) => x.type.startsWith("image/")).slice(0, room)) {
        const blob = await compressImage(f);
        const ext = blob.type === "image/webp" ? "webp" : "jpg";
        const path = `${companyId}/inv/${itemId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
        const up = await sb.storage.from("item-images").upload(path, blob, { contentType: blob.type, upsert: false });
        if (up.error) throw up.error;
        const url = sb.storage.from("item-images").getPublicUrl(path).data.publicUrl;
        const { data, error } = await sb.from("item_photos").insert({ company_id: companyId, item_id: itemId, url, path, position: next.length }).select("id, item_id, url, path, position").single();
        if (error) { await sb.storage.from("item-images").remove([path]); throw error; }
        next.push(data as InvPhoto);
      }
      setPics(next); setMain(next.length - 1); await syncCover(next); router.refresh();
    } catch { setErr(t("addErr")); }
    setBusy(null);
  }

  const X = ({ p, big = false }: { p: InvPhoto; big?: boolean }) => (
    <button type="button" onClick={(e) => { e.stopPropagation(); remove(p); }} disabled={Boolean(busy)} aria-label={t("del")} title={t("del")}
      className={`group/x absolute z-10 flex items-center justify-center rounded-full bg-white/95 text-[#e11d48] shadow-md ring-1 ring-[#fecdd3] transition-all duration-150 hover:scale-110 hover:bg-[#e11d48] hover:text-white disabled:opacity-50 ${big ? "right-2.5 top-2.5 h-9 w-9" : "-right-2 -top-2 h-6 w-6"}`}>
      <svg viewBox="0 0 20 20" className={`${big ? "h-4 w-4" : "h-3 w-3"} transition-transform duration-200 group-hover/x:rotate-90`} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8" /></svg>
    </button>
  );
  const cur = pics[main];

  return (
    <div>
      <div className="relative flex aspect-[16/10] items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#f4f7fa] to-[#e9f7f4] min-[1500px]:aspect-[4/3]">
        {cur ? (
          <>
            <button type="button" onClick={() => setOpen(main)} aria-label={t("open")} title={t("open")} className="group h-full w-full cursor-zoom-in">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={cur.id} src={cur.url} alt={itemName} className={`h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.03] ${busy === cur.id ? "opacity-40" : ""}`} />
              <span className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[12px] font-semibold text-[#0b1f3a] opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 3h5v5M8 17H3v-5M17 3l-6 6M3 17l6-6" /></svg>{t("open")}
              </span>
            </button>
            {editable && <X p={cur} big />}
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 text-center">
            <svg viewBox="0 0 24 24" className="h-14 w-14 text-[#9fc9c0]" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9" /></svg>
            <span className="text-[13px] text-slate-500">{t("none")}</span>
          </div>
        )}
      </div>

      {(pics.length > 0 || editable) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {pics.map((p, i) => (
            <div key={p.id} className="relative">
              <button type="button" onClick={() => setMain(i)} onDoubleClick={() => setOpen(i)} aria-label={t("photoN", { n: i + 1 })}
                className={`h-14 w-14 overflow-hidden rounded-lg border-2 transition-all ${i === main ? "border-[#0f766e]" : "border-transparent opacity-70 hover:opacity-100"} ${busy === p.id ? "opacity-30" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" className="h-full w-full object-cover" />
              </button>
              {editable && <X p={p} />}
            </div>
          ))}
          {editable && pics.length < MAX_PHOTOS && (
            <>
              <input ref={file} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              <button type="button" onClick={() => file.current?.click()} disabled={Boolean(busy)} aria-label={t("add")} title={t("add")}
                className="flex h-14 w-14 flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-dashed border-[#b9e3da] text-[#0f766e] transition-colors hover:bg-[#f3faf8] disabled:opacity-50">
                {busy === "add" ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#d7f1eb] border-t-[#0f766e]" />
                  : <><svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg><span className="text-[10px] font-semibold">{t("addShort")}</span></>}
              </button>
            </>
          )}
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-[13px] text-[#be123c]">{err}</p>}

      {open !== null && pics[open] && (
        <Lightbox pics={pics} index={open} setIndex={setOpen} name={itemName} onDelete={editable ? (p) => remove(p) : undefined} t={t} />
      )}
    </div>
  );
}

function Lightbox({ pics, index, setIndex, name, onDelete, t }: { pics: InvPhoto[]; index: number; setIndex: (i: number | null) => void; name: string; onDelete?: (p: InvPhoto) => void; t: ReturnType<typeof useTranslations> }) {
  const n = pics.length;
  const go = (d: number) => setIndex((index + d + n) % n);
  useEffect(() => {
    const unlock = lockScroll();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setIndex(null); if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); };
    document.addEventListener("keydown", onKey);
    return () => { unlock(); document.removeEventListener("keydown", onKey); };
  });
  const p = pics[index];
  const btn = "flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/25";
  return (
    <div role="dialog" aria-modal="true" aria-label={name} className="fixed inset-0 z-[96] flex flex-col bg-[#0b1220]/95 animate-[bp-fade_0.18s_ease-out]" onMouseDown={(e) => { if (e.target === e.currentTarget) setIndex(null); }}>
      <div className="flex items-center gap-3 px-4 py-3 text-white">
        <p className="min-w-0 flex-1 truncate text-[14.5px] font-semibold">{name} <span className="font-normal text-white/60">· {index + 1} / {n}</span></p>
        <a href={p.url} target="_blank" rel="noreferrer" className={btn} aria-label={t("full")} title={t("full")}>
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 4h5v5M16 4l-7 7M14 11.5V15a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3.5" /></svg>
        </a>
        {onDelete && (
          <button type="button" onClick={() => onDelete(p)} className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e11d48] text-white transition-transform hover:scale-105" aria-label={t("del")} title={t("del")}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
          </button>
        )}
        <button type="button" onClick={() => setIndex(null)} className={btn} aria-label={t("close")}>
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg>
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-3 pb-6" onMouseDown={(e) => { if (e.target === e.currentTarget) setIndex(null); }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={p.id} src={p.url} alt={name} className="max-h-full max-w-full rounded-lg object-contain shadow-2xl animate-[bp-fade_0.2s_ease-out]" />
        {n > 1 && <>
          <button type="button" onClick={() => go(-1)} className={`${btn} absolute left-3 top-1/2 -translate-y-1/2`} aria-label={t("prev")}><svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 5-5 5 5 5" /></svg></button>
          <button type="button" onClick={() => go(1)} className={`${btn} absolute right-3 top-1/2 -translate-y-1/2`} aria-label={t("next")}><svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m8 5 5 5-5 5" /></svg></button>
        </>}
      </div>
    </div>
  );
}
