// Íconos ilustrados de los formularios y equipos (mismo estilo que FileArt) — Paso 5.5
type P = { size?: number; className?: string };
const move = "transition-transform duration-200 ease-out group-hover:scale-110 group-active:scale-95";

export function WorkFormArt({ size = 40, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#e9f1ff" />
      <g className={`origin-center ${move}`}>
        <rect x="13" y="11" width="22" height="28" rx="3.5" fill="#fff" stroke="#2563eb" strokeWidth="1.6" />
        <rect x="19" y="8.5" width="10" height="5.5" rx="2" fill="#2563eb" />
        <path d="M17.5 21h13M17.5 26h13M17.5 31h8" stroke="#9db8ee" strokeWidth="1.8" strokeLinecap="round" />
        <path d="m27.5 31.5 2.2 2.2 4.3-4.6" stroke="#14a39a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </g>
    </svg>
  );
}

export function TuneUpArt({ size = 40, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#fff3e3" />
      <g className={`origin-center ${move}`}>
        <path d="M10 30a14 14 0 0 1 28 0z" fill="#fff" stroke="#e8713a" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M13 30a11 11 0 0 1 5-9.2" stroke="#14a39a" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M30 20.8A11 11 0 0 1 35 30" stroke="#e11d48" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M24 30l6.5-8.5" stroke="#0b1f3a" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="24" cy="30" r="2.6" fill="#0b1f3a" />
        <rect x="14" y="33.5" width="20" height="4" rx="2" fill="#f6b98f" />
      </g>
    </svg>
  );
}

export function EquipmentArt({ size = 40, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#e3f6f1" />
      <g className={`origin-center ${move}`}>
        <rect x="10" y="14" width="28" height="21" rx="3.5" fill="#14a39a" />
        <rect x="10" y="14" width="28" height="5" rx="2.5" fill="#0f766e" />
        <circle cx="20.5" cy="26.5" r="6.2" fill="#fff" />
        <path d="M20.5 21.3v10.4M15.3 26.5h10.4M16.8 22.8l7.4 7.4M24.2 22.8l-7.4 7.4" stroke="#0f766e" strokeWidth="1.3" strokeLinecap="round" />
        <circle cx="20.5" cy="26.5" r="1.7" fill="#0b1f3a" />
        <path d="M30 23h5M30 26.5h5M30 30h5" stroke="#d9f3ec" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="14" y="35" width="4" height="2.5" rx="1" fill="#0c5f59" /><rect x="30" y="35" width="4" height="2.5" rx="1" fill="#0c5f59" />
      </g>
    </svg>
  );
}

// ---------- Paso M.1 · Formularios de plomería ----------
export function PlumbingArt({ size = 40, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#e6f3fb" />
      <g className={`origin-center ${move}`}>
        {/* tubo en codo */}
        <path d="M11 17h14a6 6 0 0 1 6 6v14" stroke="#2f6db0" strokeWidth="6" fill="none" strokeLinejoin="round" />
        <path d="M11 17h14a6 6 0 0 1 6 6v14" stroke="#7fb3e6" strokeWidth="2.2" fill="none" strokeLinejoin="round" />
        <rect x="8.5" y="12.5" width="4" height="9" rx="1.2" fill="#0b1f3a" />
        <rect x="26.5" y="34.5" width="9" height="4" rx="1.2" fill="#0b1f3a" />
        {/* manómetro */}
        <circle cx="35" cy="13.5" r="6.5" fill="#fff" stroke="#e8713a" strokeWidth="1.6" />
        <path d="M35 13.5l3-2.6" stroke="#e11d48" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="35" cy="13.5" r="1.3" fill="#0b1f3a" />
        <path d="M31 21.5c-1.2 1.6-1.8 2.8-1.8 3.8a1.8 1.8 0 0 0 3.6 0c0-1-.6-2.2-1.8-3.8z" fill="#38bdf8" />
      </g>
    </svg>
  );
}

export function DrainCameraArt({ size = 40, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#e3f6f8" />
      <g className={`origin-center ${move}`}>
        <rect x="6" y="21" width="36" height="10" rx="5" fill="#cfd9e3" />
        <rect x="6" y="23" width="36" height="6" rx="3" fill="#93a8bd" />
        {/* cámara dentro del tubo */}
        <path d="M6 26h13" stroke="#e8713a" strokeWidth="1.8" strokeLinecap="round" />
        <rect x="18" y="22.5" width="8" height="7" rx="2" fill="#0b1f3a" />
        <circle cx="26.5" cy="26" r="2.2" fill="#38bdf8" />
        <path d="M29 23.5l7-3.5v12l-7-3.5" fill="#fde68a" opacity=".85" />
        {/* problema */}
        <circle cx="37.5" cy="15" r="4.5" fill="#e11d48" />
        <path d="M37.5 12.8v2.6M37.5 17.2v.1" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function WaterHeaterArt({ size = 40, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#fff3e3" />
      <g className={`origin-center ${move}`}>
        <path d="M19 9.5v4M29 9.5v4" stroke="#8a97a6" strokeWidth="2.4" strokeLinecap="round" />
        <rect x="14" y="12.5" width="20" height="25" rx="7" fill="#fff" stroke="#c25a26" strokeWidth="1.6" />
        <rect x="18" y="18" width="12" height="7" rx="1.6" fill="#fde7d6" />
        <path d="M20.5 21.5h7" stroke="#e8713a" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M24 33.5c-1.6-1.3-2.4-2.6-2.4-3.8a2.4 2.4 0 0 1 4.8 0c0 1.2-.8 2.5-2.4 3.8z" fill="#f97316" />
        <rect x="16" y="37" width="16" height="2.5" rx="1.2" fill="#c9d3dd" />
      </g>
    </svg>
  );
}

// Paso M.2 · Electricidad: panel con sus breakers
export function ElectricalArt({ size = 40, className = "" }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#fff4d9" />
      <g className={`origin-center ${move}`}>
        <rect x="13" y="9" width="22" height="30" rx="2.5" fill="#dfe6ee" stroke="#0b1f3a" strokeWidth="1.6" />
        <rect x="16.5" y="12.5" width="15" height="4.5" rx="1" fill="#0b1f3a" />
        {[20, 24.6, 29.2, 33.8].map((y) => [16.5, 24.9].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="6.6" height="3.4" rx="0.8" fill={x > 20 && y === 24.6 ? "#e11d48" : "#fff"} stroke="#55657a" strokeWidth="0.9" />))}
        <path d="M37 22l-5 8h4l-2 7 6-9h-4l2-6z" fill="#f59e0b" stroke="#fff" strokeWidth="1" />
      </g>
    </svg>
  );
}

// Ícono de cada formulario (uno solo para el teléfono, el iPad y la oficina)
export function FormKindArt({ kind, size = 38, className = "" }: { kind: string; size?: number; className?: string }) {
  if (kind === "tune_up") return <TuneUpArt size={size} className={className} />;
  if (kind === "plumbing") return <PlumbingArt size={size} className={className} />;
  if (kind === "drain_camera") return <DrainCameraArt size={size} className={className} />;
  if (kind === "electrical") return <ElectricalArt size={size} className={className} />;
  if (kind === "water_heater") return <WaterHeaterArt size={size} className={className} />;
  return <WorkFormArt size={size} className={className} />;
}
