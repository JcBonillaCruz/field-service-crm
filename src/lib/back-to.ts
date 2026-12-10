// =====================================================================
// Regresar a donde estabas: cuando una pantalla te manda a otra (ej. "Editar plantillas" desde la cotización),
// le pasa ?back=<ruta>. Al guardar allá, el sistema te regresa a esa ruta en vez de dejarte en otro lado.
// Solo se aceptan rutas internas de la app (nunca otro sitio).
// =====================================================================
export function safeBack(v: string | null | undefined): string | null {
  if (!v) return null;
  const s = String(v);
  return s.startsWith("/dashboard") && !s.startsWith("//") && !s.includes("\\") ? s : null;
}
export const withBack = (href: string, back: string) => `${href}${href.includes("?") ? "&" : "?"}back=${encodeURIComponent(back)}`;
