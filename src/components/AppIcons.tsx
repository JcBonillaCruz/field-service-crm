// Íconos ilustrados de las apps (a color, estilo de las ilustraciones de referencia)
export function FinanceArt({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="26" cy="25" r="20" fill="#e3effd" />
      {/* barras de fondo */}
      <rect x="33" y="17" width="6" height="22" rx="1.2" fill="#9cc3f2" />
      {/* tablero */}
      <rect x="11" y="10" width="20" height="28" rx="2.5" fill="#56708f" />
      <rect x="13" y="13" width="16" height="23" rx="1.2" fill="#fff" />
      <rect x="16.5" y="8" width="9" height="4" rx="1.6" fill="#2b5b8f" />
      <rect x="15" y="25" width="2.4" height="4" rx=".6" fill="#9cc3f2" />
      <rect x="18.6" y="22" width="2.4" height="7" rx=".6" fill="#5b9be0" />
      <rect x="22.2" y="19" width="2.4" height="10" rx=".6" fill="#3b7fd1" />
      <rect x="25.8" y="21" width="2.4" height="8" rx=".6" fill="#7fb0ea" />
      <rect x="15" y="31.5" width="12" height="1.4" rx=".7" fill="#c8d8ec" />
      {/* flecha verde de crecimiento */}
      <g className="origin-[20px_34px] transition-transform duration-300 group-hover/app:scale-110 group-hover:scale-110">
        <path d="M8 36 20 26l5 4 13-12" fill="none" stroke="#3db54a" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M33.5 15.5h6v6z" fill="#3db54a" stroke="#3db54a" strokeWidth="1.6" strokeLinejoin="round" />
      </g>
      {/* monedas */}
      <ellipse cx="34" cy="40.5" rx="6" ry="2" fill="#e59a17" />
      <rect x="28" y="36" width="12" height="4.5" fill="#f5b52a" />
      <ellipse cx="34" cy="36" rx="6" ry="2" fill="#ffd25e" />
      <circle cx="40" cy="33" r="4.2" fill="#f5b52a" stroke="#e59a17" strokeWidth="1" />
      <path d="M40.9 31.4c-.3-.4-.8-.6-1.3-.5-.6.1-.9.5-.8.9.1.9 2.3.5 2.4 1.6.1.6-.4 1-1.1 1-.6 0-1.1-.2-1.4-.6M40 30.4v.6M40 35v.6" fill="none" stroke="#a86400" strokeWidth=".8" strokeLinecap="round" />
    </svg>
  );
}

export function QrArt({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#ece9ff" />
      <path d="M6 40c3-6 7-8 10-8s5 3 5 8z" fill="#7bd3a1" opacity=".55" />
      {/* teléfono */}
      <rect x="14" y="7" width="20" height="34" rx="3.5" fill="#24305e" />
      <rect x="16" y="11" width="16" height="25" rx="1.6" fill="#fff" />
      <rect x="21.5" y="8.6" width="5" height="1.2" rx=".6" fill="#4b5893" />
      {/* código QR */}
      <g fill="#24305e">
        <path d="M18 14h4v4h-4zM26 14h4v4h-4zM18 22h4v4h-4z" />
        <path d="M23.2 14h1.6v1.6h-1.6zM23.2 17.2h1.6v1.6h-1.6zM26 20h1.6v1.6H26zM28.4 22.4H30V24h-1.6zM23.2 22.4h1.6V24h-1.6zM26 24.8h1.6v1.6H26zM23.2 20h1.6v1.6h-1.6zM28.4 20H30v1.6h-1.6z" />
      </g>
      <path d="M19.2 15.2h1.6v1.6h-1.6zM27.2 15.2h1.6v1.6h-1.6zM19.2 23.2h1.6v1.6h-1.6z" fill="#e8713a" />
      <rect x="17.5" y="29.5" width="13" height="2.6" rx="1.3" fill="#e8713a" />
      {/* lupa naranja */}
      <g className="transition-transform duration-300 group-hover/app:-translate-x-0.5 group-hover/app:-translate-y-0.5 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5">
        <circle cx="33" cy="25" r="6" fill="#fff" fillOpacity=".55" stroke="#f59e0b" strokeWidth="2.6" />
        <path d="M37.3 29.3 42 34" stroke="#f59e0b" strokeWidth="3.4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function InventoryArt({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#fff3dc" />
      {/* estante */}
      <rect x="6" y="38" width="36" height="2.4" rx="1.2" fill="#c9a26a" />
      {/* caja de atrás */}
      <path d="M24 14l10 4.5v10L24 33l-10-4.5v-10z" fill="#e8b36a" />
      <path d="M24 14l10 4.5-10 4.5-10-4.5z" fill="#f4cc8c" />
      <path d="M24 23v10l10-4.5v-10z" fill="#d4964a" />
      {/* caja de enfrente */}
      <path d="M15 24l9 4v9l-9 4-9-4v-9z" fill="#f2a43a" />
      <path d="M15 24l9 4-9 4-9-4z" fill="#ffc876" />
      <path d="M15 32v9l9-4v-9z" fill="#d9822b" />
      <path d="M10.5 26l9 4" stroke="#fff3dc" strokeWidth="1.2" />
      {/* etiqueta con código de barras */}
      <g className="origin-[35px_33px] transition-transform duration-300 group-hover/app:-rotate-6 group-hover/app:scale-110 group-hover:-rotate-6 group-hover:scale-110">
        <rect x="28" y="28" width="15" height="10" rx="2" fill="#fff" stroke="#0f766e" strokeWidth="1.2" />
        <path d="M30.5 30.5v5M32.3 30.5v5M33.6 30.5v5M35.6 30.5v5M37.2 30.5v5M38.4 30.5v5M40.4 30.5v5" stroke="#0b1f3a" strokeWidth=".9" />
        <path d="M29.6 33h12.2" stroke="#e8713a" strokeWidth=".9" />
      </g>
    </svg>
  );
}

export function JobsArt({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#e6eeff" />
      {/* calendario */}
      <rect x="8" y="11" width="28" height="27" rx="3" fill="#fff" stroke="#3b6fd8" strokeWidth="1.4" />
      <path d="M8 14a3 3 0 0 1 3-3h22a3 3 0 0 1 3 3v4H8z" fill="#3b6fd8" />
      <rect x="13" y="8" width="2.6" height="6" rx="1.3" fill="#24305e" />
      <rect x="28.4" y="8" width="2.6" height="6" rx="1.3" fill="#24305e" />
      {/* barras de trabajos (colores de técnicos) */}
      <rect x="11" y="21" width="12" height="3.4" rx="1.2" fill="#14a39a" />
      <rect x="11" y="26.6" width="17" height="3.4" rx="1.2" fill="#e8713a" />
      <rect x="11" y="32.2" width="9" height="3.4" rx="1.2" fill="#7c3aed" opacity=".85" />
      <rect x="25" y="21" width="8" height="3.4" rx="1.2" fill="#c8d8f5" />
      {/* reloj */}
      <g className="origin-[36px_34px] transition-transform duration-300 group-hover/app:rotate-12 group-hover/app:scale-110 group-hover:rotate-12 group-hover:scale-110">
        <circle cx="36" cy="34" r="7.5" fill="#fff" stroke="#0f766e" strokeWidth="2" />
        <path d="M36 30.2V34l2.6 1.8" fill="none" stroke="#0b1f3a" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

// Paso 6.3e: Settings y Team como "apps" del menú izquierdo (mismo estilo que Finances / Jobs / Inventory)
// Settings: panel con controles deslizables + engrane que gira al pasar el mouse
export function SettingsArt({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#e6f5f0" />
      <rect x="6" y="8" width="25" height="24" rx="4" fill="#fff" stroke="#0f766e" strokeWidth="1.4" />
      <path d="M10.5 15h16M10.5 21h16M10.5 27h9" stroke="#cfe3de" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="15" cy="15" r="2.6" fill="#e8713a" />
      <circle cx="22" cy="21" r="2.6" fill="#14a39a" />
      <circle cx="13" cy="27" r="2.6" fill="#24305e" />
      <g className="origin-[29px_29px] transition-transform duration-500 group-hover/app:rotate-45 group-hover:rotate-45">
        <path d="M38.32 26.69 L41.33 26.95 L41.33 31.05 L38.32 31.31 L37.22 33.95 L39.17 36.27 L36.27 39.17 L33.95 37.22 L31.31 38.32 L31.05 41.33 L26.95 41.33 L26.69 38.32 L24.05 37.22 L21.73 39.17 L18.83 36.27 L20.78 33.95 L19.68 31.31 L16.67 31.05 L16.67 26.95 L19.68 26.69 L20.78 24.05 L18.83 21.73 L21.73 18.83 L24.05 20.78 L26.69 19.68 L26.95 16.67 L31.05 16.67 L31.31 19.68 L33.95 20.78 L36.27 18.83 L39.17 21.73 L37.22 24.05Z" fill="#24305e" stroke="#24305e" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="29" cy="29" r="7.2" fill="#3b6fd8" />
        <circle cx="29" cy="29" r="3.4" fill="#fff" />
      </g>
    </svg>
  );
}

// Team: dos personas (la de adelante con cuello en V) + insignia verde de verificado
export function TeamAppArt({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#eef2ff" />
      <circle cx="31.5" cy="15.5" r="5" fill="#a9c1f5" />
      <path d="M22.5 34a9 9 0 0 1 18 0v1.5a1.5 1.5 0 0 1-1.5 1.5H24a1.5 1.5 0 0 1-1.5-1.5z" fill="#a9c1f5" />
      <circle cx="19" cy="18" r="6" fill="#3b6fd8" stroke="#fff" strokeWidth="1.6" />
      <path d="M7.5 38a11.5 11.5 0 0 1 23 0v.5a2 2 0 0 1-2 2h-19a2 2 0 0 1-2-2z" fill="#24305e" stroke="#fff" strokeWidth="1.6" />
      <path d="M16.2 28.6 19 32l2.8-3.4" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <g className="origin-[37px_35px] transition-transform duration-300 group-hover/app:scale-110 group-hover:scale-110">
        <circle cx="37" cy="35" r="6" fill="#14a39a" stroke="#fff" strokeWidth="1.8" />
        <path d="M34.4 35.1l1.8 1.8 3.3-3.4" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

// Paso 10.4b · App "Facturación" (tu plan de BrightPro): tarjeta + recibo + moneda, mismo estilo que las otras apps
export function BillingAppArt({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#fff1e6" />
      <path d="M20 7h17a1.5 1.5 0 0 1 1.5 1.5V33l-3-1.9-3 1.9-3-1.9-3 1.9-3-1.9-3 1.9V8.5A1.5 1.5 0 0 1 20 7z" fill="#fff" stroke="#f2b089" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M23 13h11M23 17.5h11M23 22h7" stroke="#f6cfb6" strokeWidth="2" strokeLinecap="round" />
      <rect x="6" y="20" width="26" height="17" rx="3" fill="#24305e" />
      <rect x="6" y="24" width="26" height="3.4" fill="#e8713a" />
      <rect x="9.5" y="30.5" width="8" height="2.6" rx="1.3" fill="#9cc3f2" />
      <rect x="20" y="30.5" width="5" height="2.6" rx="1.3" fill="#56708f" />
      <g className="origin-[37px_35px] transition-transform duration-300 group-hover/app:scale-110 group-hover:scale-110">
        <circle cx="37" cy="35" r="6.5" fill="#14a39a" stroke="#fff" strokeWidth="1.8" />
        <path d="M38.3 32.9c-.4-.5-1-.7-1.6-.6-.8.1-1.2.6-1.1 1.1.1 1.1 2.9.6 3 2 .1.7-.5 1.2-1.4 1.2-.7 0-1.3-.3-1.7-.8M37 31.6v.8M37 37.6v.8" fill="none" stroke="#fff" strokeWidth="1.1" strokeLinecap="round" />
      </g>
    </svg>
  );
}

// Paso C.1: Construcción — casa en obra con andamio, casco y barra de avance por etapas
export function ConstructionArt({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#fff1e6" />
      {/* casa */}
      <path d="M9 22 22 11l13 11v15a1.5 1.5 0 0 1-1.5 1.5h-23A1.5 1.5 0 0 1 9 37z" fill="#fff" stroke="#c2410c" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M6.5 23.5 22 10.5l15.5 13" fill="none" stroke="#0b1f3a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="18.5" y="29" width="7" height="9.5" rx="1" fill="#ffd9bf" stroke="#c2410c" strokeWidth="1.2" />
      {/* barra de avance por etapas */}
      <rect x="12.5" y="23" width="19" height="3" rx="1.5" fill="#f1e4da" />
      <rect x="12.5" y="23" width="12" height="3" rx="1.5" fill="#14a39a" />
      {/* casco */}
      <g className="origin-[36px_33px] transition-transform duration-300 group-hover/app:-rotate-12 group-hover/app:scale-110 group-hover:-rotate-12 group-hover:scale-110">
        <path d="M29.5 36a6.5 6.5 0 0 1 13 0z" fill="#e8713a" />
        <path d="M28 36h16" stroke="#0b1f3a" strokeWidth="2" strokeLinecap="round" />
        <path d="M36 29.5V33" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

// ---------- Paso C.4b: tipo de cotización (Sencilla / Por etapas), mismo estilo que los íconos de las apps ----------
export function SimpleQuoteArt({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#e8f0fe" />
      {/* hoja de la cotización */}
      <g className="origin-[22px_25px] transition-transform duration-300 group-hover:-rotate-3 group-hover:-translate-y-0.5">
        <path d="M13 9.5h14.5l7 7V38a1.5 1.5 0 0 1-1.5 1.5H13a1.5 1.5 0 0 1-1.5-1.5V11A1.5 1.5 0 0 1 13 9.5z" fill="#fff" stroke="#2563eb" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M27.5 9.5V15a1.5 1.5 0 0 0 1.5 1.5h5.5" fill="#dbe7ff" stroke="#2563eb" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M16 15h7M16 20.5h13M16 25h13" stroke="#0b1f3a" strokeWidth="1.8" strokeLinecap="round" />
        <rect x="16" y="29.5" width="13" height="5" rx="1.5" fill="#dbe7ff" />
        <path d="M24 32h3.5" stroke="#2563eb" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      {/* sello de firmado */}
      <g className="origin-[36px_35px] transition-transform duration-300 group-hover:scale-110">
        <circle cx="36" cy="35" r="6.5" fill="#e8713a" />
        <path d="m33.2 35 2 2 3.8-4" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function StagedQuoteArt({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#e3f6f2" />
      {/* tablero con etapas que suben */}
      <rect x="8.5" y="10.5" width="28" height="28" rx="3" fill="#fff" stroke="#0f766e" strokeWidth="1.4" />
      <path d="M8.5 16.5h28" stroke="#0f766e" strokeWidth="1.2" />
      <circle cx="12" cy="13.5" r="1" fill="#0f766e" /><circle cx="15" cy="13.5" r="1" fill="#0f766e" />
      <g className="transition-transform duration-300 group-hover:-translate-y-0.5">
        <rect x="12.5" y="29" width="5" height="6" rx="1" fill="#14a39a" />
        <rect x="19.5" y="24.5" width="5" height="10.5" rx="1" fill="#14a39a" />
        <rect x="26.5" y="20" width="5" height="15" rx="1" fill="#b6e6dd" />
      </g>
      <path d="M12 35.5h21" stroke="#0b1f3a" strokeWidth="1.8" strokeLinecap="round" />
      {/* moneda: cobras por avance */}
      <g className="origin-[37px_34px] transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110">
        <circle cx="37" cy="34" r="6.5" fill="#e8713a" />
        <path d="M38.6 31.6c-.4-.5-1-.8-1.7-.8-1 0-1.8.6-1.8 1.4 0 1.9 3.6 1 3.6 2.9 0 .8-.8 1.4-1.8 1.4-.8 0-1.5-.3-1.9-.9M37 29.8v1M37 37.4v1" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

// ---------- Paso C.4c: "Quién la hace" con íconos ilustrados (mismo estilo de las apps) ----------
export type WhoKind = "us" | "sub" | "owner" | "tbd" | "allowance";
export function WhoArt({ who, size = 22, className = "" }: { who: WhoKind; size?: number; className?: string }) {
  const N = "#0b1f3a";
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={`shrink-0 ${className}`} aria-hidden="true">
      {who === "us" && (<>
        <circle cx="12" cy="12" r="11" fill="#e3f6f2" />
        <circle cx="15.6" cy="8.6" r="2.6" fill="#b6e6dd" stroke="#0f766e" strokeWidth="1" />
        <path d="M11.4 18.5a4.2 4.2 0 0 1 8.4 0z" fill="#b6e6dd" stroke="#0f766e" strokeWidth="1" strokeLinejoin="round" />
        <circle cx="9.2" cy="9.4" r="3" fill="#fff" stroke="#0f766e" strokeWidth="1.2" />
        <path d="M4 19a5.2 5.2 0 0 1 10.4 0z" fill="#14a39a" stroke={N} strokeWidth="1.1" strokeLinejoin="round" />
      </>)}
      {who === "sub" && (<>
        <circle cx="12" cy="12" r="11" fill="#eef2ff" />
        <path d="M9.3 8V6.6c0-.6.4-1 1-1h3.4c.6 0 1 .4 1 1V8" fill="none" stroke={N} strokeWidth="1.3" strokeLinecap="round" />
        <rect x="4.8" y="8" width="14.4" height="10" rx="2" fill="#fff" stroke="#4338ca" strokeWidth="1.2" />
        <path d="M4.8 12.2h14.4" stroke="#4338ca" strokeWidth="1.1" />
        <rect x="10.6" y="11" width="2.8" height="2.6" rx=".7" fill="#e8713a" />
      </>)}
      {who === "owner" && (<>
        <circle cx="12" cy="12" r="11" fill="#f3e8ff" />
        <path d="M6 11.2 12 6.4l6 4.8v6.6c0 .5-.4.9-.9.9H6.9a.9.9 0 0 1-.9-.9z" fill="#fff" stroke="#6d28d9" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M4.6 12.2 12 6.2l7.4 6" fill="none" stroke={N} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="10.3" y="13.6" width="3.4" height="5.1" rx=".6" fill="#ddd6fe" stroke="#6d28d9" strokeWidth="1" />
      </>)}
      {who === "tbd" && (<>
        <circle cx="12" cy="12" r="11" fill="#f1f5f9" />
        <path d="M5.5 7.8c0-1.2 1-2.2 2.2-2.2h8.6c1.2 0 2.2 1 2.2 2.2v6c0 1.2-1 2.2-2.2 2.2H11l-3.3 2.6V16h0c-1.2 0-2.2-1-2.2-2.2z" fill="#fff" stroke="#64748b" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M10.4 9.3a1.7 1.7 0 0 1 3.3.5c0 1.1-1.7 1.3-1.7 2.3" fill="none" stroke={N} strokeWidth="1.3" strokeLinecap="round" />
        <circle cx="12" cy="13.8" r=".75" fill="#e8713a" />
      </>)}
      {who === "allowance" && (<>
        <circle cx="12" cy="12" r="11" fill="#fff1e6" />
        <rect x="4.8" y="7.6" width="14.4" height="10.6" rx="2" fill="#fff" stroke="#c2410c" strokeWidth="1.2" />
        <path d="M4.8 9.6c0-1.1.9-2 2-2h9.6" fill="none" stroke={N} strokeWidth="1.3" strokeLinecap="round" />
        <path d="M14.6 11.3h4.6v3.6h-4.6a1.8 1.8 0 0 1 0-3.6z" fill="#ffd9bf" stroke="#c2410c" strokeWidth="1.1" />
        <circle cx="15" cy="13.1" r=".9" fill="#e8713a" />
      </>)}
    </svg>
  );
}

// Paso M.5a · Marketing: ficha en el mapa con sus estrellas y la gráfica que sube
export function MarketingArt({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="25" r="20" fill="#e6f4f1" />
      <path d="M6 15.5 17 11l13 4.5L42 11v26l-12 4.5L17 37 6 41.5z" fill="#fff" stroke="#56708f" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M6 15.5 17 11v26L6 41.5zM30 15.5 42 11v26l-12 4.5z" fill="#d5e8f7" />
      <path d="M17 11v26M30 15.5v26" stroke="#56708f" strokeWidth="1.2" />
      <path d="M9 33.5 17 28l6 4 7-6.5 9 2" fill="none" stroke="#3db54a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <g className="origin-[24px_24px] transition-transform duration-300 group-hover/app:-translate-y-0.5 group-hover:-translate-y-0.5">
        <path d="M24 28.5c-5.2-5.4-8.4-9.6-8.4-13.9a8.4 8.4 0 0 1 16.8 0c0 4.3-3.2 8.5-8.4 13.9z" fill="#e8713a" stroke="#b34a17" strokeWidth="1.2" strokeLinejoin="round" />
        <circle cx="24" cy="14.6" r="5.4" fill="#fff" />
        <path d="m24 11 1.15 2.33 2.57.37-1.86 1.81.44 2.56L24 16.86l-2.3 1.21.44-2.56-1.86-1.81 2.57-.37z" fill="#f5b52a" stroke="#e59a17" strokeWidth=".5" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

// Etiqueta con solo borde (sin fondo, esquinas de 10 px): "Solo tú", "Suma 100%", "Borrador"…
export function OutlineTag({ children, tone = "orange", className = "" }: { children: React.ReactNode; tone?: "orange" | "green" | "red" | "gray" | "teal"; className?: string }) {
  const c = { orange: "#e8713a", green: "#059669", red: "#e11d48", gray: "#94a3b8", teal: "#14a39a" }[tone];
  const tx = { orange: "#c2410c", green: "#047857", red: "#be123c", gray: "#475569", teal: "#0f766e" }[tone];
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[10px] border-[1.5px] bg-transparent px-2.5 py-[3px] text-[11.5px] font-bold ${className}`} style={{ borderColor: c, color: tx }}>{children}</span>;
}
