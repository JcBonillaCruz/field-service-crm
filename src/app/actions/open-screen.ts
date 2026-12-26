"use server";

import { redirect } from "next/navigation";

// Velocidad 4 (25 dic): abre una pantalla del panel COMPLETA (menú, barra y contenido) en un solo viaje.
// Lo usa el cambio de compañía: el navegador ya guardó la compañía elegida en su cookie; aquí solo se manda a la pantalla.
// No da ningún permiso: la pantalla revisa la sesión y el rol como siempre.
export async function openScreen(path: string) {
  redirect(/^\/dashboard(\/[a-z0-9-]+)*$/.test(path) ? path : "/dashboard");
}
