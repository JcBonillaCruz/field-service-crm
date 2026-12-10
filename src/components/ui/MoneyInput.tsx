"use client";

import { useEffect, useRef, useState } from "react";

// =====================================================================
// C.2f · Monto con comas mientras escribes: 78000 → 78,000 · 1234567.5 → 1,234,567.5
// El punto es el decimal (máx. 2). Las comas que escribas se ignoran (las pone el sistema).
// El cursor se queda en su lugar aunque aparezcan comas.
// =====================================================================

const group = (int: string) => int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export function formatMoneyText(raw: string) {
  let v = raw.replace(/[^0-9.]/g, "");
  const dot = v.indexOf(".");
  if (dot >= 0) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  const [i, d] = v.split(".");
  const int = (i || "").replace(/^0+(?=\d)/, "");
  return d !== undefined ? `${group(int || "0")}.${d}` : group(int);
}
const fromNumber = (n: number) => (n ? formatMoneyText(String(Math.round(n * 100) / 100)) : "");

export default function MoneyInput({ value, onChange, ariaLabel, placeholder = "0.00", className = "", left = false, wrapClassName = "" }: {
  value: number; onChange: (n: number) => void; ariaLabel: string; placeholder?: string; className?: string;
  left?: boolean; wrapClassName?: string; // Paso C.10c: número pegado al $ y caja más corta
}) {
  const [txt, setTxt] = useState(fromNumber(value));
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  useEffect(() => { if (Number(txt.replace(/,/g, "") || 0) !== value) setTxt(fromNumber(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (caret.current == null || !ref.current) return;
    // ubica el cursor después del mismo número de dígitos/punto que tenía antes
    let seen = 0, pos = 0;
    while (pos < txt.length && seen < caret.current) { if (/[0-9.]/.test(txt[pos])) seen++; pos++; }
    ref.current.setSelectionRange(pos, pos);
    caret.current = null;
  }, [txt]);

  return (
    <div className={`relative ${wrapClassName}`}>
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[14px] font-semibold text-slate-400">$</span>
      <input ref={ref} inputMode="decimal" aria-label={ariaLabel} value={txt} placeholder={placeholder}
        onChange={(e) => {
          const el = e.target;
          const before = el.value.slice(0, el.selectionStart ?? el.value.length);
          caret.current = before.replace(/[^0-9.]/g, "").length;
          const next = formatMoneyText(el.value);
          setTxt(next);
          const n = Number(next.replace(/,/g, ""));
          onChange(Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);
        }}
        onBlur={() => setTxt(fromNumber(value))}
        className={`h-10 w-full rounded-lg border border-slate-200 bg-white pl-7 pr-3 ${left ? "text-left" : "text-right"} text-[14px] tabular-nums text-[#0b1f3a] outline-none transition-colors focus:border-[#0f766e] focus:ring-4 focus:ring-[#14a39a]/15 ${className}`} />
    </div>
  );
}
