import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import type { McpCompany, McpCtx } from "@/lib/mcp/context";
import type { Role } from "@/lib/types";
import { accessOf, blocked, type Billing } from "@/lib/billing";

// =====================================================================
// Paso 8 · Quién llama al conector.
// La IA (Claude, ChatGPT…) entra con OAuth 2.1 contra Supabase Auth (el mismo usuario y contraseña de BrightPro)
// y manda "Authorization: Bearer <token>". Con ese token se arma un cliente de Supabase: RLS hace el resto.
// =====================================================================
const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
export const AUTH_SERVER = `${SUPA.replace(/\/+$/, "")}/auth/v1`;

export function originOf(req: NextRequest) {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "app.brightproapp.com";
  const proto = req.headers.get("x-forwarded-proto") || (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
export const resourceUrl = (origin: string) => `${origin}/api/mcp`;
export const metadataUrl = (origin: string) => `${origin}/.well-known/oauth-protected-resource/api/mcp`;

// Datos del token sin verificar (solo para leer client_id; la verificación la hace Supabase en getUser)
function claims(token: string): Record<string, unknown> {
  try { return JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")); } catch { return {}; }
}

export async function contextFrom(req: NextRequest): Promise<McpCtx | null> {
  const h = req.headers.get("authorization") || "";
  const m = /^Bearer\s+(.+)$/i.exec(h);
  if (!m) return null;
  const token = m[1].trim();
  const supabase = createClient(SUPA, ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  // Paso 8b: solo tokens de una app de IA conectada con OAuth (traen client_id). Una sesión normal de la app no sirve aquí.
  if (typeof claims(token).client_id !== "string") return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  const u = data.user;
  const [{ data: rows }, { data: prof }] = await Promise.all([
    supabase.from("company_members").select("role, companies ( id, name, industry, created_at )").eq("user_id", u.id).eq("is_active", true),
    supabase.from("profiles").select("full_name").eq("id", u.id).maybeSingle(),
  ]);
  type Row = { role: Role; companies: { id: string; name: string; industry: string | null; created_at: string } | null };
  const companies: McpCompany[] = ((rows ?? []) as unknown as Row[]).filter((r) => r.companies)
    .sort((a, b) => a.companies!.created_at.localeCompare(b.companies!.created_at))
    .map((r) => ({ id: r.companies!.id, name: r.companies!.name, industry: r.companies!.industry, role: r.role, blocked: false, aiOff: false, allowSend: true }));
  // Paso 6.25: la empresa con la prueba vencida o suspendida tampoco entra por el conector
  if (companies.length) {
    const ids = companies.map((x) => x.id);
    const [{ data: bill }, { data: ai }] = await Promise.all([
      supabase.from("company_billing").select("*").in("company_id", ids),
      // Paso 8b: lo que decidió el dueño (sin fila = encendido para todos)
      supabase.from("company_ai_settings").select("company_id, enabled, allow_technicians, allow_send").in("company_id", ids),
    ]);
    const by = new Map(((bill ?? []) as Billing[]).map((b) => [b.company_id, b]));
    const set = new Map(((ai ?? []) as { company_id: string; enabled: boolean; allow_technicians: boolean; allow_send: boolean }[]).map((s) => [s.company_id, s]));
    companies.forEach((x) => {
      x.blocked = blocked(accessOf(by.get(x.id) ?? null));
      const s = set.get(x.id);
      x.aiOff = Boolean(s && (!s.enabled || (x.role === "technician" && !s.allow_technicians)));
      x.allowSend = !s || s.allow_send;
    });
  }
  const c = claims(token);
  return {
    supabase, companies, origin: originOf(req),
    user: { id: u.id, email: u.email ?? "", name: (prof?.full_name as string | null) || (u.email ?? "").split("@")[0] || "BrightPro user" },
    clientId: typeof c.client_id === "string" ? c.client_id : null,
  };
}
