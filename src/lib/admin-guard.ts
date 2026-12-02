import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { admin } from "@/lib/push";
import { isPlatformAdmin } from "@/lib/platform";

// Paso 6.25: solo los correos en platform_admins entran a /admin y a /api/admin/*
async function adminEmail() {
  const { data } = await createClient().auth.getUser();
  const email = data.user?.email ?? null;
  return email && (await isPlatformAdmin(email)) ? email : null;
}

export async function requireAdminPage() {
  const email = await adminEmail();
  if (!email) redirect("/dashboard");
  const db = admin();
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
  return { email, db };
}

export async function requireAdminApi() {
  const email = await adminEmail();
  const db = admin();
  if (!email || !db) return { fail: NextResponse.json({ error: "Not allowed" }, { status: 403 }) } as const;
  return { email, db } as const;
}
