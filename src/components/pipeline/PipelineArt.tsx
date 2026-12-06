// Paso 11.6 · Ícono ilustrado del pipeline: tres columnas con tarjetas y una flecha de avance (estilo de los íconos de la app)
export function PipelineArt({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className="shrink-0 transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105">
      <defs>
        <linearGradient id="pa-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f0fbf8" /><stop offset="1" stopColor="#d6f1ea" /></linearGradient>
        <linearGradient id="pa-ok" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4ade80" /><stop offset="1" stopColor="#16a34a" /></linearGradient>
        <linearGradient id="pa-ar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#2dd4bf" /><stop offset="1" stopColor="#0f766e" /></linearGradient>
      </defs>
      <rect x="2.5" y="2.5" width="43" height="43" rx="13" fill="url(#pa-bg)" stroke="#c5ebe1" />
      <rect x="8" y="10" width="9" height="24" rx="3" fill="#fff" stroke="#b9e3d8" strokeWidth="1.1" />
      <rect x="19.5" y="10" width="9" height="24" rx="3" fill="#fff" stroke="#b9e3d8" strokeWidth="1.1" />
      <rect x="31" y="10" width="9" height="24" rx="3" fill="#fff" stroke="#b9e3d8" strokeWidth="1.1" />
      <rect x="9.6" y="12.5" width="5.8" height="4.2" rx="1.2" fill="#99d9cb" />
      <rect x="9.6" y="18" width="5.8" height="4.2" rx="1.2" fill="#cdeee6" />
      <rect x="9.6" y="23.5" width="5.8" height="4.2" rx="1.2" fill="#cdeee6" />
      <rect x="21.1" y="12.5" width="5.8" height="4.2" rx="1.2" fill="#a5b4fc" />
      <rect x="21.1" y="18" width="5.8" height="4.2" rx="1.2" fill="#fcd34d" />
      <rect x="32.6" y="12.5" width="5.8" height="4.2" rx="1.2" fill="url(#pa-ok)" />
      <path d="M9 39.5h27" stroke="url(#pa-ar)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M33.5 36.2 37.6 39.5l-4.1 3.3" fill="none" stroke="#0f766e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
