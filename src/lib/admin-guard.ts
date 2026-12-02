import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { admin } from "@/lib/push";
import { isPlatformAdmin } from "@/lib/platform";

// Paso 6.25: solo los correos en platform_admins entran a /admin y a /api/admin/*
async function adminUser() {
  const { data } = await createClient().auth.getUser();
  const email = data.user?.email ?? null;
  return email && data.user && (await isPlatformAdmin(email)) ? { email, userId: data.user.id } : null;
}
async function adminEmail() { return (await adminUser())?.email ?? null; }

export async function requireAdminPage() {
  const email = await adminEmail();
  if (!email) redirect("/dashboard");
  const db = admin();
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
  return { email, db };
}

export async function requireAdminApi() {
  const u = await adminUser();
  const db = admin();
  if (!u || !db) return { fail: NextResponse.json({ error: "Not allowed" }, { status: 403 }) } as const;
  return { email: u.email, userId: u.userId, db } as const;
}
