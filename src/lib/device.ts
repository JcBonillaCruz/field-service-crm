import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { admin } from "@/lib/push";

// =====================================================================
// Paso 6.23 · Equipos de confianza.
// Cada navegador lleva una cookie privada "bp_device" (no la lee JavaScript). En la base solo se guarda
// su huella (sha256), nunca el valor. Un navegador nuevo, otro equipo o el modo incógnito no la tienen,
// así que al iniciar sesión con contraseña se pide el código que llega al correo.
// =====================================================================
export const DEVICE_COOKIE = "bp_device";
const YEAR = 60 * 60 * 24 * 400;

export const deviceHash = (id: string) => createHash("sha256").update(`bp-device:${id}`).digest("hex");

// Lee la cookie del equipo; si no existe, crea una nueva (queda guardada en la respuesta)
export function deviceId(): string {
  const jar = cookies();
  const cur = jar.get(DEVICE_COOKIE)?.value;
  if (cur && /^[a-f0-9]{48}$/.test(cur)) return cur;
  const id = randomBytes(24).toString("hex");
  jar.set(DEVICE_COOKIE, id, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: YEAR });
  return id;
}

export async function isTrusted(userId: string, id: string) {
  const db = admin(); if (!db) return true; // sin llave de servicio no se puede revisar: no se bloquea a nadie
  const { data } = await db.from("trusted_devices").select("id").eq("user_id", userId).eq("device_hash", deviceHash(id)).is("revoked_at", null).maybeSingle();
  if (data) await db.from("trusted_devices").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  return Boolean(data);
}

export async function trust(userId: string, id: string, label: string, ip: string) {
  const db = admin(); if (!db) return;
  await db.from("trusted_devices").upsert(
    { user_id: userId, device_hash: deviceHash(id), label: label.slice(0, 200), ip, last_used_at: new Date().toISOString(), revoked_at: null },
    { onConflict: "user_id,device_hash" },
  );
}

// "Chrome en Windows", "Safari en iPhone"… (para que el dueño reconozca sus equipos más adelante)
export function deviceLabel(ua: string) {
  const b = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  const o = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return o ? `${b} · ${o}` : b;
}
