// Paso M.1b · Temas de la pantalla. Cambian SOLO la barra de arriba, el menú y el fondo; las tarjetas se quedan blancas.
// Los colores de cada tema viven en globals.css ([data-theme="…"]). Se guarda por persona (profiles.theme) y en una cookie de cada aparato.
export const THEMES = ["claro", "menu", "marino", "noche"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = "bp_theme";
export const isTheme = (x: unknown): x is Theme => THEMES.includes(x as Theme);
// Muestra del selector: menú, barra de arriba y fondo
export const THEME_SWATCH: Record<Theme, { side: string; top: string; page: string }> = {
  claro: { side: "#f1f9f6", top: "#e7f5f1", page: "#edf0f4" },
  menu: { side: "#0b1f3a", top: "#ffffff", page: "#e9edf2" },
  marino: { side: "#0b1f3a", top: "#0b1f3a", page: "#e9edf2" },
  noche: { side: "#0b1f3a", top: "#0b1f3a", page: "#132c4f" },
};
export const darkTop = (t: Theme) => t === "marino" || t === "noche";
export const darkSide = (t: Theme) => t !== "claro";
export const setThemeCookie = (t: Theme) => { document.cookie = `${THEME_COOKIE}=${t}; path=/; max-age=31536000; samesite=lax`; };
