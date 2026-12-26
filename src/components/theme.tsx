"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { THEMES, Theme, setThemeCookie } from "@/lib/theme";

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
    // y en su perfil (cada quien solo puede cambiar el suyo), directo a la base
    const sb = createClient();
    sb.auth.getSession().then(({ data }) => { const id = data.session?.user.id; if (id) return sb.from("profiles").update({ theme: t }).eq("id", id); }).catch(() => undefined);
  };
  return { theme, pick };
}
export const ThemeProvider = ThemeCtx.Provider;

const ICON = {
  claro: <><circle cx="12" cy="12" r="4.2" /><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M18.5 5.5l-1.4 1.4M6.9 17.1l-1.4 1.4" /></>,
  marino: <path d="M20.5 14.2A8.6 8.6 0 0 1 9.8 3.5a8.6 8.6 0 1 0 10.7 10.7z" />,
};

// Sol y luna: un toque cambia el tema. "card" = sobre una tarjeta blanca (perfil); si no, toma los colores de la barra o del menú.
export function ThemeSwitch({ big = false, card = false, className = "" }: { big?: boolean; card?: boolean; className?: string }) {
  const t = useTranslations("theme");
  const { theme, pick } = useTheme();
  return (
    <div role="group" aria-label={t("title")} className={`flex shrink-0 gap-0.5 rounded-[10px] p-[3px] ${card ? "bg-slate-200/70" : "bg-[var(--nav-on-bg)]"} ${className}`}>
      {THEMES.map((k) => {
        const on = k === theme;
        return (
          <button key={k} type="button" aria-pressed={on} aria-label={t(k)} title={t(k)} onClick={() => { if (!on) pick(k); }}
            className={`flex items-center justify-center rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e] ${big ? "h-11 w-12" : "h-8 w-9"} ${on ? "bg-white text-[#0b1f3a] shadow-sm" : card ? "text-slate-500 hover:text-[#0b1f3a]" : "text-[var(--nav-item)] hover:text-[var(--nav-on)]"}`}>
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON[k]}</svg>
          </button>
        );
      })}
    </div>
  );
}

// Celular (menú y perfil): el nombre y el interruptor en un renglón
export function ThemeRow({ className = "", card = false }: { className?: string; card?: boolean }) {
  const t = useTranslations("theme");
  return (
    <div className={`flex items-center gap-3 text-[15px] ${card ? "rounded-2xl border border-slate-200 bg-white py-2 pl-4 pr-2 text-[#0b1f3a]" : "px-2.5 py-2 text-[var(--nav-name)]"} ${className}`}>
      <span className="min-w-0 flex-1 font-semibold">{t("title")}</span>
      <ThemeSwitch big card={card} />
    </div>
  );
}
