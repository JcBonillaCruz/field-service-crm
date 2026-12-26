"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import FloatModal, { FloatClose } from "@/components/ui/FloatModal";

// =====================================================================
// Paso 10k · Pestañas de sección (mismo estilo que Reportes): juntan pantallas que antes eran menús aparte.
//   Operaciones · Confirmaciones · Cancelados      Equipo · Días libres
// Solo la pestaña activa se dibuja como pestaña (azul grisáceo); las demás son ícono + nombre a todo color.
// =====================================================================
export type SectionTab = { key: string; href: string; label: string; art: React.ReactNode };

export default function SectionTabs({ tabs, active, aria }: { tabs: SectionTab[]; active: string; aria: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const t = useTranslations("timeTabs");
  const [want, setWant] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  useEffect(() => setWant(null), [active]);
  const on = want ?? active;
  const go = (e: React.MouseEvent, x: SectionTab) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault(); setWant(x.key); start(() => router.push(x.href));
  };
  const cur = tabs.find((x) => x.key === on) ?? tabs[0];
  const big = "[&_svg]:h-11 [&_svg]:w-11";
  return (
    <>
    {/* Paso 10.4b · Celular (3 o más secciones): botón con la sección actual → ventana flotante con todas */}
    {tabs.length >= 3 && (
      <div className="bg-white px-4 pb-3 pt-3 md:hidden" data-noswipe>
        <button type="button" onClick={() => setMenu(true)} aria-haspopup="dialog"
          className="flex w-full items-center gap-3 rounded-2xl border border-[#d7e2df] bg-white px-3.5 py-2.5 text-left shadow-[0_4px_14px_rgba(11,31,58,0.06)] active:scale-[0.99]">
          <span className={`flex ${big}`}>{cur.art}</span>
          <span className="min-w-0 flex-1"><b className="block truncate text-[16px] text-[#0b1f3a]">{cur.label}</b><span className="text-[12.5px] text-slate-500">{t("tapSection", { n: tabs.length })}</span></span>
          {busy ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#14a39a]/30 border-t-[#14a39a]" />
            : <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>}
        </button>
        <FloatModal open={menu} onClose={() => setMenu(false)} label={aria} width={420}>
          <div className="flex items-center justify-between px-4 pb-2 pt-4"><b className="text-[16px] text-[#0b1f3a]">{aria}</b><FloatClose onClick={() => setMenu(false)} label={t("close")} /></div>
          <div className="grid grid-cols-2 gap-2 overflow-y-auto px-3.5 pb-4 min-[360px]:grid-cols-3">
            {tabs.map((x) => (
              <Link key={x.key} prefetch={false} href={x.href} onClick={(e) => { setMenu(false); go(e, x); }}
                className={`flex flex-col items-center rounded-xl px-1.5 pb-2 pt-2.5 text-center ${on === x.key ? "border-2 border-[#14a39a] bg-[#f3fbf8]" : "border border-slate-200 bg-white active:bg-slate-50"}`}>
                <span className="flex [&_svg]:h-[34px] [&_svg]:w-[34px]">{x.art}</span>
                <b className="mt-1 block text-[12px] font-bold leading-[1.15] text-[#0b1f3a] [text-wrap:balance]">{x.label}</b>
              </Link>
            ))}
          </div>
        </FloatModal>
      </div>
    )}
    <div className={`relative bg-white pt-2.5 ${tabs.length >= 3 ? "hidden md:block" : ""}`} data-noswipe>
      <span className="absolute inset-x-0 bottom-0 h-px bg-slate-200" />
      {busy && <span className="absolute inset-x-0 bottom-0 z-20 h-0.5 origin-left animate-[bp-load_1.2s_ease-in-out_infinite] bg-[#14a39a]" />}
      <nav role="tablist" aria-label={aria} className="relative flex items-end gap-1 overflow-x-auto px-3 [scrollbar-width:none] lg:px-6">
        {tabs.map((x) => {
          const a = on === x.key;
          return (
            <Link key={x.key} role="tab" aria-selected={a} prefetch={false} href={x.href} onClick={(e) => go(e, x)}
              className={`group relative flex shrink-0 items-center gap-2 rounded-t-xl px-3.5 py-2 text-[13.5px] font-semibold transition-all duration-150 ${a
                ? "z-10 bg-[#334e68] text-white shadow-[0_-4px_14px_rgba(51,78,104,0.25)]"
                : "text-slate-700 hover:text-[#0b1f3a]"}`}>
              <span className={`flex transition-transform duration-200 ${a ? "" : "group-hover:-translate-y-0.5"}`}>{x.art}</span>
              <span className="whitespace-nowrap">{x.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
    </>
  );
}
