"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Locale, setLocaleCookie } from "@/i18n/config";
import localFont from "next/font/local";
import { CompanyArt, PayArt, ReportsArt, TeamHoursArt } from "@/components/auth/BenefitArts";

// 25 dic: Poppins en todas las pantallas de acceso (beta y producción), guardada en el proyecto. Títulos en 700, textos en 500.
const poppins = localFont({
  src: [
    { path: "../app/fonts/Poppins-500.woff2", weight: "500", style: "normal" },
    { path: "../app/fonts/Poppins-600.woff2", weight: "600", style: "normal" },
    { path: "../app/fonts/Poppins-700.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Arial", "sans-serif"],
});

const TEAL = "#0f766e";
const TEAL_LIGHT = "#14a39a";
const MINT = "#d6f3ec";
const INK = "#0b1f3a";

function InvoiceArt() {
  return (
    <svg viewBox="0 0 260 170" className="w-full h-full" aria-hidden="true">
      <ellipse cx="130" cy="150" rx="100" ry="10" fill="#d3dce5" />
      <rect x="70" y="18" width="120" height="128" rx="10" fill="#fff" stroke="#a9b7c6" />
      <rect x="86" y="34" width="44" height="8" rx="4" fill={INK} />
      <rect x="86" y="50" width="70" height="5" rx="2.5" fill="#cbd5e1" />
      <rect x="86" y="72" width="88" height="5" rx="2.5" fill="#e2e8f0" />
      <rect x="86" y="84" width="88" height="5" rx="2.5" fill="#e2e8f0" />
      <rect x="86" y="96" width="60" height="5" rx="2.5" fill="#e2e8f0" />
      <rect x="86" y="118" width="40" height="10" rx="5" fill={MINT} />
      <rect x="140" y="118" width="34" height="10" rx="5" fill={INK} />
      <circle cx="190" cy="44" r="24" fill={TEAL_LIGHT} />
      <path d="M179 44 L187 52 L202 37" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="62" cy="62" r="12" fill="#ff7a1a" opacity="0.9" />
      <text x="62" y="67" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">$</text>
    </svg>
  );
}

// 11 dic: la camioneta con una alerta de inventario bonita (campanita que se mueve, "Quedan 3" y el nivel bajando)
function VanArt({ left }: { left: string }) {
  return (
    <svg viewBox="0 0 260 170" className="w-full h-full overflow-visible" aria-hidden="true">
      <ellipse cx="130" cy="150" rx="100" ry="10" fill="#d3dce5" />
      <path d="M50 60 h110 a8 8 0 0 1 8 8 v66 h-118 a8 8 0 0 1 -8 -8 v-58 a8 8 0 0 1 8 -8z" fill="#fff" stroke="#a9b7c6" />
      <path d="M168 78 h26 l22 26 v30 h-48z" fill={TEAL} />
      <path d="M176 86 h16 l14 17 h-30z" fill="#bfe9e1" />
      <rect x="62" y="74" width="28" height="22" rx="4" fill={MINT} />
      <rect x="96" y="74" width="28" height="22" rx="4" fill={MINT} />
      <rect x="130" y="74" width="24" height="22" rx="4" fill="#ffe2cc" />
      <rect x="62" y="102" width="92" height="6" rx="3" fill="#e2e8f0" />
      <circle cx="82" cy="136" r="13" fill={INK} />
      <circle cx="82" cy="136" r="5" fill="#fff" />
      <circle cx="190" cy="136" r="13" fill={INK} />
      <circle cx="190" cy="136" r="5" fill="#fff" />
      {/* Alerta de inventario: tarjeta blanca flotando con campanita, "Quedan 3" y barrita casi vacía */}
      <g className="bp-auth-float">
        <rect x="140" y="6" width="110" height="50" rx="12" fill="#fff" stroke="#fde1cf" />
        <circle cx="163" cy="31" r="14" fill="#fff1e7" />
        <g className="bp-auth-bell">
          <path d="M156 35.5c1.6-1.2 2-3 2-5.2v-2.3a5 5 0 0 1 10 0v2.3c0 2.2.4 4 2 5.2z" fill="#f97316" />
          <circle cx="163" cy="38" r="1.9" fill="#ea580c" />
          <rect x="161.9" y="20.8" width="2.2" height="2.6" rx="1.1" fill="#ea580c" />
        </g>
        <circle cx="172" cy="21" r="4.2" fill="#e11d48" stroke="#fff" strokeWidth="1.4" />
        <text x="182" y="27" fontSize="12.5" fontWeight="700" fill={INK}>{left}</text>
        <rect x="182" y="35" width="56" height="6" rx="3" fill="#f1f5f9" />
        <rect x="182" y="35" width="14" height="6" rx="3" fill="#e11d48" className="bp-auth-level" />
      </g>
    </svg>
  );
}

function DispatchArt() {
  return (
    <svg viewBox="0 0 260 170" className="w-full h-full" aria-hidden="true">
      <ellipse cx="130" cy="152" rx="100" ry="10" fill="#d3dce5" />
      <rect x="40" y="20" width="180" height="124" rx="12" fill="#fff" stroke="#a9b7c6" />
      <path d="M40 70 H220 M40 108 H220 M100 20 V144 M162 20 V144" stroke="#d9e1e9" strokeWidth="6" />
      <path d="M70 124 C 100 124, 100 84, 130 84 S 170 50, 192 46" stroke={TEAL_LIGHT} strokeWidth="4" fill="none" strokeDasharray="2 8" strokeLinecap="round" />
      <circle cx="70" cy="124" r="8" fill={INK} />
      <circle cx="70" cy="124" r="3" fill="#fff" />
      <path d="M192 22 C 180 22 172 31 172 41 C 172 55 192 70 192 70 C 192 70 212 55 212 41 C 212 31 204 22 192 22Z" fill="#ff7a1a" />
      <circle cx="192" cy="41" r="6" fill="#fff" />
    </svg>
  );
}

// 11 dic: 7 beneficios (antes 3), cada uno con su ilustración
const SLIDE_KEYS = ["company", "quotes", "van", "dispatch", "pay", "reports", "team"] as const;
const ART: Record<(typeof SLIDE_KEYS)[number], (left: string) => JSX.Element> = {
  company: () => <CompanyArt />, quotes: () => <InvoiceArt />, van: (l) => <VanArt left={l} />, dispatch: () => <DispatchArt />,
  pay: () => <PayArt />, reports: () => <ReportsArt />, team: () => <TeamHoursArt />,
};

// Paso 6.2d: inglés / español antes de entrar (se guarda en la cookie de este aparato; al entrar manda la misma)
function LangSwitch() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const pick = (l: Locale) => { if (l === locale) return; setLocaleCookie(l); router.refresh(); };
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-[#aebccb] bg-white p-0.5 text-[13px] shadow-sm backdrop-blur" role="radiogroup" aria-label={t("language")}>
      <svg viewBox="0 0 24 24" className="ml-2 h-4 w-4 text-[#0f766e]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
      </svg>
      {(["en", "es"] as const).map((l) => (
        <button key={l} type="button" role="radio" aria-checked={locale === l} onClick={() => pick(l)}
          className={`rounded-full px-3 py-1 transition-colors ${locale === l ? "bg-[#d3efe9] font-bold text-[#0b5f58]" : "font-semibold text-slate-600 hover:text-[#0b1f3a]"}`}>
          {l === "en" ? "English" : "Español"}
        </button>
      ))}
    </div>
  );
}

// Paso 6.24: corner = ayuda y versión. En computadora van abajo a la derecha del panel de dibujos;
// en el celular (donde ese panel no se ve) van debajo de la tarjeta.
export default function AuthShell({ children, corner }: { children: React.ReactNode; corner?: React.ReactNode }) {
  const t = useTranslations("auth");
  const [slide, setSlide] = useState(0);
  const SLIDES = SLIDE_KEYS.map((k) => ({
    key: k,
    art: ART[k](t("artLeft")),
    title: t(`slide.${k}.title`), text: t(`slide.${k}.text`),
  }));

  useEffect(() => {
    const id = setInterval(() => setSlide((s) => (s + 1) % SLIDES.length), 6000);
    return () => clearInterval(id);
  }, []);

  const current = SLIDES[slide];

  return (
    <main className={`${poppins.className} relative flex min-h-screen flex-col overflow-hidden bg-[#dde1e7] font-medium`}>
      {/* 25 dic: fondo solo en grises (sin verde), con más diferencia entre tonos para que se note en monitores claros */}
      <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 1440 900" aria-hidden="true">
        <polygon points="0,0 520,0 180,900 0,900" fill="#eceff2" />
        <polygon points="760,0 1440,0 1440,380 1100,900 900,900" fill="#e6e9ee" />
        <polygon points="300,900 820,420 1440,900" fill="#cfd5dd" />
      </svg>

      <div className="relative z-10 flex justify-end px-4 pt-4 sm:px-6"><LangSwitch /></div>
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-10 pt-4">
        <div className="w-full max-w-[920px] overflow-hidden rounded-[18px] border-[1.5px] border-[#8796a8] bg-white shadow-[0_0_0_9px_rgba(255,255,255,0.6),0_4px_10px_rgba(11,31,58,0.1),0_30px_64px_rgba(11,31,58,0.24)] grid md:grid-cols-[1.1fr_1fr]">
          <section className="p-8 sm:p-12 [&_h1]:font-bold">{children}</section>

          <section className="relative hidden md:flex flex-col items-center justify-center border-l border-[#c3ccd6] px-10 py-12 text-center">
            <div key={slide} className="flex flex-col items-center animate-[fadeIn_0.5s_ease]">
              <div className="h-[170px] w-[260px]">{current.art}</div>
              <h2 className="mt-6 text-lg font-bold text-[#0b1f3a] [text-wrap:balance]">{current.title}</h2>
              <p className="mt-2 max-w-[300px] text-[15px] leading-relaxed text-[#3f4f63]">{current.text}</p>
            </div>
            <div className="mt-8 flex gap-2">
              {SLIDES.map((s, i) => (
                <button
                  key={s.key}
                  type="button"
                  aria-label={t("slideN", { n: i + 1 })}
                  onClick={() => setSlide(i)}
                  className={`h-1.5 rounded-full transition-all ${i === slide ? "w-6 bg-[#0f766e]" : "w-1.5 bg-[#94a5b7]"}`}
                />
              ))}
            </div>
            {corner && <div className="absolute bottom-4 right-5 flex items-center gap-4 text-[12.5px] font-semibold text-slate-500">{corner}</div>}
          </section>
        </div>
        {corner && <div className="mt-7 flex items-center justify-center gap-4 text-[12.5px] font-semibold text-slate-600 md:hidden">{corner}</div>}
      </div>

      <footer className="relative z-10 pb-6 text-center text-xs font-semibold text-slate-600">
        {t("rights")}
      </footer>

      <style jsx global>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: none; }
        }
        @keyframes bpAuthBell { 0%, 55%, 100% { transform: rotate(0); } 62% { transform: rotate(14deg); } 70% { transform: rotate(-12deg); } 78% { transform: rotate(8deg); } 86% { transform: rotate(-5deg); } }
        @keyframes bpAuthFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
        @keyframes bpAuthLevel { from { width: 46px; } to { width: 14px; } }
        .bp-auth-bell { transform-box: fill-box; transform-origin: 50% 0%; animation: bpAuthBell 2.4s ease-in-out infinite; }
        .bp-auth-float { animation: bpAuthFloat 3s ease-in-out infinite; }
        .bp-auth-level { animation: bpAuthLevel 1.6s ease-out both; }
        @media (prefers-reduced-motion: reduce) { .bp-auth-bell, .bp-auth-float, .bp-auth-level { animation: none; } }
      `}</style>
    </main>
  );
}
