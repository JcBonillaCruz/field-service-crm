// =====================================================================
// Paso 10e · Logo en los correos con ancho y alto fijos.
// Outlook de escritorio ignora max-width/max-height y muestra la imagen en su tamaño real (gigante).
// Aquí se leen las medidas reales del logo y se escriben como width/height en la etiqueta <img>.
// =====================================================================
type Size = { w: number; h: number };
const cache = new Map<string, Size | null>();

function sizeOf(b: Uint8Array): Size | null {
  const u16 = (i: number) => (b[i] << 8) | b[i + 1];
  const u32 = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return { w: u32(16), h: u32(20) }; // PNG
  if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49) return { w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8) }; // GIF
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) { // JPEG
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: u16(i + 5), w: u16(i + 7) };
      i += 2 + u16(i + 2);
    }
  }
  if (b.length > 30 && b[0] === 0x52 && b[8] === 0x57) { // WEBP
    const kind = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (kind === "VP8X") return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    if (kind === "VP8L") { const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
    if (kind === "VP8 ") return { w: (b[26] | (b[27] << 8)) & 0x3fff, h: (b[28] | (b[29] << 8)) & 0x3fff };
  }
  return null;
}

export async function logoSize(url: string | null | undefined): Promise<Size | null> {
  if (!url || !/^https?:\/\//.test(url)) return null;
  if (cache.has(url)) return cache.get(url) ?? null;
  let s: Size | null = null;
  try {
    const r = await fetch(url, { cache: "force-cache" });
    if (r.ok) s = sizeOf(new Uint8Array(await r.arrayBuffer()));
  } catch { s = null; }
  if (s && (!s.w || !s.h)) s = null;
  cache.set(url, s);
  return s;
}

// Medidas a mostrar dentro de un máximo (sin agrandar)
export function fitLogo(s: Size | null | undefined, maxW: number, maxH: number): Size {
  if (!s) return { w: Math.round(maxH * 2.5) > maxW ? maxW : Math.round(maxH * 2.5), h: maxH };
  const k = Math.min(maxW / s.w, maxH / s.h, 1);
  return { w: Math.max(1, Math.round(s.w * k)), h: Math.max(1, Math.round(s.h * k)) };
}

// <img> que se ve igual en Gmail, Apple Mail y Outlook
export function logoImg(url: string, alt: string, s: Size | null | undefined, maxW: number, maxH: number) {
  const z = fitLogo(s, maxW, maxH);
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
  return `<img src="${url}" alt="${esc(alt)}" width="${z.w}" height="${z.h}" style="display:block;width:${z.w}px;height:${z.h}px;max-width:100%;border:0;outline:none;text-decoration:none">`;
}
