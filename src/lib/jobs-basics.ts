import { cache } from "react";
import { getJobSettings, getSession } from "@/lib/session";
import { loadJobBasics } from "@/lib/jobs-server";

// Velocidad 4 (25 dic) · Solo servidor: ajustes, tipos, etiquetas, equipo y plantillas de Trabajos, UNA vez por pantalla
// (aunque la pantalla y sus tarjetas lo pidan varias veces). Los ajustes son los mismos que ya leyó el menú.
export const jobBasics = cache(async (companyId: string) => {
  const { supabase } = await getSession();
  return loadJobBasics(supabase, companyId, getJobSettings(companyId));
});
