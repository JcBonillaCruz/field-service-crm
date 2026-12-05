"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

// =====================================================================
// Paso 10k · Pestañas de sección (mismo estilo que Reportes): juntan pantallas que antes eran menús aparte.
//   Operaciones · Confirmaciones · Cancelados      Equipo · Días libres
// Solo la pestaña activa se dibuja como pestaña (azul grisáceo); las demás son ícono + nombre a todo color.
// =====================================================================
export type SectionTab = { key: string; href: string; label: string; art: React.ReactNode };

export default function SectionTabs({ tabs, active, aria }: { tabs: SectionTab[]; active: string; aria: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [want, setWant] = useState<string | null>(null);
  useEffect(() => setWant(null), [active]);
  const on = want ?? active;
  const go = (e: React.MouseEvent, x: SectionTab) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault(); setWant(x.key); start(() => router.push(x.href));
  };
  return (
    <div className="relative bg-white pt-2.5" data-noswipe>
      <span className="absolute inset-x-0 bottom-0 h-px bg-slate-200" />
      {busy && <span className="absolute inset-x-0 bottom-0 z-20 h-0.5 origin-left animate-[bp-load_1.2s_ease-in-out_infinite] bg-[#14a39a]" />}
      <nav role="tablist" aria-label={aria} className="relative flex items-end gap-1 overflow-x-auto px-3 [scrollbar-width:none] lg:px-6">
        {tabs.map((x) => {
          const a = on === x.key;
          return (
            <Link key={x.key} role="tab" aria-selected={a} prefetch href={x.href} onClick={(e) => go(e, x)}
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
  );
}
