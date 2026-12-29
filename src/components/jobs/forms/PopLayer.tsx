"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { lockScroll } from "@/lib/use-scroll-lock";

// Paso M.1b · Ventana encima del trabajo: Esc cierra solo la de arriba, y lo de atrás se queda como estaba
const stack: object[] = [];
export default function PopLayer({ onClose, label, z = 98, children, className = "" }: { onClose: () => void; label: string; z?: number; children: React.ReactNode; className?: string }) {
  const cb = useRef(onClose); cb.current = onClose;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const me = {}; stack.push(me);
    const unlock = lockScroll();
    const before = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true }); // si adentro ya hay un campo listo para escribir, se queda ahí
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || stack[stack.length - 1] !== me) return;
      if (document.querySelector('[role="listbox"]') || document.querySelector("[data-confirm-open]")) return; // primero se cierra la lista abierta
      e.stopImmediatePropagation(); e.preventDefault(); cb.current();
    };
    window.addEventListener("keydown", key, true);
    return () => { stack.splice(stack.indexOf(me), 1); window.removeEventListener("keydown", key, true); unlock(); before?.focus?.({ preventScroll: true }); };
  }, []);
  // Los eventos de React suben por el portal: que un Enter o un submit de aquí no toque el formulario del trabajo
  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} style={{ zIndex: z }} onSubmit={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
      className={`fixed inset-0 flex outline-none animate-[bp-fade_0.12s_ease-out] ${className}`}>{children}</div>, document.body);
}
