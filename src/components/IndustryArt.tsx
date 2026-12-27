// Paso C.0e: íconos ilustrados de cada tipo de negocio, mismo estilo que los íconos de las apps (AppIcons.tsx):
// círculo suave de fondo, ilustración plana a color y un detalle que se mueve al pasar el mouse (group-hover).
type P = { size?: number; className?: string };
const hov = "transition-transform duration-300";

function HvacArt({ size = 48, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#e3f2fd" />
      <rect x="9" y="38" width="30" height="2.4" rx="1.2" fill="#b7c7d9" />
      {/* unidad exterior */}
      <rect x="9" y="15" width="30" height="23" rx="3" fill="#8aa2bd" />
      <rect x="11" y="17" width="26" height="19" rx="2" fill="#eef3f8" />
      <path d="M30.5 19.5v14M32.5 19.5v14M34.5 19.5v14" stroke="#b7c7d9" strokeWidth="1.1" strokeLinecap="round" />
      <circle cx="20" cy="26.5" r="7.2" fill="#56708f" />
      <circle cx="20" cy="26.5" r="6" fill="#dce6f1" />
      <g className={`origin-[20px_26.5px] ${hov} group-hover:rotate-90`} fill="#3b7fd1">
        <path d="M20 26.5c-.6-2.6.2-4.6 2.3-5 .9 1.8-.2 3.9-2.3 5zM20 26.5c2.6-.6 4.6.2 5 2.3-1.8.9-3.9-.2-5-2.3zM20 26.5c.6 2.6-.2 4.6-2.3 5-.9-1.8.2-3.9 2.3-5zM20 26.5c-2.6.6-4.6-.2-5-2.3 1.8-.9 3.9.2 5 2.3z" />
        <circle cx="20" cy="26.5" r="1.3" fill="#24305e" />
      </g>
      {/* copo de nieve */}
      <circle cx="37" cy="12" r="6" fill="#fff" stroke="#38bdf8" strokeWidth="1.4" />
      <path d="M37 8.4v7.2M33.9 10.2l6.2 3.6M33.9 13.8l6.2-3.6" stroke="#0284c7" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function PlumbingArt({ size = 48, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#e0f0ff" />
      {/* tubo en codo */}
      <path d="M6 16h17a6 6 0 0 1 6 6v6" fill="none" stroke="#8aa2bd" strokeWidth="6" strokeLinecap="round" />
      <path d="M6 16h17a6 6 0 0 1 6 6v6" fill="none" stroke="#c9d6e4" strokeWidth="2" strokeLinecap="round" transform="translate(0 -1.2)" />
      <rect x="12" y="11.5" width="4" height="9" rx="1.2" fill="#56708f" />
      <rect x="24.5" y="26" width="9" height="4" rx="1.2" fill="#56708f" />
      {/* gotas */}
      <g className={`${hov} group-hover:translate-y-1`}>
        <path d="M29 33s-3 3.5-3 5.4a3 3 0 0 0 6 0C32 36.5 29 33 29 33z" fill="#3b82f6" />
        <path d="M28 37.6a1.2 1.2 0 0 0 1 1.3" stroke="#bfdbfe" strokeWidth="1" strokeLinecap="round" fill="none" />
      </g>
      {/* llave inglesa */}
      <g className={`origin-[36px_14px] ${hov} group-hover:-rotate-12`}>
        <path d="M41.5 8.5a4.6 4.6 0 0 0-6 5.6l-7.3 7.3a1.8 1.8 0 0 0 2.6 2.6l7.3-7.3a4.6 4.6 0 0 0 5.6-6l-2.6 2.6-2.4-.4-.4-2.4z" fill="#f2a43a" stroke="#d9822b" strokeWidth=".8" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

function ElectricalArt({ size = 48, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#fff6d6" />
      {/* contacto de pared */}
      <rect x="8" y="16" width="17" height="24" rx="3" fill="#fff" stroke="#c9d6e4" strokeWidth="1.4" />
      <rect x="11.5" y="19.5" width="10" height="7.5" rx="2.4" fill="#eef3f8" stroke="#8aa2bd" strokeWidth="1" />
      <rect x="11.5" y="29" width="10" height="7.5" rx="2.4" fill="#eef3f8" stroke="#8aa2bd" strokeWidth="1" />
      <path d="M14.5 22v2.5M18.5 22v2.5M14.5 31.5V34M18.5 31.5V34" stroke="#56708f" strokeWidth="1.3" strokeLinecap="round" />
      {/* rayo */}
      <g className={`origin-[33px_24px] ${hov} group-hover:scale-110`}>
        <path d="M35.5 6 25 25.5h7.5L29.5 42 42 20.5h-8z" fill="#fbbf24" stroke="#d97706" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M34 10.5 28.6 21" stroke="#fde68a" strokeWidth="1.4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function CleaningArt({ size = 48, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#dff7f1" />
      {/* atomizador */}
      <path d="M13 12h9l3 4h-3v3h-6v-3h-3z" fill="#0f766e" />
      <path d="M25 13.5h4" stroke="#56708f" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M15.5 19h7.5l3 6v13a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 12 38V25z" fill="#2dd4bf" />
      <path d="M15.5 19h7.5l3 6H12z" fill="#14a39a" />
      <rect x="14.5" y="28" width="9" height="7" rx="1.4" fill="#fff" />
      <path d="M16.5 30.5h5M16.5 32.8h3.5" stroke="#5eead4" strokeWidth="1.1" strokeLinecap="round" />
      {/* brillitos */}
      <g className={`origin-[35px_20px] ${hov} group-hover:scale-125 group-hover:rotate-12`}>
        <path d="M35 11l1.6 4.4L41 17l-4.4 1.6L35 23l-1.6-4.4L29 17l4.4-1.6z" fill="#fbbf24" />
        <path d="M39.5 25l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="#e8713a" />
        <circle cx="31" cy="27" r="1.3" fill="#5eead4" />
      </g>
    </svg>
  );
}

function ConstructionArt({ size = 48, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#ffeedd" />
      {/* casco */}
      <g className={`${hov} group-hover:-translate-y-1`}>
        <path d="M9 30a15 15 0 0 1 30 0z" fill="#fbbf24" />
        <path d="M20 15.6a15 15 0 0 1 8 0V30h-8z" fill="#f59e0b" />
        <path d="M22 16v14M26 16v14" stroke="#fcd34d" strokeWidth="1" />
        <path d="M13.5 26a11 11 0 0 1 5-8" stroke="#fde68a" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        <rect x="5" y="29" width="38" height="5" rx="2.5" fill="#e8713a" />
        <rect x="5" y="29" width="38" height="2" rx="1" fill="#f4945a" />
      </g>
      {/* ladrillos */}
      <rect x="11" y="37" width="8" height="4" rx=".8" fill="#c2410c" />
      <rect x="20" y="37" width="8" height="4" rx=".8" fill="#d9622b" />
      <rect x="29" y="37" width="8" height="4" rx=".8" fill="#c2410c" />
    </svg>
  );
}

function RestorationArt({ size = 48, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#ecebff" />
      {/* casa */}
      <path d="M10 22 24 10l14 12v17a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2z" fill="#fff" stroke="#8b93c9" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M6.5 23.5 24 8.5l17.5 15" fill="none" stroke="#4338ca" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="30" y="10" width="4" height="7" rx=".8" fill="#6366f1" />
      {/* agua que sube */}
      <path d="M10.7 33c3-1.6 5-1.6 7.5 0s5 1.6 7.5 0 5-1.6 7.5 0 3.2 1.4 3.2 1.4V39a2 2 0 0 1-2 2H12.7a2 2 0 0 1-2-2z" fill="#93c5fd" />
      {/* gota */}
      <g className={`${hov} group-hover:-translate-y-1`}>
        <path d="M24 18s-5 5.7-5 8.8a5 5 0 0 0 10 0C29 23.7 24 18 24 18z" fill="#3b82f6" />
        <path d="M22 27a2 2 0 0 0 1.6 2" stroke="#dbeafe" strokeWidth="1.2" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  );
}

function LandscapingArt({ size = 48, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#e3f8e7" />
      {/* pasto */}
      <path d="M5 40c4-3 9-4 19-4s15 1 19 4z" fill="#7bd389" />
      {/* árbol */}
      <rect x="21.8" y="26" width="4.4" height="12" rx="1.2" fill="#a0632b" />
      <path d="M24 31l-4-3M24 29.5l3.5-2.6" stroke="#a0632b" strokeWidth="1.6" strokeLinecap="round" />
      <g className={`origin-[24px_36px] ${hov} group-hover:-rotate-3`}>
        <circle cx="24" cy="17" r="9" fill="#22a447" />
        <circle cx="17" cy="22" r="6.5" fill="#2fbf5a" />
        <circle cx="31" cy="22" r="6.5" fill="#1d8f3e" />
        <circle cx="21" cy="14" r="3" fill="#5fd47e" />
      </g>
      {/* arbusto */}
      <circle cx="10.5" cy="36.5" r="3.5" fill="#3cb95f" />
      <circle cx="38" cy="36" r="3" fill="#2fa451" />
    </svg>
  );
}

function MarketingArt({ size = 48, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#fde8f1" />
      {/* barras subiendo y bajando */}
      <rect x="7" y="38" width="34" height="2" rx="1" fill="#c9b3c0" />
      <rect x="9" y="29" width="5" height="9" rx="1.2" fill="#f9a8d4" />
      <rect x="16" y="24" width="5" height="14" rx="1.2" fill="#ec4899" />
      <rect x="23" y="31" width="5" height="7" rx="1.2" fill="#f9a8d4" />
      <rect x="30" y="20" width="5" height="18" rx="1.2" fill="#be185d" />
      <path d="M9.5 25 18 19l7.5 6L34 15" fill="none" stroke="#3db54a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      {/* pin del mapa (negocio local) */}
      <g className={`${hov} group-hover:-translate-y-1`}>
        <path d="M37 4.5a6.5 6.5 0 0 0-6.5 6.5c0 4.8 6.5 11 6.5 11s6.5-6.2 6.5-11A6.5 6.5 0 0 0 37 4.5z" fill="#e8713a" stroke="#c2571f" strokeWidth="1" />
        <circle cx="37" cy="11" r="2.6" fill="#fff" />
      </g>
    </svg>
  );
}

// Paso M.0: Pool — alberca con escalerita y agua que se mueve al pasar el mouse
function PoolArt({ size = 48, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#e0f6fb" />
      {/* orilla */}
      <rect x="6" y="19" width="36" height="21" rx="5" fill="#d7dee6" />
      {/* agua */}
      <rect x="8.5" y="21.5" width="31" height="16" rx="3.5" fill="#38bdf8" />
      <g className={`${hov} group-hover:translate-x-1`} stroke="#e0f6fb" strokeWidth="1.5" strokeLinecap="round" fill="none">
        <path d="M11 27c2 0 2-1.4 4-1.4s2 1.4 4 1.4 2-1.4 4-1.4 2 1.4 4 1.4" />
        <path d="M17 32.5c2 0 2-1.4 4-1.4s2 1.4 4 1.4 2-1.4 4-1.4 2 1.4 4 1.4" />
      </g>
      {/* escalerita */}
      <path d="M31 12v14M36 12v14" stroke="#8aa2bd" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <path d="M31 12a2.5 2.5 0 0 1 5 0" stroke="#8aa2bd" strokeWidth="1.8" fill="none" />
      <path d="M31 17.5h5M31 22h5" stroke="#8aa2bd" strokeWidth="1.6" strokeLinecap="round" />
      {/* flotador */}
      <circle cx="16" cy="30" r="3.6" fill="#f97316" /><circle cx="16" cy="30" r="1.6" fill="#38bdf8" />
    </svg>
  );
}

export const INDUSTRY_ART: Record<string, (p: P) => JSX.Element> = {
  hvac: HvacArt, plumbing: PlumbingArt, electrical: ElectricalArt, cleaning: CleaningArt,
  construction: ConstructionArt, restoration: RestorationArt, landscaping: LandscapingArt, pool: PoolArt, marketing: MarketingArt,
};
