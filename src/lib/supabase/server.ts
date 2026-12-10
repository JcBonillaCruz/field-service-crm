import { createServerClient, type CookieOptions } from "@supabase/ssr";

type CookieToSet = { name: string; value: string; options: CookieOptions };
import { cookies } from "next/headers";
import { ADMIN_AUTH_COOKIE } from "@/lib/supabase/admin-cookie";

// Paso 10.5c: { admin: true } lee la sesión propia del panel /admin (cookie aparte)
export function createClient(opts?: { admin?: boolean }) {
  const cookieStore = cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      ...(opts?.admin ? { cookieOptions: { name: ADMIN_AUTH_COOKIE } } : {}),
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component; the middleware refreshes the session.
          }
        },
      },
    }
  );
}
