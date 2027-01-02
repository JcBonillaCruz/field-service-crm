import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { KEY_HEADER, USER_HEADER, internalKey } from "@/lib/auth-headers";
import { TAG, cached, must } from "@/lib/data-cache";
import { Billing, accessOf, blocked } from "@/lib/billing";
import { isPlatformAdmin } from "@/lib/platform";
import { WRITE_HEADER } from "@/lib/plan-lock";
import { isLocale } from "@/i18n/config";
import { COMPANY_COOKIE, CompanySummary, CurrentUser, Role } from "@/lib/types";

// Usuario ya verificado por el middleware en esta misma petición (evita otro GET /auth/v1/user)
function userFromMiddleware(): { id: string; email: string } | null {
  try {
    const h = headers();
    const key = internalKey();
    if (!key || key.length < 12 || h.get(KEY_HEADER) !== key) return null;
    const raw = h.get(USER_HEADER);
    if (!raw) return null;
    const u = JSON.parse(decodeURIComponent(raw)) as { id?: string; email?: string };
    return u.id ? { id: u.id, email: u.email ?? "" } : null;
  } catch { return null; }
}

// Carga UNA sola vez por petición (React.cache): usuario, perfil, compañías, logos y compañía activa.
// Perfil, membresías y logos van en paralelo (antes eran 3 viajes uno detrás de otro).
export const getSession = cache(async () => {
  const supabase = createClient();
  let user = userFromMiddleware();
  if (!user) {
    const { data } = await supabase.auth.getUser();
    if (data.user) user = { id: data.user.id, email: data.user.email ?? "" };
  }
  if (!user) redirect("/");
  const uid = user.id;

  // Perfil y logos: caché (casi no cambian; se borra al guardar). Membresías y roles: SIEMPRE en vivo (son permisos).
  const [profile, { data: rows }, logos, language] = await Promise.all([
    cached(["profile", uid], [TAG.profile(uid)], 300, async () =>
      must(await supabase.from("profiles").select("full_name, avatar_url").eq("id", uid).maybeSingle()) as { full_name: string | null; avatar_url: string | null } | null)
      .catch(() => null),
    supabase.from("company_members").select("role, companies ( id, name, industry, created_at )").eq("user_id", uid).eq("is_active", true),
    // RLS ya limita sales_prefs a las compañías de este usuario
    cached(["logos", uid], [TAG.logos(uid)], 300, async () =>
      must(await supabase.from("sales_prefs").select("company_id, logo_url").limit(200))).catch(() => null),
    // Paso 6.1: idioma guardado en el perfil. Consulta aparte: si la columna aún no existe (falta el SQL), no rompe nada.
    cached(["profile-lang", uid], [TAG.profile(uid)], 300, async () => {
      const r = must(await supabase.from("profiles").select("language").eq("id", uid).maybeSingle()) as { language: string | null } | null;
      return r?.language ?? null;
    }).catch(() => null),
  ]);

  type Row = { role: Role; companies: { id: string; name: string; industry: string | null; created_at: string } | null };
  const map = new Map((logos ?? []).map((l) => [l.company_id as string, l.logo_url as string | null]));
  const companies: CompanySummary[] = ((rows ?? []) as unknown as Row[])
    .filter((r) => r.companies)
    .sort((a, b) => a.companies!.created_at.localeCompare(b.companies!.created_at))
    .map((r) => ({ id: r.companies!.id, name: r.companies!.name, industry: r.companies!.industry, role: r.role, createdAt: r.companies!.created_at, logoUrl: map.get(r.companies!.id) ?? null }));

  const saved = cookies().get(COMPANY_COOKIE)?.value;
  let current: CompanySummary | null = companies.find((c) => c.id === saved) ?? companies[0] ?? null;
  // Paso N.2: una acción del servidor (/api) que cambia algo no corre si el plan de esa compañía se acabó
  if (current && headers().get(WRITE_HEADER) === "1") {
    const { data: bill } = await supabase.from("company_access").select("company_id, plan, access_until, suspended, suspended_reason, founder, notes").eq("company_id", current.id).maybeSingle();
    if (blocked(accessOf(bill as Billing | null)) && !(await isPlatformAdmin(user.email))) current = null;
  }

  const fullName = profile?.full_name || "";
  const currentUser: CurrentUser = { id: uid, email: user.email, fullName, avatarUrl: profile?.avatar_url ?? null };

  return {
    supabase,
    user: currentUser,
    firstName: (fullName || user.email || "").split(" ")[0],
    language: isLocale(language) ? language : null,
    companies,
    current,
  };
});

// Velocidad 4 (25 dic): los ajustes de Trabajos se leen UNA vez por pantalla.
// Antes los pedían por separado el menú, el contexto de finanzas y cada pantalla (2 a 4 veces la misma consulta).
export const getJobSettings = cache(async (companyId: string) => {
  const { supabase } = await getSession();
  return supabase.from("job_settings").select("*").eq("company_id", companyId).maybeSingle();
});
