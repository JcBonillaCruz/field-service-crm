// =====================================================================
// Paso 10j · Íconos ilustrados de las pestañas de Reportes, con el mismo estilo que los íconos de las apps
// (Finanzas, Trabajos, Inventario, QR…): círculo pastel de fondo, figuras a color y un detalle que se mueve al pasar el mouse.
// =====================================================================
export type TabArtKind = "overview" | "payments" | "pnl" | "team" | "parts" | "hours" | "pay" | "mine" | "income" | "expenses" | "financing" | "accountant";
const hov = "transition-transform duration-300 group-hover:scale-110";

export default function TabArt({ k, size = 28, className = "" }: { k: TabArtKind; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={`shrink-0 ${className}`} aria-hidden="true">
      {k === "overview" && <>
        <circle cx="24" cy="25" r="20" fill="#e3f4f0" />
        <rect x="8" y="10" width="32" height="27" rx="3" fill="#24305e" />
        <rect x="10.5" y="12.5" width="27" height="22" rx="1.6" fill="#fff" />
        <rect x="13" y="15" width="10" height="8" rx="1.4" fill="#14a39a" />
        <rect x="25" y="15" width="10" height="3.6" rx="1.2" fill="#ffc876" />
        <rect x="25" y="20" width="10" height="3" rx="1.2" fill="#c7d6ea" />
        <rect x="13" y="25.5" width="6" height="6.5" rx="1.2" fill="#9cc3f2" />
        <rect x="21" y="25.5" width="14" height="6.5" rx="1.2" fill="#e8f2ff" />
        <path d="M23 30.5l3.5-2.5 3 1.5 4-3" fill="none" stroke="#3b7fd1" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="20" y="37" width="8" height="3" fill="#56708f" /><rect x="15" y="40" width="18" height="2" rx="1" fill="#56708f" />
        <g className={`origin-[37px_12px] ${hov}`}><circle cx="37" cy="12" r="5" fill="#e8713a" /><path d="M37 12V7a5 5 0 0 1 5 5z" fill="#ffd25e" /></g>
      </>}
      {k === "payments" && <>
        <circle cx="24" cy="25" r="20" fill="#e2f6ea" />
        <rect x="6" y="15" width="28" height="17" rx="2.6" fill="#3db54a" />
        <rect x="8.5" y="17.5" width="23" height="12" rx="1.6" fill="#7fd68a" />
        <circle cx="20" cy="23.5" r="4.3" fill="#e6f8e9" />
        <path d="M21.1 21.6c-.3-.5-.8-.7-1.3-.7-.7 0-1.2.4-1.2.9 0 1.3 2.8.7 2.8 2 0 .6-.6 1-1.4 1-.6 0-1.2-.3-1.4-.7M20 20.4v.6M20 26v.6" fill="none" stroke="#1f7a32" strokeWidth=".9" strokeLinecap="round" />
        <g className={hov} style={{ transformOrigin: "35px 34px" }}>
          <ellipse cx="35" cy="40.5" rx="7" ry="2.2" fill="#e59a17" /><rect x="28" y="35" width="14" height="5.5" fill="#f5b52a" />
          <ellipse cx="35" cy="35" rx="7" ry="2.2" fill="#ffd25e" /><rect x="28" y="30" width="14" height="5" fill="#f5b52a" />
          <ellipse cx="35" cy="30" rx="7" ry="2.2" fill="#ffe08a" />
        </g>
      </>}
      {k === "pnl" && <>
        <circle cx="24" cy="25" r="20" fill="#e6f7ee" />
        <rect x="8" y="9" width="28" height="30" rx="2.6" fill="#fff" stroke="#c9d6e3" strokeWidth="1.4" />
        <rect x="12" y="29" width="3.6" height="6" rx=".8" fill="#86dba8" /><rect x="17.6" y="25" width="3.6" height="10" rx=".8" fill="#4cc27a" />
        <rect x="23.2" y="27" width="3.6" height="8" rx=".8" fill="#fda4af" /><rect x="28.8" y="20" width="3.6" height="15" rx=".8" fill="#16a34a" />
        <g className={hov} style={{ transformOrigin: "26px 20px" }}>
          <path d="M11 24l7-6 5 4 13-11" fill="none" stroke="#0f766e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M31 10.5h6v6z" fill="#0f766e" stroke="#0f766e" strokeWidth="1.4" strokeLinejoin="round" />
        </g>
        <circle cx="38" cy="36" r="6" fill="#e8713a" /><path d="M35.6 36h4.8M38 33.6v4.8" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      </>}
      {k === "team" && <>
        <circle cx="24" cy="25" r="20" fill="#e6eefc" />
        <circle cx="31" cy="16.5" r="5" fill="#ffc9a3" /><path d="M31 11.5a5 5 0 0 1 5 5h-10a5 5 0 0 1 5-5z" fill="#7a4a2b" />
        <path d="M22 38c0-6 4-10 9-10s9 4 9 10z" fill="#e8713a" />
        <g className={hov} style={{ transformOrigin: "18px 30px" }}>
          <circle cx="18" cy="18" r="5.8" fill="#ffd9bd" /><path d="M12.2 17.5a5.8 5.8 0 0 1 11.6 0c-2 .2-4-.6-5.8-2.2-1.6 1.6-3.6 2.4-5.8 2.2z" fill="#24305e" />
          <path d="M7 40c0-7 5-11.5 11-11.5S29 33 29 40z" fill="#3b7fd1" /><path d="M16 29l2 3 2-3" fill="#fff" />
        </g>
      </>}
      {k === "parts" && <>
        <circle cx="24" cy="25" r="20" fill="#fff3dc" />
        <rect x="6" y="38" width="36" height="2.4" rx="1.2" fill="#c9a26a" />
        <path d="M20 14l11 5v12l-11 5-11-5V19z" fill="#f2a43a" /><path d="M20 14l11 5-11 5-11-5z" fill="#ffc876" /><path d="M20 24v12l11-5V19z" fill="#d9822b" />
        <path d="M14.5 16.5l11 5" stroke="#fff3dc" strokeWidth="1.2" />
        <g className="origin-[35px_17px] transition-transform duration-300 group-hover:rotate-45">
          <circle cx="35" cy="17" r="6" fill="#56708f" /><circle cx="35" cy="17" r="2.3" fill="#fff3dc" />
          <path d="M35 9.6v2.2M35 22.2v2.2M27.6 17h2.2M40.2 17h2.2M29.8 11.8l1.5 1.5M38.7 20.7l1.5 1.5M29.8 22.2l1.5-1.5M38.7 13.3l1.5-1.5" stroke="#56708f" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      </>}
      {k === "hours" && <>
        <circle cx="24" cy="25" r="20" fill="#efe9ff" />
        <rect x="21" y="6" width="6" height="3.5" rx="1.2" fill="#7c3aed" /><rect x="23" y="9" width="2" height="3" fill="#7c3aed" />
        <circle cx="24" cy="26" r="13" fill="#7c3aed" /><circle cx="24" cy="26" r="10.2" fill="#fff" />
        <path d="M24 26V18.5" stroke="#24305e" strokeWidth="2.2" strokeLinecap="round" />
        <g className="origin-[24px_26px] transition-transform duration-500 group-hover:rotate-90"><path d="M24 26l5.5 3.2" stroke="#e8713a" strokeWidth="2.2" strokeLinecap="round" /></g>
        <circle cx="24" cy="26" r="1.6" fill="#24305e" />
        <path d="M24 17.2v1.2M32.8 26h-1.2M24 34.8v-1.2M15.2 26h1.2" stroke="#c4b5fd" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M34.5 13.5l2.8-2.8" stroke="#a78bfa" strokeWidth="2.4" strokeLinecap="round" />
      </>}
      {k === "pay" && <>
        <circle cx="24" cy="25" r="20" fill="#fdeaf3" />
        <rect x="7" y="13" width="30" height="21" rx="2.6" fill="#db2777" />
        <path d="M7 15.5l15 10 15-10" fill="none" stroke="#f9a8d4" strokeWidth="1.6" strokeLinejoin="round" />
        <g className={`origin-[22px_20px] ${hov}`}>
          <rect x="11.5" y="8" width="21" height="13" rx="1.6" fill="#fff" stroke="#f472b6" strokeWidth="1.2" />
          <path d="M15 12h8M15 15h5" stroke="#cbd5e1" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="28" cy="14" r="2.8" fill="#3db54a" /><path d="M28 12.6v2.8M27 13.4c.3-.4 1.7-.4 1.9.2" stroke="#fff" strokeWidth=".8" strokeLinecap="round" fill="none" />
        </g>
        <circle cx="37" cy="35" r="6" fill="#f5b52a" stroke="#e59a17" strokeWidth="1.2" />
        <path d="M38.1 33.3c-.3-.4-.8-.6-1.3-.5-.6.1-.9.5-.8.9.1.9 2.3.5 2.4 1.6.1.6-.4 1-1.1 1-.6 0-1.1-.2-1.4-.6M37 32.2v.6M37 37.3v.6" fill="none" stroke="#a86400" strokeWidth=".9" strokeLinecap="round" />
      </>}
      {k === "mine" && <>
        <circle cx="24" cy="25" r="20" fill="#e9eef5" />
        <rect x="10" y="9" width="22" height="30" rx="3" fill="#24305e" />
        <rect x="18" y="7" width="6" height="4" rx="1.4" fill="#56708f" />
        <circle cx="21" cy="20" r="4.6" fill="#ffd9bd" /><path d="M16.4 19.6a4.6 4.6 0 0 1 9.2 0c-1.6.2-3.2-.4-4.6-1.8-1.3 1.3-2.9 2-4.6 1.8z" fill="#7a4a2b" />
        <path d="M13.5 32c0-4 3.3-6.6 7.5-6.6s7.5 2.6 7.5 6.6z" fill="#14a39a" />
        <g className={`origin-[34px_33px] ${hov}`}>
          <circle cx="34" cy="33" r="7.5" fill="#fff" stroke="#e8713a" strokeWidth="2.2" />
          <path d="M34 29v4.4l2.8 1.6" stroke="#e8713a" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        </g>
      </>}
      {k === "income" && <>
        <circle cx="24" cy="25" r="20" fill="#e2f6ea" />
        <rect x="8" y="22" width="26" height="16" rx="2.6" fill="#24305e" /><rect x="8" y="26" width="26" height="3" fill="#56708f" />
        <rect x="11" y="32" width="8" height="2.4" rx="1.2" fill="#9cc3f2" />
        <g className={hov} style={{ transformOrigin: "30px 16px" }}>
          <circle cx="30" cy="15" r="7.5" fill="#3db54a" />
          <path d="M30 19.5v-8.5M26.6 14.2 30 10.8l3.4 3.4" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </g>
        <circle cx="38" cy="34" r="5" fill="#f5b52a" stroke="#e59a17" strokeWidth="1" />
      </>}
      {k === "expenses" && <>
        <circle cx="24" cy="25" r="20" fill="#ffe9ec" />
        <path d="M11 8h22v31l-3.7-2.4-3.6 2.4-3.7-2.4-3.7 2.4-3.6-2.4L11 39z" fill="#fff" stroke="#fda4af" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M15 15h14M15 20h10M15 25h12" stroke="#fecdd3" strokeWidth="2" strokeLinecap="round" />
        <g className={hov} style={{ transformOrigin: "34px 32px" }}>
          <circle cx="34" cy="32" r="7.5" fill="#e11d48" />
          <path d="M34 28v8.5M30.6 33.1 34 36.5l3.4-3.4" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </g>
      </>}
      {k === "accountant" && <>
        <circle cx="24" cy="25" r="20" fill="#e9eefb" />
        <path d="M7 14a2 2 0 0 1 2-2h8l3 3h14a2 2 0 0 1 2 2v19a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z" fill="#3b7fd1" />
        <rect x="11" y="9" width="17" height="21" rx="1.6" fill="#fff" stroke="#c7d6ea" strokeWidth="1.2" />
        <path d="M14 14h11M14 18h11M14 22h7" stroke="#9cc3f2" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M7 20h34v16a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z" fill="#24305e" />
        <g className={hov} style={{ transformOrigin: "35px 32px" }}>
          <rect x="28" y="22" width="14" height="19" rx="2.4" fill="#e8713a" stroke="#fff" strokeWidth="1.4" />
          <rect x="30.5" y="24.5" width="9" height="4" rx="1" fill="#fff3dc" />
          <circle cx="32" cy="32" r="1.1" fill="#fff" /><circle cx="35" cy="32" r="1.1" fill="#fff" /><circle cx="38" cy="32" r="1.1" fill="#fff" />
          <circle cx="32" cy="36" r="1.1" fill="#fff" /><circle cx="35" cy="36" r="1.1" fill="#fff" /><circle cx="38" cy="36" r="1.1" fill="#ffd25e" />
        </g>
      </>}
      {k === "financing" && <>
        <circle cx="24" cy="25" r="20" fill="#e6eefc" />
        <rect x="8" y="13" width="26" height="25" rx="2.8" fill="#fff" stroke="#9cc3f2" strokeWidth="1.4" />
        <rect x="8" y="13" width="26" height="6" rx="2.8" fill="#3b7fd1" /><path d="M14 10v5M28 10v5" stroke="#24305e" strokeWidth="2" strokeLinecap="round" />
        <path d="M12.5 24h4M19 24h4M25.5 24h4M12.5 30h4M19 30h4" stroke="#c7d6ea" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M25.5 30h4" stroke="#3db54a" strokeWidth="2.4" strokeLinecap="round" />
        <g className={hov} style={{ transformOrigin: "36px 34px" }}><circle cx="36" cy="34" r="6.5" fill="#f5b52a" stroke="#e59a17" strokeWidth="1.2" /><path d="M36 30.8v6.4M34.2 32.6c.3-.6 1-.9 1.8-.9 1 0 1.7.5 1.7 1.2" stroke="#a86400" strokeWidth="1" strokeLinecap="round" fill="none" /></g>
      </>}
    </svg>
  );
}
