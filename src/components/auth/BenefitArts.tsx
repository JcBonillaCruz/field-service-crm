// 11 dic · Más beneficios en el inicio de sesión, cada uno con su ilustración (mismo estilo que las de AuthShell)
const TEAL = "#0f766e";
const TEAL_LIGHT = "#14a39a";
const MINT = "#d6f3ec";
const INK = "#0b1f3a";

export function CompanyArt() {
  return (
    <svg viewBox="0 0 260 170" className="w-full h-full" aria-hidden="true">
      <ellipse cx="130" cy="152" rx="100" ry="10" fill="#eef2f6" />
      <rect x="30" y="22" width="200" height="122" rx="12" fill="#fff" stroke="#dbe4ea" />
      <rect x="30" y="22" width="44" height="122" rx="12" fill="#f4f6f8" />
      {[0, 1, 2, 3].map((i) => <rect key={i} x="42" y={38 + i * 18} width="20" height="8" rx="4" fill={i === 1 ? TEAL : "#d9e1e8"} />)}
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x={84 + i * 46} y="34" width="40" height="30" rx="6" fill={["#e9f7f4", "#fff1f2", "#eef4ff"][i]} />
          <rect x={90 + i * 46} y="52" width="24" height="5" rx="2.5" fill={[TEAL, "#e11d48", INK][i]} />
        </g>
      ))}
      <circle cx="112" cy="106" r="22" fill="none" stroke="#e8edf2" strokeWidth="8" />
      <circle cx="112" cy="106" r="22" fill="none" stroke="#16a34a" strokeWidth="8" strokeDasharray="95 140" strokeLinecap="round" transform="rotate(-90 112 106)" />
      <rect x="146" y="88" width="70" height="6" rx="3" fill="#e2e8f0" />
      <rect x="146" y="102" width="56" height="6" rx="3" fill="#e2e8f0" />
      <rect x="146" y="116" width="62" height="6" rx="3" fill="#e2e8f0" />
    </svg>
  );
}

export function PayArt() {
  return (
    <svg viewBox="0 0 260 170" className="w-full h-full" aria-hidden="true">
      <ellipse cx="130" cy="152" rx="100" ry="10" fill="#eef2f6" />
      <rect x="92" y="14" width="76" height="132" rx="14" fill={INK} />
      <rect x="98" y="24" width="64" height="112" rx="8" fill="#fff" />
      <rect x="106" y="34" width="30" height="6" rx="3" fill={INK} />
      <rect x="106" y="46" width="44" height="4" rx="2" fill="#cbd5e1" />
      <text x="130" y="72" textAnchor="middle" fontSize="15" fontWeight="800" fill={INK}>$285</text>
      <rect x="106" y="84" width="48" height="26" rx="5" fill="#e7f0ff" />
      <rect x="110" y="89" width="14" height="10" rx="2" fill="#f5c542" />
      <rect x="110" y="103" width="30" height="3" rx="1.5" fill="#9db8ee" />
      <rect x="106" y="116" width="48" height="12" rx="6" fill={TEAL} />
      <circle cx="184" cy="40" r="20" fill={TEAL_LIGHT} />
      <path d="M175 40l6 6 12-12" stroke="#fff" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="40" y="96" width="44" height="28" rx="6" fill="#fff" stroke="#dbe4ea" />
      <text x="62" y="114" textAnchor="middle" fontSize="11" fontWeight="700" fill="#16a34a">+$600</text>
    </svg>
  );
}

export function ReportsArt() {
  return (
    <svg viewBox="0 0 260 170" className="w-full h-full" aria-hidden="true">
      <ellipse cx="130" cy="152" rx="100" ry="10" fill="#eef2f6" />
      <rect x="56" y="22" width="112" height="122" rx="10" fill="#fff" stroke="#dbe4ea" />
      <rect x="72" y="38" width="50" height="8" rx="4" fill={INK} />
      <rect x="72" y="54" width="34" height="5" rx="2.5" fill="#cbd5e1" />
      <rect x="76" y="104" width="12" height="24" rx="3" fill={MINT} />
      <rect x="94" y="90" width="12" height="38" rx="3" fill={TEAL_LIGHT} />
      <rect x="112" y="78" width="12" height="50" rx="3" fill={TEAL} />
      <rect x="130" y="96" width="12" height="32" rx="3" fill="#ffd2b3" />
      <path d="M72 134h80" stroke="#e2e8f0" strokeWidth="2" />
      <rect x="150" y="62" width="58" height="76" rx="10" fill={INK} />
      <rect x="158" y="70" width="42" height="14" rx="3" fill="#bfe9e1" />
      <text x="196" y="81" textAnchor="end" fontSize="9" fontWeight="700" fill={INK}>$4,820</text>
      {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={158 + c * 15} y={90 + r * 14} width="11" height="9" rx="2" fill={r === 2 && c === 2 ? "#ff7a1a" : "#2b3f5c"} />))}
      <circle cx="58" cy="36" r="14" fill="#ff7a1a" />
      <path d="M52 36l4 4 8-8" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TeamHoursArt() {
  const tones = [[MINT, TEAL, TEAL_LIGHT, 70, 50, "8h"], ["#ffe2cc", "#c2410c", "#ff9a5c", 52, 40, "7.5h"], ["#dbe7ff", "#2563eb", "#60a5fa", 62, 30, "6h"]] as const;
  return (
    <svg viewBox="0 0 260 170" className="w-full h-full" aria-hidden="true">
      <ellipse cx="130" cy="152" rx="100" ry="10" fill="#eef2f6" />
      <rect x="34" y="34" width="150" height="104" rx="12" fill="#fff" stroke="#dbe4ea" />
      {tones.map(([bg, ink, bar, w, fill, h], i) => (
        <g key={i} transform={`translate(0 ${i * 30})`}>
          <circle cx="58" cy="56" r="10" fill={bg} />
          <circle cx="58" cy="53" r="4" fill={ink} />
          <path d="M51 62c2-3 4-4 7-4s5 1 7 4" fill={ink} />
          <rect x="76" y="50" width={w} height="6" rx="3" fill="#e2e8f0" />
          <rect x="76" y="50" width={fill} height="6" rx="3" fill={bar} />
          <text x="170" y="57" textAnchor="end" fontSize="9.5" fontWeight="700" fill={INK}>{h}</text>
        </g>
      ))}
      <circle cx="200" cy="48" r="26" fill={INK} />
      <circle cx="200" cy="48" r="20" fill="#fff" />
      <path d="M200 36v12l8 5" stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="200" cy="48" r="2.5" fill="#ff7a1a" />
    </svg>
  );
}
