import { headers } from "next/headers";
import { getSession } from "@/lib/session";
import AiConnector from "@/components/settings/AiConnector";

// Paso 8 · Ajustes → Asistente IA: cómo conectar BrightPro a Claude o ChatGPT y qué apps tienen acceso
export default async function AiSettingsPage() {
  const { supabase, current } = await getSession();
  // Paso 8b: lo que decidió el dueño para su empresa (sin fila = todo encendido)
  const { data: set } = current ? await supabase.from("company_ai_settings").select("enabled, allow_technicians, allow_send").eq("company_id", current.id).maybeSingle() : { data: null };
  const h = headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "app.brightproapp.com";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return <AiConnector url={`${proto}://${host}/api/mcp`} role={current?.role ?? null} companyId={current?.id ?? null} companyName={current?.name ?? ""}
    initial={{ enabled: set?.enabled ?? true, allow_technicians: set?.allow_technicians ?? true, allow_send: set?.allow_send ?? true }} />;
}
