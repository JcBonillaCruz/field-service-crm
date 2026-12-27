// =====================================================================
// Paso M.0: la letra de la app (Poppins) también en las marcas de las fotos
const appFont = () => (typeof document !== "undefined" ? getComputedStyle(document.body).fontFamily : "system-ui, sans-serif");
// Paso 11.5 · Marcar fotos del trabajo — el dibujo (flechas, círculos, cuadros, texto y lápiz).
// Las marcas se guardan en coordenadas relativas (0..1 del ancho y alto de la foto),
// así se ven igual en la pantalla del teléfono, en la computadora y en la imagen final.
// =====================================================================
export type MarkTool = "move" | "arrow" | "circle" | "box" | "text" | "pen";
export type MarkSize = 1 | 2 | 3;
type Base = { id: string; color: string; size: MarkSize };
export type Mark =
  | (Base & { t: "arrow" | "circle" | "box"; x1: number; y1: number; x2: number; y2: number })
  | (Base & { t: "text"; x: number; y: number; text: string })
  | (Base & { t: "pen"; pts: [number, number][] });

export const MARK_COLORS = [
  { key: "red", hex: "#ef4444" }, { key: "orange", hex: "#f97316" }, { key: "yellow", hex: "#facc15" },
  { key: "green", hex: "#22c55e" }, { key: "blue", hex: "#3b82f6" }, { key: "white", hex: "#ffffff" }, { key: "black", hex: "#111827" },
] as const;

export const markId = () => Math.random().toString(36).slice(2, 10);

// Grosor de la línea y tamaño de letra, en pixeles de la imagen que se está dibujando
const unit = (w: number, h: number) => Math.max(w, h);
export const lineW = (m: { size: MarkSize }, w: number, h: number) => unit(w, h) * [0, 0.0045, 0.0075, 0.012][m.size];
export const fontPx = (m: { size: MarkSize }, w: number, h: number) => unit(w, h) * [0, 0.03, 0.042, 0.058][m.size];
const isLight = (hex: string) => {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return r * 0.299 + g * 0.587 + b * 0.114 > 170;
};

export function drawMark(ctx: CanvasRenderingContext2D, m: Mark, w: number, h: number) {
  const lw = lineW(m, w, h);
  ctx.save();
  ctx.strokeStyle = m.color; ctx.fillStyle = m.color;
  ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
  // Sombra suave: la marca se ve sobre fotos claras u oscuras
  ctx.shadowColor = isLight(m.color) ? "rgba(0,0,0,0.55)" : "rgba(0,0,0,0.35)";
  ctx.shadowBlur = lw * 1.6; ctx.shadowOffsetY = lw * 0.25;
  if (m.t === "arrow") {
    const x1 = m.x1 * w, y1 = m.y1 * h, x2 = m.x2 * w, y2 = m.y2 * h;
    const ang = Math.atan2(y2 - y1, x2 - x1), head = Math.max(lw * 4.2, 14);
    const bx = x2 - Math.cos(ang) * head * 0.8, by = y2 - Math.sin(ang) * head * 0.8;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(bx, by); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
    ctx.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
    ctx.closePath(); ctx.fill();
  } else if (m.t === "circle") {
    const cx = ((m.x1 + m.x2) / 2) * w, cy = ((m.y1 + m.y2) / 2) * h;
    const rx = Math.abs(m.x2 - m.x1) * w / 2, ry = Math.abs(m.y2 - m.y1) * h / 2;
    ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(rx, 1), Math.max(ry, 1), 0, 0, Math.PI * 2); ctx.stroke();
  } else if (m.t === "box") {
    const x = Math.min(m.x1, m.x2) * w, y = Math.min(m.y1, m.y2) * h;
    const bw = Math.abs(m.x2 - m.x1) * w, bh = Math.abs(m.y2 - m.y1) * h, r = Math.min(lw * 1.5, bw / 2, bh / 2);
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, bw, bh, r); else ctx.rect(x, y, bw, bh);
    ctx.stroke();
  } else if (m.t === "pen") {
    if (m.pts.length) {
      ctx.beginPath(); ctx.moveTo(m.pts[0][0] * w, m.pts[0][1] * h);
      if (m.pts.length === 1) ctx.lineTo(m.pts[0][0] * w + 0.1, m.pts[0][1] * h);
      for (let i = 1; i < m.pts.length; i++) ctx.lineTo(m.pts[i][0] * w, m.pts[i][1] * h);
      ctx.stroke();
    }
  } else if (m.t === "text") {
    const fs = fontPx(m, w, h);
    ctx.font = `700 ${fs}px ${appFont()}`;
    ctx.textBaseline = "top";
    // Contorno para que se lea sobre cualquier fondo
    ctx.lineWidth = Math.max(fs * 0.16, 2);
    ctx.strokeStyle = isLight(m.color) ? "rgba(17,24,39,0.9)" : "rgba(255,255,255,0.95)";
    const lines = m.text.split("\n");
    lines.forEach((ln, i) => { ctx.strokeText(ln, m.x * w, m.y * h + i * fs * 1.15); });
    ctx.shadowColor = "transparent";
    lines.forEach((ln, i) => { ctx.fillText(ln, m.x * w, m.y * h + i * fs * 1.15); });
  }
  ctx.restore();
}

// Caja que ocupa una marca (relativa), para tocarla con "Mover" y para el recuadro de selección
export function markBox(ctx: CanvasRenderingContext2D, m: Mark, w: number, h: number) {
  if (m.t === "pen") {
    const xs = m.pts.map((p) => p[0]), ys = m.pts.map((p) => p[1]);
    return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
  }
  if (m.t === "text") {
    const fs = fontPx(m, w, h);
    ctx.save(); ctx.font = `700 ${fs}px ${appFont()}`;
    const lines = m.text.split("\n");
    const tw = Math.max(...lines.map((l) => ctx.measureText(l).width), fs);
    ctx.restore();
    return { x1: m.x, y1: m.y, x2: m.x + tw / w, y2: m.y + (lines.length * fs * 1.15) / h };
  }
  return { x1: Math.min(m.x1, m.x2), y1: Math.min(m.y1, m.y2), x2: Math.max(m.x1, m.x2), y2: Math.max(m.y1, m.y2) };
}

const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

// ¿Qué marca está bajo el dedo? (la de arriba primero). px/py en pixeles de pantalla.
export function hitMark(ctx: CanvasRenderingContext2D, marks: Mark[], px: number, py: number, w: number, h: number): Mark | null {
  const tol = Math.max(14, unit(w, h) * 0.02);
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i], pad = tol + lineW(m, w, h);
    if (m.t === "arrow") { if (segDist(px, py, m.x1 * w, m.y1 * h, m.x2 * w, m.y2 * h) <= pad) return m; continue; }
    if (m.t === "pen") {
      for (let k = 0; k < m.pts.length; k++) {
        const a = m.pts[k], b = m.pts[Math.min(k + 1, m.pts.length - 1)];
        if (segDist(px, py, a[0] * w, a[1] * h, b[0] * w, b[1] * h) <= pad) return m;
      }
      continue;
    }
    const b = markBox(ctx, m, w, h);
    if (px >= b.x1 * w - pad && px <= b.x2 * w + pad && py >= b.y1 * h - pad && py <= b.y2 * h + pad) return m;
  }
  return null;
}

export function moveMark(m: Mark, dx: number, dy: number): Mark {
  if (m.t === "text") return { ...m, x: m.x + dx, y: m.y + dy };
  if (m.t === "pen") return { ...m, pts: m.pts.map(([x, y]) => [x + dx, y + dy] as [number, number]) };
  return { ...m, x1: m.x1 + dx, y1: m.y1 + dy, x2: m.x2 + dx, y2: m.y2 + dy };
}

// Las marcas que vienen de la base se revisan antes de usarlas
export function cleanMarks(raw: unknown): Mark[] {
  if (!Array.isArray(raw)) return [];
  const n = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const ok = (m: Record<string, unknown>): m is Mark => {
    if (typeof m.color !== "string" || ![1, 2, 3].includes(m.size as number)) return false;
    if (m.t === "arrow" || m.t === "circle" || m.t === "box") return n(m.x1) && n(m.y1) && n(m.x2) && n(m.y2);
    if (m.t === "text") return n(m.x) && n(m.y) && typeof m.text === "string";
    if (m.t === "pen") return Array.isArray(m.pts) && m.pts.every((p) => Array.isArray(p) && n(p[0]) && n(p[1]));
    return false;
  };
  return raw.filter((m): m is Mark => Boolean(m) && typeof m === "object" && ok(m as Record<string, unknown>))
    .map((m) => ({ ...m, id: typeof m.id === "string" ? m.id : markId() }));
}

// Junta la foto y las marcas en una imagen nueva (la original no se toca)
export async function renderMarked(img: HTMLImageElement, marks: Mark[], max = 1800): Promise<{ blob: Blob; ext: "webp" | "jpg"; mime: string }> {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(img, 0, 0, w, h);
  marks.forEach((m) => drawMark(ctx, m, w, h));
  const as = (type: string, q: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));
  const webp = await as("image/webp", 0.86);
  if (webp && webp.type === "image/webp") return { blob: webp, ext: "webp", mime: "image/webp" };
  const jpg = await as("image/jpeg", 0.88);
  if (!jpg) throw new Error("export");
  return { blob: jpg, ext: "jpg", mime: "image/jpeg" };
}
