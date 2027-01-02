import { createBrowserClient } from "@supabase/ssr";

import { ADMIN_AUTH_COOKIE, isAdminPath } from "@/lib/supabase/admin-cookie";

// Paso 10.5c · En /admin (y su inicio de sesión) se usa la sesión propia del panel.

export function createClient(opts?: { admin?: boolean }) {
  const inAdmin = opts?.admin ?? (typeof window !== "undefined" && isAdminPath(window.location.pathname));
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    inAdmin ? { cookieOptions: { name: ADMIN_AUTH_COOKIE }, isSingleton: false }
      // Siempre el fetch del momento: así el aviso de "cuenta vencida" (ReadOnlyGate) ve la respuesta
      : { global: { fetch: (i: RequestInfo | URL, o?: RequestInit) => fetch(i, o) } },
  );
}
