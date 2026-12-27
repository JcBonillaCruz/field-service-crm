// Temas de la pantalla: Claro (celeste gris) y Oscuro (gris azulado). Cambian SOLO la barra de arriba, el menú y el fondo; las tarjetas se quedan blancas.
// Los colores de cada tema viven en globals.css ([data-theme="…"]). Se guarda por persona (profiles.theme) y en una cookie de cada aparato.
// "marino" es el nombre guardado del Oscuro. Quien tenía "menu" o "noche" (temas que ya no existen) pasa al Oscuro.
export const THEMES = ["claro", "marino"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = "bp_theme";
export const isTheme = (x: unknown): x is Theme => THEMES.includes(x as Theme);
export const readTheme = (x: unknown): Theme => (x === "marino" || x === "menu" || x === "noche" ? "marino" : "claro");
export const isDark = (t: Theme) => t === "marino";
export const setThemeCookie = (t: Theme) => { document.cookie = `${THEME_COOKIE}=${t}; path=/; max-age=31536000; samesite=lax`; };
