"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { formTarget } from "@/lib/form-window";
import { NAV_DONE, NAV_START } from "@/lib/types";

// =====================================================================
// Paso 10.7 · Respuesta al instante al tocar: una barra delgada arriba arranca en el mismo
// momento del toque en cualquier enlace interno, y termina cuando la pantalla nueva ya está.
// (Antes, si el servidor tardaba medio segundo, parecía que el toque no había hecho nada.)
// =====================================================================
export default function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [w, setW] = useState(0);
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const company = useRef(false); // cambiando de compañía
  const safety = useRef<ReturnType<typeof setTimeout> | null>(null);

  function stop(done: boolean) {
    if (timer.current) clearInterval(timer.current);
    if (safety.current) clearTimeout(safety.current);
    timer.current = null; safety.current = null;
    if (done) { setW(100); setTimeout(() => { setOn(false); setW(0); }, 220); }
  }
  function start() {
    stop(false);
    setOn(true); setW(12);
    // Avanza rápido al principio y cada vez más lento, sin llegar al final hasta que la pantalla esté lista
    timer.current = setInterval(() => setW((x) => (x < 90 ? x + (90 - x) * 0.12 : x)), 120);
    safety.current = setTimeout(() => stop(true), 12000);
  }

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const href = a.getAttribute("href") || "";
      if (!href || href.startsWith("#") || /^(mailto|tel|sms|https?:\/\/wa\.me)/i.test(href)) return;
      let url: URL;
      try { url = new URL(href, window.location.href); } catch { return; }
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (url.pathname === "/dashboard/customers/new" && window.matchMedia("(min-width: 1024px)").matches) return; // cliente nuevo: ventana (NewCustomerHost)
      if (url.pathname.startsWith("/api/") || formTarget(url.href, url.origin)) return; // trabajo o plan: abre una ventana, no cambia de página
      start();
    };
    // Cambio de compañía: arranca al tocar y termina cuando el menú ya es el de la compañía nueva (NAV_DONE en AppShell)
    const onStart = () => { company.current = true; start(); };
    const onDone = () => { company.current = false; stop(true); };
    document.addEventListener("click", onClick, true);
    window.addEventListener(NAV_START, onStart);
    window.addEventListener(NAV_DONE, onDone);
    return () => { document.removeEventListener("click", onClick, true); window.removeEventListener(NAV_START, onStart); window.removeEventListener(NAV_DONE, onDone); };
  }, []);

  // La pantalla nueva ya llegó
  useEffect(() => { if (on && !company.current) stop(true); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [pathname, search]);
  useEffect(() => () => stop(false), []);

  if (!on) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[200] h-[3px]">
      <div className="h-full bg-[#14a39a] shadow-[0_0_8px_rgba(20,163,154,0.6)] transition-[width] duration-200 ease-out" style={{ width: `${w}%` }} />
    </div>
  );
}
