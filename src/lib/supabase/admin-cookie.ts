// Paso 10.5c · El panel /admin guarda su sesión en su propia cookie.
// Así la cuenta del superusuario y la cuenta de trabajo pueden estar abiertas a la vez en el mismo navegador.
export const ADMIN_AUTH_COOKIE = "bp-admin-auth";
// Paso S.1 · Seguridad del panel: si nadie lo usa en 30 minutos, la sesión del panel se cierra sola.
// Esta cookie guarda la última vez que se usó (no es secreta: sin la sesión no abre nada).
export const ADMIN_SEEN_COOKIE = "bp-admin-seen";
export const ADMIN_IDLE_MS = 30 * 60 * 1000;
// Rutas que usan la sesión del panel (páginas /admin, su inicio de sesión y sus API)
export const isAdminPath = (p: string) => /^\/admin(\/|$)/.test(p) || p === "/admin-login" || p.startsWith("/api/admin/");
