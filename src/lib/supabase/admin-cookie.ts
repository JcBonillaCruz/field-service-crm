// Paso 10.5c · El panel /admin guarda su sesión en su propia cookie.
// Así la cuenta del superusuario y la cuenta de trabajo pueden estar abiertas a la vez en el mismo navegador.
export const ADMIN_AUTH_COOKIE = "bp-admin-auth";
// Rutas que usan la sesión del panel (páginas /admin, su inicio de sesión y sus API)
export const isAdminPath = (p: string) => /^\/admin(\/|$)/.test(p) || p === "/admin-login" || p.startsWith("/api/admin/");
