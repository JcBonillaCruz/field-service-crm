"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

// 2 ene 2027 · Confeti por toda la pantalla (al terminar de crear la compañía). Sin librerías y no estorba los clics.
// Sale de las dos esquinas de abajo y del centro, y luego llueve desde arriba. Con "reducir movimiento" no sale.
const COLORS = ["#0f766e", "#14a39a", "#e8713a", "#f5b52a", "#2563eb", "#a78bfa", "#e11d48"];
type Bit = { x: number; y: number; vx: number; vy: number; w: number; h: number; c: string; r: number; vr: number; t: number; vt: number; round: boolean };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export default function Confetti({ ms = 3000 }: { ms?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, g = cv?.getContext("2d");
    if (!cv || !g || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0, H = 0;
    const size = () => { W = window.innerWidth; H = window.innerHeight; cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    window.addEventListener("resize", size);
    const small = W < 640, bits: Bit[] = [];
    const add = (x: number, y: number, vx: number, vy: number) => bits.push({ x, y, vx, vy, w: rnd(7, 12), h: rnd(5, 9), c: COLORS[Math.floor(Math.random() * COLORS.length)], r: rnd(0, 6.3), vr: rnd(-7, 7), t: rnd(0, 6.3), vt: rnd(6, 14), round: Math.random() < 0.25 });
    // Fuerza para que lleguen arriba en cualquier pantalla
    const up = Math.sqrt(2 * 900 * H) * 1.05;
    const side = (n: number) => { for (let i = 0; i < n; i++) { const p = rnd(0.55, 1.1); add(-10, H, rnd(0.1, 0.75) * W * p, -up * p); add(W + 10, H, -rnd(0.1, 0.75) * W * p, -up * p); } };
    const center = (n: number) => { for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), v = rnd(150, 850); add(W / 2, H * 0.42, Math.cos(a) * v, Math.sin(a) * v - 250); } };
    const k = small ? 0.5 : 1;
    side(70 * k); center(110 * k);
    const start = performance.now();
    let last = start, second = false, rain = 0, raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000), age = now - start;
      last = now;
      if (!second && age > 650) { second = true; side(50 * k); }
      if (age < ms - 900) for (rain += dt * 90 * k; rain >= 1; rain--) add(rnd(0, W), -12, rnd(-60, 60), rnd(120, 320));
      g.clearRect(0, 0, W, H);
      g.globalAlpha = Math.max(0, Math.min(1, (ms - age) / 500));
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i], drag = Math.exp(-0.9 * dt);
        b.vx *= drag; b.vy = Math.min(b.vy + 900 * dt, 420);
        b.x += (b.vx + Math.sin(b.t) * 40) * dt; b.y += b.vy * dt; b.r += b.vr * dt; b.t += b.vt * dt;
        if (b.y > H + 20 && b.vy > 0) { bits.splice(i, 1); continue; }
        g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.scale(1, Math.cos(b.t)); g.fillStyle = b.c;
        if (b.round) { g.beginPath(); g.arc(0, 0, b.h / 2 + 1, 0, 6.3); g.fill(); } else g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        g.restore();
      }
      if (age < ms) raf = requestAnimationFrame(frame); else g.clearRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); };
  }, [ms]);
  return createPortal(<canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[9999] h-full w-full" />, document.body);
}
