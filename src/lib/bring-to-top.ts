// Paso 6.28 → 10.4b · En el celular, al abrir un selector (y salir el teclado), sube el campo hasta arriba
// para que la lista SIEMPRE se abra hacia abajo. Solo se mueve en vertical (nunca de lado).
// 10.4b: si la ventana no tiene más para dónde bajar (el campo está cerca del final), se le agrega espacio abajo
// mientras el campo está activo; así el campo sí llega arriba y la lista no se voltea hacia arriba.
function scrollerOf(el: HTMLElement): HTMLElement | null {
  let sc = el.parentElement;
  while (sc && !(sc.scrollHeight > sc.clientHeight && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
  return sc;
}
function makeRoom(box: HTMLElement, need: number, el: HTMLElement) {
  const room = box.scrollHeight - box.clientHeight - box.scrollTop;
  if (room >= need) return;
  const prev = box.style.paddingBottom;
  const extra = Math.ceil(need - room + 24);
  const base = parseFloat(getComputedStyle(box).paddingBottom) || 0;
  box.style.paddingBottom = `${base + extra}px`;
  const undo = () => { box.style.paddingBottom = prev; el.removeEventListener("blur", undo); };
  el.addEventListener("blur", undo);
}
function lift(el: HTMLElement) {
  const sc = scrollerOf(el);
  if (sc && sc !== document.documentElement && sc !== document.body) {
    const delta = el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 12;
    if (delta > 0) makeRoom(sc, delta, el);
    sc.scrollTo({ top: sc.scrollTop + delta, left: 0, behavior: "smooth" });
    sc.scrollLeft = 0;
  } else {
    // la página entera se desliza: deja espacio para la barra de arriba (fija)
    const delta = el.getBoundingClientRect().top - 92;
    if (delta > 0) makeRoom(document.scrollingElement as HTMLElement || document.documentElement, delta, el);
    window.scrollTo({ top: window.scrollY + delta, left: window.scrollX, behavior: "smooth" });
  }
}
export function bringToTop(el: HTMLElement | null) {
  if (!el || typeof window === "undefined" || window.innerWidth >= 768) return;
  // dos veces: al tocar y cuando el teclado ya terminó de abrir
  [80, 380].forEach((ms) => setTimeout(() => lift(el), ms));
}
