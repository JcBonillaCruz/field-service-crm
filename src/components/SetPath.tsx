"use client";

import { useEffect } from "react";

// Pone la dirección correcta sin volver a cargar la pantalla (Next la toma en cuenta en el menú y en "Atrás")
export default function SetPath({ to }: { to: string }) {
  useEffect(() => { if (window.location.pathname !== to) window.history.replaceState(null, "", to); }, [to]);
  return null;
}
