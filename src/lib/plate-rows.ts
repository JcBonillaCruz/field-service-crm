import type { VisionWord } from "@/lib/receipt-parse";

// =====================================================================
// Renglones de una etiqueta fotografiada en CUALQUIER posición (acostada, de cabeza o inclinada).
// Google da la caja de cada palabra empezando por la esquina de arriba-izquierda DE LA LETRA: de ahí sale hacia dónde se lee.
// Cada dirección se arma aparte (una calcomanía puede ir de lado y otra derecha); primero la que tiene más letras.
// =====================================================================
type W = { t: string; x: number; x2: number; y: number; h: number };
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export function uprightRows(words: VisionWord[]): string[] {
  const l = words.filter((w) => w.text && w.box.length >= 4).map((w) => { const [a, b, c, d] = w.box, dx = b.x - a.x + (c.x - d.x), dy = b.y - a.y + (c.y - d.y); return { w, len: Math.hypot(dx, dy) / 2, ang: Math.atan2(dy, dx), n: w.text.length }; });
  const groups: { ang: number; n: number; l: typeof l }[] = [];
  // Las palabras largas mandan: una letra suelta no dice bien hacia dónde va
  for (const q of [...l].sort((a, b) => b.n - a.n)) {
    const near = groups.filter((x) => Math.abs(turn(x.ang - q.ang)) < 0.6).sort((a, b) => Math.abs(turn(a.ang - q.ang)) - Math.abs(turn(b.ang - q.ang)))[0], g = near ?? (q.n < 3 ? [...groups].sort((a, b) => b.n - a.n)[0] : undefined);
    if (g) { if (near) g.ang += turn(q.ang - g.ang) * (q.n / (g.n + q.n)); g.n += q.n; g.l.push(q); } else groups.push({ ang: q.ang, n: q.n, l: [q] });
  }
  return groups.sort((a, b) => b.n - a.n).flatMap((g) => {
    const cs = Math.cos(-g.ang), sn = Math.sin(-g.ang);
    const ws: W[] = g.l.map(({ w }) => { const p = w.box.map((v) => ({ x: v.x * cs - v.y * sn, y: v.x * sn + v.y * cs })), xs = p.map((v) => v.x), ys = p.map((v) => v.y); return { t: w.text, x: Math.min(...xs), x2: Math.max(...xs), y: ys.reduce((a, b) => a + b, 0) / ys.length, h: Math.max(1, Math.max(...ys) - Math.min(...ys)) }; });
    // De izquierda a derecha, cada palabra sigue al renglón cuya ÚLTIMA palabra le queda a la misma altura (aguanta fotos tomadas de lado)
    const rows: W[][] = [];
    for (const w of ws.sort((a, b) => a.x - b.x)) {
      let best: W[] | null = null, d = Infinity;
      for (const r of rows) { const e = r[r.length - 1], k = Math.abs(e.y - w.y); if (w.x > e.x + (e.x2 - e.x) * 0.5 && k < Math.min(e.h, w.h) * 0.55 && k < d) { best = r; d = k; } }
      if (best) best.push(w); else rows.push([w]);
    }
    return rows.sort((a, b) => a[0].y - b[0].y).map((r) => r.map((w, i) => {
      const prev = r[i - 1]; if (!prev) return w.t;
      const gap = w.x - prev.x2, tight = gap < Math.min(prev.h, w.h) * 0.22 && (/^[.,:%)/-]/.test(w.t) || /[/(-]$/.test(prev.t) || (/^[A-Z0-9]+$/.test(w.t) && /^[A-Z0-9]+$/.test(prev.t) && /\d/.test(w.t + prev.t)));
      return tight ? w.t : ` ${w.t}`;
    }).join(""));
  });
}
