"use client";

import { useEffect } from "react";

// =====================================================================
// Paso 10.4b · Regla para todas las ventanas flotantes: mientras están abiertas, lo de atrás NO se mueve.
// Fija el body donde estaba (también en iPhone, donde overflow:hidden solo no basta) y lo regresa al cerrar.
// Cuenta las ventanas abiertas, así una encima de otra no suelta el bloqueo antes de tiempo.
// =====================================================================
let open = 0;
let saved: { y: number; style: string } | null = null;

export function lockScroll() {
  if (typeof document === "undefined") return () => undefined;
  if (open === 0) {
    const y = window.scrollY;
    saved = { y, style: document.body.getAttribute("style") || "" };
    const gap = window.innerWidth - document.documentElement.clientWidth;
    Object.assign(document.body.style, { position: "fixed", top: `-${y}px`, left: "0", right: "0", width: "100%", overflow: "hidden", paddingRight: gap > 0 ? `${gap}px` : "" });
    document.documentElement.style.overscrollBehavior = "none";
  }
  open++;
  let done = false;
  return () => {
    if (done) return; done = true;
    open = Math.max(0, open - 1);
    if (open === 0 && saved) {
      document.body.setAttribute("style", saved.style);
      document.documentElement.style.overscrollBehavior = "";
      window.scrollTo(0, saved.y);
      saved = null;
    }
  };
}

export function useScrollLock(active: boolean) {
  useEffect(() => (active ? lockScroll() : undefined), [active]);
}
