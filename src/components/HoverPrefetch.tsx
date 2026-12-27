"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// =====================================================================
// Velocidad (10 dic) · Precarga al pasar el mouse (o al tocar en el celular).
// Cuando el cursor se queda ~80 ms sobre un enlace interno del panel (una fila de la lista, una tarjeta,
// el menú), la pantalla se pide al servidor ANTES del clic. Al hacer clic ya está lista: abre al instante.
// · Una sola escucha para toda la app (no hay que tocar cada lista).
// · Pasar el mouse rápido por encima de muchas filas no pide nada (hay que detenerse un instante).
// · La misma pantalla no se vuelve a pedir en 60 s (los datos se refrescan solos al guardar o con LiveSync).
// =====================================================================
const DWELL = 80;          // ms que el mouse debe quedarse encima (con 130 el clic le ganaba a la precarga y se sentía lento)
const AGAIN = 60_000;      // no volver a pedir la misma pantalla antes de esto
const MAX_PER_MIN = 20;    // tope de precargas por minuto (por si alguien barre la lista con el mouse)

// · Al cambiar de compañía se empieza de cero: lo precargado de la otra ya no sirve (antes no se volvía a pedir por 30 s
//   y por eso la primera pantalla después del cambio abría sin precarga).
export default function HoverPrefetch({ companyId }: { companyId: string }) {
  const router = useRouter();
  useEffect(() => {
    const done = new Map<string, number>();
    let stamps: number[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pending: string | null = null;

    const hrefOf = (el: EventTarget | null): string | null => {
      const a = (el as HTMLElement | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.dataset.noPrefetch !== undefined) return null;
      const raw = a.getAttribute("href") || "";
      if (!raw.startsWith("/dashboard")) return null;
      let url: URL;
      try { url = new URL(raw, window.location.href); } catch { return null; }
      if (url.origin !== window.location.origin) return null;
      // Rutas que descargan archivos o abren formularios de edición: no se precargan
      if (/\/(export|print|pdf|download)(\/|$|\?)/.test(url.pathname) || /\/(new|edit)(\/|$)/.test(url.pathname)) return null;
      const key = url.pathname + url.search;
      return key === window.location.pathname + window.location.search ? null : key;
    };
    const go = (href: string) => {
      const now = Date.now();
      if ((done.get(href) ?? 0) > now - AGAIN) return;
      stamps = stamps.filter((t) => t > now - 60_000);
      if (stamps.length >= MAX_PER_MIN) return;
      stamps.push(now); done.set(href, now);
      // "full": trae la pantalla completa con sus datos (no solo el esqueleto)
      try { router.prefetch(href, { kind: "full" } as unknown as Parameters<typeof router.prefetch>[1]); } catch { /* sin conexión */ }
    };
    const onOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const href = hrefOf(e.target);
      if (!href || href === pending) return;
      if (timer) clearTimeout(timer);
      pending = href;
      timer = setTimeout(() => { timer = null; pending = null; go(href); }, DWELL);
    };
    const onOut = (e: PointerEvent) => {
      if (!pending) return;
      const to = hrefOf(e.relatedTarget);
      if (to === pending) return;
      if (timer) clearTimeout(timer);
      timer = null; pending = null;
    };
    // Celular: al apoyar el dedo se pide (el clic llega ~150 ms después). Si el dedo se mueve (está bajando la lista), no.
    let tTimer: ReturnType<typeof setTimeout> | null = null;
    const onTouch = (e: TouchEvent) => {
      const href = hrefOf(e.target); if (!href) return;
      if (tTimer) clearTimeout(tTimer);
      tTimer = setTimeout(() => { tTimer = null; go(href); }, 60);
    };
    const onMove = () => { if (tTimer) { clearTimeout(tTimer); tTimer = null; } };

    document.addEventListener("pointerover", onOver, { passive: true });
    document.addEventListener("pointerout", onOut, { passive: true });
    document.addEventListener("touchstart", onTouch, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    return () => {
      if (timer) clearTimeout(timer);
      if (tTimer) clearTimeout(tTimer);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("touchstart", onTouch);
    };
  }, [router, companyId]);
  return null;
}
