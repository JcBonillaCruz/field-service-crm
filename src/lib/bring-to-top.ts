// Paso 6.28 · En el celular, al abrir un selector (y salir el teclado), sube el campo hasta arriba
// para que la lista SIEMPRE se abra hacia abajo. Solo se mueve en vertical (nunca de lado), como el buscador de Money In.
function scrollerOf(el: HTMLElement): HTMLElement | null {
  let sc = el.parentElement;
  while (sc && !(sc.scrollHeight > sc.clientHeight && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
  return sc;
}
function lift(el: HTMLElement) {
  const sc = scrollerOf(el);
  if (sc && sc !== document.documentElement && sc !== document.body) {
    const top = sc.scrollTop + el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 12;
    sc.scrollTo({ top, left: 0, behavior: "smooth" });
    sc.scrollLeft = 0;
  } else {
    // la página entera se desliza: deja espacio para la barra de arriba (fija)
    const top = window.scrollY + el.getBoundingClientRect().top - 92;
    window.scrollTo({ top, left: window.scrollX, behavior: "smooth" });
  }
}
export function bringToTop(el: HTMLElement | null) {
  if (!el || typeof window === "undefined" || window.innerWidth >= 768) return;
  // dos veces: al tocar y cuando el teclado ya terminó de abrir
  [80, 380].forEach((ms) => setTimeout(() => lift(el), ms));
}
