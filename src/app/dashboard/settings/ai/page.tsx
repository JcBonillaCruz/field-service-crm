import { headers } from "next/headers";
import { getSession } from "@/lib/session";
import AiConnector from "@/components/settings/AiConnector";

// Paso 8 · Ajustes → Asistente IA: cómo conectar BrightPro a Claude o ChatGPT y qué apps tienen acceso
export default async function AiSettingsPage() {
  const { current } = await getSession();
  const h = headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "app.brightproapp.com";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return <AiConnector url={`${proto}://${host}/api/mcp`} role={current?.role ?? null} />;
}
