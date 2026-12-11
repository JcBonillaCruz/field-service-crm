"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { ADMIN_IDLE_MS, ADMIN_SEEN_COOKIE } from "@/lib/supabase/admin-cookie";

// =====================================================================
// Paso S.1 · Seguridad del panel: si el panel queda abierto sin usarse 30 minutos (aunque la pantalla siga
// encendida), la sesión del panel se cierra sola y pide entrar otra vez con contraseña + código del correo.
// Tocar, escribir o mover el mouse cuenta como uso. La sesión de la app normal no se toca.
// =====================================================================
export default function AdminIdle() {
  useEffect(() => {
    let last = Date.now(), wrote = 0;
    const mark = () => {
      last = Date.now();
      if (last - wrote > 60000) { wrote = last; document.cookie = `${ADMIN_SEEN_COOKIE}=${last}; path=/; max-age=86400; samesite=lax; secure`; }
    };
    const check = async () => {
      if (Date.now() - last < ADMIN_IDLE_MS) return;
      clearInterval(id);
      await createClient({ admin: true }).auth.signOut({ scope: "local" }).catch(() => null);
      document.cookie = `${ADMIN_SEEN_COOKIE}=; path=/; max-age=0`;
      window.location.assign("/admin-login?expired=1");
    };
    // Al volver a la pestaña o abrir la app del celular después de un rato, se revisa en ese momento
    const onShow = () => { if (document.visibilityState === "visible") check(); };
    const id = setInterval(check, 30000);
    const evs = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    document.addEventListener("visibilitychange", onShow);
    mark();
    return () => { clearInterval(id); evs.forEach((e) => window.removeEventListener(e, mark)); document.removeEventListener("visibilitychange", onShow); };
  }, []);
  return null;
}
