"use client";

// Paso M.4a · Piezas que comparten las pantallas de Árboles
export function TreeArt({ size = 42 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" width={size} height={size} className="shrink-0">
      <circle cx="24" cy="24" r="23" fill="#e8f3e4" /><path d="M22 27h4.5l1 15h-6.5z" fill="#8a5a34" />
      <circle cx="16.5" cy="22" r="8" fill="#3f8f4f" /><circle cx="31.5" cy="22" r="8" fill="#3f8f4f" /><circle cx="24" cy="15" r="9.5" fill="#57ab5f" /><circle cx="24" cy="24" r="7" fill="#4b9d56" />
    </svg>
  );
}
export const tCard = "rounded-[15px] border border-[#d5dde6] bg-white";
export const tH2 = "text-[15px] font-bold text-[#0b1f3a]";
export const tSub = "text-[12.5px] text-[#4b5b70]";
export const tPri = "flex h-[52px] items-center justify-center whitespace-nowrap rounded-[11px] bg-[#0b1f3a] px-5 text-[15px] font-bold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60 lg:h-[46px]";
export const tSec = "flex h-[52px] items-center justify-center whitespace-nowrap rounded-[11px] border border-[#cbd5df] bg-white px-5 text-[14px] font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a] disabled:opacity-60 lg:h-[46px]";
export const tInput = "h-[46px] w-full rounded-[11px] border border-[#cbd5df] bg-white px-3.5 text-[16px] font-medium text-[#0b1f3a] outline-none placeholder:font-normal placeholder:text-[#5b6b80] focus:border-[#0b1f3a] sm:text-[15px]";

// Una sola opción (circulito)
export function Radio<V extends string>({ label, value, options, onChange, row }: { label: string; value: V; options: { value: V; label: string }[]; onChange: (v: V) => void; row?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className={row ? "flex flex-wrap justify-between gap-x-3 lg:gap-x-2" : ""}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={`flex min-h-[46px] items-center text-left text-[14.5px] text-[#0b1f3a] ${row ? "gap-2 whitespace-nowrap lg:gap-1.5 lg:text-[13.5px]" : "w-full gap-2.5"} ${on ? "font-semibold" : "font-medium"}`}>
            <span className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#0b1f3a]" : "border-[#8494a8]"}`}>{on && <span className="h-[11px] w-[11px] rounded-full bg-[#0b1f3a]" />}</span>{o.label}
          </button>
        );
      })}
    </div>
  );
}
// Casilla (sí / no)
export function Check({ on, onChange, label, right, bold }: { on: boolean; onChange: () => void; label: string; right?: React.ReactNode; bold?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onChange} className={`flex min-h-[46px] w-full items-center gap-2.5 text-left text-[14.5px] text-[#0b1f3a] ${on || bold ? "font-semibold" : "font-medium"}`}>
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] border-2 ${on ? "border-[#0b1f3a] bg-[#0b1f3a]" : "border-[#8494a8] bg-white"}`}>
        {on && <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
      </span><span className="min-w-0 flex-1">{label}</span>{right}
    </button>
  );
}
// Número con − y +; también se escribe a mano
export function Stepper({ id, label, sub, value, onChange, by = 1, min = 0, max, less, more }: { id: string; label: string; sub?: string; value: number; onChange: (n: number) => void; by?: number; min?: number; max: number; less: string; more: string }) {
  const put = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n * 10) / 10)));
  const btn = "flex h-[46px] w-11 shrink-0 items-center justify-center border border-[#cbd5df] bg-white text-[22px] font-medium text-[#0b1f3a] transition-colors hover:bg-[#f4f7fa]";
  return (
    <div className="flex min-h-[64px] items-center py-1.5">
      <label htmlFor={id} className="min-w-0 flex-1 pr-2 text-[14.5px] font-semibold text-[#0b1f3a]">{label}{sub && <span className={`block font-normal ${tSub}`}>{sub}</span>}</label>
      <button type="button" aria-label={`${label}: ${less}`} onClick={() => put(value - by)} className={`${btn} rounded-l-[11px]`}>−</button>
      <input id={id} inputMode={by % 1 ? "decimal" : "numeric"} value={value ? String(value) : ""} placeholder="0" autoComplete="off" onFocus={(e) => e.target.select()}
        onChange={(e) => { const n = Number(e.target.value.replace(by % 1 ? /[^\d.]/g : /\D/g, "")); if (Number.isFinite(n)) onChange(Math.min(max, n)); }}
        className="h-[46px] w-[58px] rounded-none border-y border-[#cbd5df] bg-white text-center text-[18px] font-bold tabular-nums text-[#0b1f3a] outline-none placeholder:text-[#0b1f3a] focus:bg-[#f4f7fa]" />
      <button type="button" aria-label={`${label}: ${more}`} onClick={() => put(value + by)} className={`${btn} rounded-r-[11px]`}>+</button>
    </div>
  );
}
// El árbol junto a una casa, a escala
export function TreeScale({ height, label, house, aria }: { height: number; label: string; house: string; aria: string }) {
  const k = Math.min(1.24, Math.max(0.12, (height / 100) * 1.24)), top = 132 - 100 * k;
  return (
    <svg role="img" aria-label={aria} viewBox="0 0 326 150" className="mt-1.5 block h-auto w-full rounded-[11px] bg-[#eef4f8]">
      <path d="M0 132h326v18H0z" fill="#cfe3c6" /><path d="M206 106h84v26h-84z" fill="#fff" stroke="#8ea0b4" strokeWidth="1.5" /><path d="M198 107l50-19 50 19z" fill="#8ea0b4" /><path d="M240 115h14v17h-14z" fill="#c4d0dc" />
      <g transform={`translate(120 132) scale(${k.toFixed(2)})`}><path d="M-3.5-40h7l2 40h-11z" fill="#8a5a34" /><circle cx="-16" cy="-52" r="17" fill="#3f8f4f" /><circle cx="16" cy="-52" r="17" fill="#3f8f4f" /><circle cx="0" cy="-78" r="22" fill="#57ab5f" /><circle cx="0" cy="-52" r="17" fill="#4b9d56" /></g>
      <path d={`M60 ${top.toFixed(0)}h10M65 ${top.toFixed(0)}V132M60 132h10`} fill="none" stroke="#0b1f3a" strokeWidth="1.5" />
      <text x="8" y={Math.max(16, top + (132 - top) / 2 + 4)} fontSize="12.5" fontWeight="700" fill="#0b1f3a">{label}</text><text x="248" y="146" fontSize="11" fill="#33435a" textAnchor="middle">{house}</text>
    </svg>
  );
}
