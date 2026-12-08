"use client";

import { useEffect } from "react";

// =====================================================================
// Paso 10.5d · Regla del sistema: todo desplegable abre hacia ABAJO.
// Headless UI ya no voltea la lista hacia arriba (scripts/patch-headlessui.mjs). Para que siempre quepa,
// al tocar un selector que está muy abajo se desliza la pantalla (o la ventana flotante) lo justo
// para dejarle espacio debajo. Solo en vertical. Se pone una vez en el layout principal.
// =====================================================================
// Lo que necesita una lista debajo del campo: 18rem de la lista + margen. En rem, para que alcance
// aunque el navegador tenga la letra más grande (Paso C.0k: con letra al 125% la lista medía más de 300 px)
const need = () => Math.max(300, (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) * 20);
const TRIGGER = '[aria-haspopup="listbox"],[aria-haspopup="menu"],[aria-haspopup="true"],[role="combobox"],[data-dropdown]';

function scrollerOf(el: HTMLElement): HTMLElement | null {
  let sc = el.parentElement;
  while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
  return sc && sc !== document.body ? sc : null;
}

function makeRoom(box: HTMLElement, need: number) {
  const room = box.scrollHeight - box.clientHeight - box.scrollTop;
  if (room >= need) return;
  const prev = box.style.paddingBottom;
  const base = parseFloat(getComputedStyle(box).paddingBottom) || 0;
  box.style.paddingBottom = `${base + Math.ceil(need - room + 16)}px`;
  // se quita cuando la lista se cierra (siguiente toque fuera o selección)
  const undo = () => { setTimeout(() => { box.style.paddingBottom = prev; }, 250); document.removeEventListener("pointerdown", undo, true); document.removeEventListener("keydown", esc, true); };
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter") undo(); };
  setTimeout(() => { document.addEventListener("pointerdown", undo, true); document.addEventListener("keydown", esc, true); }, 0);
}

// Paso C.0k: ya abierta la lista, se mide de verdad; si todavía se sale por abajo, se baja lo que falte
const PANEL = '[role="listbox"],[role="menu"]';
function fixOpenPanel(trigger: HTMLElement) {
  const panels = Array.from(document.querySelectorAll<HTMLElement>(PANEL)).filter((p) => p.getClientRects().length && !trigger.contains(p));
  const panel = panels[panels.length - 1];
  if (!panel) return;
  const viewBottom = window.visualViewport ? window.visualViewport.offsetTop + window.visualViewport.height : window.innerHeight;
  const sc = scrollerOf(trigger);
  const bottom = sc ? Math.min(sc.getBoundingClientRect().bottom, viewBottom) : viewBottom;
  const over = panel.getBoundingClientRect().bottom - bottom + 12;
  if (over <= 0) return;
  const r = trigger.getBoundingClientRect();
  const topLimit = sc ? sc.getBoundingClientRect().top + 8 : 72;
  const delta = Math.min(over, Math.max(0, r.top - topLimit));
  if (delta <= 0) return;
  const box = sc ?? (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
  makeRoom(box, delta);
  if (sc) sc.scrollTo({ top: sc.scrollTop + delta, behavior: "smooth" });
  else window.scrollTo({ top: window.scrollY + delta, behavior: "smooth" });
}

function ensureRoom(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const sc = scrollerOf(el);
  // botón pegado a la pantalla (barra fija sin scroll propio): mover la página no lo sube
  if (!sc) { for (let p: HTMLElement | null = el; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).position === "fixed") return; }
  const viewBottom = window.visualViewport ? window.visualViewport.offsetTop + window.visualViewport.height : window.innerHeight;
  const bottom = sc ? Math.min(sc.getBoundingClientRect().bottom, viewBottom) : viewBottom;
  const below = bottom - r.bottom;
  const NEED = need();
  if (below >= NEED) return;
  // cuánto subir: lo que falta, sin que el campo se esconda arriba
  const topLimit = sc ? sc.getBoundingClientRect().top + 8 : 72;
  const delta = Math.min(NEED - below, Math.max(0, r.top - topLimit));
  if (delta <= 0) return;
  const box = sc ?? (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
  makeRoom(box, delta);
  if (sc) sc.scrollTo({ top: sc.scrollTop + delta, behavior: "smooth" });
  else window.scrollTo({ top: window.scrollY + delta, behavior: "smooth" });
}

export default function DropdownRoom() {
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.(TRIGGER) as HTMLElement | null;
      if (!el || el.closest("[data-no-room]") || el.getAttribute("aria-expanded") === "true") return; // data-no-room: menús que abren hacia arriba a propósito
      ensureRoom(el);
      // después de que se abre (y de que termina el deslizado), se revisa la lista real
      setTimeout(() => { if (el.getAttribute("aria-expanded") === "true") fixOpenPanel(el); }, 380);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, []);
  return null;
}
