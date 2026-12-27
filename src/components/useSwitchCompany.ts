"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import { MODULE_COOKIE } from "@/i18n/module-words";
import { moduleOf, subsOn } from "@/lib/admin-data";
import { canManageInventory } from "@/lib/inventory";
import { canManageJobs } from "@/lib/jobs";
import { NAV_START, setCurrentCompany, type CompanySummary } from "@/lib/types";

// =====================================================================
// Velocidad 4 (25 dic) · Cambiar de compañía en UN solo viaje al servidor.
// Antes eran 4 o 5, uno detrás de otro: la sección (que solo redirigía) → refrescar → el panel → refrescar otra vez,
// y uno más si la compañía nueva era de otro oficio (para cambiar las palabras: técnico / colaborador / plomero).
// Ahora la compañía y su oficio se guardan primero y se pide directo la pantalla final.
// Se llega a la misma pantalla de siempre: el inicio de la sección donde estaba.
// =====================================================================
export function landingFor(pathname: string, c: Pick<CompanySummary, "role" | "industry">): string {
  const section = pathname.match(/^\/dashboard\/[^/]+/)?.[0];
  if (!section) return c.role === "technician" ? "/dashboard/jobs/mine" : "/dashboard";
  if (section === "/dashboard/jobs") return canManageJobs(c.role) && subsOn(c.industry) ? "/dashboard/marketing" : canManageJobs(c.role) ? "/dashboard/jobs/dashboard" : "/dashboard/jobs/mine";
  if (section === "/dashboard/inventory") return canManageInventory(c.role) ? section : "/dashboard/inventory/van";
  if (section === "/dashboard/tools") return "/dashboard/tools/qr";
  if (section === "/dashboard/construction") {
    // Construcción solo existe en compañías de construcción; en las demás se abre el inicio (antes: "página no encontrada")
    if (moduleOf(c.industry) !== "construction") return c.role === "technician" ? "/dashboard/jobs/mine" : "/dashboard";
    return c.role === "technician" ? "/dashboard/construction/diary" : "/dashboard/construction/dashboard";
  }
  // Marketing solo existe en agencias (Paso M.5a)
  if (section === "/dashboard/marketing") return c.role === "technician" ? "/dashboard/jobs/mine" : subsOn(c.industry) ? section : "/dashboard";
  return section;
}

export function useSwitchCompany(companies: CompanySummary[], currentId: string | null) {
  const router = useRouter();
  const pathname = usePathname();
  const goal = useRef<string | null>(null);
  const safety = useRef<ReturnType<typeof setTimeout> | null>(null);
  // La dirección ya es la de la pantalla final: un solo refresco trae menú, barra y contenido de la compañía nueva.
  // (Tiene que ser aquí, cuando el cambio de dirección ya quedó; si se piden juntos, Next deja puesta la pantalla vieja.)
  useEffect(() => {
    if (!goal.current || goal.current !== pathname) return;
    goal.current = null;
    router.refresh();
  }, [pathname, router]);
  const clear = () => { if (safety.current) clearTimeout(safety.current); safety.current = null; };
  useEffect(() => { clear(); return clear; }, [currentId]); // llegó la compañía nueva (o ya no está esta barra)
  return useCallback((id: string, to?: string) => {
    const c = companies.find((x) => x.id === id);
    if (!c) return;
    setCurrentCompany(id);
    document.cookie = `${MODULE_COOKIE}=${moduleOf(c.industry)}; path=/; max-age=31536000; samesite=lax`;
    const target = to ?? landingFor(window.location.pathname, c);
    const same = target === window.location.pathname;
    if (id !== currentId) {
      window.dispatchEvent(new Event(NAV_START)); // la barra de carga arranca al tocar
      // Si en 10 segundos no llegó (se cortó la conexión), se abre de la forma normal
      clear();
      safety.current = setTimeout(() => window.location.assign(target), 10000);
    }
    if (same) { router.refresh(); return; }
    goal.current = target;
    window.history.pushState(null, "", target);
  }, [companies, currentId, router]);
}
