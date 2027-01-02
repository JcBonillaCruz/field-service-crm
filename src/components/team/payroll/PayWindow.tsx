"use client";

import FloatModal from "@/components/ui/FloatModal";
import { WinHead } from "@/components/ui/WindowKit";
import { ghostBtn, tealBtn } from "@/components/finances/FinBits";

// Ventana flotante de Nómina: título, contenido que se desliza y botones siempre a la vista
export default function PayWindow<T extends string>({ title, width = 600, onClose, busy, error, foot, cancel, onCancel, save, onSave, saveOff, children, tabs, tab, onTab }: {
  title: string; width?: number; onClose: () => void; busy?: boolean; error?: string; foot?: React.ReactNode; cancel: string; onCancel?: () => void;
  save?: string; onSave?: () => void; saveOff?: boolean; children: React.ReactNode; tabs?: { id: T; label: string }[]; tab?: T; onTab?: (t: T) => void;
}) {
  const close = () => { if (!busy) onClose(); };
  return (
    <FloatModal open onClose={close} label={title} width={width}>
      <WinHead title={title} onClose={close} tabs={tabs} tab={tab} onTab={onTab} />
      <div className="bp-scroll min-h-0 flex-1 space-y-3.5 overflow-y-auto bg-[#f6f7f9] px-4 py-4 text-[14px] text-[#0b1f3a] md:px-7">{children}</div>
      <div className="flex flex-wrap items-center gap-2.5 border-t border-[#dfe6ed] bg-white px-4 py-3 md:px-7">
        {error && <p role="alert" className="w-full text-[13.5px] font-medium text-[#b91c30]">{error}</p>}
        <div className="w-full min-w-0 text-[14px] sm:w-auto sm:flex-1">{foot}</div>
        <button type="button" onClick={onCancel ?? close} disabled={busy} className={`${ghostBtn} !h-11 flex-1 justify-center whitespace-nowrap sm:flex-none`}>{cancel}</button>
        {save && <button type="button" onClick={onSave} disabled={busy || saveOff} className={`${tealBtn} !h-11 flex-[1.6] justify-center whitespace-nowrap sm:flex-none`}>{save}</button>}
      </div>
    </FloatModal>
  );
}
export const Row = ({ a, v, neg, big, sub }: { a: React.ReactNode; v: React.ReactNode; neg?: boolean; big?: boolean; sub?: string }) => (
  <div className={`flex justify-between gap-3 border-t border-slate-100 py-2 first:border-t-0 ${big ? "text-[15.5px] font-bold" : ""}`}>
    <span className="min-w-0">{a}{sub && <span className="block text-[12.5px] font-normal text-slate-600">{sub}</span>}</span>
    <span className={`shrink-0 font-semibold tabular-nums ${big ? "!font-bold" : ""} ${neg ? "text-[#be123c]" : "text-[#0b1f3a]"}`}>{v}</span>
  </div>
);
export const Lbl = ({ t, children, w = "" }: { t: string; children: React.ReactNode; w?: string }) => <div className={w}><span className="mb-1 block text-[12.5px] text-slate-600">{t}</span>{children}</div>;
export const White = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <section className={`rounded-2xl border border-slate-200 bg-white px-4 py-3.5 ${className}`}>{children}</section>;
export const H = ({ children, hint }: { children: React.ReactNode; hint?: string }) => <><h3 className="text-[15px] font-semibold text-[#0b1f3a]">{children}</h3>{hint && <p className="mb-1.5 text-[12.5px] text-slate-600">{hint}</p>}</>;
// Número corto con su símbolo (%, h, ×)
export function NumBox({ value, onChange, label, pre, suf, w = "w-[7.5rem]" }: { value: string; onChange: (v: string) => void; label: string; pre?: string; suf?: string; w?: string }) {
  return (
    <span className={`flex h-11 items-center gap-1 rounded-[9px] border border-[#cbd5df] bg-white px-2.5 text-[14px] text-slate-600 focus-within:border-[#0f766e] ${w}`}>{pre}
      <input inputMode="decimal" aria-label={label} value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))} className="w-full min-w-0 border-0 bg-transparent p-0 text-[15px] font-bold text-[#0b1f3a] outline-none" />{suf}</span>
  );
}
