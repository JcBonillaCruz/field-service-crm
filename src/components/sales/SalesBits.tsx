"use client";

import { lockScroll } from "@/lib/use-scroll-lock";
import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { Status, TONE_FOLD, TONE_PILL, TONE_RIBBON, Tone } from "@/lib/sales";
import { useStatusColors } from "@/components/StatusColors";
import { QUOTE_STATUS_KEYS, QuoteColorKey, deep, pillStyle } from "@/lib/status-colors";

// Paso 6.4: color de la compañía para el estado de una cotización (null = colores de siempre)
export function useQuoteColor() {
  const p = useStatusColors();
  return (s: Status | undefined | null) => (s?.quote && (QUOTE_STATUS_KEYS as readonly string[]).includes(s.key) ? p.quote[s.key as QuoteColorKey] : null);
}
export { deep as quoteInk };
import { useTranslations } from "next-intl";
import { useSalesTx } from "@/i18n/useSalesTx";

export const I = {
  edit: "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4zM12 20h9",
  mail: "M3.5 6.5h17v11h-17zM3.5 7l8.5 6.5L20.5 7",
  share: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  pdf: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h1.5a1.5 1.5 0 0 1 0 3H9v-5M14 16v-5h2",
  print: "M7 9V3.5h10V9M7 17.5H5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 5 9.5h14a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-2M7 14h10v6.5H7z",
  convert: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M12 10v6",
  clip: "M20 11.5 12.3 19.2a4.5 4.5 0 0 1-6.4-6.4l7.8-7.7a3 3 0 0 1 4.2 4.2l-7.7 7.8a1.5 1.5 0 0 1-2.1-2.1l7.1-7.1",
  comment: "M4 5.5h16v10.5H9l-5 4z",
  project: "M4 7.5A1.5 1.5 0 0 1 5.5 6H10l2 2h6.5A1.5 1.5 0 0 1 20 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM12 11v5M9.5 13.5h5",
  clone: "M8 8V5a1.5 1.5 0 0 1 1.5-1.5h9A1.5 1.5 0 0 1 20 5v9a1.5 1.5 0 0 1-1.5 1.5H16M5.5 8h9A1.5 1.5 0 0 1 16 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 18.5v-9A1.5 1.5 0 0 1 5.5 8z",
  trash: "M5 7h14M9 7V5h6v2M7 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L17 7",
  prefs: "M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1M15 5v4M9 10v4M17 15v4",
  check: "M5 12.5 9.5 17 19 7",
  x: "M6 6l12 12M18 6 6 18",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0",
  money: "M3.5 7h17v10h-17zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6.5 10v4M17.5 10v4",
  void: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8",
  send: "M4 12 20 4l-4 16-4-7zM12 13l8-9",
  calendar: "M5 6h14v14H5zM5 10h14M9 3.5V7M15 3.5V7",
  stop: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5h5v5h-5z",
  pause: "M9 6v12M15 6v12",
  play: "M8 5.5v13l10-6.5z",
  invoice: "M6 3h12v18l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4L6 21zM9 8h6M9 12h6M9 16h3",
  truck: "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.8 1.8 0 1 0 0-3.6A1.8 1.8 0 0 0 7 19zM17 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z",
  box: "M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9",
  download: "M12 4v11m0 0-4-4m4 4 4-4M5 19h14",
};

export const Ico = ({ d, className = "h-4 w-4" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
export const Chev = () => (
  <svg viewBox="0 0 20 20" className="h-4 w-4 text-slate-400 transition-transform group-data-[open]:rotate-180" fill="currentColor" aria-hidden="true"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" /></svg>
);

export function StatusPill({ s, small = false }: { s: Status; small?: boolean }) {
  const sx = useSalesTx();
  const c = useQuoteColor()(s);
  return <span className={`inline-flex items-center rounded-full font-semibold uppercase tracking-wide ${c ? "" : TONE_PILL[s.tone]} ${small ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"}`} style={c ? pillStyle(c) : undefined}>{sx.status(s)}</span>;
}

// Cinta diagonal que ENVUELVE la esquina del documento (con los dobleces por detrás, como Zoho)
export function Ribbon({ label, tone, status }: { label: string; tone: Tone; status?: Status }) {
  const color = useQuoteColor()(status);
  return (
    <div className="pointer-events-none absolute -left-2 top-0 z-10 h-[104px] w-[104px] overflow-hidden print:hidden" aria-hidden="true">
      <span className={`absolute bottom-0 left-0 h-2 w-2 ${color ? "" : TONE_FOLD[tone]}`} style={color ? { background: deep(color, 0.55) } : undefined} />
      <span className={`absolute left-[-36px] top-[30px] w-[160px] -rotate-45 py-[5px] text-center text-[12px] font-medium tracking-wide text-white shadow-[0_2px_4px_rgba(0,0,0,0.15)] ${color ? "" : TONE_RIBBON[tone]}`} style={color ? { background: color } : undefined}>{label}</span>
    </div>
  );
}

// Botón de la barra de herramientas: ícono en cuadrito menta que salta y gira un poquito al pasar el mouse
const tbIcon = "flex h-8 w-8 items-center justify-center rounded-lg bg-[#eef8f5] text-[#0f766e] transition-all duration-300 group-hover/tb:-translate-y-0.5 group-hover/tb:-rotate-6 group-hover/tb:scale-110 group-hover/tb:bg-[#d7f1eb] group-hover/tb:shadow-[0_4px_10px_rgba(15,118,110,0.18)] group-active/tb:scale-95";
export function ToolButton({ icon, label, onClick, href, disabled }: { icon: string; label: string; onClick?: () => void; href?: string; disabled?: boolean }) {
  const cls = "group/tb flex h-11 shrink-0 items-center gap-2 rounded-xl px-2.5 text-[14px] font-medium text-slate-700 transition-colors hover:bg-[#f3fbf8] hover:text-[#0b3f3b] disabled:cursor-not-allowed disabled:opacity-40";
  const inner = <><span className={tbIcon}><Ico d={icon} className="h-[18px] w-[18px]" /></span>{label}</>;
  if (href) return <Link prefetch={false} href={href} className={cls}>{inner}</Link>;
  return <button type="button" onClick={onClick} disabled={disabled} className={cls}>{inner}</button>;
}

export type ToolItem = { label: string; icon?: string; onClick?: () => void; href?: string; danger?: boolean; soon?: boolean; divider?: boolean; hidden?: boolean };

// Botón con menú (Mails ▾, PDF/Print ▾, Record Payment ▾, ⋯)
export function ToolMenu({ icon, label, items, dots = false, align = "start" }: { icon?: string; label?: string; items: ToolItem[]; dots?: boolean; align?: "start" | "end" }) {
  const tb = useTranslations("salesBits");
  const list = items.filter((i) => !i.hidden && !i.soon); // nada de "Soon": lo que no existe no se muestra
  return (
    <Menu>
      <MenuButton aria-label={label ?? tb("more")}
        className={`group group/tb flex h-11 shrink-0 items-center gap-2 rounded-xl text-[14px] font-medium text-slate-700 transition-colors hover:bg-[#f3fbf8] hover:text-[#0b3f3b] data-[open]:bg-[#f3fbf8] focus:outline-none ${dots ? "w-11 justify-center" : "px-2.5"}`}>
        {dots ? (
          <span className={tbIcon}><svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden="true"><circle cx="4.5" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="15.5" cy="10" r="1.6" /></svg></span>
        ) : (<>{icon && <span className={tbIcon}><Ico d={icon} className="h-[18px] w-[18px]" /></span>}{label}<Chev /></>)}
      </MenuButton>
      <MenuItems anchor={align === "end" ? "bottom end" : "bottom start"} transition
        className="z-[80] mt-1 min-w-[12rem] rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_12px_40px_rgba(15,40,60,0.16)] transition duration-150 ease-out focus:outline-none data-[closed]:scale-95 data-[closed]:opacity-0">
        {list.map((a, i) => (
          <div key={`${a.label}-${i}`}>
            {a.divider && <div className="my-1 border-t border-slate-100" />}
            <MenuItem disabled={a.soon}>
              {a.href ? (
                <Link prefetch={false} href={a.href} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 data-[focus]:bg-[#e9f7f4] data-[focus]:text-[#0b1f3a]">
                  {a.icon && <Ico d={a.icon} className="h-4 w-4 text-[#0f766e]" />}{a.label}
                </Link>
              ) : (
                <button type="button" onClick={a.onClick}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm data-[disabled]:cursor-not-allowed data-[disabled]:text-slate-300 ${a.danger ? "text-red-600 data-[focus]:bg-red-50" : "text-slate-700 data-[focus]:bg-[#e9f7f4] data-[focus]:text-[#0b1f3a]"}`}>
                  {a.icon && <Ico d={a.icon} />}<span className="flex-1">{a.label}</span>
                  {a.soon && <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">{tb("soon")}</span>}
                </button>
              )}
            </MenuItem>
          </div>
        ))}
      </MenuItems>
    </Menu>
  );
}

export const Divider = () => <span className="mx-1 h-6 w-px shrink-0 bg-slate-200" aria-hidden="true" />;

function useEsc(open: boolean, onClose: () => void, lock = true) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!open) { setShown(false); return; }
    const r = requestAnimationFrame(() => setShown(true));
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const unlock = lock ? lockScroll() : () => undefined;
    return () => { cancelAnimationFrame(r); document.removeEventListener("keydown", onKey); unlock(); };
  }, [open, onClose, lock]);
  return shown;
}

export function XButton({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  const tc = useTranslations("common");
  return (
    <button type="button" onClick={onClick} aria-label={tc("close")} title={tc("close")}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition-all duration-300 hover:rotate-90 hover:bg-red-50 hover:text-red-600 ${className}`}>
      <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M5.3 5.3a1 1 0 0 1 1.4 0L10 8.6l3.3-3.3a1 1 0 1 1 1.4 1.4L11.4 10l3.3 3.3a1 1 0 0 1-1.4 1.4L10 11.4l-3.3 3.3a1 1 0 0 1-1.4-1.4L8.6 10 5.3 6.7a1 1 0 0 1 0-1.4z" /></svg>
    </button>
  );
}

// Pop-up centrado
export function Modal({ open, onClose, title, children, footer, width = "max-w-lg", layer = "z-[90]" }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; width?: string;
  layer?: string; // Paso 7.5c: capa más alta cuando se abre encima de otra ventana (ej. plantillas desde "Nuevo")
}) {
  const shown = useEsc(open, onClose);
  if (!open || typeof document === "undefined") return null;
  // Portal: siempre por encima de todo (barras fijas, vista del QR, paneles)
  return createPortal(
    <div className={`fixed inset-0 ${layer} overflow-y-auto overflow-x-hidden overscroll-contain bg-slate-900/40 transition-opacity duration-200 ${shown ? "opacity-100" : "opacity-0"}`}>
      {/* Siempre centrado en la pantalla; si es muy alto, se desliza */}
      <div className="flex min-h-full items-center justify-center p-4 sm:p-8" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div className={`w-full min-w-0 ${width} rounded-2xl bg-white shadow-2xl transition-transform duration-200 ${shown ? "translate-y-0 scale-100" : "translate-y-2 scale-[0.98]"}`}>
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 className="text-lg font-semibold text-[#0b1f3a]">{title}</h2>
            <XButton onClick={onClose} />
          </div>
          <div className="px-6 py-5">{children}</div>
          {footer && <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-6 py-4">{footer}</div>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Panel que entra desde la derecha (comentarios, preferencias, cliente)
export function SlideOver({ open, onClose, title, children, width = "max-w-[460px]", header }: {
  open: boolean; onClose: () => void; title?: string; children: React.ReactNode; width?: string; header?: React.ReactNode;
}) {
  const shown = useEsc(open, onClose);
  const tc = useTranslations("common");
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[85]">
      <button type="button" aria-label={tc("close")} onClick={onClose} className={`absolute inset-0 bg-slate-900/30 transition-opacity duration-200 ${shown ? "opacity-100" : "opacity-0"}`} />
      <aside className={`absolute inset-y-0 right-0 flex w-full ${width} flex-col bg-white shadow-2xl transition-transform duration-300 ease-out ${shown ? "translate-x-0" : "translate-x-full"}`}>
        {header ?? (
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-lg font-semibold text-[#0b1f3a]">{title}</h2>
            <XButton onClick={onClose} />
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </aside>
    </div>
  );
}

export const btnPrimary = "rounded-lg bg-[#0b1f3a] px-5 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-[#152b4d] disabled:opacity-60";
export const btnGhost = "rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-[15px] font-medium text-slate-700 transition-colors hover:bg-slate-50";

export function Toast({ text }: { text: string }) {
  if (!text) return null;
  return <div role="status" className="fixed bottom-6 left-1/2 z-[95] -translate-x-1/2 rounded-xl bg-[#0b1f3a] px-4 py-2.5 text-sm text-white shadow-xl animate-[bp-fade_0.2s_ease-out]">{text}</div>;
}

// Historial como Zoho: fecha y hora | ícono | qué pasó + "by Juan"
function actIcon(m: string): [string, string] {
  const t = m.toLowerCase();
  if (t.includes("opened") || t.includes("viewed")) return ["M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "bg-[#f1ebff] text-[#7c3aed]"];
  if (t.includes("signed") || t.includes("accepted")) return ["M3 17c3 0 4-9 6.5-9S11 16 13 16s2.5-4 4-4 1.5 3 4 3M3 21h18", "bg-[#e7f7ec] text-[#15803d]"];
  if (t.includes("declined") || t.includes("void") || t.includes("deleted") || t.includes("cancel")) return ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9l6 6M15 9l-6 6", "bg-[#ffe8ee] text-[#be123c]"];
  if (t.includes("payment") || t.includes("written off") || t.includes("paid")) return ["M3.5 7h17v10h-17zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z", "bg-[#e7f7ec] text-[#15803d]"];
  if (t.includes("email") || t.includes("sent") || t.includes("reminder")) return ["M3.5 6.5h17v11h-17zM3.5 7l8.5 6.5L20.5 7", "bg-[#fff6e0] text-[#b45309]"];
  if (t.includes("convert") || t.includes("invoice created")) return ["M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M12 10v6", "bg-[#e8f0ff] text-[#2563eb]"];
  if (t.includes("created")) return ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 8v8M8 12h8", "bg-[#e7f7ec] text-[#15803d]"];
  return ["M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z", "bg-slate-100 text-slate-500"];
}
export function ActivityList({ rows }: { rows: { id: string; message: string; detail: string | null; actor_name: string | null; created_at: string }[] }) {
  const sx = useSalesTx();
  const tb = useTranslations("salesBits");
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((a) => {
        const [d, tone] = actIcon(a.message);
        const when = new Date(a.created_at);
        return (
          <li key={a.id} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-3 py-4 sm:grid-cols-[11rem_2.25rem_minmax(0,1fr)] sm:gap-5">
            <p className="hidden pt-1.5 text-[13px] text-slate-500 sm:block">{sx.fmtD(a.created_at)} {when.toLocaleTimeString(sx.tag, { hour: "2-digit", minute: "2-digit" })}</p>
            <span className={`flex h-9 w-9 items-center justify-center rounded-full ${tone}`}><Ico d={d} className="h-[18px] w-[18px]" /></span>
            <div className="min-w-0">
              <p className="text-[15px] text-[#0b1f3a]">{sx.act(a.message)}</p>
              {a.detail && <p className="text-[13px] text-slate-500">{a.detail}</p>}
              <p className="text-[13px] text-slate-500">{tb.rich("by", { who: a.actor_name || tb("someone"), b: (c) => <b className="font-medium text-slate-700">{c}</b> })}<span className="sm:hidden"> · {when.toLocaleString(sx.locale === "es" ? "es-US" : "en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span></p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
