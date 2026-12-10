import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { canManageCustomers } from "@/lib/customers";
import { COMPANY_COOKIE } from "@/lib/types";
import type { PlacesOff } from "@/lib/places";

// 6.8c · Camino rápido: no carga toda la sesión (usuario, compañías, logos…) en cada letra.
// La compañía sale de la cookie y places_take revisa en la base de datos (con el token del usuario)
// que sea dueño, manager u oficina de esa compañía. Si no hay cookie, se usa la sesión completa.
export async function placesContext(): Promise<{ sb: SupabaseClient; companyId: string } | null> {
  const id = cookies().get(COMPANY_COOKIE)?.value;
  if (id && /^[0-9a-f-]{36}$/i.test(id)) return { sb: createClient(), companyId: id };
  const { supabase, current } = await getSession();
  return current && canManageCustomers(current.role) ? { sb: supabase, companyId: current.id } : null;
}

export type Center = { lat: number; lng: number };
export const okCenter = (c: unknown): c is Center => {
  const x = c as Center | null;
  return !!x && Number.isFinite(x.lat) && Number.isFinite(x.lng) && Math.abs(x.lat) <= 90 && Math.abs(x.lng) <= 180;
};

// Lado servidor de las rutas /api/places/*: llave, contador diario y centro de la compañía para el sesgo
export const placesKey = () => process.env.GOOGLE_PLACES_API_KEY?.trim() || "";
const cap = () => Math.max(0, Math.floor(Number(process.env.GOOGLE_PLACES_DAILY_CAP) || 0));

export type Take = { ok: true; warn: boolean; picks: number; limit: number } | { ok: false; off: PlacesOff };

// Cuenta la llamada en places_usage y dice si todavía se puede (límite de la compañía y tope del sistema)
export async function takePlaces(sb: SupabaseClient, companyId: string, kind: "search" | "pick"): Promise<Take> {
  const { data, error } = await sb.rpc("places_take", { p_company: companyId, p_kind: kind, p_cap: cap() });
  if (error) return { ok: false, off: /places_take|does not exist|schema cache/i.test(error.message) ? "sql" : /not allowed/i.test(error.message) ? "denied" : "error" };
  const r = (data ?? {}) as { ok?: boolean; reason?: string; warn?: boolean; picks?: number; limit?: number };
  if (!r.ok) return { ok: false, off: r.reason === "off" ? "off" : r.reason === "cap" ? "cap" : "limit" };
  return { ok: true, warn: Boolean(r.warn), picks: r.picks ?? 0, limit: r.limit ?? 0 };
}

// Centro de los clientes de la compañía (con las coordenadas que ya guardó el mapa del 5.9).
// Sin esto Google usaría la ubicación del servidor de Vercel y daría sugerencias de otro estado.
const centers = new Map<string, { at: number; c: { lat: number; lng: number } | null }>();
export async function companyCenter(sb: SupabaseClient, companyId: string) {
  const hit = centers.get(companyId);
  if (hit && Date.now() - hit.at < 3600_000) return hit.c;
  const { data } = await sb.from("customer_addresses").select("lat, lng").eq("company_id", companyId).not("lat", "is", null).limit(400);
  const pts = ((data ?? []) as { lat: number; lng: number }[]).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  let c: { lat: number; lng: number } | null = null;
  if (pts.length) {
    // Mediana (no promedio): un cliente lejano no mueve el centro
    const mid = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
    c = { lat: mid(pts.map((p) => p.lat)), lng: mid(pts.map((p) => p.lng)) };
  }
  centers.set(companyId, { at: Date.now(), c });
  return c;
}

export async function googleFetch(url: string, init: RequestInit, ms = 6000): Promise<unknown | undefined> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal, cache: "no-store" });
    if (!r.ok) { console.error("google places:", r.status, (await r.text().catch(() => "")).slice(0, 300)); return undefined; }
    return await r.json();
  } catch { return undefined; } finally { clearTimeout(timer); }
}

export const okSession = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(s);

// Paso C.0f: quien se acaba de registrar (aún sin compañía) o el superusuario creando una empresa de prueba
// también tiene sugerencias al escribir la dirección. Sin compañía no hay contador por empresa:
// tope propio por persona (60 llamadas por hora) para que no se pueda abusar.
const signupHits = new Map<string, { at: number; n: number }>();
export async function placesSignupOk(): Promise<boolean> {
  let uid: string | null = null;
  for (const admin of [false, true]) {
    const { data } = await createClient({ admin }).auth.getUser().catch(() => ({ data: { user: null } }));
    if (data.user) { uid = data.user.id; break; }
  }
  if (!uid) return false;
  const now = Date.now(), h = signupHits.get(uid);
  if (!h || now - h.at > 3600_000) { signupHits.set(uid, { at: now, n: 1 }); return true; }
  if (h.n >= 60) return false;
  h.n++; return true;
}
