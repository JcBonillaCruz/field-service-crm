"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { lockScroll } from "@/lib/use-scroll-lock";
import { THEMES, THEME_SWATCH, Theme, darkTop, setThemeCookie } from "@/lib/theme";

// Paso M.1b · Tema de la pantalla: cada persona escoge el suyo.
type Ctx = { theme: Theme; pick: (t: Theme) => void };
const ThemeCtx = createContext<Ctx>({ theme: "claro", pick: () => undefined });
export const useTheme = () => useContext(ThemeCtx);

export function useThemeState(initial: Theme, hasCookie: boolean): Ctx {
  const [theme, setTheme] = useState<Theme>(initial);
  // Aparato nuevo: copia el tema guardado en el perfil a la cookie de este aparato
  useEffect(() => { if (!hasCookie) setThemeCookie(initial); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (t: Theme) => {
    setTheme(t); setThemeCookie(t); // al instante, aunque falle la red
    fetch("/api/theme", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme: t }) }).catch(() => undefined);
  };
  return { theme, pick };
}
export const ThemeProvider = ThemeCtx.Provider;

const HalfMoon = ({ className = "h-5 w-5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></svg>
);

function Options() {
  const t = useTranslations("theme");
  const { theme, pick } = useTheme();
  return (
    <>
      <p className="text-[15px] font-bold text-[#0b1f3a]">{t("title")}</p>
      <p className="mt-0.5 text-[13px] leading-normal text-slate-500">{t("hint")}</p>
      <div role="radiogroup" aria-label={t("title")} className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4">
        {THEMES.map((k) => {
          const s = THEME_SWATCH[k], on = k === theme;
          return (
            <button key={k} type="button" role="radio" aria-checked={on} onClick={() => pick(k)} className={`rounded-xl text-[13.5px] text-[#0b1f3a] ${on ? "font-bold" : "font-medium"}`}>
              <span className={`flex h-[68px] overflow-hidden rounded-xl transition-shadow ${on ? "shadow-[0_0_0_2.5px_#0b1f3a]" : "shadow-[0_0_0_1px_#c3cdd8] hover:shadow-[0_0_0_2px_#94a3b5]"}`}>
                <span className="w-[27%]" style={{ background: s.side }} />
                <span className="flex flex-1 flex-col" style={{ background: s.page }}><span className="h-3.5" style={{ background: s.top }} /><span className="m-[7px] flex-1 rounded bg-white" /></span>
              </span>
              <span className="mt-2 block">{t(k)}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

// Computadora: botón de la barra de arriba
export function ThemeButton() {
  const t = useTranslations("theme");
  const { theme } = useTheme();
  return (
    <Popover className="relative">
      <PopoverButton aria-label={t("title")} title={t("title")}
        className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors focus:outline-none ${darkTop(theme) ? "text-white/80 hover:bg-white/10 hover:text-white data-[open]:bg-white/15 data-[open]:text-white" : "text-slate-500 hover:bg-slate-500/10 hover:text-[#0b1f3a] data-[open]:bg-slate-500/10 data-[open]:text-[#0b1f3a]"}`}>
        <HalfMoon />
      </PopoverButton>
      <PopoverPanel anchor="bottom end" transition
        className="z-50 mt-2 w-[20rem] origin-top-right rounded-2xl border border-slate-200 bg-white p-[18px] shadow-[0_16px_50px_rgba(15,40,60,0.2)] transition duration-150 ease-out focus:outline-none data-[closed]:scale-95 data-[closed]:opacity-0">
        <Options />
      </PopoverPanel>
    </Popover>
  );
}

// Celular (menú y perfil): renglón que abre la ventana al centro
export function ThemeRow({ className = "", card = false }: { className?: string; card?: boolean }) {
  const t = useTranslations("theme");
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  useEffect(() => (open ? lockScroll() : undefined), [open]);
  const s = THEME_SWATCH[theme];
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className={card ? `flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-left hover:border-slate-300 ${className}` : `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left text-[15px] text-[var(--nav-item)] ${className}`}>
        {card ? (
          <span className="flex h-10 w-10 shrink-0 overflow-hidden rounded-xl shadow-[0_0_0_1px_#c3cdd8]"><span className="w-[34%]" style={{ background: s.side }} /><span className="flex flex-1 flex-col" style={{ background: s.page }}><span className="h-2.5" style={{ background: s.top }} /></span></span>
        ) : <HalfMoon />}
        <span className="min-w-0 flex-1">
          {card && <span className="block text-[12px] font-semibold text-slate-500">{t("title")}</span>}
          <span className={card ? "block text-[15px] font-semibold text-[#0b1f3a]" : ""}>{card ? t(theme) : t("title")}</span>
        </span>
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={t("title")}>
          <button type="button" aria-label={t("done")} onClick={() => setOpen(false)} className="absolute inset-0 bg-slate-900/45" />
          <div className="relative w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl animate-[bp-pop-in_0.2s_ease-out]">
            <Options />
            <button type="button" onClick={() => setOpen(false)} className="mt-5 h-12 w-full rounded-xl bg-[#0b1f3a] text-[15px] font-semibold text-white hover:bg-[#152b4d]">{t("done")}</button>
          </div>
        </div>, document.body)}
    </>
  );
}
