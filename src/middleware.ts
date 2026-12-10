import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

type CookieToSet = { name: string; value: string; options: CookieOptions };

import { KEY_HEADER, USER_HEADER, internalKey } from "@/lib/auth-headers";
import { ADMIN_AUTH_COOKIE } from "@/lib/supabase/admin-cookie";

// Clave interna (solo servidor) para pasarle al servidor el usuario ya verificado aquí,
// así la página NO vuelve a llamar a /auth/v1/user. Si no existe, el servidor verifica por su cuenta.
const INTERNAL = internalKey();

// Paso 6.23: la dirección de Vercel nunca se ve. Quien entre por field-service-crm-seven.vercel.app
// (marcador viejo, enlace de un correo viejo) pasa a app.brightproapp.com con la misma ruta.
const CANONICAL = process.env.CANONICAL_HOST || "app.brightproapp.com";
const OLD_HOSTS = ["field-service-crm-seven.vercel.app"];
// Rutas que sí necesitan revisar la sesión aquí (las demás solo pasan por la redirección de arriba)
const NEEDS_AUTH = (p: string) => p === "/" || p === "/signup" || p === "/set-password" || p.startsWith("/dashboard") || p.startsWith("/admin") || p.startsWith("/print") || p.startsWith("/api/");

export async function middleware(request: NextRequest) {
  const host = (request.headers.get("host") || "").toLowerCase();
  if (OLD_HOSTS.includes(host)) {
    const url = new URL(request.url);
    url.protocol = "https:"; url.host = CANONICAL; url.port = "";
    return NextResponse.redirect(url, 308);
  }
  if (!NEEDS_AUTH(request.nextUrl.pathname)) return NextResponse.next();
  // Nadie de afuera puede mandar estos encabezados: se borran siempre
  const headers = new Headers(request.headers);
  headers.delete(USER_HEADER);
  headers.delete(KEY_HEADER);

  const path = request.nextUrl.pathname;
  // Paso 10.4b: el layout del panel necesita saber la ruta (Facturación se abre aunque la cuenta esté bloqueada)
  headers.set("x-bp-path", path);
  // Las rutas /api verifican la sesión ellas mismas: aquí solo se limpian los encabezados (sin llamar a Supabase)
  if (path.startsWith("/api/")) return NextResponse.next({ request: { headers } });

  let response = NextResponse.next({ request: { headers } });
  const pending: CookieToSet[] = [];
  const sbFor = (adminCookie: boolean) => createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      ...(adminCookie ? { cookieOptions: { name: ADMIN_AUTH_COOKIE } } : {}),
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          // las cookies nuevas también deben llegar al servidor en esta misma petición
          headers.set("cookie", request.cookies.toString());
          response = NextResponse.next({ request: { headers } });
          pending.push(...cookiesToSet); // las dos sesiones (panel y normal) pueden renovarse en la misma petición
          pending.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  // Paso 10.5c: el panel /admin tiene su propia sesión (cookie aparte), así no cierra la cuenta de trabajo.
  // Si no hay sesión del panel, se usa la normal (como antes); si no hay ninguna, va a su inicio de sesión.
  const inAdmin = path === "/admin" || path.startsWith("/admin/");
  let user = inAdmin ? (await sbFor(true).auth.getUser()).data.user : null;
  const adminSession = Boolean(user);
  // Una sola verificación por petición (renueva el token si hace falta)
  if (!user) user = (await sbFor(false).auth.getUser()).data.user;

  if (!user && inAdmin) return NextResponse.redirect(new URL("/admin-login", request.url));
  if (!user && (path.startsWith("/dashboard") || path.startsWith("/print"))) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  // Cuenta creada por el dueño con contraseña temporal: la primera vez debe crear su propia contraseña
  if (user && user.user_metadata?.must_change_password && path.startsWith("/dashboard")) {
    return NextResponse.redirect(new URL("/set-password", request.url));
  }
  if (!user && path === "/set-password") return NextResponse.redirect(new URL("/", request.url));
  if (user && (path === "/" || path === "/signup")) {
    // Si viene de una invitación (?next=/join/…), lo manda de vuelta ahí
    const next = request.nextUrl.searchParams.get("next");
    return NextResponse.redirect(new URL(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard", request.url));
  }

  if (user && INTERNAL && !adminSession) {
    headers.set(USER_HEADER, encodeURIComponent(JSON.stringify({ id: user.id, email: user.email ?? "" })));
    headers.set(KEY_HEADER, INTERNAL);
    const next = NextResponse.next({ request: { headers } });
    response.cookies.getAll().forEach((c) => next.cookies.set(c));
    response = next;
  }
  return response;
}

// Solo donde hace falta: login, panel, impresión y /api (este último solo para limpiar encabezados).
// Antes corría en TODAS las rutas (incluidas las públicas) y llamaba a Supabase cada vez.
// Paso 6.23: corre en todas las páginas para poder redirigir la dirección vieja de Vercel,
// pero solo revisa la sesión en las rutas de NEEDS_AUTH (las públicas siguen sin llamar a Supabase).
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp|js|css|json|txt|html)$).*)"],
};
