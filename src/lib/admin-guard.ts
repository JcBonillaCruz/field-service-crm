import { redirect } from "next/navigation";
import { cache } from "react";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient as createSb } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { admin } from "@/lib/push";
import { isPlatformAdmin } from "@/lib/platform";

// Paso 6.25: solo los correos en platform_admins entran a /admin y a /api/admin/*
// Paso 10.5c: la sesión propia del panel (cookie aparte).
// Paso S.1 (seguridad): ya NO se acepta la sesión normal de la app para entrar al panel.
// Paso 10.7: una sola vez por petición (el layout del panel y la página lo piden los dos)
const adminUser = cache(async () => {
  for (const admin of [true]) {
    const { data } = await createClient({ admin }).auth.getUser();
    const email = data.user?.email ?? null;
    if (email && data.user && (await isPlatformAdmin(email))) return { email, userId: data.user.id };
  }
  return null;
});

// Paso 6.27 · Botón Production / Beta: con una sola sesión, el panel lee la base de datos que elijas.
// La beta solo se puede ver si este servidor tiene BETA_SUPABASE_URL y BETA_SUPABASE_SERVICE_ROLE_KEY.
export const ENV_COOKIE = "bp_admin_env";
export type AdminEnv = "prod" | "beta";
export function betaReady() { return Boolean(process.env.BETA_SUPABASE_URL && process.env.BETA_SUPABASE_SERVICE_ROLE_KEY); }
// Esta copia del programa ¿es la beta? (beta.brightproapp.com)
export function isBetaDeploy() { return /beta/i.test(process.env.NEXT_PUBLIC_APP_VERSION || ""); }
// Paso 10.4b: viendo la base de la beta (botón Beta o beta.brightproapp.com) se muestran también las empresas de prueba
export function showsTestCompanies(env: AdminEnv) { return env === "beta" || isBetaDeploy(); }
export function adminEnv(): AdminEnv { return betaReady() && cookies().get(ENV_COOKIE)?.value === "beta" ? "beta" : "prod"; }
function betaDb() {
  return createSb(process.env.BETA_SUPABASE_URL!, process.env.BETA_SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
}
function dataDb(env: AdminEnv) { return env === "beta" ? betaDb() : admin(); }

export async function requireAdminPage() {
  const u = await adminUser();
  if (!u) redirect("/admin-login");
  const env = adminEnv();
  const db = dataDb(env);
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
  return { email: u.email, db, env };
}

export async function requireAdminApi() {
  const u = await adminUser();
  const env = adminEnv();
  const db = dataDb(env);
  if (!u || !db) return { fail: NextResponse.json({ error: "Not allowed" }, { status: 403 }) } as const;
  return { email: u.email, userId: u.userId, db, env } as const;
}
