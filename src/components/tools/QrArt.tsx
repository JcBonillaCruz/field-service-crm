// =====================================================================
// Paso QR.1 · Íconos ilustrados del QR Studio (dos tonos: relleno suave + línea, colores sólidos)
// =====================================================================
import type { QrKind } from "@/lib/qr-codes";

type P = { className?: string };
const S = { fill: "none", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

// ---------- Tipos de contenido ----------
export const KIND_TONE: Record<QrKind, { bg: string; soft: string; main: string }> = {
  url: { bg: "#eaf4fd", soft: "#bfdcf7", main: "#1d6fb8" },
  phone: { bg: "#e9f7ef", soft: "#b9e6cb", main: "#16804a" },
  sms: { bg: "#f1edfd", soft: "#d6cbfa", main: "#6a3fd6" },
  whatsapp: { bg: "#e7f8ee", soft: "#a9e9c3", main: "#139a4c" },
  review: { bg: "#fdf6e3", soft: "#f8dd94", main: "#c27c0e" },
  email: { bg: "#fdeef0", soft: "#f8c6cf", main: "#c42a4a" },
  vcard: { bg: "#eef0fd", soft: "#c9cff8", main: "#4148c4" },
  wifi: { bg: "#e7f7fa", soft: "#a9e2ec", main: "#0e7a90" },
  text: { bg: "#f2f4f7", soft: "#d5dbe3", main: "#4b5768" },
};

export function KindArt({ kind, className = "h-6 w-6" }: P & { kind: QrKind }) {
  const { soft: s, main: m } = KIND_TONE[kind] ?? KIND_TONE.text;
  const svg = (children: React.ReactNode) => <svg viewBox="0 0 32 32" className={className} aria-hidden="true">{children}</svg>;
  switch (kind) {
    case "url": return svg(<>
      <circle cx="15" cy="15" r="11" fill={s} />
      <g {...S} stroke={m}><circle cx="15" cy="15" r="11" /><path d="M4.5 12h21M4.5 18h13M15 4c3.4 3.2 3.4 18.8 0 22M15 4c-3.4 3.2-3.4 18.8 0 22" /></g>
      <path d="M20.5 18.5 28 21.6l-3.2 1.3-1.3 3.3z" fill={m} stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" /></>);
    case "phone": return svg(<>
      <path d="M7 5h5l2.2 5.4-3 1.8a13 13 0 0 0 6.6 6.6l1.8-3L25 18v5a2 2 0 0 1-2.2 2A19 19 0 0 1 5 7.2 2 2 0 0 1 7 5z" fill={s} stroke={m} {...{ strokeWidth: 1.7, strokeLinejoin: "round" as const }} />
      <g {...S} stroke={m}><path d="M19 4.5a8.5 8.5 0 0 1 8.5 8.5M19 8.5a4.5 4.5 0 0 1 4.5 4.5" /></g></>);
    case "sms": return svg(<>
      <path d="M5 7.5A3.5 3.5 0 0 1 8.5 4h15A3.5 3.5 0 0 1 27 7.5v10a3.5 3.5 0 0 1-3.5 3.5H13l-6 5v-5h-.5A1.5 1.5 0 0 1 5 19.5z" fill={s} stroke={m} strokeWidth="1.7" strokeLinejoin="round" />
      <circle cx="11" cy="12.5" r="1.6" fill={m} /><circle cx="16" cy="12.5" r="1.6" fill={m} /><circle cx="21" cy="12.5" r="1.6" fill={m} /></>);
    case "whatsapp": return svg(<>
      <path d="M16 4a12 12 0 0 0-10.4 18L4 28l6.2-1.6A12 12 0 1 0 16 4z" fill={s} stroke={m} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M11.5 10.5c.5-.9 1.4-.9 1.8-.2l1.3 2.6c.2.4 0 .9-.3 1.2l-.8.8c.8 1.7 2.2 3.1 3.9 3.9l.8-.8c.3-.3.8-.5 1.2-.3l2.6 1.3c.7.4.7 1.3-.2 1.8-1.6 1-3.6.9-6-.8a14 14 0 0 1-3.5-3.5c-1.7-2.4-1.8-4.4-.8-6z" fill={m} /></>);
    case "review": return svg(<>
      <path d="m16 3.5 3.6 7.4 8.1 1.2-5.9 5.7 1.4 8.1L16 22.1l-7.2 3.8 1.4-8.1-5.9-5.7 8.1-1.2z" fill={s} stroke={m} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="m16 9 1.9 3.9 4.3.6-3.1 3 .7 4.3L16 18.8l-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill={m} /></>);
    case "email": return svg(<>
      <rect x="3.5" y="7" width="25" height="18" rx="3" fill={s} stroke={m} strokeWidth="1.7" />
      <path d="m4.5 8.5 11.5 8.5 11.5-8.5" {...S} stroke={m} /><circle cx="25" cy="8" r="3.6" fill={m} stroke="#fff" strokeWidth="1.4" /></>);
    case "vcard": return svg(<>
      <rect x="3.5" y="6" width="25" height="20" rx="3.5" fill={s} stroke={m} strokeWidth="1.7" />
      <circle cx="11.5" cy="13.5" r="3" fill={m} /><path d="M7 21.5a4.5 4.5 0 0 1 9 0z" fill={m} />
      <g {...S} stroke={m}><path d="M19 12.5h5.5M19 16.5h5.5M19 20.5h3.5" /></g></>);
    case "wifi": return svg(<>
      <path d="M16 26.5 5 14.4a15.5 15.5 0 0 1 22 0z" fill={s} />
      <g {...S} stroke={m} strokeWidth="2"><path d="M3.5 12a17.5 17.5 0 0 1 25 0M7.5 16a12 12 0 0 1 17 0M11.5 20a6.3 6.3 0 0 1 9 0" /></g><circle cx="16" cy="24.2" r="2" fill={m} /></>);
    default: return svg(<>
      <path d="M8 3.5h11l6 6v17a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-21a2 2 0 0 1 2-2z" fill={s} stroke={m} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M19 3.5v6h6" fill="#fff" stroke={m} strokeWidth="1.7" strokeLinejoin="round" />
      <g {...S} stroke={m}><path d="M10.5 15h11M10.5 19h11M10.5 23h7" /></g></>);
  }
}

// ---------- Secciones del estudio ----------
export type QrSec = "content" | "body" | "eyeFrame" | "eyeInner" | "colors" | "logo" | "frame" | "advanced";
const T = { soft: "#cdeee6", main: "#0f766e", navy: "#1a2744", orange: "#e8713a" };
export function SecArt({ sec, className = "h-[22px] w-[22px]" }: P & { sec: QrSec }) {
  const svg = (c: React.ReactNode) => <svg viewBox="0 0 28 28" className={className} aria-hidden="true">{c}</svg>;
  switch (sec) {
    case "content": return svg(<>
      <rect x="3" y="9" width="12" height="10" rx="5" fill={T.soft} />
      <g {...S} stroke={T.main} strokeWidth="2"><path d="M11.5 16.5a4.2 4.2 0 0 0 6 .2l4-4a4.2 4.2 0 0 0-6-6l-1.5 1.5" /><path d="M16.5 11.5a4.2 4.2 0 0 0-6-.2l-4 4a4.2 4.2 0 0 0 6 6l1.5-1.5" /></g></>);
    case "body": return svg(<>
      {[[4, 4, 1], [11, 4, 0], [18, 4, 1], [4, 11, 0], [11, 11, 1], [18, 11, 1], [4, 18, 1], [11, 18, 1], [18, 18, 0]].map(([x, y, on], i) =>
        <rect key={i} x={x} y={y} width="6" height="6" rx="1.8" fill={on ? T.main : T.soft} />)}</>);
    case "eyeFrame": return svg(<>
      <rect x="3" y="3" width="22" height="22" rx="7" fill={T.soft} />
      <rect x="4" y="4" width="20" height="20" rx="6.5" fill="none" stroke={T.main} strokeWidth="3" />
      <rect x="10.5" y="10.5" width="7" height="7" rx="2.2" fill="#fff" stroke={T.main} strokeWidth="1.4" strokeDasharray="2 1.6" /></>);
    case "eyeInner": return svg(<>
      <rect x="4" y="4" width="20" height="20" rx="6" fill="none" stroke={T.soft} strokeWidth="3" />
      <path d="m14 8.2 1.8 3.7 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6z" fill={T.main} /></>);
    case "colors": return svg(<>
      <path d="M14 3.5a10.5 10.5 0 1 0 0 21c1.6 0 2.3-1.2 1.6-2.4-.8-1.4.1-3 1.7-3H20a4.5 4.5 0 0 0 4.5-4.5C24.5 8.4 19.8 3.5 14 3.5z" fill={T.soft} stroke={T.main} strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="9" cy="12" r="2" fill={T.orange} /><circle cx="13.5" cy="8.2" r="2" fill={T.navy} /><circle cx="18.6" cy="9.6" r="2" fill={T.main} /><circle cx="8.8" cy="17.4" r="2" fill="#f4b740" /></>);
    case "logo": return svg(<>
      <rect x="3" y="5" width="22" height="18" rx="4" fill={T.soft} stroke={T.main} strokeWidth="1.6" />
      <path d="M3.5 20.5 10 14l4.5 4.5 3-3 7 6.5" fill="none" stroke={T.main} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx="18.5" cy="10.5" r="2.3" fill={T.orange} /></>);
    case "frame": return svg(<>
      <rect x="4" y="3" width="20" height="22" rx="4" fill="#fff" stroke={T.main} strokeWidth="1.6" />
      <rect x="8" y="6.5" width="12" height="10" rx="2" fill={T.soft} />
      <path d="M4 19h20v2a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill={T.main} /><path d="M10.5 22h7" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" /></>);
    default: return svg(<>
      <g strokeLinecap="round" strokeWidth="2.2"><path d="M4 8h20" stroke={T.soft} /><path d="M4 14h20" stroke={T.soft} /><path d="M4 20h20" stroke={T.soft} />
        <path d="M4 8h12M4 14h5M4 20h15" stroke={T.main} /></g>
      <circle cx="16" cy="8" r="2.8" fill="#fff" stroke={T.main} strokeWidth="1.8" /><circle cx="9" cy="14" r="2.8" fill="#fff" stroke={T.main} strokeWidth="1.8" /><circle cx="19" cy="20" r="2.8" fill="#fff" stroke={T.main} strokeWidth="1.8" /></>);
  }
}

// Ícono de la app para encabezados (Mis códigos QR, estadísticas)
export function QrBadgeArt({ className = "h-6 w-6" }: P) {
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
      <rect x="3" y="3" width="9" height="9" rx="2.5" fill={T.soft} stroke={T.main} strokeWidth="1.6" /><rect x="6" y="6" width="3" height="3" rx="1" fill={T.main} />
      <rect x="16" y="3" width="9" height="9" rx="2.5" fill={T.soft} stroke={T.main} strokeWidth="1.6" /><rect x="19" y="6" width="3" height="3" rx="1" fill={T.main} />
      <rect x="3" y="16" width="9" height="9" rx="2.5" fill={T.soft} stroke={T.main} strokeWidth="1.6" /><rect x="6" y="19" width="3" height="3" rx="1" fill={T.main} />
      <rect x="16" y="16" width="3.5" height="3.5" rx="1" fill={T.orange} /><rect x="21.5" y="21.5" width="3.5" height="3.5" rx="1" fill={T.main} /><rect x="21.5" y="16" width="3.5" height="3.5" rx="1" fill={T.navy} /><rect x="16" y="21.5" width="3.5" height="3.5" rx="1" fill={T.navy} />
    </svg>
  );
}
