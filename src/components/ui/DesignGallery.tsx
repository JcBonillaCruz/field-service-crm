"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import PopLayer from "@/components/jobs/forms/PopLayer";
import TwoColors, { DocColors } from "@/components/ui/TwoColors";
import { XButton } from "@/components/sales/SalesBits";

// =====================================================================
// Paso P.4 · Galería de diseños: LA MISMA pantalla para las plantillas de cotización/factura y las del reporte.
// Pestañas con cuántas hay, tarjetas con "Vista previa" y "Usar esta", y la vista previa grande con su barra arriba.
// =====================================================================
export type GalleryItem = { id: string; name: string; cat: string };
export default function DesignGallery({ top, title, onClose, cats, items, current, busy, thumb, paper, onUse, base, start }: {
  top?: React.ReactNode; title: string; onClose?: () => void; cats: { id: string; name: string }[]; items: GalleryItem[]; current: string; busy: string;
  thumb: (id: string) => React.ReactNode; paper: (id: string, c: DocColors) => React.ReactNode; onUse: (id: string, c: DocColors) => void;
  base: (id: string) => { main: string; detail: string | null }; // colores con los que viene el diseño
  start: (id: string) => DocColors; // colores con los que se abre la vista previa
}) {
  const tr = useTranslations("tplGallery");
  const [cat, setCat] = useState("all");
  const [see, setSeeId] = useState<GalleryItem | null>(null);
  const [colors, setColors] = useState<DocColors>({ main: "", detail: "" });
  const [pal, setPal] = useState(false);
  const setSee = (t: GalleryItem | null) => { setSeeId(t); if (t) { setColors(start(t.id)); setPal(window.innerWidth >= 640); } };
  const use = (id: string, c: DocColors = start(id)) => { setSeeId(null); onUse(id, c); };
  const s0 = see ? start(see.id) : null, changed = Boolean(s0 && (s0.main !== colors.main || s0.detail !== colors.detail));
  return (
    // El título y las pestañas se quedan fijos; la barra de subir y bajar empieza debajo de ellos (como en las demás ventanas)
    <div className="flex h-full min-h-0 flex-col bg-[#f6f8f9]">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3 px-5 pt-4">
          <div>{top}<h1 className="text-xl font-semibold text-[#0b1f3a]">{title}</h1></div>
          {onClose && <XButton onClick={onClose} className="[.bp-settings-pane_&]:hidden" />}
        </div>
        <div className="mx-auto flex max-w-[1400px] gap-6 overflow-x-auto px-5 [scrollbar-width:none]" role="tablist">
          {[{ id: "all", name: tr("allCat"), n: items.length }, ...cats.map((c) => ({ ...c, n: items.filter((t) => t.cat === c.id).length }))].map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} onClick={() => setCat(c.id)}
              className={`relative shrink-0 py-3 text-[15px] ${cat === c.id ? "font-semibold text-[#0f766e]" : "text-slate-600 hover:text-[#0b1f3a]"}`}>
              {c.name} ({c.n})<span className={`absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-[#0f766e] transition-transform ${cat === c.id ? "scale-x-100" : "scale-x-0"}`} />
            </button>
          ))}
        </div>
      </div>

      <div className="bp-scroll bp-scroll-below min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1400px] space-y-8 px-5 py-6">
        {cats.filter((c) => cat === "all" || c.id === cat).map((g) => (
          <section key={g.id}>
            <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-slate-500">{g.name}</h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(210px,1fr))] sm:gap-5">
              {items.filter((t) => t.cat === g.id).map((t) => {
                const on = current === t.id;
                return (
                  // Las tarjetas que no se ven en pantalla no se pintan hasta que llegas a ellas
                  <div key={t.id} className="group [contain-intrinsic-size:auto_290px] [content-visibility:auto]">
                    <div role="button" tabIndex={0} onClick={() => setSee(t)} onKeyDown={(e) => { if (e.key === "Enter") setSee(t); }} aria-label={t.name}
                      className={`relative cursor-pointer overflow-hidden rounded-xl border-2 bg-white transition-colors ${on ? "border-[#0f766e]" : "border-slate-200 group-hover:border-slate-400"}`}>
                      {thumb(t.id)}
                      {on && <span className="absolute left-2 top-2 rounded-full bg-[#0f766e] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">★ {tr("selected")}</span>}
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0b1f3a]/55 opacity-0 transition-opacity duration-100 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden">
                        <button type="button" onClick={(e) => { e.stopPropagation(); setSee(t); }} className="w-28 rounded-lg bg-white py-1.5 text-sm font-medium text-[#0b1f3a] hover:bg-slate-100">{tr("preview")}</button>
                        {!on && <button type="button" onClick={(e) => { e.stopPropagation(); use(t.id); }} disabled={!!busy} className="w-28 rounded-lg bg-[#0b1f3a] py-1.5 text-sm font-semibold text-white hover:bg-[#152b4d]">{busy === t.id ? tr("saving") : tr("useThis")}</button>}
                      </div>
                    </div>
                    <button type="button" onClick={() => setSee(t)} className="mt-2 block text-left text-[14px] font-medium text-[#0b1f3a] hover:text-[#0f766e]">{t.name}</button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      </div>

      {see && (
        <PopLayer onClose={() => setSee(null)} label={see.name} z={130} className="flex-col bg-slate-900/60">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 shadow sm:px-5">
            <p className="font-semibold text-[#0b1f3a]">{see.name} <span className="text-sm font-normal text-slate-500">· {cats.find((c) => c.id === see.cat)?.name}</span></p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPal(!pal)} aria-expanded={pal} className={`flex items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-2 text-sm font-semibold text-[#0b1f3a] ${pal ? "border-[#0b1f3a]" : "border-slate-200 hover:border-slate-400"}`}>
                <span className="flex -space-x-1.5"><span className="h-4 w-4 rounded-full border border-white" style={{ background: colors.main || base(see.id).main }} />{base(see.id).detail && <span className="h-4 w-4 rounded-full border border-white" style={{ background: colors.detail || base(see.id).detail! }} />}</span>{tr("colors")}</button>
              {current !== see.id || changed ? <button type="button" onClick={() => use(see.id, colors)} disabled={!!busy} className="rounded-lg bg-[#0b1f3a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#152b4d]">{busy ? tr("saving") : tr(current === see.id ? "saveColors" : "useTpl")}</button>
                : <span className="rounded-lg bg-[#e9f7f4] px-3 py-2 text-sm font-medium text-[#0f766e]">{tr("current")}</span>}
              <XButton onClick={() => setSee(null)} />
            </div>
          </div>
          {pal && <div className="max-h-[55vh] shrink-0 overflow-y-auto border-t border-slate-200 bg-white px-4 py-4 sm:px-5"><div className="mx-auto max-w-[820px]"><TwoColors value={colors} base={base(see.id)} onChange={setColors} /></div></div>}
          <div className="flex-1 overflow-y-auto px-3 py-6" onMouseDown={(e) => { if (e.target === e.currentTarget) setSee(null); }}>{paper(see.id, colors)}</div>
        </PopLayer>
      )}
    </div>
  );
}
