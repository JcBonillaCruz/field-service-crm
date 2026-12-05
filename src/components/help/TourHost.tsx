"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

// =====================================================================
// Paso 10j · Tour guiado en vivo: te lleva por las pantallas reales y resalta cada parte
// (todo lo demás se oscurece) con una tarjetita que explica qué hace. "Tócalo tú" deja que la persona
// haga clic en lo resaltado y el tour avanza solo. No cambia ningún dato.
// Se abre desde Inicio › Ayuda, y solo una vez para empresas nuevas (primeros 14 días).
// =====================================================================
type Step = { k: string; path: string; sel?: string; click?: boolean };
const STEPS: Step[] = [
  { k: "welcome", path: "/dashboard" },
  { k: "apps", path: "/dashboard", sel: '[data-tour="apps"]' },
  { k: "homeTop", path: "/dashboard", sel: '[data-tour="home-top"]' },
  { k: "quickAdd", path: "/dashboard", sel: '[data-tour="quick-add"]' },
  { k: "homeTabs", path: "/dashboard", sel: '[data-tour="home-tabs"]' },
  { k: "jobs", path: "/dashboard/jobs/dashboard", sel: '[data-tour="jobs-kpis"]' },
  { k: "assign", path: "/dashboard/jobs/assign", sel: '[data-tour="assign"]' },
  { k: "invoices", path: "/dashboard/invoices", sel: "main" },
  { k: "pay", path: "/dashboard/settings/payments", sel: '[data-tour="online-pay"]' },
  { k: "reports", path: "/dashboard/jobs/reports", sel: '[data-tour="report-tabs"]' },
  { k: "done", path: "/dashboard/jobs/reports" },
];
const KEY = "bp_tour", DONE = "bp_tour_done";
export const startTour = () => { try { localStorage.setItem(KEY, "0"); } catch { /* */ } window.dispatchEvent(new Event("bp-tour")); };

export default function TourHost({ autoStart = false }: { autoStart?: boolean }) {
  const t = useTranslations("tour");
  const router = useRouter();
  const path = usePathname() || "";
  const [step, setStep] = useState<number | null>(null);
  const [box, setBox] = useState<DOMRect | null>(null);

  // Arranque: el tour sigue aunque cambie la pantalla (se guarda el paso)
  useEffect(() => {
    const read = () => { try { const v = localStorage.getItem(KEY); setStep(v == null ? null : Number(v)); } catch { setStep(null); } };
    read();
    try { if (autoStart && !localStorage.getItem(DONE) && localStorage.getItem(KEY) == null && window.innerWidth >= 1024) { localStorage.setItem(KEY, "0"); read(); } } catch { /* */ }
    window.addEventListener("bp-tour", read);
    return () => window.removeEventListener("bp-tour", read);
  }, [autoStart]);

  const go = useCallback((n: number | null) => {
    try {
      if (n == null || n >= STEPS.length) {
        localStorage.removeItem(KEY); localStorage.setItem(DONE, "1"); setStep(null);
        fetch("/api/tour/done", { method: "POST" }).catch(() => null); // queda visto en el perfil (cualquier aparato)
        return;
      }
      localStorage.setItem(KEY, String(n));
    } catch { /* */ }
    setBox(null); setStep(n);
  }, []);

  const s = step != null ? STEPS[step] : null;
  // Si el paso es en otra pantalla, te lleva
  useEffect(() => { if (s && path !== s.path) router.push(s.path); }, [s, path, router]);

  // Busca lo que hay que resaltar (puede tardar un poco en aparecer) y lo sigue si cambia de tamaño o hay scroll
  useLayoutEffect(() => {
    if (!s || path !== s.path || !s.sel) { setBox(null); return; }
    let el: Element | null = null, tries = 0, alive = true;
    const measure = () => { if (el && alive) { const r = el.getBoundingClientRect(); setBox(r.width && r.height ? r : null); } };
    const find = () => {
      if (!alive) return;
      el = document.querySelector(s.sel!);
      if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); setTimeout(measure, 350); measure(); }
      else if (tries++ < 30) setTimeout(find, 120);
    };
    find();
    const onClick = (e: Event) => { if (s.click && el && el.contains(e.target as Node)) go(step! + 1); };
    window.addEventListener("resize", measure); window.addEventListener("scroll", measure, true); document.addEventListener("click", onClick, true);
    return () => { alive = false; window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); document.removeEventListener("click", onClick, true); };
  }, [s, path, step, go]);

  if (!s || step == null) return null;
  const last = step === STEPS.length - 1;
  const pad = 8;
  // La tarjeta va debajo de lo resaltado si cabe; si no, arriba; si no hay nada resaltado, al centro
  const W = 360;
  let pos: React.CSSProperties = { left: "50%", top: "50%", transform: "translate(-50%,-50%)" };
  if (box) {
    const vw = window.innerWidth, vh = window.innerHeight;
    const left = Math.min(Math.max(12, box.left), vw - W - 12);
    if (box.bottom + 220 < vh) pos = { left, top: box.bottom + pad + 10 };
    else if (box.top - 220 > 0) pos = { left, top: box.top - pad - 10, transform: "translateY(-100%)" };
    else if (box.right + W + 24 < vw) pos = { left: box.right + 16, top: Math.max(12, Math.min(box.top, vh - 260)) };
    else pos = { left: Math.max(12, box.left - W - 16), top: Math.max(12, Math.min(box.top, vh - 260)) };
  }

  return (
    <div className="fixed inset-0 z-[120]" aria-live="polite">
      {box ? (
        <div className="pointer-events-none fixed rounded-2xl ring-4 ring-[#14b8a6] transition-all duration-300"
          style={{ left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2, boxShadow: "0 0 0 9999px rgba(11,31,58,.58)" }} />
      ) : <div className="fixed inset-0 bg-[#0b1f3a]/55" />}
      {/* Fuera de lo resaltado no se puede tocar nada (para no perderse); lo resaltado sí, si el paso lo pide */}
      {box && !s.click && <div className="fixed inset-0" />}
      <div role="dialog" aria-modal="true" className="fixed w-[min(360px,calc(100vw-24px))] rounded-2xl bg-white p-5 shadow-2xl animate-[bp-pop-in_0.2s_ease-out]" style={pos}>
        <p className="text-[11.5px] font-bold uppercase tracking-wide text-[#0f766e]">{t("step", { n: step + 1, total: STEPS.length })}</p>
        <h3 className="mt-1 text-[17px] font-semibold text-[#0b1f3a]">{t(`s.${s.k}.title`)}</h3>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-600">{t(`s.${s.k}.text`)}</p>
        <div className="mt-4 flex gap-1">{STEPS.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i <= step ? "bg-[#0f766e]" : "bg-slate-200"}`} />)}</div>
        <div className="mt-4 flex items-center gap-2">
          <button type="button" onClick={() => go(null)} className="mr-auto text-[13px] font-semibold text-slate-500 hover:text-slate-800">{last ? "" : t("skip")}</button>
          {step > 0 && <button type="button" onClick={() => go(step - 1)} className="rounded-lg px-3 py-2 text-[13.5px] font-semibold text-slate-600 hover:bg-slate-100">{t("back")}</button>}
          <button type="button" onClick={() => go(step + 1)} className="rounded-lg bg-[#0f766e] px-4 py-2 text-[13.5px] font-semibold text-white hover:bg-[#0b5f59]">{last ? t("finish") : t("next")}</button>
        </div>
      </div>
    </div>
  );
}
