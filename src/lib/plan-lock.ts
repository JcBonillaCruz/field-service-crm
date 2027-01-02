// =====================================================================
// Paso N.2 · Cuenta vencida = solo ver y descargar. La base de datos es la que manda (sql/paso-n.2-solo-lectura.sql);
// esto evita además las acciones del servidor (mandar correos, crear cuentas…) y avisa bonito en la pantalla.
// =====================================================================
export const PLAN_ENDED = "PLAN_ENDED";
export const WRITE_HEADER = "x-bp-write";
// Lo que sí se puede con la cuenta vencida: pagar el plan, entrar y salir, idioma, avisos ya leídos y pedir ayuda
const OK = ["/api/billing", "/api/auth", "/api/account", "/api/support", "/api/status", "/api/push", "/api/cache", "/api/language", "/api/tour", "/api/notices", "/api/notifications", "/api/stripe/help", "/api/admin", "/api/cron", "/api/stripe/webhook", "/api/stripe/billing-webhook"];
export const isWriteCall = (path: string, method: string) =>
  path.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase()) && !OK.some((p) => path === p || path.startsWith(`${p}/`));
// Direcciones que abren un formulario para crear, editar o importar
export const isCreateLink = (u: URL) => u.pathname.startsWith("/dashboard/") && (/\/(new|edit|import)\/?$/.test(u.pathname) || u.searchParams.get("new") === "1");
