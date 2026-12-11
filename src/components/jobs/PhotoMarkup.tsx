"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { MARK_COLORS, Mark, MarkSize, MarkTool, cleanMarks, drawMark, hitMark, markBox, markId, moveMark, renderMarked } from "@/lib/photo-marks";

// =====================================================================
// Paso 11.5 · Editor para marcar el problema en una foto del trabajo (oficina y teléfono, todos los módulos).
// Pantalla completa, fondo claro. Al guardar se entrega una imagen nueva + las marcas (para cambiarlas después).
// =====================================================================
const TOOLS: { key: MarkTool; d: string }[] = [
  { key: "move", d: "M12 3v18M3 12h18M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5" },
  { key: "arrow", d: "M5 19 19 5M10 5h9v9" },
  { key: "circle", d: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z" },
  { key: "box", d: "M4.5 5.5h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z" },
  { key: "text", d: "M5 6V4.5h14V6M12 4.5v15M9 19.5h6" },
  { key: "pen", d: "M4 20c2.5-.4 3.8-1.5 5-3.2L18.5 7.3a2 2 0 0 0-2.8-2.8L6.2 14C4.5 15.2 4.4 17.5 4 20z" },
];
const Ico = ({ d, className = "h-5 w-5" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const UNDO = "M9 7 4.5 11.5 9 16M5 11.5h9.5a5 5 0 0 1 0 10H12";
const REDO = "M15 7l4.5 4.5L15 16M19 11.5H9.5a5 5 0 0 0 0 10H12";
const TRASH = "M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7";

type Draft = { kind: "shape"; m: Mark } | { kind: "drag"; id: string; sx: number; sy: number; before: Mark[]; moved: boolean } | null;

export default function PhotoMarkup({ url, initial, busy = false, onSave, onClose }: {
  url: string; initial?: unknown; busy?: boolean;
  onSave: (out: { blob: Blob; ext: "webp" | "jpg"; mime: string; marks: Mark[] }) => void | Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations("markup");
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [fail, setFail] = useState(false);
  const [marks, setMarks] = useState<Mark[]>(() => cleanMarks(initial));
  const [past, setPast] = useState<Mark[][]>([]);
  const [future, setFuture] = useState<Mark[][]>([]);
  const [tool, setTool] = useState<MarkTool>("arrow");
  const [color, setColor] = useState<string>(MARK_COLORS[0].hex);
  const [size, setSize] = useState<MarkSize>(2);
  const [selId, setSelId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(null);
  const [textAsk, setTextAsk] = useState<{ x: number; y: number; id: string | null; value: string } | null>(null);
  const [askExit, setAskExit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const wrapRef = useRef<HTMLDivElement>(null);
  const canRef = useRef<HTMLCanvasElement>(null);
  const startRef = useRef<string>(JSON.stringify(cleanMarks(initial)));
  const dirty = JSON.stringify(marks) !== startRef.current;
  const sel = marks.find((m) => m.id === selId) ?? null;

  // La foto se baja como archivo para poder dibujar y exportar sin bloqueo del navegador
  useEffect(() => {
    let gone = false, obj = "";
    (async () => {
      try {
        const r = await fetch(url);
        if (!r.ok) throw new Error("fetch");
        obj = URL.createObjectURL(await r.blob());
        const im = new Image();
        im.onload = () => { if (!gone) setImg(im); };
        im.onerror = () => { if (!gone) setFail(true); };
        im.src = obj;
      } catch { if (!gone) setFail(true); }
    })();
    return () => { gone = true; if (obj) URL.revokeObjectURL(obj); };
  }, [url]);

  // Tamaño en pantalla: la foto entera, lo más grande posible
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el || !img) return;
    const fit = () => {
      const cw = el.clientWidth, ch = el.clientHeight;
      const s = Math.min(cw / img.naturalWidth, ch / img.naturalHeight);
      setBox({ w: Math.max(1, Math.floor(img.naturalWidth * s)), h: Math.max(1, Math.floor(img.naturalHeight * s)) });
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [img]);

  const paint = useCallback(() => {
    const c = canRef.current;
    if (!c || !img || !box.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (c.width !== Math.round(box.w * dpr)) { c.width = Math.round(box.w * dpr); c.height = Math.round(box.h * dpr); }
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, box.w, box.h);
    ctx.drawImage(img, 0, 0, box.w, box.h);
    const list = draft?.kind === "shape" ? [...marks, draft.m] : marks;
    list.forEach((m) => drawMark(ctx, m, box.w, box.h));
    if (sel && tool === "move") {
      const b = markBox(ctx, sel, box.w, box.h), p = 8;
      ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = "#0f766e";
      ctx.strokeRect(b.x1 * box.w - p, b.y1 * box.h - p, (b.x2 - b.x1) * box.w + p * 2, (b.y2 - b.y1) * box.h + p * 2);
      ctx.restore();
    }
  }, [img, box, marks, draft, sel, tool]);
  useEffect(() => { paint(); }, [paint]);

  const commit = (next: Mark[], before: Mark[] = marks) => { setPast((p) => [...p.slice(-60), before]); setFuture([]); setMarks(next); };
  const undo = () => { if (!past.length) return; setFuture((f) => [marks, ...f]); setMarks(past[past.length - 1]); setPast((p) => p.slice(0, -1)); setSelId(null); };
  const redo = () => { if (!future.length) return; setPast((p) => [...p, marks]); setMarks(future[0]); setFuture((f) => f.slice(1)); setSelId(null); };

  const rel = (e: React.PointerEvent) => {
    const r = canRef.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), px: e.clientX - r.left, py: e.clientY - r.top };
  };
  const ctx2d = () => canRef.current?.getContext("2d") ?? null;

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!img || busy || saving) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = rel(e);
    if (tool === "move") {
      const ctx = ctx2d();
      const hit = ctx ? hitMark(ctx, marks, p.px, p.py, box.w, box.h) : null;
      setSelId(hit?.id ?? null);
      if (hit) { setColor(hit.color); setSize(hit.size); setDraft({ kind: "drag", id: hit.id, sx: p.x, sy: p.y, before: marks, moved: false }); }
      return;
    }
    if (tool === "text") { setTextAsk({ x: p.x, y: p.y, id: null, value: "" }); return; }
    const base = { id: markId(), color, size };
    const m: Mark = tool === "pen" ? { ...base, t: "pen", pts: [[p.x, p.y]] } : { ...base, t: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    setDraft({ kind: "shape", m });
  }
  function moveP(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!draft) return;
    const p = rel(e);
    if (draft.kind === "drag") {
      const dx = p.x - draft.sx, dy = p.y - draft.sy;
      setMarks(draft.before.map((m) => (m.id === draft.id ? moveMark(m, dx, dy) : m)));
      if (!draft.moved && Math.hypot(dx, dy) > 0.003) setDraft({ ...draft, moved: true });
      return;
    }
    const m = draft.m;
    if (m.t === "pen") setDraft({ kind: "shape", m: { ...m, pts: [...m.pts, [p.x, p.y]] } });
    else if (m.t !== "text") setDraft({ kind: "shape", m: { ...m, x2: p.x, y2: p.y } });
  }
  function up() {
    if (!draft) return;
    if (draft.kind === "drag") { if (draft.moved) commit(marks, draft.before); setDraft(null); return; }
    const m = draft.m; setDraft(null);
    const tiny = m.t === "pen" ? m.pts.length < 2 : m.t !== "text" && Math.hypot((m.x2 - m.x1) * box.w, (m.y2 - m.y1) * box.h) < 8;
    if (!tiny) commit([...marks, m]);
  }

  // Cambiar color o grosor: si hay una marca elegida con "Mover", también se le cambia a ella
  const pickColor = (hex: string) => { setColor(hex); if (sel && tool === "move") commit(marks.map((m) => (m.id === sel.id ? { ...m, color: hex } : m))); };
  const pickSize = (s: MarkSize) => { setSize(s); if (sel && tool === "move") commit(marks.map((m) => (m.id === sel.id ? { ...m, size: s } : m))); };
  const removeSel = () => { if (!sel) return; commit(marks.filter((m) => m.id !== sel.id)); setSelId(null); };
  const clearAll = () => { if (!marks.length) return; commit([]); setSelId(null); };
  function saveText() {
    if (!textAsk) return;
    const v = textAsk.value.trim().slice(0, 200);
    if (textAsk.id) {
      const before = marks;
      commit(v ? marks.map((m) => (m.id === textAsk.id && m.t === "text" ? { ...m, text: v } : m)) : marks.filter((m) => m.id !== textAsk.id), before);
    } else if (v) commit([...marks, { id: markId(), t: "text", x: textAsk.x, y: textAsk.y, text: v, color, size }]);
    setTextAsk(null);
  }
  async function save() {
    if (!img || saving || busy) return;
    setSaving(true);
    try { const out = await renderMarked(img, marks); await onSave({ ...out, marks }); }
    finally { setSaving(false); }
  }
  const close = () => { if (dirty) setAskExit(true); else onClose(); };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (textAsk || askExit) { if (e.key === "Escape") { setTextAsk(null); setAskExit(false); } return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && sel) { e.preventDefault(); removeSel(); }
      else if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const round = "flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition-all duration-150 hover:bg-white hover:text-[#0f766e] hover:shadow-sm active:scale-95 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:shadow-none";
  const small = "flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-600 transition-colors duration-150 hover:border-[#b6dcd5] hover:text-[#0f766e] disabled:opacity-40";

  return (
    <div className="fixed inset-0 z-[110] flex flex-col bg-[#f3f6f7] animate-[bp-fade_0.15s_ease-out]" role="dialog" aria-label={t("title")}>
      {/* Arriba: cerrar, título, deshacer/rehacer y guardar */}
      <div className="flex shrink-0 items-center gap-1.5 border-b border-slate-200 bg-white px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
        <button type="button" onClick={close} aria-label={t("close")} className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-all duration-200 hover:rotate-90 hover:bg-red-50 hover:text-red-600">
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg></button>
        <p className="mr-auto truncate text-[15px] font-semibold text-[#0b1f3a]">{t("title")}</p>
        <button type="button" onClick={undo} disabled={!past.length} aria-label={t("undo")} title={t("undo")} className={round}><Ico d={UNDO} /></button>
        <button type="button" onClick={redo} disabled={!future.length} aria-label={t("redo")} title={t("redo")} className={round}><Ico d={REDO} /></button>
        <button type="button" onClick={save} disabled={!img || saving || busy || !dirty} className="ml-1 whitespace-nowrap rounded-xl bg-[#0b1f3a] px-4 py-2 text-[14px] font-semibold text-white transition-all duration-150 hover:bg-[#152b4d] active:scale-95 disabled:opacity-50">
          {saving || busy ? t("saving") : t("save")}</button>
      </div>

      {/* La foto con sus marcas */}
      <div ref={wrapRef} className="relative min-h-0 flex-1 p-3 sm:p-5">
        <div className="flex h-full w-full items-center justify-center">
          {fail ? <p className="rounded-xl bg-white px-4 py-3 text-[14px] text-[#be123c]">{t("cantLoad")}</p>
            : !img ? <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#0f766e] border-t-transparent" />
            : <canvas ref={canRef} style={{ width: box.w, height: box.h, touchAction: "none" }}
                onPointerDown={down} onPointerMove={moveP} onPointerUp={up} onPointerCancel={up}
                className={`rounded-lg shadow-[0_8px_24px_rgba(15,40,60,0.14)] ${tool === "move" ? "cursor-move" : tool === "text" ? "cursor-text" : "cursor-crosshair"}`} />}
        </div>
      </div>

      {/* Abajo: herramientas, colores, grosor y acciones */}
      <div className="shrink-0 border-t border-slate-200 bg-white px-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2 sm:px-4">
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          <div className="flex items-center justify-between gap-1 overflow-x-auto">
            {TOOLS.map((x) => (
              <button key={x.key} type="button" onClick={() => { setTool(x.key); if (x.key !== "move") setSelId(null); }} aria-pressed={tool === x.key}
                className={`flex min-w-[3.4rem] flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[11.5px] font-semibold transition-all duration-150 active:scale-95 ${tool === x.key ? "bg-[#e9f7f4] text-[#0f766e]" : "text-slate-500 hover:bg-slate-50 hover:text-[#0f766e]"}`}>
                <Ico d={x.d} />{t(`tool.${x.key}`)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-1.5">
              {MARK_COLORS.map((c) => (
                <button key={c.key} type="button" onClick={() => pickColor(c.hex)} aria-label={t(`color.${c.key}`)} title={t(`color.${c.key}`)} aria-pressed={color === c.hex}
                  className={`flex h-7 w-7 items-center justify-center rounded-full border-2 transition-transform duration-100 hover:scale-110 ${color === c.hex ? "border-[#0f766e]" : "border-slate-200"}`}>
                  <span className={`block rounded-full transition-all duration-150 ${color === c.hex ? "h-5 w-5" : "h-3.5 w-3.5"} ${c.key === "white" ? "ring-1 ring-slate-300" : ""}`} style={{ background: c.hex }} />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              {([1, 2, 3] as MarkSize[]).map((s) => (
                <button key={s} type="button" onClick={() => pickSize(s)} aria-label={t(`size.${s}`)} title={t(`size.${s}`)} aria-pressed={size === s}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${size === s ? "bg-[#e9f7f4]" : "hover:bg-slate-50"}`}>
                  <span className="block rounded-full bg-[#0b1f3a]" style={{ width: [0, 5, 8, 12][s], height: [0, 5, 8, 12][s] }} />
                </button>
              ))}
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {sel?.t === "text" && tool === "move" && <button type="button" onClick={() => setTextAsk({ x: sel.x, y: sel.y, id: sel.id, value: sel.text })} className={small}>{t("changeText")}</button>}
              {sel && tool === "move" && <button type="button" onClick={removeSel} className={`${small} hover:!border-[#fecdd3] hover:!text-[#be123c]`}><Ico d={TRASH} className="h-4 w-4" />{t("deleteMark")}</button>}
              <button type="button" onClick={clearAll} disabled={!marks.length} className={`${small} hover:!border-[#fecdd3] hover:!text-[#be123c]`}>{t("clearAll")}</button>
            </div>
          </div>
          {tool === "move" && !sel && marks.length > 0 && <p className="text-center text-[11.5px] text-slate-400">{t("moveHint")}</p>}
        </div>
      </div>

      {/* Escribir o cambiar un texto */}
      {textAsk && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/30 p-4" onClick={() => setTextAsk(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <p className="text-[14px] font-semibold text-[#0b1f3a]">{textAsk.id ? t("changeText") : t("addText")}</p>
            <textarea autoFocus rows={2} maxLength={200} value={textAsk.value} onChange={(e) => setTextAsk({ ...textAsk, value: e.target.value })} placeholder={t("textPh")}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); saveText(); } }}
              className="mt-2 w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-[15px] text-[#0b1f3a] outline-none focus:border-[#14a39a]" />
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setTextAsk(null)} className="rounded-lg px-3 py-1.5 text-[13.5px] font-semibold text-slate-500 hover:bg-slate-100">{t("cancel")}</button>
              <button type="button" onClick={saveText} className="rounded-lg bg-[#0b1f3a] px-4 py-1.5 text-[13.5px] font-semibold text-white hover:bg-[#152b4d]">{t("ok")}</button>
            </div>
          </div>
        </div>
      )}

      {/* ¿Salir sin guardar? */}
      {askExit && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/30 p-4" onClick={() => setAskExit(false)}>
          <div className="w-full max-w-xs rounded-2xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <p className="text-[15px] font-semibold text-[#0b1f3a]">{t("exitQ")}</p>
            <p className="mt-1 text-[13px] text-slate-500">{t("exitBody")}</p>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setAskExit(false)} className="rounded-lg px-3 py-1.5 text-[13.5px] font-semibold text-slate-600 hover:bg-slate-100">{t("keep")}</button>
              <button type="button" onClick={onClose} className="rounded-lg bg-[#e11d48] px-3 py-1.5 text-[13.5px] font-semibold text-white hover:bg-[#be123c]">{t("exit")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
